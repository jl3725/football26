"""DEADLINE DAY — 방금 확인된 영입 · 막판 협상(최근 나흘, 매체 둘 이상) · 아직 못 메운 자리."""
from __future__ import annotations

import datetime as dt
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src")]
import deadline_board as db  # noqa: E402

TODAY = dt.date(2027, 2, 1)
WIN = {"season_id": 2026, "window": "winter", "is_open": True, "closes": "2027-02-01", "days": 0, "closing": True}


def move(player, club="X", fee="€5m", eur=5e6, seen="", window="winter", sid=2026, direction="in", squad="Arsenal"):
    return {"squad": squad, "season_id": sid, "window": window, "direction": direction, "player": player, "club": club, "pos": "Winger", "age": 22.0,
            "fee_eur": eur, "fee_text": fee, "photo": "", "first_seen": seen}


def test_signings_count_without_returns_and_own_reserves() -> None:
    t = pd.DataFrame([move("A"), move("L", fee="Loan fee: €1m", eur=1e6), move("Back", fee="End of loan"), move("Kid", club="Arsenal U21", fee="-"),
                      move("Old", window="summer"), move("Gone", direction="out")])
    rows = db.window_rows(t, WIN, "EPL")
    assert list(rows["player"]) == ["A", "L"]
    r = db.league_row("EPL", WIN, rows)
    assert (r["signings"], r["loans"], r["spend_eur"], r["closing"]) == (1, 1, 5e6, True)
    assert db.league_row("EPL", WIN, db.window_rows(None, WIN, "EPL"))["signings"] == 0
    none = db.window_rows(pd.DataFrame([move("Old", window="summer")]), WIN, "EPL")     # 이 창 영입이 아직 없는 리그
    assert none.empty and "club" in none.columns and db.league_row("EPL", WIN, none)["spend_eur"] == 0 and db.late_moves(none, "EPL", TODAY) == []
    assert list(db.window_rows(pd.DataFrame([move("N", sid=2027), move("P")]), WIN, "MLS")["player"]) == ["N"]   # 달력 연도 리그의 1월


def test_late_moves_are_recent_and_newest_first_in_korean_time() -> None:
    t = pd.DataFrame([move("Night", seen="2027-02-01T14:40Z"), move("Three", seen="2027-01-29T03:00Z"), move("Week", seen="2027-01-20T03:00Z"),
                      move("Before", seen=""), move("Free", club="Without Club", seen="2027-01-31T15:10Z")])
    got = db.late_moves(db.window_rows(t, WIN, "EPL"), "EPL", TODAY)
    assert [(x["player"], x["seen"]) for x in got] == [("Night", "2027-02-01 23:40"), ("Free", "2027-02-01 00:10"), ("Three", "2027-01-29 12:00")]
    assert got[1]["from"] == "" and db.late_moves(t.drop(columns="first_seen"), "EPL", TODAY) == []


def link(player, to, news, stage="agreed", **k):
    return {"player": player, "from": "X", "to": to, "stage": stage, "official": False, "moved_to": None, "agree": "personal", "blocked": False, "heat": 50, **k,
            "news": [{"outlet": o, "stage": s, "date": d, "headline": f"{o} {s}", "link": "u"} for o, s, d in news]}


def test_talks_need_two_outlets_in_the_last_days() -> None:
    """몇 주 전 기사 하나로 '합의'인 연결(홀란 → 바르셀로나)과 한 매체만의 보도는 마감 화면에 올리지 않는다."""
    L = {1: link("Old", "Arsenal", [("A", "agreed", "2027-01-10"), ("B", "agreed", "2027-01-11")]),
         2: link("One", "Arsenal", [("A", "agreed", "2027-02-01"), ("A", "talks", "2027-01-31")]),
         3: link("Two", "Arsenal", [("A", "agreed", "2027-02-01"), ("B", "done", "2027-01-31"), ("C", "talks", "2027-01-31")]),
         4: link("Mix", "Arsenal", [("A", "agreed", "2027-02-01"), ("B", "talks", "2027-01-30")]),
         5: link("Done", "Arsenal", [("A", "done", "2027-02-01"), ("B", "done", "2027-02-01")], official=True),
         6: link("Shut", "Basel", [("A", "talks", "2027-02-01"), ("B", "talks", "2027-02-01")]),
         7: link("Rumour", "Arsenal", [("A", "interest", "2027-02-01"), ("B", "interest", "2027-02-01")], stage="interest")}
    got = db.on_table(L, {"Arsenal": "EPL", "Basel": "SwissSuperLeague"}, {"EPL"}, TODAY)
    assert [(x["player"], x["stage"], x["agree"], x["outlets"]) for x in got] == [("Two", "agreed", "personal", 2), ("Mix", "talks", "", 2)]


def test_open_roles_keep_two_urgent_spots_per_team() -> None:
    r = lambda role, u, level="urgent", demand=1, new=(): {"role": role, "label": role, "urgency": u, "level": level, "demand": demand, "reasons": ["뎁스 0/2명"],  # noqa: E731
                                                            "window": {"in": [{"player": p} for p in new]}}
    got = db.open_roles([{"team": "Calm", "roles": [r("ST", 40, "need")]}, {"team": "B", "roles": [r("ST", 60, new=["New"]), r("AM", 55, demand=0)]},
                         {"team": "A", "roles": [r("CB", 90), r("LB", 70), r("GK", 60)]}])
    assert [(t["team"], [x["role"] for x in t["roles"]]) for t in got] == [("A", ["CB", "LB"]), ("B", ["ST"])]
    assert got[1]["roles"][0]["in"] == ["New"]
