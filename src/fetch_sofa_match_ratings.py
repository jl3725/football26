"""
Sofascore 경기별 평점 → data/sofa_match_ratings_{리그}_{시즌}.csv — 경기별 평점 합본(src/match_ratings.py)의 원천 하나.

2026-12-21 사용자: 'EPL 만 되는 원천 말고 다른 리그도 필요하다'. FotMob 이 막힌 뒤(src/fetch_fotmob_ratings) 경기별 평점은
365Scores(리그 경기만) 하나였다. Sofascore 는 14개 리그 전부 + 컵·유럽 대회 경기별 평점이 있다.
Sofascore 는 클라우드 IP 를 막아 이 PC 에서만 받는다(src/sofascore_client — 시즌 평점 수집기와 같은 브라우저 경로).

받는 법(팀 단위 — 리그·컵·유럽 대회를 한 번에)
  1) 리그 순위표(/unique-tournament/{ut}/season/{sid}/standings/total)로 그 리그 팀의 Sofascore 번호 → 우리 표기(squads.to_ours)
  2) 팀 최근 경기(/team/{id}/events/last/{page}) — 끝난 경기 중 아직 안 받은 것. 앞 장이 다 새 경기면 다음 장(시즌 시작까지)
  3) 경기 라인업(/event/{id}/lineups) — 그 팀 쪽 선수의 평점·출전 시간·골·도움. 양쪽이 다 우리 리그 팀이면 한 번에 둘 다
대회 코드: 같은 날(±1) 우리 일정(schedule_full, ESPN 코드 — eng.1·uefa.champions·eng.league_cup …)에서. 일정에 없으면 리그 경기는
리그 코드, 나머지는 'sofa.<대회 번호>'. 리그 번호(ut)는 leagues.py 의 sofascore_id — 새 리그는 거기 한 줄.
한 번에 받을 경기 수 상한(--max-events) — 첫 실행은 최근 경기부터, 나머지는 다음 날 이어서.

    python src/fetch_sofa_match_ratings.py [--league EPL ...] [--max-events 900]
"""
from __future__ import annotations

import argparse
import datetime as dt
import sys
import time
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from leagues import LEAGUES, SEASON_START, data_path, is_calendar, season_window  # noqa: E402

COLS = ["match_id", "date", "comp_code", "squad", "opponent", "home_away", "player", "sofa_player_id", "position",
        "minutes", "rating", "goals", "assists"]
MAX_PAGES = 4               # 팀당 최근 경기 장 수(한 장 30경기) — 시즌 전체를 넘는다
# UEFA 대회 번호 → 우리 코드(fetch_fotmob_matches.CUPS 와 같은 축). 우리 일정에 없는 UEFA 경기 = 예선(_qual)
UEFA = {7: "uefa.champions", 679: "uefa.europa", 17015: "uefa.europa.conf"}


def is_exhibition(e: dict) -> bool:
    """친선·프리시즌(평점이 있어도 폼·시즌 기록에 넣지 않는다) — 이름에 friendly·preseason, 또는 'World' 분류인데 FIFA·UEFA 대회가
    아닌 것(Telekom Cup·Emirates Cup). 2026-12-22 첫 백필에 Club Friendly Games 3,427줄·MLS Preseason 이 섞였다."""
    t = e.get("tournament") or {}
    u = t.get("uniqueTournament") or {}
    name = f"{u.get('name') or ''} {t.get('name') or ''}".lower()
    cat = str(((u.get("category") or t.get("category") or {}).get("name")) or "")
    if "friendl" in name or "preseason" in name or "pre-season" in name:
        return True
    return cat == "World" and not name.strip().startswith(("fifa", "uefa"))


def is_qualifier(e: dict, day: dt.date) -> bool:
    t = e.get("tournament") or {}
    rnd = str((e.get("roundInfo") or {}).get("name") or "")
    text = f"{t.get('name') or ''} {rnd}".lower()
    return "qualif" in text or "preliminary" in text or day.month in (7, 8)      # UEFA 본선은 9월부터


