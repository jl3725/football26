from __future__ import annotations

import datetime as dt

import pytest

import transfer_windows
from leagues import parse_season_start
from season_context import current_window, season_label, season_phase


@pytest.mark.parametrize(
    ("date", "state", "season_id"),
    [
        (dt.date(2026, 7, 24), "summer", 2026),
        (dt.date(2027, 1, 15), "winter", 2026),
        (dt.date(2027, 4, 10), "closed", 2026),
    ],
)
def test_current_window(date: dt.date, state: str, season_id: int) -> None:
    result = current_window(date)
    assert result["state"] == state
    assert result["season_id"] == season_id


def test_season_label() -> None:
    assert season_label(2025) == "25/26"


@pytest.mark.parametrize("value", ["x", "1999", "2101"])
def test_invalid_season_start(value: str) -> None:
    with pytest.raises(RuntimeError):
        parse_season_start(value)


@pytest.mark.parametrize(
    ("calendar", "state", "data", "phase"),
    [
        (2026, "closed", 2026, "in_season"),   # 26/27 시즌 중, 데이터 26/27
        (2026, "winter", 2026, "in_season"),   # 겨울 이적시장도 시즌 중
        (2027, "summer", 2026, "offseason"),   # 27/28 여름 이적시장 — 다음 시즌 준비
        (2026, "closed", 2025, "stale"),       # 26/27 개막했는데 데이터는 25/26 (2026-10 상황)
        (2028, "summer", 2026, "stale"),
    ],
)
def test_season_phase(calendar: int, state: str, data: int, phase: str) -> None:
    assert season_phase(calendar, state, data) == phase


@pytest.mark.parametrize(
    ("date", "opens", "closes", "next_kr"),
    [
        (dt.date(2026, 12, 21), "2027-01-01", None, "겨울"),        # 닫힘 — 다음 창 여는 날(화면 'D-11 개장')
        (dt.date(2027, 1, 1), "2027-01-01", "2027-02-03", None),
        (dt.date(2027, 2, 5), "2027-06-14", None, "여름"),
        (dt.date(2027, 9, 1), "2027-06-14", "2027-09-01", None),
    ],
)
def test_window_dates(date: dt.date, opens: str, closes: str | None, next_kr: str | None, tmp_path, monkeypatch) -> None:
    """FIFA 날짜가 없을 때의 기본값 — 실제 날짜는 tests/test_transfer_windows.py."""
    monkeypatch.setattr(transfer_windows, "FILE", tmp_path / "none.csv")
    w = current_window(date)
    assert (w["opens"], w["closes"], w["next_kr"]) == (opens, closes, next_kr)


def test_qa_date_override(monkeypatch) -> None:
    monkeypatch.setenv("FB_WINDOW_TODAY", "2027-01-15")
    assert current_window()["state"] == "winter"
    monkeypatch.setenv("FB_WINDOW_TODAY", "not-a-date")
    assert current_window()["state"] in ("summer", "winter", "closed")   # 잘못된 값이면 오늘
