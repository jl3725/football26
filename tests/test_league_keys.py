"""리그 순서(scripts/league_keys.stalest_first) — TM 이 실행 도중 막혀도 같은 리그만 계속 밀리지 않게."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "scripts")]

import league_keys as lk  # noqa: E402

STEPS = {"contracts", "transfers"}


def _e(t, step, lg, ok=True):
    return {"t": t, "step": step, "league": lg, "ok": ok, "code": 0 if ok else 75}


def test_leagues_cut_off_by_block_go_first_next_run() -> None:
    entries = [_e("2026-11-29T09:00", s, lg) for lg in ("A", "B", "C") for s in STEPS]
    entries += [_e("2026-11-29T18:00", s, "A") for s in STEPS]
    entries += [_e("2026-11-29T18:10", "contracts", "B"), _e("2026-11-29T18:11", "transfers", "B", ok=False)]
    # A 는 다 받음, B 는 계약만 받고 막힘(이적은 오전 값), C 는 못 받음(오전 값) — 같으면 원래 순서
    assert lk.stalest_first(["A", "B", "C"], STEPS, entries) == ["B", "C", "A"]


def test_full_run_keeps_original_order_and_new_league_first() -> None:
    entries = [_e(f"2026-11-29T18:0{i}", s, lg) for i, lg in enumerate(("A", "B", "C")) for s in STEPS]
    assert lk.stalest_first(["A", "B", "C"], STEPS, entries) == ["A", "B", "C"]
    assert lk.stalest_first(["A", "B", "C", "D"], STEPS, entries) == ["D", "A", "B", "C"]   # 기록 없는 새 리그가 맨 앞


def test_other_steps_do_not_count() -> None:
    entries = [_e("2026-11-29T09:00", s, lg) for lg in ("A", "B") for s in STEPS]
    entries += [_e("2026-11-30T09:00", "positions", "A")]
    assert lk.stalest_first(["B", "A"], STEPS, entries) == ["B", "A"]
