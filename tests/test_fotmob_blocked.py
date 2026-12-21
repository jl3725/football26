"""FotMob API 막힘(2026-12 401 → 403 봇 확인) — 이어지면 요청을 멈추고 원천 중단(75)으로 끝낸다. 봇 확인은 풀지 않는다."""
from __future__ import annotations

import fetch_fotmob_ratings as fm


class _R:
    def __init__(self, code: int, body: bytes = b'{"code":"TURNSTILE_SILENT"}') -> None:
        self.status_code, self.content = code, body


def _setup(monkeypatch, tmp_path, reply):
    calls = []
    monkeypatch.setattr(fm, "STOP_FILE", tmp_path / "fotmob_blocked")
    monkeypatch.setattr(fm, "_block_streak", 0)
    monkeypatch.setattr(fm.time, "sleep", lambda s: None)

    def get(url, headers=None, timeout=None):
        calls.append(url)
        return reply(url)
    monkeypatch.setattr(fm.requests, "get", get)
    return calls


def test_block_streak_stops_api_but_not_static_stats(monkeypatch, tmp_path) -> None:
    calls = _setup(monkeypatch, tmp_path, lambda u: _R(200, b'{"ok": 1}') if "data.fotmob.com" in u else _R(403))
    for i in range(3):
        assert fm._get(f"https://www.fotmob.com/api/data/teams?id={i}") is None
    assert len(calls) == 3                       # 401/403 은 재시도하지 않는다
    assert fm.blocked() and fm.exit_code(0) == 75
    assert fm._get("https://www.fotmob.com/api/data/teams?id=9") is None and len(calls) == 3   # 멈춘 뒤엔 요청 없음
    assert fm._get("https://data.fotmob.com/stats/47/season/1/rating.json") == {"ok": 1}      # 정적 통계 파일은 그대로


def test_single_reject_does_not_stop(monkeypatch, tmp_path) -> None:
    seq = iter([_R(401), _R(200, b'{"a": 1}'), _R(401), _R(401)])
    _setup(monkeypatch, tmp_path, lambda u: next(seq))
    fm._get("https://www.fotmob.com/api/data/a")
    assert fm._get("https://www.fotmob.com/api/data/b") == {"a": 1}
    fm._get("https://www.fotmob.com/api/data/c")
    fm._get("https://www.fotmob.com/api/data/d")
    assert not fm.blocked() and fm.exit_code(1) == 1   # 200 이 사이에 있으면 이어진 막힘이 아니다
