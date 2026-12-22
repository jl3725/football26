"""
FPL BPS → data/fpl_match_bps_2026_2027.csv (EPL 전용) — 경기별 평점 합본(src/match_ratings.py)의 원천 하나.

BPS(Bonus Points System)는 FPL 이 Opta 경기 기록(패스·태클·슈팅·선방·실점 …)으로 매기는 경기별 점수다. 평점과 척도가 달라
합본이 FotMob·Sofascore 와 겹치는 경기로 라인별(GK·DEF·MID·ATT) 척도를 맞춘다. BPS 는 뛴 시간에 따라 쌓이는 점수라
45분 이상 뛴 경기만 쓴다(짧은 교체 출전은 낮게 나와 평점과 뜻이 다르다).

공개 API(로그인 없음) 요청 2 + 라운드 수: bootstrap-static(팀·선수 이름) · fixtures(경기별 BPS·골·도움) ·
event/{라운드}/live(경기별 출전 시간 — explain). 매번 시즌 전체를 다시 만든다(요청 20개 안팎).

    python src/fetch_fpl_bps.py
"""
from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from leagues import data_path, season_window  # noqa: E402

API = "https://fantasy.premierleague.com/api"
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36"}
MIN_MINUTES = 45
COLS = ["match_id", "date", "squad", "opponent", "home_away", "player", "fpl_id", "position", "minutes", "rating",
        "goals", "assists"]
POS = {1: "GK", 2: "DEF", 3: "MID", 4: "FWD"}


class SourceDown(Exception):
    pass


def _get(path: str):
    import requests  # noqa: PLC0415
    try:
        r = requests.get(f"{API}/{path}", headers=H, timeout=30)
    except requests.RequestException as e:
        raise SourceDown(f"{path}: {type(e).__name__}") from e
    if r.status_code != 200:
        raise SourceDown(f"{path}: HTTP {r.status_code}")
    return r.json()


def player_name(el: dict) -> str:
    """이름 — '이름 + 짧은 표기'가 성 안에 있으면 그걸로(David Raya Martín → David Raya), 아니면 이름 + 성."""
    first, second, web = (str(el.get(k) or "").strip() for k in ("first_name", "second_name", "web_name"))
    if web and web != first and " " not in web and "." not in web and web in second.split():
        return f"{first} {web}".strip()
    return f"{first} {second}".strip()


def build(get=_get) -> pd.DataFrame:
    from squads import to_ours  # noqa: PLC0415
    lo, hi = season_window("EPL")
    b = get("bootstrap-static/")
    try:
        ours = sorted(set(pd.read_csv(data_path("players_full", "EPL"), usecols=["squad"])["squad"].astype(str)))
    except (OSError, ValueError):
        ours = []
    team = {t["id"]: (to_ours(t["name"], "EPL", ours) or t["name"]) for t in b.get("teams", [])}
    els = {e["id"]: e for e in b.get("elements", [])}
    fx = [f for f in get("fixtures/") if (f.get("finished") or f.get("finished_provisional")) and f.get("kickoff_time")]
    fx = [f for f in fx if lo <= str(f["kickoff_time"])[:10] <= hi]
    mins: dict[tuple[int, int], int] = {}                      # (경기, 선수) → 출전 시간
    for gw in sorted({int(f["event"]) for f in fx if f.get("event")}):
        for e in get(f"event/{gw}/live/").get("elements", []):
            for x in e.get("explain") or []:
                for s in x.get("stats") or []:
                    if s.get("identifier") == "minutes":
                        mins[(int(x["fixture"]), int(e["id"]))] = int(s.get("value") or 0)
    rows = []
    for f in fx:
        st = {s["identifier"]: s for s in f.get("stats") or []}
        cnt = {k: {(side, int(v["element"])): int(v["value"]) for side in ("h", "a") for v in (st.get(k) or {}).get(side, [])}
               for k in ("goals_scored", "assists", "bps")}
        for (side, eid), bps in cnt["bps"].items():
            m = mins.get((int(f["id"]), eid), 0)
            el = els.get(eid)
            if m < MIN_MINUTES or not el:
                continue
            mine, other = (f["team_h"], f["team_a"]) if side == "h" else (f["team_a"], f["team_h"])
            rows.append({"match_id": f["id"], "date": str(f["kickoff_time"])[:10], "squad": team.get(mine),
                         "opponent": team.get(other), "home_away": "home" if side == "h" else "away",
                         "player": player_name(el), "fpl_id": eid, "position": POS.get(el.get("element_type")),
                         "minutes": m, "rating": bps, "goals": cnt["goals_scored"].get((side, eid), 0),
                         "assists": cnt["assists"].get((side, eid), 0)})
    return pd.DataFrame(rows, columns=COLS)


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    try:
        df = build()
    except SourceDown as e:
        print(f"  [fpl] 원천 막힘 — {e}")
        return 75
    if df.empty:
        print("  [fpl] 이번 시즌 끝난 경기 없음")
        return 0
    df = df.sort_values(["date", "squad", "player"])
    df.to_csv(data_path("fpl_match_bps", "EPL"), index=False, encoding="utf-8", lineterminator="\n")
    print(f"  [fpl] 경기별 BPS {len(df)}줄 · {df['match_id'].nunique()}경기 · 마지막 {df['date'].max()} · 팀 {df['squad'].nunique()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
