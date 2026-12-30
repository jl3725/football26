"""ARENA 선수 성향 — 자주 하는 일만 재고, 기록이 없으면 지어내지 않는다."""
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
import arena_dna as dn  # noqa: E402


def _row(i, **k):
    base = {"sofascore_id": i, "norm_key": f"p{i}", "minutesPlayed": 1500, "touches": 1000, "totalPasses": 600, "totalShots": 30, "expectedGoals": 3.0, "penaltiesTaken": 0,
            "totalContest": 40, "totalCross": 30, "totalLongBalls": 60, "keyPasses": 20, "bigChancesCreated": 3, "possessionWonAttThird": 10, "tackles": 20, "fouls": 15,
            "aerialDuelsWon": 20, "aerialLost": 20, "offsides_n": 5}
    return {**base, **k}


def _grid(col, row, n=300):
    v = ["0"] * (dn.COLS * dn.ROWS)
    v[row * dn.COLS + col] = "100"
    return (" ".join(v), n)


def test_heat_center_and_box():
    h = dn.heat([_grid(11, 4)])
    assert h["high"] > 95 and h["box"] == 1.0 and h["wide"] < 6
    w = dn.heat([_grid(8, 0)])
    assert w["wide"] > 28 and w["box"] == 0.0
    assert dn.heat([("1 2 3", 500)]) is None and dn.heat([_grid(5, 5, 10)]) is None      # 모양이 다르거나 점이 적으면 재지 않는다


def test_few_minutes_is_not_measured():
    assert dn.raw([_row(1, minutesPlayed=200)], []) == {}
    assert dn.raw_keeper([{"minutesPlayed": 90, "highClaims": 3}]) == {}


def test_style_is_share_not_volume():
    """같은 비율이면 팀이 공을 두 배 가져도 같은 성향."""
    a = dn.raw([_row(1)], [])
    b = dn.raw([_row(1, touches=2000, totalContest=80, totalPasses=1200, totalCross=60)], [])
    assert abs(a["take"][0] - b["take"][0]) < 1e-9 and abs(a["cross"][0] - b["cross"][0]) < 1e-9


def test_score_compares_same_position_and_skips_unknown():
    people = {f"s{i}": ("ST", dn.raw([_row(i, totalContest=20 + 4 * i)], [_grid(9, 4)])) for i in range(20)}
    people["none"] = ("ST", {})
    out = dn.score(people)
    names = [t[0] for t in dn.TRAITS]
    k = names.index("take")
    assert "none" not in out and len(out["s0"]) == len(names)
    assert out["s0"][k] < 0 < out["s19"][k] and all(abs(v) <= dn.CAP for r in out.values() for v in r)


def test_people_follow_a_transfer():
    """리그를 옮긴 선수 — 지난 시즌 다른 리그의 기록이 번호로 이어진다."""
    t = {("players_sofascore_stats", "EPL", "26"): pd.DataFrame([_row(7, norm_key="kim", minutesPlayed=400)]).drop(columns="offsides_n"),
         ("players_sofascore_stats", "LaLiga", "25"): pd.DataFrame([_row(7, norm_key="kim", minutesPlayed=2000)]).drop(columns="offsides_n"),
         ("players_full", "LaLiga", "25"): pd.DataFrame([{"norm_key": "kim", "offsides_per90": .9, "minutes": 2000}])}
    p = dn.People(lambda n, league, season: t.get((n, league, season)), ["EPL", "LaLiga"], ("26", "25"))
    v = p.of("EPL", "kim", "ST")
    assert len(p.rows[7]) == 2 and v["touch"][1] > .7 and abs(v["run"][0] - .9) < 1e-6
    assert p.of("EPL", "lee", "ST") == {}
