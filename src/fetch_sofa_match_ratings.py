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
대회 이름(comp_name, Sofascore 표기) — 우리 표에 없는 컵(sofa.326 벨기에 컵 …)이 화면에 코드로 보이지 않게.

팀 경기 기록 → data/sofa_team_stats_{리그}_{시즌}.csv(2026-12-22) — Understat(11/1 이 마지막 값, 점검 중)를 대신하던
FotMob 도 11/29 에 막혀 경기별 xG 원천이 없었다. 같은 라인업의 선수 xG 합을 팀 xG 로 써서 요청을 늘리지 않는다
(Sofascore 팀 기록과 표본 14경기 중 10경기가 ±0.02, 가장 큰 차이 0.14 — 한 공격의 연속 슈팅을 팀 기록은 덜 센다).
라이트 리그(ESPN 경기 기록이 없는 리그)만 팀 기록(/statistics — 점유·슈팅·코너 …)과 사건(/incidents — 골·퇴장 분)을 더 받는다.
클라우드 src/sofa_team_stats.py 가 match_stats 의 빈 xG 를 채우고, 라이트 리그는 빠진 경기 줄을 만든다.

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
        "minutes", "rating", "goals", "assists", "comp_name"]
# 팀 경기 기록 — match_stats 와 같은 이름(우리 팀 기준, 상대는 opp_). detail=1 이면 /statistics·/incidents 까지 받은 줄(라이트 리그)
STAT_KEYS = {"poss": "ballPossession", "shots": "totalShotsOnGoal", "sot": "shotsOnGoal", "corners": "cornerKicks",
             "fouls": "fouls", "saves": "goalkeeperSaves", "tackles": "totalTackle", "interceptions": "interceptionWon",
             "offsides": "offsides", "blocked": "blockedScoringAttempt"}
TEAM_COLS = (["match_id", "date", "comp_code", "comp_name", "squad", "opponent", "home_away", "gf", "ga", "xg", "xga"]
             + [c for k in [*STAT_KEYS, "pass_pct"] for c in (k, f"opp_{k}")]
             + ["goal_min_for", "goal_min_against", "red_for", "red_against", "detail"])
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


def final_score(e: dict) -> tuple[int, int]:
    """(홈, 원정) 연장까지의 점수. Sofascore 'current' 는 승부차기 골까지 더한 값이라 2-2 경기가 5-7 이 된다(MLS 플레이오프
    11/29 댈러스-포틀랜드) — 'display' 를 쓰고, 없으면 current 에서 penalties 를 뺀다."""
    def one(s: dict) -> int:
        if s.get("display") is not None:
            return int(s["display"])
        return int(s.get("current") or 0) - int(s.get("penalties") or 0)
    return one(e.get("homeScore") or {}), one(e.get("awayScore") or {})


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


def lineup_xg(lineup: dict) -> tuple[float | None, float | None]:
    """(홈 xG, 원정 xG) = 라인업 선수 xG 합. 슈팅이 없는 쪽은 선수 xG 가 아예 없어 0 — 양쪽 다 없으면 xG 를 안 다루는 대회(None)."""
    def side(s):
        xs = [((p.get("statistics") or {}).get("expectedGoals")) for p in (lineup.get(s) or {}).get("players", [])]
        xs = [float(x) for x in xs if x is not None]
        return round(sum(xs), 3) if xs else None
    h, a = side("home"), side("away")
    if h is None and a is None:
        return None, None
    return (h or 0.0), (a or 0.0)


def team_stat_pairs(stats: dict) -> dict[str, tuple]:
    """/statistics 전체 경기(ALL) — 키 → (홈 값, 원정 값). 같은 키가 여러 묶음에 다시 나오면 첫 값."""
    out: dict[str, tuple] = {}
    for g in (stats or {}).get("statistics", []):
        if g.get("period") != "ALL":
            continue
        for grp in g.get("groups", []):
            for it in grp.get("statisticsItems", []):
                k = it.get("key")
                if k and k not in out:
                    out[k] = (it.get("homeValue"), it.get("awayValue"))
    return out


def _minute(i: dict) -> str:
    t, add = int(i.get("time") or 0), i.get("addedTime")
    return f"{t}+{int(add)}" if add and 0 < int(add) < 999 else str(t)


