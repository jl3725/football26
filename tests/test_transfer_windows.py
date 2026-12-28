"""이적시장 날짜(FIFA 등록 기간) — 페이지 읽기 · 지난 창 남기기 · 리그마다 다른 상태 · 한국 날짜 기준 마감."""
from __future__ import annotations

import datetime as dt
import json
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "scripts")]
import season_context as sc  # noqa: E402
import transfer_windows as tw  # noqa: E402

D = dt.date.fromisoformat


def page(*assoc) -> str:
    data = [{"country": c, "data": [
        {"type": "Women's professional", "timelineItems": [{"itemType": "event", "startDate": "2027-01-20T00:00:00", "endDate": "2027-03-20T00:00:00", "id": "1x"}]},
        {"type": "Men's professional", "timelineItems": [{"itemType": "season", "startDate": "2026-07-01T00:00:00", "endDate": "2027-06-30T00:00:00", "id": "9season"}]
         + [{"itemType": "event", "startDate": f"{o}T00:00:00", "endDate": f"{e}T00:00:00", "id": f"{i}firstRegistration"} for i, o, e in ev]}]}
        for c, ev in assoc]
    body = {"props": {"pageProps": {"pageData": {"content": [{"title": "x"}, {"tableType": "Transfer Registration Periods", "data": data}]}}}}
    return f'<html><script id="__NEXT_DATA__" type="application/json">{json.dumps(body)}</script></html>'


def test_parse_men_only_alias_and_duplicates() -> None:
    html = page(("Italy", [(7, "2026-06-29", "2026-09-01"), (8, "2026-12-28", "2027-02-01")]),
                ("USA", [(5, "2026-01-23", "2026-03-26"), (6, "2026-01-26", "2026-03-26"), (4, "2026-01-01", "2026-12-31")]))
    rows = {(r["league"], r["window"], r["season_start"]): (r["opens"], r["closes"])
            for r in tw.parse(html, {"SerieA": "Italy", "MLS": "United States", "EPL": "England"})}
    assert rows == {("SerieA", "summer", 2026): ("2026-06-29", "2026-09-01"), ("SerieA", "winter", 2026): ("2026-12-28", "2027-02-01"),
                    ("MLS", "winter", 2025): ("2026-01-26", "2026-03-26")}          # 겹치면 나중 것 · 1년짜리는 잘못된 기간
    assert tw.parse("<html></html>", {"EPL": "England"}) == []


def test_merge_keeps_past_windows() -> None:
    old = [{"league": "EPL", "window": "winter", "season_start": 2025, "opens": "2026-01-01", "closes": "2026-02-02", "source": "FIFA", "fetched": "x"},
           {"league": "EPL", "window": "winter", "season_start": 2026, "opens": "2027-01-01", "closes": "2027-01-31", "source": "FIFA", "fetched": "x"}]
    new = [{"league": "EPL", "window": "winter", "season_start": 2026, "opens": "2027-01-01", "closes": "2027-02-01"}]
    got = tw.merge(old, new, D("2026-12-28"))
    assert [(r["closes"], r["fetched"]) for r in got] == [("2026-02-02", "x"), ("2027-02-01", "2026-12-28")]


@pytest.fixture()
def fifa(tmp_path, monkeypatch):
    f = tmp_path / "transfer_windows.csv"
    rows = [("SerieA", "summer", 2026, "2026-06-29", "2026-09-01"), ("SerieA", "winter", 2026, "2026-12-28", "2027-02-01"),
            ("EPL", "winter", 2026, "2027-01-01", "2027-02-01"), ("Bundesliga", "winter", 2026, "2027-01-01", "2027-02-01"),
            ("SwissSuperLeague", "winter", 2026, "2027-01-15", "2027-02-15"), ("MLS", "winter", 2026, "2027-01-29", "2027-03-25")]
    f.write_text("league,window,season_start,opens,closes,source,fetched\n" + "".join(",".join(map(str, r)) + ",FIFA,\n" for r in rows), encoding="utf-8")
    monkeypatch.setattr(tw, "FILE", f)
    return f


def test_leagues_open_on_their_own_days(fifa) -> None:
    at = lambda lg, d: sc.league_window(lg, D(d))  # noqa: E731
    assert at("SerieA", "2026-12-28")["is_open"] and not at("EPL", "2026-12-28")["is_open"]
    assert (at("EPL", "2026-12-28")["opens"], at("EPL", "2026-12-28")["days"]) == ("2027-01-01", 4)
    assert at("SwissSuperLeague", "2027-02-10")["is_open"] and not at("EPL", "2027-02-10")["is_open"]
    g = sc.current_window(D("2027-01-05"))                               # 전 리그 공통 = 가장 많은 리그가 쓰는 날짜
    assert (g["opens"], g["closes"], g["state"], g["season_id"]) == ("2027-01-01", "2027-02-01", "winter", 2026)
    assert at("MLS", "2027-02-01")["tz"] == "America/New_York"


