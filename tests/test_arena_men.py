"""ARENA 출전 명단 — 팩에 안 나오는 선수도 번호로 찾아 경기에 설 수 있어야 한다. 그래도 카드의 값은 하나도 바뀌지 않는다."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "src"), str(ROOT / "scripts")]
import arena_dna as dn  # noqa: E402
import arena_men as am  # noqa: E402
import arena_pool as ap  # noqa: E402
import arena_stamina as st  # noqa: E402
from positions import norm_name  # noqa: E402


def man(i, pos, ovr, **at):
    return [str(i), f"P{i}", "Club", "EPL", ovr, pos, {pos: ovr, **at}, 25, "England", "", 0.1, 0.1, [], 0, 0, 0, 0]


def test_row_shape_is_the_card_shape():
    assert len(man(1, "CB", 70)) == len(ap.FIELDS)


def test_bench_has_seven_and_every_job():
    pool = [man(i, p, 60 + i) for i, p in enumerate(["CB", "CB", "CB", "LB", "DM", "CM", "AM", "RW", "ST", "ST", "ST", "GK", "GK"])]
    got = am.bench(pool)
    assert len(got) == am.BENCH and [e[5] for e in got][0] == "GK" and sum(e[5] == "GK" for e in got) == 1
    assert {"CB", "LB", "ST", "RW"} <= {e[5] for e in got}                    # OVR 만 보면 센터백 셋 · 공격수 셋이 앉는다
    assert got[0][0] == "12"                                                  # 골키퍼는 더 나은 쪽


def test_bench_fills_even_without_a_keeper():
    got = am.bench([man(i, "CM", 60 + i) for i in range(9)])
    assert len(got) == 7 and len({e[0] for e in got}) == 7
    assert len(am.bench([man(1, "CM", 60), man(2, "GK", 60)])) == 2 and am.bench([]) == []


def test_link_names_once():
    squad = ["Oussama Targhalline", "Ismaëlo Ganiou", "Pedro", "Bernardo Silva"]
    got = am.link(["Oussama Targhaline", "Pierre Ganiou", "Pedro", "Someone Else"], squad, norm_name)
    assert got == {"Oussama Targhaline": "Oussama Targhalline", "Pierre Ganiou": "Ismaëlo Ganiou", "Pedro": "Pedro"}
    two = am.link(["Bernardo Silva", "Rafael Silva"], squad, norm_name)       # 이미 이어진 선수를 성이 같다고 또 쓰지 않는다
    assert two == {"Bernardo Silva": "Bernardo Silva"}


def test_same_person_is_not_added_twice():
    here = [("Yehor Yarmoliuk", 22), ("Isaac Palazón Camacho", 32), ("João Aragão", 18)]
    assert am.known("Yegor Yarmolyuk", 22, here, norm_name) and am.known("Isi Palazón", 32, here, norm_name)
    assert not am.known("João Carvalho", 22, here, norm_name) and not am.known("Mark Travers", 27, here, norm_name)


def test_injured_starter_is_covered_by_the_best_man_for_that_seat():
    p = [{"player": "k", "role": "GK", "x": 50, "y": 90, "ovr": 80, "injured": True}, {"player": "s", "role": "ST", "x": 50, "y": 10, "ovr": 90, "injured": True}]
    b = [{"player": "am", "main": "AM", "at": {"AM": 81}, "ovr": 81}, {"player": "st", "main": "ST", "at": {"ST": 59}, "ovr": 59}, {"player": "gk", "main": "GK", "at": {"GK": 60}, "ovr": 60}]
    assert [(x["name"], x["ovr"]) for x in ap.lineup_of(p, b)] == [("gk", 60), ("am", 75)]      # 골문은 골키퍼만, 공격수 자리는 그 자리 OVR 이 가장 높은 선수


def test_slot_ovr_matches_the_screen_rule():
    assert [ap.slot_ovr({"RW": 71, "AM": 69}, "RW", 71, r) for r in ("RW", "AM", "LW", "ST", "CB", "GK")] == [71, 69, 65, 65, 59, 31]


def test_more_people_do_not_move_the_cards():
    """팩에 안 나오는 선수를 아무리 더해도 카드의 성향·체력은 그대로 — 견주는 무리가 넓어지지 않는다."""
    raw = lambda v: {t[0]: (v, .8) for t in dn.TRAITS}  # noqa: E731
    cards, rest = {f"c{i}": ("ST", raw(i / 10)) for i in range(20)}, {f"m{i}": ("ST", raw(9.0)) for i in range(50)}
    a, b = dn.score(cards), dn.score(cards, {**rest, "c1": ("ST", raw(9.0))})
    assert {k: b[k] for k in a} == a and len(b) == 70 and b["m0"] == [dn.CAP] * len(dn.TRAITS)
    assert dn.score(cards, {"x": ("ST", {})}).get("x") is None                # 재지 못한 선수는 그대로 모르는 채로

    def runs(n, full, team):
        return [("2026_2027", team, f"2026-09-{i % 28 + 1:02d}", 90.0 if i < full else 65.0, False) for i in range(n)]
    base = {f"m{i}": ("CM", runs(20, i, f"T{i % 5}")) for i in range(20)}
    more = {f"x{i}": ("CM", runs(20, 20, "T1")) for i in range(9)} | {"few": ("CM", runs(2, 2, "ZZ")), "g": ("GK", runs(20, 20, "T1")), "none": ("CM", [])}
    a, b = st.score(base, lambda r: .5), st.score(base, lambda r: .5, more)
    assert {k: b[k] for k in a} == a and b["x0"][0] > 60 and b["few"][1] == 2 and not {"g", "none"} & set(b)
    # 같은 선수를 무리 안에서 재든 밖에서 재든 팀 동료의 몫 규칙은 같다(자기 자신은 동료가 아니다)
    solo = st.score({**base, "z": ("CM", runs(20, 20, "Q"))}, lambda r: .5)["z"][0]
    assert abs(st.score(base, lambda r: .5, {"z": ("CM", runs(20, 20, "Q"))})["z"][0] - solo) <= 4


def test_file_answers_by_id_only_for_the_same_build(tmp_path):
    f, rows = tmp_path / "x" / am.FILE, [man(7, "RW", 71), man(8, "GK", 60), ["ädam o'neil|EPL", *man(9, "CB", 55)[1:]]]
    am.put(f, rows, {"Club": ["x.png", "#fff"], "Other": ["y.png", "#000"]}, "지금")
    ok = lambda db: db == "지금"  # noqa: E731
    x = json.loads(am.get(f, ["9999", "8", "ädam o'neil|EPL"], ok))
    assert x["fields"] == list(ap.FIELDS) and sorted(p[0] for p in x["players"]) == ["8", "ädam o'neil|EPL"]
    assert next(p for p in x["players"] if p[0] == "8") == rows[1] and x["crests"] == {"Club": ["x.png", "#fff"]}      # 나온 선수의 구단만
    assert json.loads(am.get(f, ["9999"], ok)) == {"fields": list(ap.FIELDS), "players": [], "crests": {}}
    assert am.get(f, ["8"], lambda db: False) is None                       # 다른 DB 로 만든 명단은 쓰지 않는다
    assert am.get(tmp_path / "none.db", ["8"], ok) is None
    (tmp_path / "bad.db").write_bytes(b"not a database" * 100)
    assert am.get(tmp_path / "bad.db", ["8"], ok) is None
    am.put(f, rows[:1], {}, "다음")                                            # 새 배포본 — 통째로 바뀐다
    assert json.loads(am.get(f, ["7", "8"], lambda db: db == "다음"))["players"] == rows[:1]


def test_asked_limits():
    assert am.asked("1,2,2,3") == ["1", "2", "3"] and am.asked("joshua bethume|") == ["joshua bethume|"]
    assert am.asked(",".join(map(str, range(am.ASK)))) is not None
    for bad in ("", ",", "1,,2", "1,\n", "x" * (am.ID_MAX + 1), ",".join(map(str, range(am.ASK + 1))), "9" * 20000):
        assert am.asked(bad) is None


def test_endpoint(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient

    import api.main as M
    from api.services import player_data as P
    monkeypatch.setattr(P, "RUNTIME_CACHE", tmp_path)
    import live_sync
    monkeypatch.setattr(live_sync, "db_sha", lambda: "지금")
    c = TestClient(M.app)
    assert c.get("/api/arena/players", params={"ids": "7"}).status_code == 404      # 이 명단이 없는 옛 배포본 — 화면은 카드 목록만으로 한다
    am.put(tmp_path / am.FILE, [man(7, "RW", 71)], {}, "옛것")
    assert c.get("/api/arena/players", params={"ids": "7"}).status_code == 404      # 다른 DB 로 만든 명단
    am.put(tmp_path / am.FILE, [man(7, "RW", 71)], {}, "지금")
    r = c.get("/api/arena/players", params={"ids": "7,8"})
    assert r.status_code == 200 and r.json()["players"] == [man(7, "RW", 71)] and "x-data-version" in r.headers
    assert c.get("/api/arena/players").status_code == 400 and c.get("/api/arena/players", params={"ids": "7' or 1=1 --"}).json()["players"] == []


def test_release_carries_the_file(tmp_path, monkeypatch):
    import publish_data as pdp
    monkeypatch.setattr(pdp, "ROOT", tmp_path)
    assert pdp.MEN not in pdp.db_group()
    f = tmp_path / pdp.MEN
    f.parent.mkdir(parents=True)
    f.write_bytes(b"x")
    assert f.name == am.FILE and pdp.MEN in pdp.db_group()
