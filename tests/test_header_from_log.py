"""선수 헤더가 SEASON LOG 리그 줄보다 늦으면 그 값으로(FotMob 경기별 합이 끊긴 2026-12 이후)."""
from __future__ import annotations

from api.main import _header_from_log


def _out(mins, g, a, log_mins, log_g, log_a):
    return {"minutes": mins, "goals": g, "assists": a,
            "season_log": {"by_comp": [{"comp": "리그", "minutes": log_mins, "goals": log_g, "assists": log_a}]}}


def test_newer_log_updates_header() -> None:
    o = _out(1122, 0, 5, 1216, 0, 6)
    _header_from_log(o)
    assert (o["minutes"], o["goals"], o["assists"]) == (1216, 0, 6)


def test_same_games_or_missing_assists_keep_header() -> None:
    o = _out(990, 2, 1, 982, 2, 1)            # 같은 경기를 몇 분 다르게 셈 — 그대로
    _header_from_log(o)
    assert o["minutes"] == 990
    o = _out(1000, 3, 4, 1090, 3, 2)          # ESPN 이벤트에 도움이 빠진 리그 — 도움은 큰 값
    _header_from_log(o)
    assert (o["minutes"], o["assists"]) == (1090, 4)
