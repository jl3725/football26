from __future__ import annotations

import api.main as M
import live_sync


def test_league_units_uses_build_snapshot_only_for_same_build(monkeypatch) -> None:
    snap = {"season": M.SEASON_START, "db_sha": "a1",
            "leagues": {"EPL": {"Arsenal": {"overall": 99, "attack": 99, "midfield": 99, "defense": 99}}}}
    monkeypatch.setattr(M, "_units_snapshot", lambda: snap)
    monkeypatch.setattr(M, "_compute_league_units", lambda lg: {"computed": lg})
    monkeypatch.setattr(live_sync, "db_sha", lambda: "a1")
    assert M._league_units.__wrapped__("EPL") == snap["leagues"]["EPL"]       # 같은 DB → 빌드 스냅샷
    assert M._league_units.__wrapped__("LaLiga") == {"computed": "LaLiga"}    # 스냅샷에 없는 리그 → 즉석 계산
    monkeypatch.setattr(live_sync, "db_sha", lambda: "b2")
    assert M._league_units.__wrapped__("EPL") == {"computed": "EPL"}          # DB 가 바뀌면 무시(크기가 같아도 — tests/test_cache_version.py)
