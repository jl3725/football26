"""이적 소식 검증(src/news_verify.py) — 2026-12-29 '2024년 지엘린스키 기사가 INTER AGREED 로 떴다'."""
import datetime as dt
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]
import news_archive as na  # noqa: E402
import news_reliability as nr  # noqa: E402
import news_verify as nv  # noqa: E402
import rumor_map as rm  # noqa: E402

TODAY = dt.date(2026, 12, 29)
FACT = {"piotr zielinski": {"club": "Inter", "joined": "2024-07-01"}, "morgan whittaker": {"club": "Colorado Rapids", "joined": "2026-09-02"},
        "new man": {"club": "Inter", "joined": "2026-12-20"}}


def link(player="A B", to="Inter", stage="done", outlets=("X", "Y"), official=False, date="2026-12-27"):
    return {"key": rm.norm(player), "player": player, "from": "Z", "to": to, "stage": stage, "official": official, "agree": "",
            "news": [{"outlet": o, "date": date, "stage": stage, "link": f"u{i}"} for i, o in enumerate(outlets)]}


def test_inter_milan_is_inter():
    idx = nr.ClubIndex(*nr.club_names(pd.DataFrame({"club": []})))
    assert idx.find("CONFIRMED: Piotr Zieliński signs for Inter Milan", ["Piotr Zieliński"]) == ["Inter"]
    assert idx.find("AC Milan agree deal for Folarin Balogun", ["Folarin Balogun"]) == ["Milan"]


def test_already_there_is_not_a_signing():
    assert nv.contradicts("Piotr Zieliński", "Inter", "agreed", "2026-12-27", FACT)
    assert not nv.contradicts("Piotr Zieliński", "Inter", "agreed", "2026-12-27", FACT, "Inter agree contract extension with Zielinski")
    assert not nv.contradicts("Piotr Zieliński", "Milan", "agreed", "2026-12-27", FACT)
    assert not nv.contradicts("New Man", "Inter", "done", "2026-12-27", FACT)          # 며칠 전 입단 — 진짜 소식
    assert not nv.contradicts("Piotr Zieliński", "Inter", "talks", "2026-12-27", FACT)
    links = {1: link("Morgan Whittaker", "Colorado Rapids", official=True), 2: link("New Man", official=True)}
    assert nv.settle_old(links, FACT) == 1 and links[1]["settled"] and "settled" not in links[2]


def test_old_arrival_headline():
    terms = ("inter", "internazionale")
    assert nv.old_arrival("OFFICIAL: Piotr Zielinski signs for Inter", ["Piotr Zieliński"], "Inter", terms, "2026-12-27", FACT)
    assert not nv.old_arrival("Inter: Piotr Zielinski joins the injured list", ["Piotr Zieliński"], "Inter", terms, "2026-12-27", FACT)
    assert not nv.old_arrival("Piotr Zielinski signs new contract at Inter", ["Piotr Zieliński"], "Inter", terms, "2026-12-27", FACT)
    assert not nv.old_arrival("New Man signs for Inter", ["New Man"], "Inter", terms, "2026-12-27", FACT)


def test_needs_two_recent_outlets_or_official():
    assert nv.verified(link(), TODAY)
    assert not nv.verified(link(outlets=("X",)), TODAY) and not nv.verified(link(outlets=("X", "X")), TODAY)
    assert not nv.verified(link(date="2026-10-01"), TODAY)                              # 두 달 전 보도 둘 — 지금 소식이 아니다
    assert nv.verified(link(outlets=("X",), official=True), TODAY)


def test_ai_only_lowers():
    v = lambda **k: {"a b": {"ok": True, "stage": "talks", "to": "", "at": "2026-12-29", **k}}  # noqa: E731
    def run(lk, vd):
        nv.apply({1: lk}, vd, TODAY)
        return lk
    assert run(link(stage="done"), v())["stage"] == "talks"
    assert run(link(stage="interest"), v(stage="done"))["stage"] == "interest"          # 올리지 못한다
    assert run(link(stage="agreed"), v(stage="agreed", to="Roma"))["stage"] == "interest"      # 다른 행선지로 확인
    dropped = run(link(stage="talks"), v(ok=False, stage=""))
    assert dropped["unverified"] and dropped["stage"] == "rumour"
    assert run(link(stage="done", official=True), v(ok=False))["stage"] == "done"       # 공식 기록이 먼저
    assert run(link(stage="done"), v(at="2026-12-01"))["stage"] == "done"               # 낡은 판정은 안 쓴다


def test_parse_rejects_bad_answers():
    batch = [{"key": "a b", "h": "1", "dests": ["Inter", "Roma"]}, {"key": "c d", "h": "2", "dests": []}]
    got = nv.parse([{"i": 0, "ok": True, "stage": "agreed", "to": "Juventus", "why": "x"}, {"i": 1, "ok": True, "stage": "maybe"},
                    {"i": 9, "ok": True, "stage": "done"}, "?"], batch, "2026-12-29")
    assert list(got) == ["a b"] and got["a b"]["to"] == "" and got["a b"]["stage"] == "agreed"
    assert nv.parse(None, batch, "x") == {}


def test_stories_need_two_outlets():
    row = lambda p, s, st="talks", d="2026-12-27": {"player": p, "source": s, "stage": st, "date": d, "headline": f"{p} {s}", "origin": "Z", "dest": "Inter"}  # noqa: E731
    c = pd.DataFrame([row("A B", "X"), row("A B", "Y", "agreed"), row("C D", "X"), row("E F", "X", d="2026-11-01"), row("E F", "Y")])
    got = nv.stories(c, TODAY)
    assert [s["player"] for s in got] == ["A B"] and got[0]["dests"] == ["Inter"] and len(got[0]["heads"]) == 2


def test_archive_outlet_rumour_pages():
    forms = {("footballtransfers.com", "confirmed", "signs for")}
    assert na.hit("Transfer rumor: Ezequiel Schelotto from Inter Milan to Stoke City", "www.footballtransfers.com", forms)
    assert not na.hit("Transfer rumor: Ezequiel Schelotto from Inter Milan to Stoke City", "BBC", forms)
    assert not na.hit("Chelsea receive transfer proposal for €40m fighter", "www.footballtransfers.com", forms)


def test_rss_needs_a_verified_story():
    import api.main as M
    news = [{"title": "밀란, 발로건 협상", "published": "2026-12-27", "source": "A 외 2곳", "player": "Folarin Balogun", "tier": "talks", "outlets": 3, "official": False}]
    rss = [{"title": "발로건", "title_en": "Folarin Balogun agrees Milan move", "published": "2026-12-28", "source": "BBC", "tier": "agreed"},
           {"title": "가십", "title_en": "Tuesday's gossip: Kane to PSG", "published": "2026-12-28", "source": "BBC", "tier": "agreed"}]
    out = M._merge_wire(news, rss, 10)
    assert [b["title"] for b in out] == ["발로건", "밀란, 발로건 협상"] and out[0]["tier"] == "talks"


def test_badge_needs_proof():
    import api.main as M
    proof = {"u1": {"lk": {"stage": "talks"}}, "u2": {"lk": {"stage": "done"}}, "u3": {"lk": {"stage": "done", "settled": True}}}
    assert M._proven_stage("u0", "agreed", proof) == "" and M._proven_stage("u0", "talks", proof) == "talks"
    assert M._proven_stage("u1", "done", proof) == "talks" and M._proven_stage("u2", "agreed", proof) == "agreed"
    assert M._proven_stage("u3", "done", proof) == ""
