"""Sofascore 팀 경기 기록(이 PC 수집 — src/fetch_sofa_match_ratings.py) → match_stats 빈칸 채우기(클라우드 match_refresh).

2026-12-22: Understat(11/1 이 마지막 값)를 대신하던 FotMob 도 11/29 에 막혀 14개 리그 경기별 xG 가 3주 비었다
(분석 탭 경기별 흐름 xG 빈칸, 팀 Overview·Analytics xG 가 서로 다른 대체 계산으로 갈림, 라이트 리그는 경기 기록 줄 자체가 멈춤).
 - 모든 리그: match_stats 줄 중 xG 가 빈 줄 → Sofascore 팀 xG(같은 팀·같은 홈/원정·날짜 ±1). xg_src=sofascore.
   Understat·FotMob 값이 있는 줄은 그대로(원천이 돌아오면 새 경기부터 자동으로 그쪽).
 - 라이트 리그(ESPN 경기 기록을 받지 않는 리그): 일정(schedule_full)에서 끝났는데 match_stats 에 없는 (경기, 팀) →
   Sofascore 세부 기록(detail=1) 줄로 만든다. 경기 번호·대회 코드·상대 표기·점수는 일정 것(다른 화면과 같은 열쇠).
   만든 줄은 xg_src=sofascore 로 표시하고, 같은 경기가 다른 원천(FotMob 이 다시 열리면 FotMob 번호)으로 들어오면 지운다.

    python src/sofa_team_stats.py [--league X ...]
"""
from __future__ import annotations

import argparse
import datetime as dt
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from fetch_sofa_match_ratings import STAT_KEYS  # noqa: E402
from leagues import LEAGUES, data_path  # noqa: E402

DETAIL_COLS = [c for k in [*STAT_KEYS, "pass_pct"] for c in (k, f"opp_{k}")]


def _ha(v) -> str:
    return "H" if str(v) in ("home", "H") else "A"


def _num(v):
    x = pd.to_numeric(v, errors="coerce")
    return None if x is None or x != x else float(x)


def _index(st: pd.DataFrame) -> dict[tuple[str, str, str], dict]:
    """(우리 팀, H|A, 날짜) → Sofascore 줄. 같은 열쇠가 둘이면 세부 기록이 있는 쪽."""
    idx: dict[tuple[str, str, str], dict] = {}
    for r in st.to_dict("records"):
        k = (str(r.get("squad")), _ha(r.get("home_away")), str(r.get("date"))[:10])
        if k not in idx or (_num(r.get("detail")) or 0) > (_num(idx[k].get("detail")) or 0):
            idx[k] = r
    return idx


def _find(idx: dict, squad: str, ha: str, day: str) -> dict | None:
    try:
        base = dt.date.fromisoformat(str(day)[:10])
    except ValueError:
        return None
    for k in (0, -1, 1):       # 날짜 기준(UTC↔현지) 하루 차이
        r = idx.get((squad, ha, (base + dt.timedelta(days=k)).isoformat()))
        if r is not None:
            return r
    return None


def _drop_replaced(ms: pd.DataFrame) -> pd.DataFrame:
    """우리가 만든 줄(xg_src=sofascore)과 같은 팀·하루 차이 안에 다른 원천 줄이 생겼으면 우리 줄을 뺀다 — 경기 번호가 달라
    (일정 ESPN 번호 ↔ FotMob 번호) 번호로는 같은 경기인지 모르고, 두 줄이 남으면 경기당 평균·예측에 두 번 들어간다."""
    if ms.empty:
        return ms
    mine = ms["xg_src"].astype(str) == "sofascore"
    other: dict[str, set] = {}
    for q, d in zip(ms.loc[~mine, "squad"].astype(str), ms.loc[~mine, "date"].astype(str)):
        other.setdefault(q, set()).add(d[:10])
    drop = [i for i in ms.index[mine]
            if any((dt.date.fromisoformat(str(ms.at[i, "date"])[:10]) + dt.timedelta(days=k)).isoformat()
                   in other.get(str(ms.at[i, "squad"]), set()) for k in (-1, 0, 1))]
    return ms.drop(index=drop).reset_index(drop=True) if drop else ms


