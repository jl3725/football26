"""ARENA 체력 — 선발로 나선 경기를 얼마나 끝까지 뛰나. 출전 기록만 쓰고, 적게 뛴 선수는 자리 평균 쪽으로."""
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
import arena_pool as ap  # noqa: E402
import arena_stamina as st  # noqa: E402
from positions import norm_name  # noqa: E402

S, P = "2026_2027", "2025_2026"


def _starts(n, full, team="A", season=S, hurt=0):
    return [(season, team, f"2026-09-{i % 28 + 1:02d}", 90.0 if i < full else 65.0, i >= n - hurt) for i in range(n)]


def _people(extra=None):
    """미드필더 스무 명 — 선발 20경기, 끝까지 뛴 경기 0~19."""
    p = {f"m{i}": ("CM", _starts(20, i, team=f"T{i % 5}")) for i in range(20)}
    return {**p, **(extra or {})}


def test_new_field_is_last_and_old_order_kept():
    assert ap.FIELDS[:16] == ("id", "name", "club", "lg", "ovr", "pos", "at", "age", "nat", "photo", "g", "a", "h", "ab", "dna", "st")      # 새 칸은 늘 이 뒤에


def test_more_full_games_more_stamina_and_centred():
    out = st.score(_people(), lambda rows: 0.5)
    v = [out[f"m{i}"][0] for i in range(20)]
    assert v == sorted(v) and v[0] < 40 and v[-1] > 60
    assert abs(sum(v) / 20 - 50) < 1.5                                       # 평균은 50 — 보통 체력인 선수는 경기에서 지금과 똑같다
    assert out["m7"][1:] == [20, 7]


def test_few_starts_are_pulled_to_average():
    out = st.score(_people({"few": ("CM", _starts(3, 3, team="Z")), "many": ("CM", _starts(60, 60, team="Y"))}), lambda rows: 0.5)
    assert 50 < out["few"][0] < 60 < out["many"][0]
    assert out["few"][1] < st.MIN_STARTS


def test_injury_exit_is_not_tiredness():
    a = st.score(_people({"x": ("CM", _starts(20, 15, team="Z"))}), lambda rows: 0.5)["x"]
    b = st.score(_people({"x": ("CM", _starts(20, 15, team="Z", hurt=5))}), lambda rows: 0.5)["x"]
    assert b[1:] == [15, 15] and b[0] > a[0]


def test_manager_who_changes_everyone_is_not_the_players_fault():
    """같은 완주율이라도 동료가 전부 일찍 나가는 팀이면 덜 깎는다."""
    mates = {f"k{i}": ("CM", _starts(20, 2, team="Z")) for i in range(6)}
    alone = st.score(_people({"x": ("CM", _starts(20, 6, team="Q"))}), lambda rows: 0.5)["x"][0]
    with_ = st.score(_people({**mates, "x": ("CM", _starts(20, 6, team="Z"))}), lambda rows: 0.5)["x"][0]
    assert with_ > alone


def test_keeper_and_unknown_have_no_value():
    out = st.score(_people({"g": ("GK", _starts(30, 30)), "none": ("CM", []), "hurt": ("CM", _starts(1, 0, hurt=1))}), lambda rows: 0.5)
    assert "g" not in out and "none" not in out and "hurt" not in out


def _tables():
    lu = lambda squad, name, ev, day, start=True: {"squad": squad, "date": day, "home_away": "home", "starter": start, "player": name, "event_id": ev}  # noqa: E731
    return {("players_full", "EPL", S): pd.DataFrame([{"norm_key": "kim min", "tm_id": 7.0}, {"norm_key": "lee", "tm_id": None}]),
            ("players_full", "LaLiga", P): pd.DataFrame([{"norm_key": "kim min", "tm_id": 7.0}]),
            ("espn_lineups", "EPL", S): pd.DataFrame([lu("A", "Kim Min", 1, "2026-09-01"), lu("A", "Lee", 1, "2026-09-01"), lu("A", "Kim Min", 2, "2026-09-08", False), lu("A", "Kim Min", 9, "2026-09-15")]),
            ("espn_subs", "EPL", S): pd.DataFrame([{"event_id": 1, "home_away": "home", "minute_sec": 3600.0, "player_in": "x", "player_out": "Kim Min", "player_out_src": "Kim Min because of an injury"},
                                                   {"event_id": 2, "home_away": "home", "minute_sec": 3600.0, "player_in": "Kim Min", "player_out": "y", "player_out_src": "y"}]),
            ("espn_lineups", "LaLiga", P): pd.DataFrame([lu("B", "Kim Min", 5, "2026-03-01")]),
            ("espn_subs", "LaLiga", P): pd.DataFrame([{"event_id": 5, "home_away": "home", "minute_sec": 4200.0, "player_in": "x", "player_out": "Kim Min"}])}


def test_starts_follow_a_transfer_and_skip_unknown_games():
    t = _tables()
    s = st.Starts(lambda n, league, season: t.get((n, league, season)), ["EPL", "LaLiga"], (S, P), norm_name)
    rows = s.of("EPL", "kim min", 7.0)
    assert [(r[1], r[3], r[4]) for r in rows] == [("A", 60.0, True), ("B", 70.0, False)]      # 벤치에서 들어온 경기와 교체 기록이 없는 경기(9)는 안 센다
    assert s.of("EPL", "lee") == [(S, "A", "2026-09-01", 90.0, False)]                       # 번호가 없는 선수는 이름으로
    assert abs(s.load(rows) - (60 + 70) / (90 * 3)) < 1e-9
    assert s.of("EPL", "nobody") == []