def test_deadline_day_is_counted_in_korean_dates(fifa) -> None:
    """유럽의 2/1 밤 마감은 한국 시각 2/2 새벽 — 그날까지 열린 것으로 두고, 이틀 전부터 마감 화면."""
    w = {d: sc.league_window("EPL", D(d)) for d in ("2027-01-29", "2027-01-30", "2027-02-01", "2027-02-02", "2027-02-03")}
    assert [x["closing"] for x in w.values()] == [False, True, True, True, False]
    assert [x["days"] for x in list(w.values())[:4]] == [3, 2, 0, -1] and w["2027-02-02"]["is_open"]
    end = w["2027-02-03"]                                                # 닫힌 뒤엔 '지난 창' = 겨울(예전엔 다시 여름으로 돌아갔다)
    assert (end["is_open"], end["window"], end["season_id"], end["last_closed"], end["next_kr"]) == (False, "winter", 2026, "2027-02-01", "여름")


def test_without_fifa_file_uses_defaults(tmp_path, monkeypatch) -> None:
    monkeypatch.setattr(tw, "FILE", tmp_path / "none.csv")
    w = sc.league_window("EPL", D("2027-01-15"))
    assert w["state"] == "winter" and w["opens"] == "2027-01-01" and w["closes"] == "2027-02-03"


def test_first_seen_marks_only_new_moves() -> None:
    import pandas as pd
    from fetch_transfers import stamp_first_seen
    row = lambda sq, p, w="winter", d="in": {"squad": sq, "window": w, "direction": d, "norm_key": p}  # noqa: E731
    old = pd.DataFrame([{**row("A", "x"), "season_id": 2026}, {**row("A", "y"), "season_id": 2026, "first_seen": "2027-01-02T03:00Z"},
                        {**row("A", "z"), "season_id": 2025}])
    new = pd.DataFrame([row("A", "x"), row("A", "y"), row("A", "z"), row("B", "x")])
    assert list(stamp_first_seen(new, old, 2026, "NOW")["first_seen"]) == ["", "2027-01-02T03:00Z", "NOW", ""]   # B 는 처음 받는 팀


def test_players_who_left_in_summer_stay_gone_in_winter(monkeypatch) -> None:
    """겨울 창이 열려도 여름에 떠난 선수는 떠난 것(1/1 에 EPL 181명 → 1명이 될 뻔), 겨울에 돌아온 선수는 아니다."""
    import pandas as pd

    import api.main as m
    mv = lambda p, w, d, fee="€5m": {"squad": "A", "season_id": 2026, "window": w, "direction": d, "player": p, "club": "X", "pos": "", "fee_text": fee, "photo": ""}  # noqa: E731
    tr = pd.DataFrame([mv("Sum Gone", "summer", "out"), mv("Sum Back", "summer", "out"), mv("Sum Back", "winter", "in"), mv("Win Gone", "winter", "out")])
    monkeypatch.setattr(m.ds, "read_table", lambda *a, **k: tr)
    monkeypatch.setattr(m, "_pf", lambda lg: None)
    who = lambda w: {v["player"] for v in m._departures("A", "EPL", w).values()}  # noqa: E731
    assert who({"season_id": 2026, "window": "winter", "is_open": True}) == {"Sum Gone", "Win Gone"}
    assert who({"season_id": 2026, "window": "summer", "is_open": False}) == {"Sum Gone", "Sum Back"}


def test_same_surname_is_not_the_same_person() -> None:
    """떠난 사람과 성이 같다고 남아 있는 선수까지 빠졌다(2026-12-28 점검: 브라가 히카르두 오르타 등 29명)."""
    import api.main as m
    deps = {"horta": {"player": "André Horta"}, "diouf": {"player": "El Hadji Malick Diouf"}, "garcía": {"player": "Gonzalo García"}}
    assert m._dep_of("Ricardo Horta", deps) is None and m._dep_of("Andre Horta", deps)["player"] == "André Horta"
    assert m._dep_of("Malick Diouf", deps) and m._dep_of("Fran García", deps) is None and m._dep_of("Horta", deps)
