"""감독 소개 검증(src/manager_bio.py) — 2026-12-23 '포체티노가 맨유 감독인데 미국 대표팀 감독이라고 나온다'."""
from __future__ import annotations

import datetime as dt
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "src"), str(ROOT), str(ROOT / "scripts")]

import fetch_belgian_managers as fbm  # noqa: E402
import manager_bio as mb  # noqa: E402

CLUBS = mb.Clubs(
    {"Manchester Utd": ["Manchester Utd", "Manchester United F.C."], "Manchester City": ["Manchester City", "Manchester City F.C."],
     "Bournemouth": ["Bournemouth", "AFC Bournemouth"], "RB Leipzig": ["RB Leipzig", "RB Leipzig"], "Lommel": ["Lommel", "Lommel SK"],
     "New York City FC": ["New York City FC", "New York City FC"], "Lincoln City": ["Lincoln City", "Lincoln City F.C."],
     "Real Madrid": ["Real Madrid", "Real Madrid CF"], "Atlético Madrid": ["Atlético Madrid", "Atlético Madrid"],
     "Lecce": ["Lecce", "US Lecce"], "Feyenoord": ["Feyenoord", "Feyenoord Rotterdam"]},
    {"Manchester Utd": "맨체스터 유나이티드 FC", "Bournemouth": "AFC 본머스", "RB Leipzig": "RB 라이프치히"})


def st(club, s, e, role="", title=""):
    return {"club": club, "title": title or club, "start": s, "end": e, "role": role}


POCH = {"title": "Mauricio Pochettino", "photo": "",
        "ko": "마우리시오 포체티노는 아르헨티나의 축구 감독이자 전 축구 선수로, 현재 미국 축구 국가대표팀의 감독을 맡고 있다.",
        "en": "Mauricio Pochettino is an Argentine professional football manager and former footballer who is currently the head coach of "
              "Premier League club Manchester United.",
        "stints": [st("Chelsea", 2023, 2024), st("United States", 2024, 2026), st("Manchester United", 2026, None)]}


def test_club_names_do_not_match_a_neighbour() -> None:
    assert CLUBS.en("Manchester Utd", "head coach of Manchester United")
    assert not CLUBS.en("Manchester City", "head coach of Manchester United")          # 'manchester' 는 둘이 쓰는 낱말
    assert not CLUBS.en("Real Madrid", "manager of Atlético Madrid") and CLUBS.en("Atlético Madrid", "manager of Atletico Madrid")
    assert CLUBS.ko_in("Bournemouth", "현재 본머스의 감독") and not CLUBS.ko_in("Bournemouth", "현재 RB 라이프치히의 감독")


def test_wrong_club_sentence_never_shown() -> None:
    text, src = mb.choose("Manchester Utd", POCH, CLUBS)
    assert src == "en" and "Manchester United" in text                                 # 한국어 위키가 옛 팀 → 영어 위키
    text, src = mb.choose("Manchester Utd", {**POCH, "en": ""}, CLUBS)
    assert (text, src) == ("", "")                                                     # 맞는 글이 없으면 빈칸 — 틀린 글은 안 낸다
    ok = {**POCH, "ko": "마우리시오 포체티노는 아르헨티나의 축구 감독으로, 현재 맨체스터 유나이티드 FC의 감독을 맡고 있다."}
    assert mb.choose("Manchester Utd", ok, CLUBS)[1] == "ko"
    rose = {"ko": "마르코 로제는 독일의 축구 감독이다. 현재 RB 라이프치히의 축구 감독이다.", "en": "", "stints": []}
    text, src = mb.choose("Bournemouth", rose, CLUBS)
    assert "라이프치히" not in text


def test_sentence_split_keeps_club_names() -> None:
    s = mb.sentences("He is the head coach of Major League Soccer club St. Louis City SC. He played as a midfielder.")
    assert len(s) == 2 and s[0].endswith("St. Louis City SC.")


def test_intro_drops_nested_pronunciation_parens() -> None:
    from wiki_text import tidy_intro
    src = "주제 모리뉴(포르투갈어: José Mourinho, 발음: [ʒuˈzɛ moˈɾiɲu] ( ), 1963년 1월 26일~)는 포르투갈의 축구 지도자다. 현재 감독이다."
    assert tidy_intro(src) == "주제 모리뉴는 포르투갈의 축구 지도자다. 현재 감독이다."


