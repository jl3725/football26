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


def test_next_game_is_told_when_nothing_is_near():
    """대표팀 기간·휴식기 — 사흘 안에 경기가 없으면 후보는 없고 다음 경기 날짜만."""
    x = run(pool("on"), rate("on", "X", [7] * 6), sched(ahead=(6, 13)))
    assert x["cards"] == [] and x["next"][:16] == iso(6)[:16]


def test_competition_without_ratings_is_not_offered():
    s = sched(ahead=(1.5,))
    cup = [{"event_id": f"c{i}", "kickoff": iso(d), "comp": "Cup Q", "squad": "X", "opponent": "Z", "home_away": "H", "status": "completed" if d < 0 else "scheduled",
            "gf": 1 if d < 0 else None, "ga": 0 if d < 0 else None} for i, d in enumerate((-22, -18, -14, -10, -6, 0.4))]
    x = run(pool("on"), rate("on", "X", [7] * 6), pd.concat([s, pd.DataFrame(cup)], ignore_index=True))
    assert [x["games"][c[1]][2] for c in x["cards"]] == ["리그"]        # 더 이른 컵 경기를 건너뛰고 평점이 나오는 경기


def test_moved_player_keeps_his_last_game_at_the_old_club():
    """1월 이적 — 봉인한 경기는 옛 구단 경기다. 새 구단 카드로 바뀌어도 결과를 찾는다."""
    old = [{**x, "fotmob_id": 7} for x in rate("mv", "Y", [7, 7, 7, 7, 7, 9.4])]
    new = [{**x, "fotmob_id": 7} for x in rate("mv", "X", [6.5], back=(1,))]
    s = pd.concat([sched(), sched(back=(1,), ahead=()).assign(event_id="n")], ignore_index=True)
    ids = lambda r: {(x["games"][c[1]][3 if c[2] else 4], c[9]) for x in [run(pool("mv"), r, s)] for c in x["done"]}      # noqa: E731
    assert ("Y", 9.4) in ids(old + new) and ("X", 6.5) in ids(old + new)
    assert ("Y", 9.4) in ids(old)                                       # 새 구단에서 아직 안 뛰었어도
    other = [{**x, "fotmob_id": 8} for x in rate("mv", "Y", [7, 7, 7, 7, 7, 9.4])]
    assert ("Y", 9.4) not in ids(other + new)                           # 이름만 같은 다른 사람


def test_older_results_cover_the_weeks_away():
    r = rate("a", "X", [7, 7.5, 8, 8.5, 9, 6])
    o = T.older(pool("a"), pd.DataFrame(r), sched(), NOW)
    got = {o["games"][d[1]][1][:10]: d[4] for d in o["done"]}
    assert got == {iso(-b)[:10]: v for b, v in ((24, 7), (20, 7.5), (16, 8), (12, 8.5))}      # 열흘 안의 것(8·4일 전)은 /api/tonight 이 맡는다
    assert o["from"] < iso(-24) and all(d[2] == 1 for d in o["done"])
    json.dumps(o, allow_nan=False)
    assert len(json.dumps(o)) < 2000
