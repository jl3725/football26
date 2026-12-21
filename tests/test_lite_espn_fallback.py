"""라이트 리그 ESPN 대체(src/lite_league.build_espn) — FotMob API 가 막혔을 때 순위·일정을 ESPN 으로."""
from __future__ import annotations

from types import SimpleNamespace

import pandas as pd

import espn_common
import lite_league as L

TEAMS = ["A", "B", "C", "D"]


def _row(sq, opp, date, eid, code="xx.1", comp="리그", gf=1, ga=0, done=True):
    return {"squad": sq, "comp": comp, "comp_code": code, "date": date, "kickoff": date + "T15:00Z", "home_away": "H",
            "opponent": opp, "gf": gf if done else None, "ga": ga if done else None, "score": f"{gf}-{ga}" if done else "",
            "result": ("W" if gf > ga else "L" if gf < ga else "D") if done else "", "status": "completed" if done else "scheduled",
            "event_id": eid, "opponent_logo": ""}


def _env(monkeypatch, tmp_path, old_sched=None, old_st=None):
    monkeypatch.setitem(L.LEAGUES, "Fake", SimpleNamespace(espn="xx.1", teams=4, games_per_team=2))
    monkeypatch.setattr(L, "team_map", lambda lg: {"espn": {str(i): t for i, t in enumerate(TEAMS)}})
    monkeypatch.setattr(espn_common, "season_bounds", lambda y, lg=None: ("2026-07-01", "2027-06-30"))
    monkeypatch.setattr(L.time, "sleep", lambda s: None)
    paths = {k: tmp_path / f"{k}.csv" for k in ("schedule_full", "standings")}
    monkeypatch.setattr(L, "data_path", lambda kind, lg=None, **kw: paths[kind])
    if old_sched is not None:
        pd.DataFrame(old_sched, columns=L.SCHED_COLS).to_csv(paths["schedule_full"], index=False)
    if old_st is not None:
        old_st.to_csv(paths["standings"], index=False)
    return paths


def _espn(code, label, start, league, ours, bounds=None, name_of=None):
    if code == "xx.1":   # A·B 는 리그 3경기(세 번째 = 플레이오프), C·D 는 2경기
        return [_row("A", "B", "2026-08-01", "e1", gf=2, ga=0), _row("B", "A", "2026-08-01", "e1", gf=0, ga=2),
                _row("A", "C", "2026-09-01", "e2", gf=1, ga=1), _row("C", "A", "2026-09-01", "e2", gf=1, ga=1),
                _row("B", "D", "2026-09-02", "e3", gf=3, ga=0), _row("D", "B", "2026-09-02", "e3", gf=0, ga=3),
                _row("C", "D", "2026-10-01", "e4", gf=0, ga=1), _row("D", "C", "2026-10-01", "e4", gf=1, ga=0),
                _row("A", "B", "2027-05-20", "e5", done=False), _row("B", "A", "2027-05-20", "e5", done=False)]
    if code == "uefa.x":
        return [_row("A", "Foreign FC", "2026-10-20", "u1", code="uefa.x", comp="유럽")]
    return None


def test_espn_rebuilds_schedule_standings_and_keeps_fotmob_only_comps(monkeypatch, tmp_path) -> None:
    old = [_row("A", "B", "2026-08-01", "9001"),                                   # FotMob id 리그 경기 → ESPN 으로 대체
           _row("A", "Some Club", "2026-08-20", "9002", code="fm.166", comp="Super Cup"),   # FotMob 전용 대회 → 유지
           _row("A", "Foreign FC", "2026-10-20", "9003", code="uefa.x", comp="유럽")]
    paths = _env(monkeypatch, tmp_path, old_sched=old)
    out = L.build_espn("Fake", collect=_espn)
    assert out and out["source"] == "espn"
    s = pd.read_csv(paths["schedule_full"], dtype={"event_id": str})
    assert set(s["event_id"]) == {"e1", "e2", "e3", "e4", "e5", "u1", "9002"}
    assert set(s.loc[s["event_id"] == "e5", "comp_code"]) == {"xx.1.playoffs"}          # 정규 2경기 뒤 = 플레이오프
    st = pd.read_csv(paths["standings"]).set_index("squad")
    assert st.loc["A", "points"] == 4 and st.loc["B", "points"] == 3 and st.loc["D", "points"] == 3
    assert list(st.columns) == [c for c in L.STAND_COLS if c != "squad"]


def test_group_standings_are_left_alone(monkeypatch, tmp_path) -> None:
    grp = pd.DataFrame([{"rank": 1, "squad": "A", "played": 1, "won": 1, "drawn": 0, "lost": 0, "gf": 1, "ga": 0, "gd": 1,
                         "points": 3, "group": "Eastern"}])
    paths = _env(monkeypatch, tmp_path, old_st=grp)
    assert L.build_espn("Fake", collect=_espn)["standings"] == 0
    assert "group" in pd.read_csv(paths["standings"]).columns


def test_no_espn_league_or_failed_fetch_keeps_files(monkeypatch, tmp_path) -> None:
    paths = _env(monkeypatch, tmp_path, old_sched=[_row("A", "B", "2026-08-01", "9001")])
    before = paths["schedule_full"].read_text(encoding="utf-8")
    assert L.build_espn("Fake", collect=lambda *a, **k: None) is None
    assert paths["schedule_full"].read_text(encoding="utf-8") == before