def incident_minutes(inc: dict) -> tuple[list[str], list[str], int, int]:
    """(홈 골 분, 원정 골 분, 홈 퇴장, 원정 퇴장). 골은 점수 변화로 편을 정한다 — 자책골의 isHome 에 기대지 않는다.
    분은 match_stats 처럼 '45+3'(전반 추가시간 골이 후반 48분 골과 섞이지 않게)."""
    items = [i for i in (inc or {}).get("incidents", []) if i.get("incidentType") in ("goal", "card")][::-1]   # 최신 → 시간순
    items.sort(key=lambda i: (int(i.get("time") or 0), int(i.get("addedTime") or 0) if (i.get("addedTime") or 0) < 999 else 0))
    hs = as_ = hr = ar = 0
    hm: list[str] = []
    am: list[str] = []
    for i in items:
        if i["incidentType"] == "goal":
            h, a = i.get("homeScore"), i.get("awayScore")
            if h is None or a is None:
                (hm if i.get("isHome") else am).append(_minute(i))
                continue
            hm += [_minute(i)] * max(0, int(h) - hs)
            am += [_minute(i)] * max(0, int(a) - as_)
            hs, as_ = max(hs, int(h)), max(as_, int(a))
        elif i.get("incidentClass") in ("red", "yellowRed"):
            if i.get("isHome"):
                hr += 1
            else:
                ar += 1
    return hm, am, hr, ar


def team_row(base: dict, side: str, score: tuple, xg: tuple, stats: dict | None, inc: dict | None) -> dict:
    """우리 팀 쪽 한 줄 — 점수·xG 는 늘, 나머지는 stats·inc 를 받았을 때만(detail=1)."""
    me, op = (0, 1) if side == "home" else (1, 0)
    row = {**base, "gf": score[me], "ga": score[op], "xg": xg[me], "xga": xg[op], "detail": 0}
    if stats is not None and inc is not None:
        pairs = team_stat_pairs(stats)
        for col, key in STAT_KEYS.items():
            v = pairs.get(key)
            row[col], row[f"opp_{col}"] = (v[me], v[op]) if v else (None, None)
        acc, tot = pairs.get("accuratePasses"), pairs.get("passes")
        for i, col in ((me, "pass_pct"), (op, "opp_pass_pct")):
            row[col] = round(acc[i] / tot[i] * 100, 1) if acc and tot and acc[i] is not None and tot[i] else None
        if xg[me] is None and pairs.get("expectedGoals"):
            row["xg"], row["xga"] = pairs["expectedGoals"][me], pairs["expectedGoals"][op]
        hm, am, hr, ar = incident_minutes(inc)
        row["goal_min_for"], row["goal_min_against"] = ";".join((hm, am)[me]), ";".join((hm, am)[op])
        row["red_for"], row["red_against"] = (hr, ar)[me], (hr, ar)[op]
        row["detail"] = 1
    return row


def _old(stem: str, lg: str, cols: list[str]) -> pd.DataFrame:
    p = data_path(stem, lg)
    o = pd.read_csv(p, dtype={"match_id": str}) if p.exists() else pd.DataFrame(columns=cols)
    for c in cols:
        if c not in o.columns:
            o[c] = None
    return o


