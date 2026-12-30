"""ARENA 특별 카드 — 기간 계산·자리 채우기·구단 제한·발행 기록 보존."""
import datetime as dt
import json

import pandas as pd

import arena_special as sp

POS = ["GK", "LB", "CB", "RB", "DM", "CM", "AM", "LW", "ST", "RW"]


def test_span_weeks_and_months():
    d = dt.date
    assert sp.span("form", [], d(2026, 12, 22)) == ("2026-12-15", "2026-12-21")                       # 화요일 → 지난 화~월
    assert sp.span("form", [], d(2026, 12, 28)) == ("2026-12-15", "2026-12-21")                       # 월요일은 아직 끝나지 않은 주
    old = [{"kind": "form", "to": "2026-12-21"}]
    assert sp.span("form", old, d(2026, 12, 25)) is None
    assert sp.span("form", old, d(2027, 1, 5)) == ("2026-12-22", "2027-01-04")                        # 건너뛴 주는 합친다
    assert sp.span("month", [], d(2027, 1, 1)) == ("2026-12-01", "2026-12-31")
    assert sp.span("month", [{"kind": "month", "to": "2026-12-31"}], d(2027, 1, 20)) is None
    assert (sp.tag_of("form", "2026-12-21"), sp.tag_of("form", "2027-01-04"), sp.tag_of("month", "2026-12-31")) == ("DEC W3", "JAN W1", "DECEMBER")


def make(n=6):
    pool = [{"id": f"{p}{c}", "name": f"{p} {c}", "club": f"C{c}", "lg": "EPL", "ovr": 80, "pos": p, "at": {"CM": 74, p: 80}, "nat": "", "age": 25, "photo": ""} for c in range(n) for p in POS]
    rows = [{"match_id": f"{w}{x['club']}", "date": day, "squad": x["club"], "opponent": f"C{(int(x['club'][1:]) + 1) % n}", "home_away": "home", "player": x["name"], "minutes": 90, "rating": base + int(x["club"][1:]) * .3, "goals": 1, "assists": 0}
            for x in pool for w, day, base in (("a", "2026-12-08", 6.5), ("b", "2026-12-16", 7.0))]
    hist = pd.DataFrame([{"date": "2026-10-14", "squad": x["club"], "player": x["name"], "ovr": 78} for x in pool])
    return pool, pd.DataFrame(rows), hist


def test_build_fills_eighteen_and_keeps_then():
    pool, r, h = make()
    x = sp.build("form", "2026-12-15", "2026-12-21", pool, r, h, {("C5", "2026-12-16"): 0}, "2026-12-22")
    c = x["cards"]
    assert x["key"] == "f2026-12-21" and len(c) == 18 and sum(k["first"] for k in c) == 11
    assert [k["pos"] for k in c[:5]] == ["GK", "LB", "CB", "CB", "RB"] and len({k["id"] for k in c}) == 18
    assert max(pd.Series([k["club"] for k in c]).value_counts()) <= 3
    assert all(k["ovr"] == 78 and k["at"][k["pos"]] == 78 and k["up"] == (2 if k["first"] else 1) and k["on"] == "2026-12-16" for k in c)      # 그때 OVR, 그 주의 경기
    assert c[0]["club"] == "C5" and c[0]["cs"] == 1 and c[0]["rank"] == 1
    assert json.loads(json.dumps(x)) == x


def test_winter_week_is_issued_but_international_break_is_not():
    """12월 마지막 주(후보 328명 — 226명이 프리미어리그)는 내고, 대표팀 기간(3~27명)은 합친다."""
    assert 27 < sp.MIN_POOL <= 226
    x = next(i for i in sp.load() if i["key"] == "f2026-12-28")
    assert (x["tag"], x["from"], x["of"]) == ("DEC W4", "2026-12-22", 328) and sum(c["lg"] == "EPL" for c in x["cards"]) >= 9


def test_ready_counts_team_matches():
    _, r, _ = make(4)
    s = pd.DataFrame([{"squad": f"C{i}", "date": "2026-12-17", "status": "completed"} for i in range(4)] + [{"squad": "C0", "date": "2026-12-20", "status": "completed"}, {"squad": "Z", "date": "2026-12-16", "status": "completed"}])
    assert sp.ready(r, s, "2026-12-15", "2026-12-21") == .8                                            # 하루 어긋난 날짜는 같은 경기, 평점을 받지 않는 팀은 뺀다


def test_photos_do_not_touch_issue(tmp_path, monkeypatch):
    f, p = tmp_path / "s.json", tmp_path / "p.json"
    f.write_text(json.dumps({"issues": [{"key": "f1", "cards": [{"id": "7"}, {"id": "8"}]}]}), encoding="utf-8")
    p.write_text(json.dumps({"f1:7": "/arena/p/7.webp"}), encoding="utf-8")
    monkeypatch.setattr(sp, "FILE", f)
    monkeypatch.setattr(sp, "PHOTOS", p)
    assert sp.public()[0]["cards"] == [{"id": "7", "pic": "/arena/p/7.webp"}, {"id": "8"}] and "pic" not in json.dumps(sp.load())


def test_issues_file_is_sound():
    """저장된 호 — 열쇠가 겹치지 않고 카드 18장, 선발 11."""
    xs = sp.load()
    assert len({i["key"] for i in xs}) == len(xs)
    assert all(len(i["cards"]) == 18 and sum(c["first"] for c in i["cards"]) == 11 and i["from"] <= i["to"] for i in xs)


def test_audit_speaks_only_when_matches_were_played():
    """합치는 기간을 넘겨 발행이 없고 그 사이 경기가 충분할 때만 알린다 — 시즌이 쉬는 때는 조용."""
    import datetime as dt
    xs = [{"kind": "form", "to": "2026-12-21"}]
    many = pd.DataFrame([{"squad": "A", "player": f"p{i}", "date": "2026-12-28", "minutes": 90} for i in range(sp.MIN_POOL)])
    assert sp.audit(dt.date(2027, 1, 10), xs, many) == []
    assert len(sp.audit(dt.date(2027, 1, 20), xs, many)) == 1
    assert sp.audit(dt.date(2027, 1, 20), xs, many.head(10)) == []
