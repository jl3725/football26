"""이적시장 창 전환 — 막 열린 창에 지난 여름 거래가 '이번 창'으로 보이지 않게 · 미리 만든 전체 홈의 창 상태를 지금 기준으로."""
from __future__ import annotations

import json

import pandas as pd

import api.main as m

TR = pd.DataFrame([
    {"squad": "A", "season_id": 2026, "window": "summer", "direction": "in", "player": "P1", "fee_eur": 5e7, "fee_text": "€50m",
     "club": "X", "pos": "Centre-Forward", "photo": ""},
])
WIN_OPEN = {"season_id": 2026, "window": "winter", "is_open": True, "state": "winter"}
WIN_CLOSED = {"season_id": 2026, "window": "winter", "is_open": False, "state": "closed"}


def test_open_window_without_deals_is_empty_not_last_summer() -> None:
    f, has = m._window_filter(TR, WIN_OPEN)
    assert f.empty and has is False
    f, has = m._window_filter(TR, WIN_CLOSED)           # 닫혀 있으면 예전처럼 원본(지난 창 기록이 없는 리그)
    assert len(f) == 1 and has is False
    f, has = m._window_filter(TR, {**WIN_OPEN, "window": "summer"})
    assert len(f) == 1 and has is True


def test_hub_snapshot_window_is_refreshed(monkeypatch) -> None:
    body = json.dumps({"window": {"state": "closed", "season_id": 2026}, "leagues": [{"key": "EPL", "name": "Premier League"}],
                       "top_deals": [{"player": "old"}], "summary": {"spend_eur": 9e8, "signings": 99, "injured": 3}}).encode()
    now = {"season_id": 2026, "window": "winter", "is_open": True, "state": "winter", "kr": "겨울"}
    monkeypatch.setattr(m, "_current_window", lambda: now)
    monkeypatch.setattr(m, "_hub_leagues", lambda: ["EPL"])
    monkeypatch.setattr(m, "_hub_deals", lambda lgs, win, lname=None: ([{"player": "new", "fee_eur": 1.0}], 1e7, 1))
    d = json.loads(m._hub_fresh_window(body))
    assert d["window"]["state"] == "winter" and d["top_deals"][0]["player"] == "new"
    assert d["summary"] == {"spend_eur": 1e7, "signings": 1, "injured": 3}   # 창과 무관한 칸은 그대로
    same = json.loads(m._hub_fresh_window(json.dumps({"window": now, "top_deals": [{"player": "keep"}]}).encode()))
    assert same["top_deals"][0]["player"] == "keep" and set(same["windows"]) == set(m._LEAGUES_CFG)   # 거래는 그대로, 리그별 날짜는 늘 지금 값
    old_schema = json.dumps({"window": {"state": "winter", "season_id": 2026}, "top_deals": [{"player": "keep"}]}).encode()
    d = json.loads(m._hub_fresh_window(old_schema))                         # 같은 창 · 옛 형식(날짜 칸 없음) — 창 정보만 지금 값
    assert d["window"] == now and d["top_deals"][0]["player"] == "keep"


def test_calendar_league_winter_is_next_season() -> None:
    mls = pd.DataFrame([{**TR.iloc[0].to_dict(), "window": "winter"}])   # (2026, winter) = 지난 1월(MLS 2026 개막 전)
    f, _ = m._window_filter(mls, WIN_OPEN, "MLS")
    assert f.empty
    f, has = m._window_filter(mls, WIN_OPEN, "EPL")
    assert len(f) == 1 and has is True