def collect(leagues: list[str], max_events: int, today: dt.date | None = None):
    """(리그별 평점 기존 + 새 행, 리그별 팀 기록 기존 + 새 행, Sofascore 에 닿은 리그 — 순위표로 팀을 찾은 리그)."""
    import json  # noqa: PLC0415
    from season_totals import league_code  # noqa: PLC0415
    from fetch_sofascore_stats import SEASON_IDS  # noqa: PLC0415
    today = today or dt.date.today()
    try:
        cache = json.loads(SEASON_IDS.read_text(encoding="utf-8")) if SEASON_IDS.exists() else {}
    except (OSError, ValueError):
        cache = {}
    # 1) 리그마다 팀 → 최근 끝난 경기(평점이나 팀 기록 중 아직 안 받은 것)
    plan: dict[int, dict] = {}                # 경기 번호 → {ts, ut, score, uname, sides: [(리그, 우리 팀, 'home'|'away', 상대 이름, 상대 번호)]}
    old: dict[str, pd.DataFrame] = {}
    old_t: dict[str, pd.DataFrame] = {}
    done_r: dict[str, set] = {}
    done_t: dict[str, set] = {}
    names: dict[int, str] = {}                 # Sofascore 대회 번호 → 이름(본 경기 전부 — 옛 줄의 comp_name 도 채운다)
    ctx: dict[str, dict] = {}
    for lg in leagues:
        ut = LEAGUES[lg].sofascore_id
        if not ut:
            continue
        o = old[lg] = _old("sofa_match_ratings", lg, COLS)
        ot = old_t[lg] = _old("sofa_team_stats", lg, TEAM_COLS)
        # 받은 것 = (경기, 우리 팀) — 경기 단위로 세면 상대 쪽만 받아 둔 경기에서 나중에 맞춘 팀 쪽 줄이 영영 빠진다(2026-12-22 렌·브레스트)
        done = done_r[lg] = set(zip(o["match_id"].astype(str), o["squad"].astype(str)))
        # 라이트 리그는 세부 기록(detail=1)까지 받은 줄만 '받은 것'
        lite = bool(getattr(LEAGUES[lg], "lite", False))
        okt = ot if not lite else ot[pd.to_numeric(ot["detail"], errors="coerce").fillna(0) > 0]
        done_t[lg] = set(zip(okt["match_id"].astype(str), okt["squad"].astype(str)))
        try:
            ours = sorted(set(pd.read_csv(data_path("players_full", lg), usecols=["squad"])["squad"].astype(str)))
        except (OSError, ValueError):
            ours = []
        sids = season_ids(lg, ut, cache)
        teams = league_teams(lg, ut, sids, ours) if sids else {}
        start = season_window(lg)[0]
        ctx[lg] = {"ut": ut, "code": league_code(lg), "sched": _schedule(lg), "teams": teams, "lite": lite}
        print(f"  [{lg}] Sofascore 팀 {len(teams)}/{len(ours)} · 받은 경기 {len({m for m, _ in done})}"
              f" · 팀 기록 {len({m for m, _ in done_t[lg]})}", flush=True)
        for tid, squad in teams.items():
            for page in range(MAX_PAGES):
                d = _get(f"/team/{tid}/events/last/{page}") or {}
                evs = d.get("events") or []
                fresh = 0
                for e in evs:
                    u = (e.get("tournament") or {}).get("uniqueTournament") or {}
                    if u.get("id") and u.get("name"):
                        names[int(u["id"])] = str(u["name"])
                    day = dt.datetime.fromtimestamp(int(e.get("startTimestamp") or 0), dt.timezone.utc).date()
                    if day.isoformat() < start or day > today or (e.get("status") or {}).get("type") != "finished":
                        continue
                    key = (str(e["id"]), squad)
                    need_r, need_t = key not in done, key not in done_t[lg]
                    if not (need_r or need_t) or is_exhibition(e):
                        continue
                    fresh += 1
                    home = (e.get("homeTeam") or {}).get("id") == tid
                    opp = (e.get("awayTeam") if home else e.get("homeTeam")) or {}
                    plan.setdefault(int(e["id"]), {"ts": int(e["startTimestamp"]), "ut": int(u.get("id") or 0), "uname": str(u.get("name") or ""),
                                                   "score": final_score(e), "qual": is_qualifier(e, day), "sides": []})["sides"].append(
                        (lg, squad, "home" if home else "away", opp.get("name"), int(opp.get("id") or 0), need_r, need_t))
                oldest = min((int(e.get("startTimestamp") or 0) for e in evs), default=0)
                if not d.get("hasNextPage") or not fresh or \
                        dt.datetime.fromtimestamp(oldest, dt.timezone.utc).date().isoformat() < start:
                    break
    # 2) 최근 경기부터 라인업(상한까지) — 라이트 리그 팀 기록이 필요한 경기만 /statistics·/incidents 를 더 받는다
    order = sorted(plan, key=lambda k: -plan[k]["ts"])
    if len(order) > max_events:
        print(f"  새 경기 {len(order)} — 이번엔 최근 {max_events}개(나머지는 다음 실행)", flush=True)
    new: dict[str, list[dict]] = {lg: [] for lg in leagues}
    new_t: dict[str, list[dict]] = {lg: [] for lg in leagues}
    t0 = time.time()
    for i, eid in enumerate(order[:max_events]):
        ev = plan[eid]
        lu = _get(f"/event/{eid}/lineups")
        if not lu:
            continue
        xg = lineup_xg(lu)
        stats = inc = None
        if any(nt and ctx[lg]["lite"] for lg, *_, nt in ev["sides"]):
            stats, inc = _get(f"/event/{eid}/statistics"), _get(f"/event/{eid}/incidents")
        day = dt.datetime.fromtimestamp(ev["ts"], dt.timezone.utc).date().isoformat()
        for lg, squad, side, opp, opp_id, need_r, need_t in ev["sides"]:
            c = ctx[lg]
            # 상대가 같은 리그 팀이면 우리 표기로
            opp_name = c["teams"].get(opp_id) or opp
            base = {"match_id": str(eid), "date": day, "squad": squad, "opponent": opp_name, "home_away": side,
                    "comp_code": comp_of(day, squad, c["sched"], ev["ut"], c["ut"], c["code"], ev["qual"]),
                    "comp_name": ev["uname"]}
            if need_r:
                new[lg].extend(side_rows(lu, side, base))
            if need_t:
                if c["lite"] and (stats is None or inc is None):
                    continue                              # 라이트 리그 세부 기록은 다음 실행에 다시
                new_t[lg].append(team_row(base, side, ev["score"], xg, stats if c["lite"] else None, inc if c["lite"] else None))
        if (i + 1) % 100 == 0:
            print(f"  … 라인업 {i + 1}/{min(len(order), max_events)} ({time.time() - t0:.0f}초)", flush=True)
    try:
        SEASON_IDS.write_text(json.dumps(cache, ensure_ascii=False, indent=1), encoding="utf-8")
    except OSError:
        pass
    out, out_t = {}, {}
    for lg in leagues:
        if lg not in old:
            continue
        add = pd.DataFrame(new.get(lg) or [], columns=COLS)
        both = old[lg] if add.empty else add if old[lg].empty else pd.concat([old[lg], add], ignore_index=True)
        out[lg] = fill_comp_names(both, names)
        if not add.empty:
            print(f"  [{lg}] 새 경기별 평점 {len(add)}줄({add['match_id'].nunique()}경기) · 합 {len(both)}", flush=True)
        add_t = pd.DataFrame(new_t.get(lg) or [], columns=TEAM_COLS)
        both_t = old_t[lg] if add_t.empty else add_t if old_t[lg].empty else pd.concat([old_t[lg], add_t], ignore_index=True)
        out_t[lg] = both_t
        if not add_t.empty:
            print(f"  [{lg}] 새 팀 경기 기록 {len(add_t)}줄 · xG 있음 {int(add_t['xg'].notna().sum())} · 합 {len(both_t)}", flush=True)
    return out, out_t, [lg for lg in ctx if ctx[lg]["teams"]]


