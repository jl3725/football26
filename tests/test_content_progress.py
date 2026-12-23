"""수집 내용 신선도·팀 이름 맞추기 — 2026-11-03 '성공인데 이상한 수집' 전체 점검에서 나온 것들."""
from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]

import content_progress as cp  # noqa: E402
import team_names as tn  # noqa: E402
from squads import canonical_squad  # noqa: E402


def _read(tables):
    return lambda t, lg: tables.get(t)


def test_progress_flags_stale_table_and_missing_team() -> None:
    sch = pd.DataFrame([{"comp_code": "eng.1", "status": "completed", "squad": s} for s in ("A", "B", "C") for _ in range(9)])
    stale = pd.DataFrame([{"squad": s, "minutes": 990 * 6} for s in ("A", "B", "C")])          # 팀당 6경기분(FBref 캐시)
    mapped = pd.DataFrame([{"squad": "A", "minutes": 990 * 9}, {"squad": "B", "minutes": 990 * 9},
                           {"squad": "C", "minutes": 990 * 2}])                                  # C 선수 대부분이 다른 팀으로
    got = cp.check_league("EPL", _read({"schedule_full": sch, "players": stale, "understat_players": mapped}))
    kinds = {(x["table"], x["kind"]) for x in got}
    assert ("players", "stale") in kinds and ("understat_players", "team") in kinds



def test_progress_flags_stalled_match_xg_and_rows() -> None:
    """경기별 xG 가 멈춤(줄은 있는데 xG 빈칸) · 경기 기록 줄 자체가 멈춤 — 2026-12-21 FotMob·Understat 가 함께 멈춘 3주를
    'xG 0 팀' 점검은 정상으로 넘겼다. 컵 줄은 리그 경기 수에 안 센다."""
    sch = pd.DataFrame([{"comp_code": "eng.1", "status": "completed", "squad": s} for s in ("A", "B", "C") for _ in range(9)])
    ms = pd.DataFrame([{"comp_code": "eng.1", "squad": s, "event_id": f"{s}{i}", "xg": 1.0 if i < 5 else None}
                       for s in ("A", "B", "C") for i in range(9)]
                      + [{"comp_code": "eng.fa", "squad": "A", "event_id": "cup", "xg": 1.0}])
    got = {(x["table"], x["label"], x["kind"]) for x in cp.check_league("EPL", _read({"schedule_full": sch, "match_stats": ms}))}
    assert got == {("match_stats", "경기별 xG", "stale")}                       # 줄은 다 있음 — xG 만 4경기 늦음
    rows_stalled = ms[ms["event_id"].str[1:].isin(["0", "1", "2", "3", "4", "5"])]
    got = {x["label"] for x in cp.check_league("EPL", _read({"schedule_full": sch, "match_stats": rows_stalled}))}
    assert got == {"경기 기록(분석 탭)", "경기별 xG"}


def test_progress_skips_tables_filled_by_fallback() -> None:
    """원천 중단 + 대체 원천(Understat 점검 중 → FotMob xG)인 표는 늦어도 알리지 않는다(2026-11-23)."""
    sch = pd.DataFrame([{"comp_code": "eng.1", "status": "completed", "squad": s} for s in ("A", "B", "C") for _ in range(9)])
    stale = pd.DataFrame([{"squad": s, "minutes": 990 * 6} for s in ("A", "B", "C")])
    got = cp.check_league("EPL", _read({"schedule_full": sch, "understat_players": stale}), skip={"understat_players"})
    assert got == []

def test_team_names_subset_tie_and_acronym() -> None:
    assert tn.best("Grasshopper Club Zürich", ["FC Zürich", "Grasshopper", "Basel"]) == "Grasshopper"
    assert tn.best("FC Zürich", ["FC Zürich", "Grasshopper"]) == "FC Zürich"
    assert tn.best("RZ Pellets WAC", ["Wolfsberger AC", "Austria Wien", "LASK"]) == "Wolfsberger AC"


def test_canonical_squad_takes_current_team_from_list() -> None:
    assert canonical_squad("Paris Saint Germain,Rennes", "Ligue1") == canonical_squad("Rennes", "Ligue1")


def test_goal_share_flags_frozen_goals() -> None:
    """출전 분은 최신인데 골만 멈춘 표 — 경기 수 점검으로는 안 보였다(2026-12-23)."""
    scored = pd.Series({"Arsenal": 40, "Chelsea": 30})
    ok = cp.goal_share(pd.DataFrame({"squad": ["Arsenal", "Arsenal", "Chelsea"], "goals": [20, 18, 29]}), scored)
    assert ok["share"] > cp.GOAL_SHARE and ok["short"] == []
    bad = cp.goal_share(pd.DataFrame({"squad": ["Arsenal", "Arsenal", "Chelsea"], "goals": [10, 11, 28]}), scored)
    assert bad["share"] < cp.GOAL_SHARE and bad["short"] == ["Arsenal"]
    assert cp.goal_share(pd.DataFrame({"squad": ["Arsenal"], "goals": [1]}), pd.Series({"Arsenal": 2})) is None    # 시즌 초

