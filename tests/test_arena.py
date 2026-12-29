"""ARENA 재료 — 카드 줄(FIELDS 순서·골키퍼·이적해도 같은 번호), 상대 구단의 성향·선발 채우기."""
import arena_pool as ap


def row(**k):
    return {"player": "A B", "squad": "X", "league": "EPL", "tm_id": 7.0, "age": 24, "nationality": "Korea, South", "minutes": 900, **k}


def test_entry_order_and_values():
    e = dict(zip(ap.FIELDS, ap.entry(row(npg_per90=.5, ast_per90=.1), "EPL", 81, [{"role": "ST", "ovr": 81}, {"role": "LW", "ovr": 78}], "p.png")))
    assert (e["id"], e["name"], e["club"], e["lg"], e["ovr"], e["pos"], e["at"]) == ("7", "A B", "X", "EPL", 81, "ST", {"ST": 81, "LW": 78})
    assert e["nat"] == "South Korea" and e["age"] == 24
    assert .42 < e["g"] < .5                                       # 900분 기록과 자리 평균 사이


def test_goalkeeper_without_position_table():
    e = dict(zip(ap.FIELDS, ap.entry(row(pos="GK"), "EPL", 84, [], "")))
    assert e["pos"] == "GK" and e["at"] == {"GK": 84} and e["g"] == 0


def test_unknown_position_is_left_out():
    assert ap.entry(row(pos=""), "EPL", 84, [], "") is None


def test_card_id_follows_player_not_club():
    assert ap.card_id(row(squad="X")) == ap.card_id(row(squad="Y")) == "7"
    assert ap.card_id(row(tm_id=None, fotmob_id=12)) == "f12"
    assert ap.card_id(row(tm_id=float("nan"), norm_key="ab")) == "ab|EPL"


def test_styles_are_spread():
    s = ap.styles([(i, i % 7) for i in range(40)] + [(None, None)])
    assert s[0] == "counter" and s[39] == "possession" and s[-1] == "balanced"
    assert {"press", "balanced"} <= set(s[12:28]) and max(s.count(k) for k in set(s)) <= 14


def test_lineup_fills_injured_from_same_line():
    p = [{"player": "k", "role": "GK", "x": 50, "y": 87, "ovr": 80}, {"player": "c", "role": "CB", "x": 40, "y": 70, "ovr": 80, "injured": True}, {"player": "—", "role": "ST", "x": 50, "y": 17}]
    b = [{"player": "f", "pos": "FW", "ovr": 77}, {"player": "d", "pos": "DF", "ovr": 75}, {"player": "d2", "pos": "DF", "ovr": 74}]
    assert [(x["name"], x["role"]) for x in ap.lineup_of(p, b)] == [("k", "GK"), ("d", "CB"), ("f", "ST")]


def test_nation_names():
    assert [ap.nation(v) for v in ("Cote d'Ivoire", None, float("nan"), "Spain")] == ["Côte d'Ivoire", "", "", "Spain"]