def season_years(league: str) -> list[str]:
    """Sofascore 시즌 표기 — '26/27', 달력 연도 리그는 '2026'(마지막 달력 시즌이면 다음 해 단축 시즌도)."""
    if is_calendar(league):
        y = SEASON_START
        last = LEAGUES[league].calendar_until
        return [str(y)] + ([str(y + 1)] if y == last else [])
    return [f"{SEASON_START % 100:02d}/{(SEASON_START + 1) % 100:02d}"]


def _get(path: str):
    import fetch_sofascore_stats as fs  # noqa: PLC0415 — 브라우저 클라이언트(로컬 전용)
    return fs.get(path, delay=0.25)


def season_ids(league: str, ut: int, cache: dict) -> list[int]:
    """그 리그 이번 시즌 Sofascore season id(달력 연도 리그는 둘일 수 있다). 조회가 막히면 지난 답(sofascore_season_ids.json)."""
    years = season_years(league)
    d = _get(f"/unique-tournament/{ut}/seasons") or {}
    got = {str(s.get("year")): int(s["id"]) for s in d.get("seasons", []) if s.get("id")}
    out = []
    for y in years:
        sid = got.get(y) or (cache.get(league) or {}).get(y)
        if sid:
            cache.setdefault(league, {})[y] = int(sid)
            out.append(int(sid))
    return out


def league_teams(league: str, ut: int, sids: list[int], ours: list[str]) -> dict[int, str]:
    """Sofascore 팀 번호 → 우리 표기(순위표 — 컨퍼런스·스플릿 표가 여럿이면 다 모은다).
    정식 이름 → 짧은 이름(shortName — 'Stade Rennais' 의 'Rennes') 순으로 맞추고, 그래도 남은 팀이 양쪽에 하나씩이면 그 둘
    (Vitória SC ↔ Vit. Guimarães, Royale Union Saint-Gilloise ↔ Union SG — 2026-12-22 첫 백필에서 4팀이 빠졌다)."""
    teams: dict[int, dict] = {}
    for sid in sids:
        d = _get(f"/unique-tournament/{ut}/season/{sid}/standings/total") or {}
        for st in d.get("standings", []):
            for r in st.get("rows", []):
                t = r.get("team") or {}
                if t.get("id"):
                    teams[int(t["id"])] = t
    return match_teams(league, teams, ours)


def match_teams(league: str, teams: dict[int, dict], ours: list[str]) -> dict[int, str]:
    from squads import to_ours  # noqa: PLC0415
    out: dict[int, str] = {}
    for tid, t in teams.items():
        for key in ("name", "shortName"):
            name = to_ours(t.get(key), league, ours) if t.get(key) else None
            if name and name not in out.values():
                out[tid] = name
                break
    left_sofa = [tid for tid in teams if tid not in out]
    left_ours = sorted(set(ours) - set(out.values()))
    if len(left_sofa) == 1 and len(left_ours) == 1:
        out[left_sofa[0]] = left_ours[0]
    return out


def _schedule(league: str) -> dict[tuple[str, str], str]:
    """(날짜, 우리 팀) → 대회 코드(ESPN)."""
    try:
        s = pd.read_csv(data_path("schedule_full", league), usecols=["squad", "date", "comp_code"])
    except (OSError, ValueError):
        return {}
    return {(str(d)[:10], str(q)): str(c) for q, d, c in zip(s["squad"], s["date"], s["comp_code"])}


def comp_of(day: str, squad: str, sched: dict, ut: int, league_ut: int, league_code: str, qual: bool = False) -> str:
    for k in (0, -1, 1):
        c = sched.get(((dt.date.fromisoformat(day) + dt.timedelta(days=k)).isoformat(), squad))
        if c and c != "nan":
            return c
    if ut == league_ut:
        return league_code
    if ut in UEFA:
        return UEFA[ut] + ("_qual" if qual else "")
    return f"sofa.{ut}"


