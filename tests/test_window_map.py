"""리그 이적 지도 — 리그 안 이적은 한 줄 · 임대료는 지출 제외 · 임대 복귀·2군 승격 제외 · 달력 연도 리그의 1월 · 끝난 이적설 제외."""
from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src")]
import window_map as wm  # noqa: E402

WIN = {"season_id": 2026, "window": "winter", "is_open": False}
TEAMS = ["Arsenal", "Chelsea"]


def same(c: str) -> str:
    return c


def move(player, squad="Arsenal", club="Lyon", direction="in", fee="€5m", eur=5e6, window="summer", sid=2026, photo=""):
    return {"squad": squad, "season_id": sid, "window": window, "direction": direction, "player": player, "club": club, "pos": "Winger", "age": 22.0,
            "fee_eur": eur, "fee_text": fee, "photo": photo}


def run(rows, league="EPL"):
    return wm.deals(wm.season_rows(pd.DataFrame(rows), WIN, league), TEAMS, same)


def test_move_inside_the_league_is_one_line_and_counts_for_both_clubs() -> None:
    got, tot = run([move("Neto", club="Chelsea", eur=6e7, photo="https://x/p.jpg"), move("Neto", squad="Chelsea", club="Arsenal", direction="out", eur=6e7)])
    assert [(d["player"], d["from"], d["to"], d["photo"]) for d in got] == [("Neto", "Chelsea", "Arsenal", "https://x/p.jpg")]
    assert tot["Arsenal"]["summer"] == {"in": 1, "out": 0, "spend": 6e7, "income": 0.0}
    assert tot["Chelsea"]["summer"] == {"in": 0, "out": 1, "spend": 0.0, "income": 6e7}


def test_loan_fee_is_not_spend_and_returns_and_own_reserves_are_left_out() -> None:
    got, tot = run([move("L", fee="Loan fee: €2m", eur=2e6), move("Back", fee="End of loan", eur=0), move("Kid", club="Arsenal U21", fee="-", eur=0)])
    assert [(d["player"], d["loan"]) for d in got] == [("L", True)]
    assert tot["Arsenal"]["summer"] == {"in": 1, "out": 0, "spend": 0.0, "income": 0.0}


def test_season_is_this_summer_and_this_winter() -> None:
    rows = [move("Summer"), move("Winter", window="winter"), move("Last", sid=2025), move("Next", window="winter", sid=2027)]
    assert {d["player"] for d in run(rows)[0]} == {"Summer", "Winter"}
    assert {d["player"] for d in run(rows, "MLS")[0]} == {"Summer", "Next"}          # 달력 연도 리그의 1월 창은 다음 해 시즌 몫
    assert wm.season_rows(None, WIN, "EPL").empty and wm.deals(pd.DataFrame(), TEAMS, same) == ([], {"Arsenal": {}, "Chelsea": {}})


def test_every_club_keeps_its_biggest_moves_and_totals_count_all() -> None:
    got, tot = run([move(f"P{i:02d}", eur=i * 1e6) for i in range(1, 21)] + [move("Small", squad="Chelsea", eur=1e5)])
    ars = [d["player"] for d in got if d["to"] == "Arsenal"]
    assert ars == [f"P{i:02d}" for i in range(20, 20 - wm.PER_CLUB, -1)] and "Small" in {d["player"] for d in got}
    assert tot["Arsenal"]["summer"]["in"] == 20 and tot["Arsenal"]["summer"]["spend"] == sum(range(1, 21)) * 1e6


def test_free_agent_has_no_club_and_missing_photo_is_blank() -> None:
    d = run([move("Free", club="Without Club", fee="-", eur=float("nan"), photo="https://img/default.jpg")])[0][0]
    assert (d["from"], d["fee_eur"], d["photo"]) == ("", 0.0, "")


def link(player, to="Arsenal", frm="Lyon", stage="talks", heat=50, **kw):
    return {"player": player, "to": to, "from": frm, "stage": stage, "heat": heat, "news": [{"outlet": "BBC", "date": "2026-12-27"}, {"outlet": "BBC", "date": "2026-12-28"}], **kw}


def test_links_are_open_ones_of_this_league_hottest_first() -> None:
    xs = [link("Warm", heat=40), link("Hot", heat=90), link("Out", to="Roma", frm="Chelsea", heat=60), link("Else", to="Roma"), link("Done", official=True),
          link("Gone", moved_to="Milan"), link("Cold", stage="denied")]
    got = wm.links(dict(enumerate(xs)), TEAMS)
    assert [x["player"] for x in got] == ["Hot", "Out", "Warm"]
    assert (got[0]["outlets"], got[0]["last"]) == (1, "2026-12-28")
    many = wm.links({i: link(f"P{i}", heat=i) for i in range(12)}, TEAMS)
    assert [x["heat"] for x in many] == [11, 10, 9, 8] and len(many) == wm.LINKS_PER_CLUB
