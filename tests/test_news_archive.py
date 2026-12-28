"""지난 이적 기록 쪽 · 재계약 · 전 소속팀 — 이적설 '합의'에 섞이던 것(2026-12-28 엠볼로 → 샬케가 홈에 '완료')."""
from __future__ import annotations

import datetime as dt
import sys
from pathlib import Path

import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src")]
import news_archive as na  # noqa: E402
import rumor_map as rm  # noqa: E402
from news_classify import stage_cap  # noqa: E402
from news_relevance import relevant  # noqa: E402

TODAY = dt.date(2026, 12, 28)


def claim(player, dest, headline=None, origin="Torino", stage="done", source="www.footballtransfers.com"):
    return {"player": player, "origin": origin, "dest": dest, "stage": stage, "source": source, "journalists": "", "date": "2026-12-27",
            "link": f"https://x/{player}{dest}{source}", "headline": headline or f"CONFIRMED: {player} signs for {dest} CF"}


ARCHIVE = [claim(p, d) for p in ("Giovanni Simeone", "Jordan Ayew", "Xherdan Shaqiri") for d in ("Genoa", "Cagliari")]


def test_one_player_cannot_sign_for_two_clubs_so_the_form_is_an_archive() -> None:
    forms = na.learn(ARCHIVE)
    assert forms == {("footballtransfers.com", "confirmed", "signs for")}
    assert na.hit("CONFIRMED: Breel Embolo signs for FC Schalke 04", "footballtransfers.com", forms)
    assert not na.hit("CONFIRMED: Breel Embolo signs for FC Schalke 04", "BBC Sport", forms)                    # 다른 매체의 같은 말은 진짜일 수 있다
    assert not na.hit("Alex Scott to Chelsea: Alonso receives official update", "footballtransfers.com", forms)   # 그 매체의 다른 기사는 산다
    assert na.learn(ARCHIVE[:4]) == set()                                                                      # 두 명으로는 모른다
    assert na.learn([claim(f"Player {c}", "Genoa") for c in "ABCDEF"]) == set()                                 # 한 사람 한 클럽이면 보통 기사


def test_archive_pages_do_not_make_links_or_team_news(monkeypatch) -> None:
    out = rm.collect([], [*ARCHIVE, claim("Alex Scott", "Chelsea", "Chelsea agree deal to sign Alex Scott", stage="agreed")], lambda n, *a: n, lambda s: 1.0, TODAY)
    assert {lk["player"] for lk in out.values()} == {"Alex Scott"}
    monkeypatch.setattr(na, "saved", lambda: na.learn(ARCHIVE))
    row = {"headline": "CONFIRMED: Gerard Moreno signs for Espanyol", "source": "www.footballtransfers.com", "published": dt.date.today().isoformat()}
    assert not relevant(row, ["espanyol"], True) and relevant({**row, "source": "Marca"}, ["espanyol"], True)


@pytest.mark.parametrize(("headline", "stage", "want"), [
    ("Official: Benfica renew contract of 18-year-old left-back Nélson Semedo", "done", "interest"),
    ("Mike Penders verlengt contract bij Chelsea tot 2033", "done", "interest"),
    ("Lewis Ferguson signs Bologna extension to 2029, delaying Rangers return", "done", "interest"),
    ("Nottingham Forest Set to Table £20m Bid to Sign Ipswich Town Star Leif Davis", "agreed", "talks"),
    ("West Ham Failed to Agree Deal for Cardiff Defender Dylan Lawlor", "agreed", "interest"),
    ("Hull City reach agreement to sign Galatasaray's Leroy Sane", "agreed", "agreed"),
    ("Metehan Mimaroğlu joins Alanyaspor on a 1.5-year deal", "done", "done"),
    ("Kevin De Bruyne set to join PSV Eindhoven until 2028", "done", "agreed")])
def test_renewals_and_early_bids_are_not_agreements(headline: str, stage: str, want: str) -> None:
    assert stage_cap(headline, stage) in ({want} if want != "talks" else {"talks", "interest"})


def test_sale_already_done_is_not_a_move_back_unless_it_says_return() -> None:
    t = pd.DataFrame([{"player": "Karim Adeyemi", "direction": "in", "club": "Dortmund", "fee_text": "€22.00m"},
                      {"player": "Ethan Nwaneri", "direction": "in", "club": "Arsenal", "fee_text": "loan transfer"}])
    sold = rm.past_sellers([t, None], lambda c: None)
    assert sold == {"karim adeyemi": {"Dortmund"}}                                                             # 임대는 돌아갈 수 있다
    xs = [claim("Karim Adeyemi", "Dortmund", "Dortmund chief reveals lucrative clause in Karim Adeyemi's €22m Barcelona transfer", origin="Barcelona", source=s) for s in ("A", "B")]
    one = lambda c: next(iter(rm.collect([], c, lambda n, *a: n, lambda s: 1.0, TODAY, sellers=sold).values()))["stage"]  # noqa: E731
    assert one(xs) == "interest"
    assert one([claim("Karim Adeyemi", "Dortmund", "Karim Adeyemi returns to Dortmund", origin="Barcelona", source=s) for s in ("A", "B")]) == "done"
    assert rm.stays("Jacob Murphy signs Newcastle deal after Liverpool enquiry", "Newcastle United")
    assert not rm.stays("Jacob Murphy signs for Liverpool from Newcastle", "Newcastle United")


def test_opponent_is_not_a_destination_and_inter_miami_is_not_inter() -> None:
    from news_reliability import ClubIndex  # noqa: PLC0415
    ix = ClubIndex({"Real Sociedad": {"Real Sociedad"}, "Inter": {"Inter"}, "Inter Miami CF": {"Inter Miami CF"}, "Manchester Utd": {"Manchester United FC", "Manchester Utd"}})
    assert ix.find("Vinicius Junior shows signs of best form vs. Real Sociedad") == ["from:Real Sociedad"]
    assert ix.find("Luis Suárez Set to Extend Inter Miami Contract") == ["Inter Miami CF"]
    assert ix.find("Inter agree deal for Manu Koné") == ["Inter"]
    assert ix.find("Manchester United target Andrey Santos") == ["Manchester Utd"]                              # 정식 이름에만 FC 가 붙어 있어 못 찾았다