def side_rows(lineup: dict, side: str, base: dict) -> list[dict]:
    """라인업 한쪽 → 행들(평점이 있는 선수만 — 안 뛴 교체 선수는 평점이 없다)."""
    out = []
    for p in (lineup.get(side) or {}).get("players", []):
        st = p.get("statistics") or {}
        r = st.get("rating")
        if r is None:
            continue
        pl = p.get("player") or {}
        out.append({**base, "player": pl.get("name"), "sofa_player_id": pl.get("id"),
                    "position": p.get("position") or pl.get("position"), "minutes": st.get("minutesPlayed"),
                    "rating": float(r), "goals": int(st.get("goals") or 0), "assists": int(st.get("goalAssist") or 0)})
    return out


def collect(leagues: list[str], max_events: int, today: dt.date | None = None) -> tuple[dict[str, pd.DataFrame], list[str]]:
    """(리그별 기존 + 새 행, Sofascore 에 닿은 리그 — 순위표로 팀을 찾은 리그)."""
    import json  # noqa: PLC0415
    from season_totals import league_code  # noqa: PLC0415
    from fetch_sofascore_stats import SEASON_IDS  # noqa: PLC0415
    today = today or dt.date.today()
    try:
        cache = json.loads(SEASON_IDS.read_text(encoding="utf-8")) if SEASON_IDS.exists() else {}
    except (OSError, ValueError):
        cache = {}
    # 1) 리그마다 팀 → 최근 끝난 경기(아직 안 받은 것)
    plan: dict[int, dict] = {}                # 경기 번호 → {ts, ut, sides: [(리그, 우리 팀, 'home'|'away', 상대 이름)]}
    old: dict[str, pd.DataFrame] = {}
    ctx: dict[str, dict] = {}
    for lg in leagues:
        ut = LEAGUES[lg].sofascore_id
        if not ut:
            continue
        p = data_path("sofa_match_ratings", lg)
        o = pd.read_csv(p, dtype={"match_id": str}) if p.exists() else pd.DataFrame(columns=COLS)
        old[lg] = o
        # 받은 것 = (경기, 우리 팀) — 경기 단위로 세면 상대 쪽만 받아 둔 경기에서 나중에 맞춘 팀 쪽 줄이 영영 빠진다(2026-12-22 렌·브레스트)
        done = set(zip(o["match_id"].astype(str), o["squad"].astype(str)))
        try:
            ours = sorted(set(pd.read_csv(data_path("players_full", lg), usecols=["squad"])["squad"].astype(str)))
        except (OSError, ValueError):
            ours = []
        sids = season_ids(lg, ut, cache)
        teams = league_teams(lg, ut, sids, ours) if sids else {}
        start = season_window(lg)[0]
        ctx[lg] = {"ut": ut, "code": league_code(lg), "sched": _schedule(lg), "teams": teams}
        print(f"  [{lg}] Sofascore 팀 {len(teams)}/{len(ours)} · 받은 경기 {len({m for m, _ in done})}", flush=True)
        for tid, squad in teams.items():
            for page in range(MAX_PAGES):
                d = _get(f"/team/{tid}/events/last/{page}") or {}
                evs = d.get("events") or []
                fresh = 0
                for e in evs:
                    day = dt.datetime.fromtimestamp(int(e.get("startTimestamp") or 0), dt.timezone.utc).date()
                    if day.isoformat() < start or day > today or (e.get("status") or {}).get("type") != "finished":
                        continue
                    if (str(e["id"]), squad) in done or is_exhibition(e):
                        continue
                    fresh += 1
                    home = (e.get("homeTeam") or {}).get("id") == tid
                    opp = (e.get("awayTeam") if home else e.get("homeTeam")) or {}
                    ev_ut = ((e.get("tournament") or {}).get("uniqueTournament") or {}).get("id") or 0
                    plan.setdefault(int(e["id"]), {"ts": int(e["startTimestamp"]), "ut": int(ev_ut), "qual": is_qualifier(e, day), "sides": []})["sides"].append(
                        (lg, squad, "home" if home else "away", opp.get("name"), int(opp.get("id") or 0)))
                oldest = min((int(e.get("startTimestamp") or 0) for e in evs), default=0)
                if not d.get("hasNextPage") or not fresh or \
                        dt.datetime.fromtimestamp(oldest, dt.timezone.utc).date().isoformat() < start:
                    break
    # 2) 최근 경기부터 라인업(상한까지)
    order = sorted(plan, key=lambda k: -plan[k]["ts"])
    if len(order) > max_events:
        print(f"  새 경기 {len(order)} — 이번엔 최근 {max_events}개(나머지는 다음 실행)", flush=True)
    new: dict[str, list[dict]] = {lg: [] for lg in leagues}
    t0 = time.time()
    for i, eid in enumerate(order[:max_events]):
        ev = plan[eid]
        lu = _get(f"/event/{eid}/lineups")
        if not lu:
            continue
        day = dt.datetime.fromtimestamp(ev["ts"], dt.timezone.utc).date().isoformat()
        for lg, squad, side, opp, opp_id in ev["sides"]:
            c = ctx[lg]
            # 상대가 같은 리그 팀이면 우리 표기로
            opp_name = c["teams"].get(opp_id) or opp
            base = {"match_id": str(eid), "date": day, "squad": squad, "opponent": opp_name, "home_away": side,
                    "comp_code": comp_of(day, squad, c["sched"], ev["ut"], c["ut"], c["code"], ev["qual"])}
            new[lg].extend(side_rows(lu, side, base))
        if (i + 1) % 100 == 0:
            print(f"  … 라인업 {i + 1}/{min(len(order), max_events)} ({time.time() - t0:.0f}초)", flush=True)
    try:
        SEASON_IDS.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")
    except OSError:
        pass
    out = {}
    for lg in leagues:
        if lg not in old:
            continue
        add = pd.DataFrame(new.get(lg) or [], columns=COLS)
        both = old[lg] if add.empty else add if old[lg].empty else pd.concat([old[lg], add], ignore_index=True)
        out[lg] = both
        if not add.empty:
            print(f"  [{lg}] 새 경기별 평점 {len(add)}줄({add['match_id'].nunique()}경기) · 합 {len(both)}", flush=True)
    return out, [lg for lg in ctx if ctx[lg]["teams"]]