def test_verdicts() -> None:
    assert mb.verdict("Manchester Utd", POCH, CLUBS) == "now"
    lee = {"en": "Lee Johnson is an English manager who is the currently head coach of New York City FC.",
           "stints": [st("Lommel", 2025, 2026), st("New York City FC", 2026, None)]}
    assert mb.verdict("Lommel", lee, CLUBS) == "left" and mb.verdict("New York City FC", lee, CLUBS) == "now"
    recent = {"en": "He is an English football manager who was most recently the manager of Belgian Pro League club Lommel.", "stints": []}
    assert mb.verdict("Lommel", recent, CLUBS) == "left"
    # 전임 대행이 '1군 코치'로 남은 것은 감독이 아니다(링컨 시티 피어슨)
    coach = {"en": "Shaun Pearson is currently first team coach at EFL Championship side Lincoln City.",
             "stints": [st("Lincoln City", 2026, None, "assistant"), st("Lincoln City", 2026, 2026, "caretaker")]}
    assert mb.verdict("Lincoln City", coach, CLUBS) == "ended"
    assert mb.verdict("Lecce", {"en": "He is an Italian football manager.", "stints": []}, CLUBS) == "unknown"


def test_change_needs_two_documents() -> None:
    docs = {"Lee Johnson (footballer)": {"en": "Lee Johnson is the head coach of New York City FC.", "stints": [st("New York City FC", 2026, None)]},
            "Pascal Jansen": {"en": "He was most recently the head coach of New York City FC.", "stints": []},
            "Eusebio Di Francesco": {"en": "He was most recently the head coach of Serie A club Lecce.", "stints": [st("Lecce", 2025, 2026)]}}
    ny, lecce, fey = ("MLS", "New York City FC"), ("SerieA", "Lecce"), ("Eredivisie", "Feyenoord")
    boxes = {ny: [{"name": "Lee Johnson", "title": "Lee Johnson (footballer)", "acting": False}],
             lecce: [{"name": "Eusebio Di Francesco", "title": "Eusebio Di Francesco", "acting": False}],
             fey: [{"name": "Sipke Hulshoff", "title": "Sipke Hulshoff", "acting": True}]}
    prof = {ny: {"name": "Pascal Jansen"}, lecce: {"name": "Vacant"}, fey: {"name": "Vacant"}}
    r = mb.resolve(prof, CLUBS, boxes, docs)
    assert r[ny]["name"] == "Lee Johnson" and r[ny]["changed_from"] == "Pascal Jansen"
    assert r[lecce]["name"] == ""                                                      # 구단 문서만 옛 감독 — 본인 문서가 떠났다고 함
    assert r[fey]["name"] == "Sipke Hulshoff" and r[fey]["acting"]                     # 공석 + 구단 문서의 대행
    # 둘 다 지금이라고 하면(공동 감독·위키 시차) 우리 것을 유지
    docs["Pascal Jansen"] = {"en": "He is the head coach of New York City FC.", "stints": [st("New York City FC", 2025, None)]}
    assert "changed_from" not in mb.resolve(prof, CLUBS, boxes, docs)[ny]


def test_registered_name_is_the_same_person() -> None:
    doc = {"full": "Ricardo Jorge Ferreira Pinto da Silva"}
    assert mb.is_alias("Ricardo Silva", doc)
    assert not mb.is_alias("Ricardo", doc) and not mb.is_alias("João Silva", doc) and not mb.is_alias("Ricardo Silva", {})
    was = {"club": "Famalicão", "start": 2026, "end": 2026, "role": "caretaker"}
    now = {"club": "Famalicão", "start": 2026, "end": None, "role": ""}
    assert mb.promoted([now], [was, now])
    assert not mb.promoted([now], [now]) and not mb.promoted([{**was, "end": None}], [was])


def test_change_record_survives_a_quiet_day() -> None:
    prev = {"name": "New", "changed_from": "Old", "changed_at": "2026-12-01"}
    r = {"name": "New"}
    mb.keep_change(r, prev, "2026-12-23")
    assert (r["changed_from"], r["changed_at"]) == ("Old", "2026-12-01")
    r = {"name": "Newer", "changed_from": "New"}
    mb.keep_change(r, prev, "2026-12-23")
    assert (r["changed_from"], r["changed_at"]) == ("New", "2026-12-23")