def attach(ms: pd.DataFrame, st: pd.DataFrame | None, sched: pd.DataFrame | None = None,
           lite: bool = False) -> tuple[pd.DataFrame, int, int]:
    """(새 match_stats, xG 채운 줄 수, 새로 만든 줄 수)."""
    if st is None or st.empty:
        return ms, 0, 0
    idx = _index(st)
    ms = ms.copy()
    for c in ("xg", "xga", "xg_src"):
        if c not in ms.columns:
            ms[c] = None
    ms["xg_src"] = ms["xg_src"].astype(object)
    if lite:
        ms = _drop_replaced(ms)
    filled = 0
    if not ms.empty:
        empty = pd.to_numeric(ms["xg"], errors="coerce").isna()
        for i in ms.index[empty]:
            r = ms.loc[i]
            s = _find(idx, str(r["squad"]), _ha(r["home_away"]), str(r["date"]))
            x = _num(s.get("xg")) if s else None
            if x is None:
                continue
            xa = _num(s.get("xga"))
            ms.at[i, "xg"] = round(x, 3)
            ms.at[i, "xga"] = round(xa, 3) if xa is not None else None
            ms.at[i, "xg_src"] = "sofascore"
            filled += 1
    made: list[dict] = []
    if lite and sched is not None and not sched.empty:
        done = sched[(sched["status"].astype(str) == "completed") & sched["event_id"].notna()]
        have_ev = set(zip(ms["event_id"].astype(str), ms["squad"].astype(str))) if not ms.empty else set()
        have_day: dict[str, set] = {}
        for q, d in (zip(ms["squad"].astype(str), ms["date"].astype(str)) if not ms.empty else []):
            have_day.setdefault(q, set()).add(d[:10])
        for r in done.to_dict("records"):
            eid = str(r["event_id"]).removesuffix(".0")
            sq, day = str(r["squad"]), str(r["date"])[:10]
            if (eid, sq) in have_ev:
                continue
            base = dt.date.fromisoformat(day)
            if any((base + dt.timedelta(days=k)).isoformat() in have_day.get(sq, set()) for k in (-1, 0, 1)):
                continue                                   # 같은 경기가 다른 번호(FotMob)로 이미 있음
            s = _find(idx, sq, _ha(r.get("home_away")), day)
            if s is None or not (_num(s.get("detail")) or 0):
                continue
            gf, ga = (int(_num(r.get(c)) if _num(r.get(c)) is not None else _num(s.get(c)) or 0) for c in ("gf", "ga"))
            row = {"event_id": eid, "date": day, "kickoff": r.get("kickoff"), "comp_code": r.get("comp_code"),
                   "squad": sq, "opponent": r.get("opponent"), "home_away": _ha(r.get("home_away")),
                   "gf": gf, "ga": ga, "result": "W" if gf > ga else "L" if gf < ga else "D",
                   **{c: _num(s.get(c)) for c in DETAIL_COLS},
                   "xg": _num(s.get("xg")), "xga": _num(s.get("xga")),
                   "goal_min_for": "" if pd.isna(s.get("goal_min_for")) else str(s.get("goal_min_for")),
                   "goal_min_against": "" if pd.isna(s.get("goal_min_against")) else str(s.get("goal_min_against")),
                   "red_for": int(_num(s.get("red_for")) or 0), "red_against": int(_num(s.get("red_against")) or 0)}
            row["xg_src"] = "sofascore"                    # xG 를 안 다루는 컵도 표시 — 나중에 다른 원천 줄이 오면 이 줄을 지운다
            made.append(row)
            have_ev.add((eid, sq))
            have_day.setdefault(sq, set()).add(day)
    if made:
        ms = pd.concat([ms, pd.DataFrame(made)], ignore_index=True) if not ms.empty else pd.DataFrame(made)
    return ms, filled, len(made)


def main(argv=None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("--league", action="append")
    a = ap.parse_args(argv)
    for lg in a.league or list(LEAGUES):
        sp = data_path("sofa_team_stats", lg)
        if not sp.exists():
            continue
        st = pd.read_csv(sp, dtype={"match_id": str})
        mp = data_path("match_stats", lg)
        ms = pd.read_csv(mp, dtype={"event_id": str}) if mp.exists() else pd.DataFrame()
        lite = bool(LEAGUES[lg].lite)
        sched = None
        if lite and data_path("schedule_full", lg).exists():
            sched = pd.read_csv(data_path("schedule_full", lg), dtype={"event_id": str})
        out, filled, made = attach(ms, st, sched, lite)
        if filled or made:
            out.sort_values(["squad", "date"]).to_csv(mp, index=False)
        last = st.loc[pd.to_numeric(st["xg"], errors="coerce").notna(), "date"].astype(str).max() if "xg" in st else ""
        print(f"  [{lg}] Sofascore 팀 기록 {len(st)}줄(xG 마지막 {str(last)[:10]}) → match_stats xG 채움 {filled} · 새 줄 {made}",
              flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
