"""TONIGHT PACK 재료 — 후보 거르기(결장·출전), 끝난 경기의 힌트가 그 경기 결과를 미리 알려 주지 않는지, 날짜 하루 어긋남, JSON."""
import datetime as dt
import json

import pandas as pd

import tonight as T

NOW = dt.datetime(2026, 12, 29, 12, tzinfo=dt.timezone.utc)


def iso(days: float) -> str:
    return (NOW + dt.timedelta(days=days)).strftime("%Y-%m-%dT%H:%MZ")


def sched(back=(24, 20, 16, 12, 8, 4), ahead=(0.3,)):
    out = []
    for i, d in enumerate([-b for b in back] + list(ahead)):
        done = d < 0
        for me, op, ha in (("X", "Y", "H"), ("Y", "X", "A")):
            out.append({"event_id": f"{i}.0", "kickoff": iso(d), "comp": "리그", "squad": me, "opponent": op, "home_away": ha,
                        "status": "completed" if done else "scheduled", "gf": (2 if ha == "H" else 0) if done else None, "ga": (0 if ha == "H" else 2) if done else None})
    return pd.DataFrame(out)


def rate(name, club, rs, mins=90, goals=(), back=(24, 20, 16, 12, 8, 4), shift=0):
    return [{"squad": club, "player": name, "date": iso(-b + shift)[:10], "minutes": mins, "rating": r, "goals": goals[i] if i < len(goals) else 0, "assists": 0} for i, (b, r) in enumerate(zip(back, rs))]


def pool(*names, club="X", pos="ST"):
    return [{"id": n, "name": n, "club": club, "pos": pos, "g": 9.9, "a": 9.9} for n in names]


def run(p, r, s=None, out=()):
    return T.build(p, pd.DataFrame(r), sched() if s is None else s, set(out), {"X": 85.0, "Y": 75.0}, NOW)


def test_only_likely_starters_with_a_game():
    r = rate("on", "X", [7] * 6) + rate("hurt", "X", [7] * 6) + rate("bench", "X", [7] * 6, mins=12) + rate("new", "X", [7] * 3)
    x = run(pool("on", "hurt", "bench", "new"), r, out={("X", "hurt")})
    assert [c[0] for c in x["cards"]] == ["on"]
    g = x["games"][x["cards"][0][1]]
    assert g[3:] == ["X", "Y", None, None] and x["cards"][0][2] == 1


def test_far_game_is_not_offered():
    assert run(pool("on"), rate("on", "X", [7] * 6), sched(ahead=(4,)))["cards"] == []


def test_past_hints_do_not_leak_the_result():
    quiet = rate("a", "X", [7, 7, 7, 7, 7, 6.1])
    loud = rate("a", "X", [7, 7, 7, 7, 7, 9.9], goals=(0, 0, 0, 0, 0, 3))
    crowd = [f"p{i}" for i in range(40)]                          # 단계 경계는 여러 선수로 정해진다 — 한 명뿐이면 자기 결과가 경계를 옮긴다
    rest = [x for i, n in enumerate(crowd) for x in rate(n, "X", [6.2 + i * .04] * 6, goals=(i % 3, i % 2))]
    a, b = (next(c for c in run(pool("a", *crowd), r + rest)["done"] if c[0] == "a") for r in (quiet, loud))
    assert a[3:8] == b[3:8]                                       # 예상과 힌트 넷은 경기 전 기록만
    assert (a[9], b[9], b[10]) == (6.1, 9.9, 3)


def test_each_player_keeps_his_own_ratings():
    r = rate("good", "X", [8.2] * 6) + rate("poor", "X", [6.4] * 6)
    e = {c[0]: c[3] for c in run(pool("good", "poor"), r)["cards"]}
    assert e["good"] > e["poor"] + .3


def test_date_may_be_one_day_off_and_games_are_counted_once():
    x = run(pool("a"), rate("a", "X", [7] * 6, shift=1))
    ids = [(c[0], x["games"][c[1]][0]) for c in x["done"]]
    assert ids and len(ids) == len(set(ids))


def test_payload_is_plain_json():
    x = run(pool("a", pos="CB") + pool("k", pos="GK"), rate("a", "X", [7] * 6) + rate("k", "X", [7] * 6))
    json.dumps(x, allow_nan=False)
    assert len(x["cards"]) == 2 and all(0 <= v <= 5 for c in x["cards"] for v in c[4:8])


def test_expect_home_and_stronger_team():
    assert T.expect("ATT", 7.3, True, 10) > T.expect("ATT", 7.3, False, 10) > T.expect("ATT", 7.3, False, -10)