def test_change_rows_follow_the_current_manager() -> None:
    def row(t, a, b, kind="season", at="2026-12-22", ok="1"):
        return {"team": t, "previous_manager": a, "detected_manager": b, "change_type": kind, "detected_at": at, "accepted": ok}
    rows = [row("Feyenoord", "Robin van Persie", "Vacant"), row("Feyenoord", "Vacant", "Sipke Hulshoff", "interim", "2026-12-23", "true"),
            row("AZ", "Lee-Roy Echteld (interim)", "Lee-Roy Echteld"), row("Lyon", "A B", "C D"), row("Leuven", "Timmy Simons", "Dirk Kuijt", at="2026-12-01"), row("Leuven", "Dirk Kuijt", "Dirk Kuyt"), row("Ajax", "Óscar García", "Míchel"),
            row("Fulham", "Marco Silva", "X Y", ok=False), row("Lecce", "Eusebio Di Francesco", "Vacant"), row("La Louvière", "E S", "|league =")]
    now = {"Feyenoord": "Sipke Hulshoff", "AZ": "Lee-Roy Echteld", "Lyon": "E F", "Leuven": "Dirk Kuyt", "Ajax": "Michel", "Fulham": "X Y", "Lecce": "", "La Louvière": "G H"}
    got = {r["team"]: (r["previous_manager"], r["detected_manager"]) for r in mb.change_rows(rows, now)}
    assert got == {"Feyenoord": ("Robin van Persie", "Sipke Hulshoff"), "Ajax": ("Óscar García", "Michel"),
                   "Leuven": ("Timmy Simons", "Dirk Kuyt"), "Lecce": ("Eusebio Di Francesco", "Vacant")}


def test_started_is_never_the_detection_date() -> None:
    assert mb.started({"appointed": "18 November 2026", "change_detected_at": "2026-12-22"}) == ("2026-11-18", "2026.11.18")
    assert mb.started({"appointed": "Dec 2026", "appointed_date": "2026-12-15"}) == ("2026-12-15", "2026.12")
    assert mb.started({"appointed": "Jun 2026"}) == ("", "2026.6") and mb.started({"change_detected_at": "2026-12-22"}) == ("", "")


def test_change_log_keeps_the_file_columns(tmp_path) -> None:
    import csv

    from detect_manager_changes import in_season_rows
    from sync_manager_profiles import append_change_log
    f = tmp_path / "c.csv"
    f.write_text("detected_at,team,previous_manager,detected_manager,change_type,accepted,source\n2026-12-22,A,x,y,season,1,w\n", encoding="utf-8")
    append_change_log(f, [{"team": "B", "local": "p", "source": "q", "via": "wiki", "change_type": "interim"}], True)
    with f.open(encoding="utf-8", newline="") as fh:
        r = list(csv.DictReader(fh))[-1]
    assert (r["change_type"], r["accepted"], r["source"], r["detected_manager"]) == ("interim", "true", "wiki", "q")
    assert [x["team"] for x in in_season_rows(f)] == ["B"]


def test_headline_from_our_data() -> None:
    j = mb.prev_job("Manchester Utd", POCH, CLUBS)
    assert (j["club"], j["start"], j["end"]) == ("United States", 2024, 2026)
    p = {"name": "Mauricio Pochettino", "appointed": "18 November 2026", "club_ko": "맨체스터 유나이티드", "prev_job": {**j, "club_ko": "미국 대표팀"}}
    assert mb.headline(p, "Manchester Utd") == "맨체스터 유나이티드 감독 · 2026.11.18 부임 · 직전 미국 대표팀(2024~26)"
    assert mb.headline({"name": "X", "appointed": "Dec 2025", "prev_job": {"club": "Kasımpaşa", "start": 2025, "end": 2026}}, "Fenerbahçe") \
        == "Fenerbahçe 감독 · 직전 Kasımpaşa(2025~26)"                                  # 직전 팀을 떠난 해보다 이른 부임일은 버린다
    assert mb.headline({"name": "Mark Otten (a.i.)"}, "Utrecht") == "Utrecht 감독 대행"
    assert mb.headline({"name": "Y", "departed": True}, "Lommel") == ""
    assert mb.when("Jun 2026") == "2026.6" and mb.when("") == "" and mb.span(2018, 2018) == "2018" and mb.span(1999, 2001) == "1999~2001"


def test_korean_club_names() -> None:
    assert mb.ko_show("맨체스터 유나이티드 FC") == "맨체스터 유나이티드" and mb.ko_show("미국 축구 국가대표팀") == "미국 대표팀"
    both = {"파리 FC", "파리 생제르맹 FC", "PFC CSKA 모스크바"}
    assert mb.ko_show("파리 FC", both) == "파리 FC" and mb.ko_show("파리 생제르맹 FC", both) == "파리 생제르맹"
    assert mb.ko_show("PFC CSKA 모스크바") == "CSKA 모스크바" and mb.ko_show("PSV 에인트호번") == "PSV 에인트호번"
    assert mb.ko_show("페네르바흐체 SK (축구)", {"페네르바흐체 SK (축구)"}) == "페네르바흐체"