def main(argv=None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("--league", action="append")
    ap.add_argument("--max-events", type=int, default=900)
    a = ap.parse_args(argv)
    leagues = a.league or [k for k, c in LEAGUES.items() if c.sofascore_id]
    try:
        out, reached = collect(leagues, a.max_events)
    finally:
        try:
            import sofascore_client  # noqa: PLC0415
            sofascore_client.close()
        except Exception:  # noqa: BLE001
            pass
    n = 0
    for lg, df in out.items():
        if df.empty:
            continue
        df = df.drop_duplicates(["match_id", "squad", "player"], keep="last").sort_values(["date", "squad", "player"])
        df.to_csv(data_path("sofa_match_ratings", lg), index=False, encoding="utf-8", lineterminator="\n")
        n += 1
    missed = [lg for lg in leagues if lg not in reached]
    if missed:
        print(f"  [sofascore] 팀을 못 찾은 리그 {len(missed)}: {missed}")
    # 한 리그도 닿지 못함 = Sofascore 가 막힌 날(원천 중단 75) — 옛 파일이 있어도 '성공'으로 적지 않는다
    # (FotMob 이 막힌 3주 동안 수집기가 0 으로 끝나 아무도 몰랐다, 2026-12)
    return 0 if reached and n else 75


if __name__ == "__main__":
    raise SystemExit(main())
