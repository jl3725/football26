"""경기 종료 감시 판단 — 끝난 경기 GRACE 대기, 물결 중엔 MIN_GAP 묶기, 마지막 물결은 바로, 남은 경기 판단."""
from __future__ import annotations

import datetime as dt
import sys
from pathlib import Path

import pandas as pd

sys.path[:0] = [str(Path(__file__).resolve().parent.parent / "scripts"), str(Path(__file__).resolve().parent.parent / "src")]

import match_watch as mw  # noqa: E402

T0 = dt.datetime(2026, 10, 24, 14, 0, tzinfo=dt.timezone.utc)   # 토요일 14:00Z


def fx(rows: list[tuple[str, str, bool]]) -> pd.DataFrame:
    return pd.DataFrame([{"event_id": i, "comp_code": "eng.1", "kickoff": pd.Timestamp(k), "done": done}
                         for i, k, done in rows])


def test_waits_grace_then_refreshes_when_wave_over() -> None:
    w = mw.Watch(T0)
    f = fx([("a", "2026-10-24T11:30Z", False)])
    # 13:25 종료 예상 경기가 14:00 에 처음 'post' — 킥오프+1:55+20분(13:45) 지났으니 바로
    d = w.decide(f, {"a": "post"}, T0)
    assert d["refresh"] == ["a"]
    # 방금 끝난 경기(킥오프 12:30, 종료 예상 14:25)는 처음 본 뒤 20분 기다림
    w2 = mw.Watch(T0)
    f2 = fx([("b", "2026-10-24T12:30Z", False)])
    assert w2.decide(f2, {"b": "post"}, T0)["refresh"] == []
    assert w2.decide(f2, {"b": "post"}, T0 + dt.timedelta(minutes=20))["refresh"] == ["b"]


def test_batches_during_wave_with_min_gap() -> None:
    w = mw.Watch(T0)
    f = fx([("a", "2026-10-24T11:30Z", False), ("b", "2026-10-24T11:45Z", False),
            ("c", "2026-10-24T14:00Z", False), ("d", "2026-10-24T16:30Z", False)])
    d = w.decide(f, {"a": "post", "c": "in"}, T0)
    assert d["refresh"] == ["a"] and d["live"] == ["c"]
    w.handled.update(d["refresh"])
    w.last_refresh = T0
    # 20분 뒤 b 도 끝났지만 c 진행 중 + 지난 갱신 30분 안 → 묶어서 나중에
    t1 = T0 + dt.timedelta(minutes=20)
    d = w.decide(f, {"a": "post", "b": "post", "c": "in"}, t1)
    assert d["refresh"] == [] and d["held"] == ["b"] and w.busy(d)
    # 30분이 지나면 물결 중이어도 갱신 — 데이터가 재배포 없이 가게 된 뒤 90분 → 30분(2026-10-29)
    assert w.decide(f, {"a": "post", "b": "post", "c": "in"}, T0 + dt.timedelta(minutes=35))["refresh"] == ["b"]
    # c 까지 끝나고 d 는 3시간 밖 → 물결 끝, 바로
    t2 = T0 + dt.timedelta(hours=2, minutes=20)
    d = w.decide(f, {"a": "post", "b": "post", "c": "post", "d": "pre"}, t2)
    assert sorted(d["refresh"]) == ["b", "c"] and d["soon"] == ["d"] and d["next_kick"] == pd.Timestamp("2026-10-24T16:30Z")


def test_already_done_in_data_and_postponed_ignored() -> None:
    w = mw.Watch(T0)
    f = fx([("a", "2026-10-24T10:00Z", True), ("p", "2026-10-24T10:00Z", False)])
    d = w.decide(f, {"a": "post", "p": "postponed"}, T0)
    assert d["refresh"] == [] and not w.busy(d) and d["next_kick"] is None


def test_one_league_with_foreign_ids_does_not_stop_the_watch(tmp_path, monkeypatch) -> None:
    """365Scores 번호('s365:…')가 섞인 리그가 있어도 나머지 리그는 계속 감시한다."""
    head = "comp_code,kickoff,status,event_id\n"
    (tmp_path / "A.csv").write_text(head + "eng.1,2026-10-24T14:00Z,scheduled,401.0\neng.1,2026-10-24T14:00Z,scheduled,\n", encoding="utf-8")
    (tmp_path / "B.csv").write_text(head + "sui.1,2026-10-24T14:00Z,scheduled,s365:4738752\nuefa.champions,2026-10-24T19:00Z,scheduled,402\n", encoding="utf-8")
    monkeypatch.setattr(mw, "LEAGUES", ["A", "B"])
    monkeypatch.setattr(mw, "data_path", lambda stem, lg: tmp_path / f"{lg}.csv")
    assert sorted(mw.load_fixtures(T0)["event_id"]) == ["401", "402"]
