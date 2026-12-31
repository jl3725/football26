"""ARENA 재료 — 카드 줄(FIELDS 순서·골키퍼·이적해도 같은 번호), 상대 구단의 성향·선발 채우기."""
import arena_pool as ap


def row(**k):
    return {"player": "A B", "squad": "X", "league": "EPL", "tm_id": 7.0, "age": 24, "nationality": "Korea, South", "minutes": 900, **k}


def test_entry_order_and_values():
    e = dict(zip(ap.FIELDS, ap.entry(row(npg_per90=.5, ast_per90=.1), "EPL", 81, [{"role": "ST", "ovr": 81}, {"role": "LW", "ovr": 78}], "p.png")))
    assert (e["id"], e["name"], e["club"], e["lg"], e["ovr"], e["pos"], e["at"]) == ("7", "A B", "X", "EPL", 81, "ST", {"ST": 81, "LW": 78})
    assert e["nat"] == "South Korea" and e["age"] == 24
    assert .42 < e["g"] < .5                                       # 900분 기록과 자리 평균 사이
    assert e["ab"] == 0                                            # 능력을 못 잰 선수 = OVR 그대로
    assert dict(zip(ap.FIELDS, ap.entry(row(), "EPL", 81, [{"role": "ST", "ovr": 81}], "", None, [1, 0, -2, 0, 3, -2])))["ab"] == [1, 0, -2, 0, 3, -2]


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


def _frame(n=14, **over):
    import pandas as pd
    import position_templates as ptpl
    cols = {k: ptpl.M[k][1] for k in ("pass", "kp", "xa", "drib", "tkl", "int", "aer", "npxg", "shots")}
    d = {"player": [f"p{i}" for i in range(n)], "_template": ["CM"] * n, "minutes": [1500.0] * n, "_eff_minutes": [1500.0] * n}
    for k, c in cols.items():                                      # 선수 0 = 패스 최고·슛 최저, 나머지는 번호가 클수록 고르게 높다
        d[c] = [float(i) for i in range(n)]
    d[cols["pass"]][0], d[cols["npxg"]][0], d[cols["shots"]][0] = 99.0, -1.0, -1.0
    f = pd.DataFrame(d)
    for k, v in over.items():
        f[k] = v
    return f, ptpl


def test_abilities_are_a_profile_not_a_level():
    f, ptpl = _frame()
    ab = ap.abilities(f, ptpl)
    a0 = dict(zip(ap.ABIL, ab[0]))
    assert a0["PAS"] > 0 > a0["FIN"] and all(abs(v) <= ap.AB_MAX for v in ab[0])
    assert all(abs(v) <= 1 for v in ab.get(13, [0]))               # 모든 지표가 최고인 선수 = 치우침 없음(수준은 OVR 이 말한다)
    assert all(abs(sum(v)) <= 3 for v in ab.values())              # 합은 0 근처 — 능력이 OVR 을 두 번 올리지 않는다


def test_abilities_need_minutes_and_records():
    f, ptpl = _frame()
    f.loc[0, ["minutes", "_eff_minutes"]] = [60.0, 60.0]
    f.loc[1, "_template"] = "GK"
    ab = ap.abilities(f, ptpl)
    assert 1 not in ab and (0 not in ab or max(abs(v) for v in ab[0]) <= 1)       # 골키퍼는 안 잰다 · 거의 안 뛴 선수는 0 쪽으로
    assert ap.abilities(f[["player", "_template", "minutes"]], ptpl) == {}        # 세부 기록이 없는 표 = 전부 OVR 그대로
    assert ap.abilities(None, ptpl) == {}


def _levels_frame():
    """센터백은 수비·공중볼, 윙어는 나머지를 많이 하는 표 — 블록 두 열은 서로 반대로 채운다."""
    import pandas as pd
    import position_templates as ptpl
    col = {k: ap._metric(k, ptpl)[0] for ks in ap.LEVEL.values() for k in ks}
    duty = {"tkl", "int", "rec", "clr", "blk", "aer"}
    rows = [{"_template": t, "minutes": 1500.0, "blocked_shots_per90": 0.0 if t == "CB" else 5.0, **{c: (10 if (k in duty) == (t == "CB") else 0) + i / 100 for k, c in col.items()}}
            for t in ("CB", "W") for i in range(50)]
    return pd.DataFrame(rows), col, ptpl