def fill_comp_names(df: pd.DataFrame, names: dict[int, str]) -> pd.DataFrame:
    """comp_name 이 빈 옛 줄 — 'sofa.<번호>' 코드면 이번 실행에서 본 대회 이름으로(첫 백필 땐 이름을 안 적었다)."""
    if df.empty or not names:
        return df
    df = df.copy()
    cn = df["comp_name"] if "comp_name" in df.columns else pd.Series(None, index=df.index, dtype=object)
    empty = cn.isna() | (cn.astype(str).str.strip().isin(("", "nan")))
    code = df["comp_code"].astype(str)
    ut = pd.to_numeric(code.str.extract(r"^sofa\.(\d+)$")[0], errors="coerce")
    fill = empty & ut.notna()
    df.loc[fill, "comp_name"] = ut[fill].map(lambda u: names.get(int(u)))
    return df


def main(argv=None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("--league", action="append")
    ap.add_argument("--max-events", type=int, default=900)
    a = ap.parse_args(argv)
    leagues = a.league or [k for k, c in LEAGUES.items() if c.sofascore_id]
    try:
        out, out_t, reached = collect(leagues, a.max_events)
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
    for lg, df in out_t.items():
        if df.empty:
            continue
        df = df.drop_duplicates(["match_id", "squad"], keep="last").sort_values(["date", "squad"])
        df.to_csv(data_path("sofa_team_stats", lg), index=False, encoding="utf-8", lineterminator="\n")
    missed = [lg for lg in leagues if lg not in reached]
    if missed:
        print(f"  [sofascore] 팀을 못 찾은 리그 {len(missed)}: {missed}")
    # 한 리그도 닿지 못함 = Sofascore 가 막힌 날(원천 중단 75) — 옛 파일이 있어도 '성공'으로 적지 않는다
    # (FotMob 이 막힌 3주 동안 수집기가 0 으로 끝나 아무도 몰랐다, 2026-12)
    return 0 if reached and n else 75


if __name__ == "__main__":
    raise SystemExit(main())
