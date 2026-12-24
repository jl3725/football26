"""인박스 — 이미 돌아온 부상을 '핵심 선수 부상'으로 맨 위에 올리지 않는다(2026-12-24 아스날 라야·주비멘디·사카)."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]

import api.main as M  # noqa: E402
import positions as ps  # noqa: E402


def _s(typ, player, date):
    return {"type": typ, "player": player, "date": date}


NEW, BACK = _s("injury_new", "Martín Zubimendi", "2026-11-20"), _s("injury_return", "Martin Zubimendi", "2026-12-12")


def test_returned_injury_is_over() -> None:
    assert M._injury_over(NEW, [NEW, BACK], set(), ps.norm_name)
    assert M._injury_over(NEW, [NEW, BACK], None, ps.norm_name)          # 결장 표가 없어도 복귀 신호로 안다


def test_not_on_absence_list_is_over() -> None:
    assert M._injury_over(NEW, [NEW], {"someone else"}, ps.norm_name)     # 복귀 신호는 없지만 지금 결장이 아니다


def test_still_out_is_kept() -> None:
    out = {ps.norm_name("Martín Zubimendi")}
    assert not M._injury_over(NEW, [NEW], out, ps.norm_name)
    assert not M._injury_over(NEW, [NEW, BACK], out, ps.norm_name)       # 돌아왔다가 다시 다침


def test_unknown_table_does_not_judge() -> None:
    assert not M._injury_over(NEW, [NEW], None, ps.norm_name)
    old = _s("injury_return", "Martín Zubimendi", "2026-10-01")          # 그 부상보다 앞선 복귀
    assert not M._injury_over(NEW, [NEW, old], None, ps.norm_name)