def test_levels_put_positions_on_one_scale():
    """능력의 포지션 차이 — 모든 필드 선수를 한 줄로 세우면 윙어의 수비와 센터백의 창조가 낮고, 그 일을 가장 잘하는 포지션은 0."""
    f, col, ptpl = _levels_frame()
    x, none, few = ap.levels([f, None, f.head(5)], ptpl)
    cb, w = dict(zip(ap.ABIL, x[0])), dict(zip(ap.ABIL, x[50]))
    assert cb["DEF"] == cb["PHY"] == 0 and cb["CRE"] <= -20 and cb["FIN"] <= -20 and w["DEF"] <= -20 and w["PHY"] <= -20
    assert none == {} and set(few) == set(range(5)) and all(v <= 0 for r in x.values() for v in r)
    assert col["blk"] == "outfielder_blocks_per90"                  # blocked_shots 는 자기 슛이 막힌 횟수 — 수비가 아니다
    assert ap.levels([], ptpl) == [] and ap.levels([None], ptpl) == [{}]


def test_levels_let_a_player_stand_out_from_his_position():
    """공을 다루는 능력은 기록이 자리 평균을 넘는 만큼 덜 깎고, 거의 안 뛴 선수와 수비 횟수는 자리 평균 그대로."""
    f, col, ptpl = _levels_frame()
    f.loc[0, [col[k] for k in ("kp", "xa", "bigc")]] = 99.0          # 윙어처럼 만드는 센터백
    f.loc[50, [col[k] for k in ("tkl", "int", "rec", "clr", "blk")]] = 99.0
    f.loc[1, [col[k] for k in ("kp", "xa", "bigc")]] = 99.0
    f["_eff_minutes"] = f["minutes"]
    f.loc[1, ["minutes", "_eff_minutes"]] = [0.0, 0.0]
    x, k = ap.levels([f], ptpl)[0], list(ap.ABIL)
    assert x[0][k.index("CRE")] == 0 and x[2][k.index("CRE")] <= -20 and x[1][k.index("CRE")] <= -20
    assert x[50][k.index("DEF")] == x[51][k.index("DEF")] <= -20
    f.loc[3, col["drib"]] = float("nan")                            # 기록이 빈 칸이면 자리 평균
    assert ap.levels([f], ptpl)[0][3][k.index("DRI")] <= -20


def _matches(n=8, games=6):
    import pandas as pd
    rows = [{"squad": f"T{t}", "poss": 40 + t * 3 + g % 2, "pass_pct": 75 + t - (4 if t == 2 else 0), "tackles": 14 + (t % 3), "interceptions": 8, "fouls": 10 + (n - t) % 4,
             "corners": 3 + t % 5, "opp_offsides": 1 + (t * 5 % n) / 2} for t in range(n) for g in range(games)]
    return pd.DataFrame(rows)


def test_dna_ranks_clubs_within_league_and_skips_missing_axes():
    import pandas as pd
    ms = _matches()
    d = ap.dna(pd.concat([ms, ms[ms["squad"] == "T0"].head(2).assign(squad="NEW")]))
    assert "NEW" not in d and len(d) == 8                          # 몇 경기 안 한 구단은 안 잰다
    assert set(d["T0"]) == {"poss", "press", "line", "direct", "set"}            # 크로스 기록이 없으면 wide 축은 없다(짐작으로 안 채운다)
    assert d["T7"]["poss"] == max(v["poss"] for v in d.values()) and all(1 <= x <= 99 for v in d.values() for x in v.values())
    assert d["T2"]["direct"] == max(v["direct"] for v in d.values())             # 같은 점유율에서 패스 성공률이 낮은 팀 = 직접적
    pl = pd.DataFrame([{"squad": f"T{t}", "minutes": 900, "crosses_per90": .2 * t} for t in range(8) for _ in range(11)])
    w = ap.dna(ms, None, pl)
    assert w["T7"]["wide"] > w["T0"]["wide"]
    goals = pd.DataFrame([{"squad": "T1", "situation": "FromCorner"}] * 30 + [{"squad": f"T{t}", "situation": "RegularPlay"} for t in range(8) for _ in range(20)])
    assert ap.dna(ms, goals)["T1"]["set"] > d["T1"]["set"]
    assert ap.dna(ms[ms["squad"].isin(["T0", "T1", "T2"])]) == {} and ap.dna(None) == {}
