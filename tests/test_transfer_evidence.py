"""이적설 단계를 증거로(src/rumor_map) — 공식 이적 기록 · 서로 다른 매체 수 · 제목의 유보 표현(src/news_classify.stage_cap)."""
from __future__ import annotations

import datetime as dt
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "scripts")]

import news_classify as nc  # noqa: E402
import rumor_map as rm  # noqa: E402

TODAY = dt.date(2027, 1, 10)


def _claim(player, dest, stage, source, headline="Arsenal sign new striker", origin="Real Madrid"):
    return {"player": player, "origin": origin, "dest": dest, "stage": stage, "source": source, "journalists": "",
            "date": "2027-01-08", "link": f"https://x/{source}/{player}/{dest}", "headline": headline}


def _links(claims, official=None, rel=lambda s: 1.0):
    return rm.collect([], claims, lambda n, hint=None: n, rel, TODAY, official=official)


def test_one_outlet_is_talks_two_outlets_done() -> None:
    """확정·합의는 서로 다른 매체 둘부터 — 한 매체의 '확정'만으로 초록 '합의'가 붙던 것을 협상으로(2026-12-29, settle)."""
    one = _links([_claim("A Player", "Arsenal", "done", "Outlet1")])
    assert one[("a player", "Arsenal")]["stage"] == "talks"
    two = _links([_claim("A Player", "Arsenal", "done", "Outlet1"), _claim("A Player", "Arsenal", "done", "Outlet2")])
    lk = two[("a player", "Arsenal")]
    assert lk["stage"] == "done" and lk["evidence"] == {"official": False, "outlets": 2, "sources": 2, "support": 2.0}
    same = _links([_claim("A Player", "Arsenal", "done", "Outlet1"), _claim("A Player", "Arsenal", "done", "Outlet1")])
    assert same[("a player", "Arsenal")]["stage"] == "talks"           # 같은 매체 기사 여러 건은 한 표


def test_weak_outlet_and_denials() -> None:
    weak = _links([_claim("B", "Chelsea", "done", "Tabloid")], rel=lambda s: 0.6)
    assert weak[("b", "Chelsea")]["stage"] == "talks"
    den = _links([_claim("C", "Chelsea", "denied", "Outlet1")])
    assert den[("c", "Chelsea")]["stage"] == "denied"


def test_official_record_and_moved_elsewhere() -> None:
    claims = [_claim("Nusa", "Arsenal", "agreed", "O1", origin="RB Leipzig"), _claim("Nusa", "Chelsea", "talks", "O2", origin="RB Leipzig")]
    off = {"nusa": {"Arsenal": {"fee": "€60m", "from": "RB Leipzig", "league": "EPL"}}}
    links = _links(claims, official=off)
    a, c = links[("nusa", "Arsenal")], links[("nusa", "Chelsea")]
    assert a["stage"] == "done" and a["official"] is True
    assert c["moved_to"] == "Arsenal" and not c["official"]
    tm = rm.team_map("Chelsea", links, roster=set())
    assert all(x["player"] != "Nusa" for x in tm["in"])               # 이미 옮긴 선수는 첼시 진행 중 목록에서 빠짐
    namesake = _links(claims, official={"nusa": {"Arsenal": {"fee": "", "from": "Molde", "league": "EPL"}}})
    assert namesake[("nusa", "Arsenal")]["official"] is False          # 출발 클럽이 다르면 동명이인


def test_hedged_headlines_are_not_done() -> None:
    for h in ["Arsenal ‘urged’ to sign Erling Haaland as ‘rigged’ FA Cup draw questioned",
              "Vinicius Junior plan for Arsenal January transfer confirmed",
              "Arsenal suffer major Antonio Nusa transfer blow as RB Leipzig chief confirms final decision",
              "Arsenal transfer push for £83m 'next Julian Alvarez' decided as deal signed",
              "Could Arsenal complete the deal?"]:
        assert nc.stage_cap(h, "done") in ("interest", "talks"), h
    for h, st in [("Official: Ozan Tufan joins Hull City", "done"), ("Fabrizio Romano: here we go! Nusa to Arsenal", "done"),
                  ("Arsenal agree to January move per report", "agreed")]:
        assert nc.rule_stage(h) == st, h
    links = _links([_claim("V", "Arsenal", "done", "O1", headline="Vinicius Junior plan for Arsenal January transfer confirmed"),
                    _claim("V", "Arsenal", "done", "O2", headline="Arsenal ‘urged’ to sign Vinicius")])
    assert links[("v", "Arsenal")]["stage"] == "interest"              # 이미 쌓인 주장도 읽을 때 낮춘다


def test_official_moves_window_and_calendar_league() -> None:
    t = pd.DataFrame([
        {"squad": "Arsenal", "season_id": 2026, "window": "winter", "direction": "in", "player": "P In", "club": "Lille", "fee_text": "€30m"},
        {"squad": "Arsenal", "season_id": 2026, "window": "winter", "direction": "in", "player": "P Back", "club": "Porto", "fee_text": "End of loan"},
        {"squad": "Arsenal", "season_id": 2026, "window": "winter", "direction": "out", "player": "P Out", "club": "Al-Hilal SFC", "fee_text": "€20m"},
        {"squad": "Arsenal", "season_id": 2026, "window": "summer", "direction": "in", "player": "Old", "club": "X", "fee_text": "€1m"},
    ])
    win = {"season_id": 2026, "window": "winter", "is_open": True}
    m = rm.official_moves({"EPL": t}, win, canon=lambda n: {"Al-Hilal SFC": "Al-Hilal"}.get(n))
    assert set(m) == {"p in", "p out"} and "Al-Hilal" in m["p out"] and m["p in"]["Arsenal"]["from"] == "Lille"
    mls = t.assign(squad="Columbus Crew")
    assert rm.official_moves({"MLS": mls}, win) == {}                   # MLS 겨울 창 = 다음 해 시즌 행


