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


def _past(sigs, out):
    return M._injury_past(sigs, out, ps.norm_name)


def test_only_the_latest_injury_event_is_current() -> None:
    """사카: 11/10 부상 → 12/18 복귀 → 12/26 재부상(결장 중). 지금 상태는 12/26 하나뿐."""
    s = [_s("injury_new", "Bukayo Saka", "2026-11-10"), _s("injury_return", "Bukayo Saka", "2026-12-18"), _s("injury_new", "Bukayo Saka", "2026-12-26")]
    assert _past(s, {ps.norm_name("Bukayo Saka")}) == {0, 1}
    assert _past(s, None) == {0, 1}
    assert _past(s, set()) == {0, 1, 2}                                  # 결장 명단에 없으면 마지막 부상도 끝난 일


def test_return_is_current_unless_the_player_is_out_again() -> None:
    assert _past([NEW, BACK], set()) == {0}
    assert _past([NEW, BACK], {ps.norm_name("Martín Zubimendi")}) == {0, 1}   # 복귀 뒤 다시 결장 — '복귀'를 새 소식으로 올리지 않는다


def test_same_day_follows_the_absence_list_and_players_do_not_mix() -> None:
    same = [_s("injury_return", "A B", "2026-12-20"), _s("injury_new", "A B", "2026-12-20"), _s("manager", "", "2026-12-20"), _s("injury_new", "C D", "2026-12-01")]
    out = {ps.norm_name("A B"), ps.norm_name("C D")}
    assert _past(same, out) == {0}
    assert _past(same, {ps.norm_name("C D")}) == {1}


def test_missed_games_while_injured_are_not_a_lineup_drop() -> None:
    """2026-12-28 바르셀로나 페드리: 12/18 복귀인데 12/15·12/20 결장이 '최근 2경기 선발 제외 · 부상 아님'으로 나왔다."""
    norm = str.lower
    sig = [{"type": "injury_return", "player": "Pedri", "date": "2026-12-18"}, {"type": "injury_return", "player": "Pedri", "date": "2026-10-02"},
           {"type": "injury_new", "player": "Yamal", "date": "2026-12-19"}]
    assert M._back_from(sig, norm) == {"pedri": "2026-12-18"}
    assert M._back_from([], norm) == {}
