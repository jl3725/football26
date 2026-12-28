"""소식함 시간표(결장 기간 짝짓기)와 뉴스 화제의 선수(2주 기사 수)."""
from __future__ import annotations

import datetime as dt
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src")]
import inbox_timeline as it  # noqa: E402
import news_faces as nf  # noqa: E402

TODAY = dt.date(2026, 12, 28)
low = str.lower


def sig(player, kind, date, detail="허벅지 이상"):
    return {"player": player, "type": f"injury_{kind}", "date": date, "detail": detail, "photo": ""}


def test_injury_and_return_pair_up_and_current_absence_comes_first() -> None:
    xs = [sig("Saka", "new", "2026-12-26"), sig("Saka", "return", "2026-12-18", "햄스트링 회복"), sig("Saka", "new", "2026-11-10"), sig("Raya", "return", "2026-11-29"),
          sig("Tzolis", "return", "2026-10-30"), sig("White", "new", "2026-12-01")]
    got = it.lanes(xs, {"saka": {"injury": "허벅지 이상", "until": "10/01/2027"}}, TODAY, low)
    assert [x["player"] for x in got] == ["Saka", "Raya"]                       # 10월 복귀는 창 밖, 화이트는 끝난 날을 몰라 뺀다
    assert [(s["from"], s["to"], s["back"]) for s in got[0]["spans"]] == [("2026-11-10", "2026-12-18", ""), ("2026-12-26", "", "2027-01-10")]
    assert got[0]["now"] and got[1]["spans"][0]["from"] == ""                   # 시작을 모르면 비워 둔다


def test_return_date_is_exact_or_rough_or_unknown() -> None:
    assert it.back_day("02/01/2027", TODAY) == ("2027-01-02", False)
    assert it.back_day("Early January 2027", TODAY) == ("2027-01-05", True)
    assert it.back_day("Late January", TODAY) == ("2027-01-25", True)
    assert it.back_day("1월 중순 복귀 예상", TODAY) == ("2027-01-15", True) and it.back_day("11월 말 복귀 예상", TODAY) == ("2026-11-25", True)
    assert it.back_day("12월 말 복귀 예상", dt.date(2027, 1, 4)) == ("2026-12-25", True)                # 해가 바뀌어도 지난 12월
    assert [it.note(u, it.back_day(u, TODAY)[0], TODAY) for u in ("11월 말 복귀 예상", "시즌 아웃", "1월 초 복귀 예상", "", "복귀 시점 미정")] == ["예상일 지남", "시즌 아웃", "", "", ""]
    assert [it.back_day(x, TODAY)[0] for x in ("Doubtful", "", None, "31/02/2027")] == ["", "", "", ""]


def test_matches_use_korean_day_and_stay_in_the_window() -> None:
    assert it.kst_day("2026-12-31", "1/1(금) 05:00") == "2027-01-01" and it.kst_day("2026-12-27", "12/28(월) 04:00") == "2026-12-28"
    m = lambda d, k, **o: {"date": d, "kst": k, "opponent": "X", "home_away": "H", "status": "scheduled", **o}  # noqa: E731
    got = it.build([m("2026-08-21", "8/22(토) 04:00"), m("2026-12-31", "1/1(금) 05:00"), m("2026-12-27", "12/28(월) 04:00", status="completed", score="1-1", result="D")], [], {}, TODAY, low)
    assert [(x["date"], x["done"]) for x in got["matches"]] == [("2026-12-28", True), ("2027-01-01", False)] and got["out"] == 0
    assert it.build([], [], {}, TODAY, low) is None


def test_faces_count_two_weeks_once_per_story() -> None:
    a = lambda p, day, h, k="transfer": {"players": p, "day": day, "kind": k, "stage": "", "headline": h, "headline_en": h, "source": "BBC", "link": h}  # noqa: E731
    got = nf.faces([a(["Endrick"], "2026-12-28", "One"), a(["Endrick", "Endrick"], "2026-12-20", "Two", "match"), a(["Endrick"], "2026-12-19", "one"),
                    a(["Vini"], "2026-12-27", "Three"), a(["Old"], "2026-12-01", "Four")], TODAY)
    assert [(f["player"], f["n"]) for f in got] == [("Endrick", 2), ("Vini", 1)]
    assert got[0]["kinds"] == {"transfer": 1, "match": 1} and sum(got[0]["days"]) == 2 and got[0]["days"][-1] == 1