def test_infobox_title_tells_who_coaches() -> None:
    mls = "| manager_title = General Manager\n| manager = [[Jason Hernandez]]\n| coach = [[Brian Priske]]\n"
    assert fbm.infobox_manager(mls) == ("Brian Priske", "Brian Priske")
    assert fbm.infobox_coaches("| manager_title = Head coach\n| manager = [[Andreas Bjelland]] & [[Mikkel Jespersen]]\n")[1]["name"] == "Mikkel Jespersen"
    assert fbm.infobox_coaches("| manager = [[Leandro Pires]] (caretaker)\n")[0]["acting"]
    note = '| manager_title = Head Coach\n| manager = [[Philippe Clement]]{{efn|name="H"|In December, X took interim charge}}\n'
    assert fbm.infobox_coaches(note) == [{"name": "Philippe Clement", "title": "Philippe Clement", "acting": False}]
    assert fbm.infobox_coaches("| manager = Vacant\n") == [] and fbm.infobox_manager("| manager_title = Head coach\n| manager = \n") is None


def test_apply_and_audit(tmp_path, monkeypatch) -> None:
    prof = {"Watford": {"name": "Edward Iordănescu", "vacant": True, "vacant_since": "2026-11-20"},
            "Swansea City": {"name": "Ashley Williams", "photo_url": "http://a", "bio_ko": "옛 글", "source": "fotmob"}}
    w = mb.apply(prof["Watford"], {"name": "Edward Iordănescu", "title": "Edward Iordănescu", "bio_ko": "글"}, "2026-12-23")
    assert "vacant" not in w and w["bio_ko"] == "글"                                    # 새 감독이 왔는데 공석 표시가 남아 화면에서 사라졌던 것
    s = mb.apply(prof["Swansea City"], {"name": "Freyr Alexandersson", "title": "Freyr Alexandersson", "changed_from": "Ashley Williams",
                                        "changed_at": "2026-12-23", "photo": "http://b"}, "2026-12-23")
    assert s["name"] == "Freyr Alexandersson" and s["previous_name"] == "Ashley Williams" and s["bio_ko"] == "" and s["photo_url"] == "http://b"
    pf, store = tmp_path / "p.json", tmp_path / "bio.json"
    monkeypatch.setattr(mb, "LEAGUES", {"Championship": None})
    monkeypatch.setattr(mb, "data_path", lambda *a, **k: pf)
    monkeypatch.setattr(mb, "STORE", store)
    day = dt.date(2026, 12, 23)
    assert mb.audit(day)                                                               # 검증 기록이 없으면 알린다
    pf.write_text(json.dumps({"Watford": w}), encoding="utf-8")
    store.write_text(json.dumps({"checked": "2026-12-23", "people": {"Championship|Watford": {"name": "Edward Iordănescu", "bio_ko": "글"}}}), encoding="utf-8")
    assert mb.audit(day) == [] and "마지막" in mb.audit(day + dt.timedelta(days=5))[0]
    pf.write_text(json.dumps({"Watford": {**w, "bio_ko": "수집기가 다시 쓴 옛 글"}}), encoding="utf-8")
    assert "검증 안 된" in mb.audit(day)[0]


def test_head_coach_is_not_assistant() -> None:
    from translate import fix_terms
    assert fix_terms("who is the head coach of Liverpool", "리버풀의 수석 코치인 전 선수입니다.") == "리버풀의 감독인 전 선수입니다."
    keep = "토트넘의 수석 코치로 일했다."
    assert fix_terms("He was assistant head coach at Tottenham", keep) == keep and fix_terms("x", None) is None


def test_api_card_uses_verified_fields(monkeypatch) -> None:
    import api.main as m
    recs = {"A": {"name": "Vacant", "previous_name": "Old One"}, "B": {"name": "Gone", "departed": True}, "C": {"name": "Now", "vacant": True}}
    monkeypatch.setattr(m, "_manager_records", lambda lg="EPL": recs)
    assert set(m._managers("EPL")) == {"C"}
    assert m._manager_gap("A", "EPL") == {"state": "vacant", "previous": "Old One"}
    assert m._manager_gap("B", "EPL") == {"state": "departed", "previous": "Gone"} and m._manager_gap("C", "EPL") is None