class _Sess:
    def __init__(self):
        self.q = []

    def run(self, cypher, **kw):
        self.q.append((cypher, kw))

        class _R:
            def single(self_inner):
                return {"n": 0}
        return _R()


def test_kg_sync_transfers_writes_evidence_without_history(monkeypatch) -> None:
    import build_kg as kg
    row = {"pid": "tm:1", "name": "Nusa", "to": "Arsenal", "heat": 90, "stage": "done", "prob": None, "news": 3,
           "outlets": ["O1"], "last": "2027-01-08", "official": True, "support": 2.0, "n_outlets": 3, "moved_to": ""}
    monkeypatch.setattr(kg, "_rumor_base", lambda: (None, {}, []))
    monkeypatch.setattr(kg, "_load_rumor_links", lambda n2p, base: [row])
    monkeypatch.setattr(kg, "_load_claims", lambda n2p, base: {"claims": [], "nodes": [], "reports": [], "writes": []})
    called = []
    monkeypatch.setattr(kg, "_rumor_history", lambda rumors: called.append(1) or [])
    s = _Sess()
    n = kg.sync_transfers(s, {}, history=False, run="R1")
    linked = [q for q in s.q if "LINKED_TO" in q[0]]
    assert n["rumors"] == 1 and not called
    assert linked and "l.official=r.official" in linked[0][0] and linked[0][1]["run"] == "R1"


def test_syndicated_reports_count_once() -> None:
    # 같은 원 보도를 옮긴 기사(인용부호 · '보도에 따르면')는 매체가 달라도 한 표 — 확정 두 표가 안 된다
    cl = [_claim("N", "Arsenal", "done", f"Outlet{i}", headline=h) for i, h in enumerate([
        "Arsenal 'complete' Nusa deal", "Arsenal ‘complete’ Nusa move – top source", "Nusa joins Arsenal per report"])]
    lk = _links(cl)[("n", "Arsenal")]
    assert lk["stage"] == "agreed" and lk["evidence"]["outlets"] == 3 and lk["evidence"]["sources"] == 1
    lk2 = _links(cl + [_claim("N", "Arsenal", "done", "Independent", headline="Nusa signs for Arsenal")])[("n", "Arsenal")]
    assert lk2["stage"] == "done"                                       # 직접 보도 하나 + 옮긴 보도 한 표 = 둘


def test_personal_terms_and_block() -> None:
    cl = [_claim("N", "Arsenal", "agreed", "Dave", headline="Arsenal agree terms in principle with Antonio Nusa but Leipzig block January move"),
          _claim("N", "Arsenal", "agreed", "Mirror", headline="Arsenal and Antonio Nusa 'reach agreement' as RB Leipzig chief speaks out")]
    lk = _links(cl)[("n", "Arsenal")]
    assert lk["stage"] == "agreed" and lk["agree"] == "personal" and lk["blocked"] is True
    club = _links([_claim("M", "Chelsea", "agreed", o, headline="Chelsea and Brighton agree fee for winger") for o in ("BBC", "Sky Sports")])[("m", "Chelsea")]
    assert club["agree"] == "club" and club["blocked"] is False
    assert nc.agree_kind("Arsenal agree personal terms with striker") == "personal"


def test_fans_and_message_hedges() -> None:
    assert nc.stage_cap("Arsenal fans ‘agree’ on £66m January transfer", "agreed") == "interest"
    assert nc.stage_cap("Antonio Nusa sends official transfer message to Arsenal", "done") == "interest"


def test_official_move_and_set_to_are_not_done():
    """2026-12-28 홈 이적 소식: '공식 절차 준비 중'이 DONE 이었다. '공식 제안'·'곧 이적'은 끝난 일이 아니다."""
    import news_classify as nc
    for h in ("Liverpool prepare official move for Barcelona star", "Chelsea make official move to sign €100m Arsenal target",
              "Lille president Olivier Letang confirms Fenerbahçe bid for Ayase Ueda", "Newcastle United have joined the race to sign 17-year-old wonderkid"):
        assert nc.stage_cap(h, "done") == "talks", h
    for h in ("David Neres set to leave Napoli in January", "Real Madrid finalising JJ Gabriel signing", "Toronto FC set to name Brian Priske head coach"):
        assert nc.stage_cap(h, "done") == "agreed", h
    for h in ("OFFICIAL: Breel Embolo joins Schalke 04", "Here we go! Yosha Vagnoman to Stuttgart, confirmed", "Arsenal confirm signing of Illan Meslier"):
        assert nc.stage_cap(h, "done") == "done", h


def test_same_story_across_leagues_is_one_line():
    import api.main as M
    a, b, c = ({"title": "리버풀, 바르셀로나 스타 영입 추진", "source": "Football365 외 4곳", "league": "EPL"},
               {"title": "리버풀, 바르셀로나 스타 영입 추진", "source": "Football365 외 13곳", "league": "LaLiga"},
               {"title": "브릴 엠볼로, 샬케 입단", "source": "BBC", "league": "Bundesliga"})
    assert M._one_story([a, c, b]) == [c, b]
