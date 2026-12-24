"""OVR 구성 — 화면의 단계별 합계가 실제 OVR 과 맞는다(2026-12-24 팀 성적이 구성에만 빠져 쿠냐 86.1 ↔ 84)."""
from __future__ import annotations

import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]

import ratings_v3 as rv3  # noqa: E402

BASE = {"market_value_eur": 65e6, "ss_rating": 6.94, "minutes": 1350, "age": 27, "tm_position": "Left Winger", "position": "FW",
        "prev_minutes": 2494, "prev_ss_rating": 7.12, "_team_games": 16}


@pytest.mark.parametrize("resid", [None, -1.2, 0.9])
def test_parts_add_up_to_ovr(resid) -> None:
    row = {**BASE, "_team_resid": resid}
    out = rv3.ovr_parts_of_row(row)
    assert out["ovr"] == rv3.ovr_of_row(row)
    assert abs(sum(p["value"] for p in out["parts"]) - rv3.ovr_of_row(row, exact=True)) <= 0.6     # 단계마다 0.1 반올림


def test_team_form_is_shown() -> None:
    keys = lambda r: [p["key"] for p in rv3.ovr_parts_of_row({**BASE, "_team_resid": r})["parts"]]  # noqa: E731
    assert "team" in keys(-1.2) and "team" not in keys(None)
