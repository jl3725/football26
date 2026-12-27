"""미리 만든 팀 화면(src/page_shelf.py) — 지금 데이터와 하나라도 다르면 쓰지 않는다(2026-12-28)."""
from __future__ import annotations

import asyncio
import gzip
import json
import os
import sqlite3
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT / "src"), str(ROOT / "scripts")]
import page_shelf as ps  # noqa: E402

NEWS: dict = {}
AR, CH = ps.key_of("/api/overview/Arsenal", "league=EPL"), ps.key_of("/api/overview/Chelsea", "league=EPL")


def rows(league, days):
    return [{"squad": t, "player": p, "expected_return": r, "match_date": "2026-12-27"} for t, p, r in NEWS.get(league, [])]


@pytest.fixture()
def shelf(tmp_path):
    NEWS.clear()
    NEWS["EPL"] = [("Chelsea", "A", "보도 BBC")]
    db, file = tmp_path / "football.db", tmp_path / "pages.db"
    db.write_bytes(b"db one")
    c = sqlite3.connect(file)
    c.execute("CREATE TABLE pages (key TEXT PRIMARY KEY, body BLOB, teams TEXT) WITHOUT ROWID")
    c.execute("CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT)")
    c.executemany("INSERT INTO pages VALUES (?,?,?)", [
        (AR, gzip.compress(b'{"team":"Arsenal"}'), json.dumps(["Arsenal", "Leeds United"])),
        (CH, gzip.compress(b'{"team":"Chelsea"}'), json.dumps(["Chelsea"]))])
    meta = {"db_sha": ps.sha256(db), "code_sig": "sig", "date": ps.kst_date(), "news": ps.news_sigs(rows, ["EPL"])}
    c.executemany("INSERT INTO meta VALUES (?,?)", [(k, json.dumps(v)) for k, v in meta.items()])
    c.commit()
    c.close()
    s = ps.Shelf(file)
    yield s, db
    s.close()


def ask(s, db, team="Arsenal"):
    b = s.get(f"/api/overview/{team}", "league=EPL", db)
    return json.loads(gzip.decompress(b))["team"] if b else None


def refresh(s, db, sig="sig", key=(1,)):
    return s.refresh(db, lambda: sig, key, rows, ["EPL"])


def test_serves_only_after_check_and_only_known_pages(shelf) -> None:
    s, db = shelf
    assert ask(s, db) is None and s.stale(db, (1,))                     # 확인 전엔 안 보낸다
    assert refresh(s, db) and not s.stale(db, (1,))
    assert ask(s, db) == "Arsenal" and ask(s, db, "Chelsea") == "Chelsea"
    assert ask(s, db, "Fulham") is None
    assert s.get("/api/overview/Arsenal", "comp=all&league=EPL", db) is None   # 다른 조건은 다른 화면
    assert ps.key_of("/x", "b=2&a=1") == ps.key_of("/x", {"a": 1, "b": 2})


def test_not_used_when_db_code_or_day_differs(shelf, monkeypatch) -> None:
    s, db = shelf
    assert not refresh(s, db, sig="other") and ask(s, db) is None       # 다른 코드로 만든 것
    s.tried = ()
    assert refresh(s, db) and ask(s, db) == "Arsenal"
    db.write_bytes(b"db two")                                           # 크기까지 같은 다른 DB
    os.utime(db, (1, 1))
    assert ask(s, db) is None and s.stale(db, (1,))                     # 바뀌자마자(다시 확인하기 전에도) 안 쓴다
    assert not refresh(s, db) and ask(s, db) is None
    db.write_bytes(b"db one")
    assert refresh(s, db) and ask(s, db) == "Arsenal"
    monkeypatch.setattr(ps, "kst_date", lambda now=None: "2099-01-01")  # 한국 날짜가 넘어감 — 'D-3' 같은 말이 틀려진다
    assert ask(s, db) is None and s.status()["ready"] is False


def test_news_injury_change_drops_only_related_teams(shelf) -> None:
    s, db = shelf
    assert refresh(s, db)
    NEWS["EPL"] = [("Chelsea", "A", "보도 BBC"), ("Leeds United", "B", "보도 Sky")]   # 아스날의 다음 상대에 새 부상 보도
    assert s.stale(db, (2,)) and refresh(s, db, key=(2,))
    assert ask(s, db) is None and ask(s, db, "Chelsea") == "Chelsea"
    NEWS["EPL"] = []                                                    # 있던 보도가 빠져도 바뀐 것
    assert refresh(s, db, key=(3,))
    assert ask(s, db) == "Arsenal" and ask(s, db, "Chelsea") is None

    def broken(league, days):
        raise RuntimeError("news")
    assert not s.refresh(db, lambda: "sig", (4,), broken, ["EPL"]) and ask(s, db, "Arsenal") is None   # 못 세면 안 쓴다


def test_middleware_sends_ready_page_or_passes_through(shelf) -> None:
    s, db = shelf
    calls = []

    async def app(scope, receive, send):
        calls.append(scope["path"])
        await send({"type": "http.response.start", "status": 200, "headers": []})
        await send({"type": "http.response.body", "body": b"live"})
    mw = ps.Middleware(app, db, lambda: (1,), lambda: refresh(s, db), s)

    def call(path, headers=(), method="GET"):
        got = {"h": {}, "b": b""}

        async def send(m):
            if m["type"] == "http.response.start":
                got["h"] = dict(m["headers"])
            else:
                got["b"] += m["body"]
        asyncio.run(mw({"type": "http", "method": method, "path": path, "query_string": b"league=EPL", "headers": list(headers)}, None, send))
        return got
    refresh(s, db)
    a = call("/api/overview/Arsenal", [(b"accept-encoding", b"gzip, br")])
    assert a["h"][b"content-encoding"] == b"gzip" and json.loads(gzip.decompress(a["b"])) == {"team": "Arsenal"}
    assert int(a["h"][b"content-length"]) == len(a["b"]) and a["h"][b"x-page"] == b"ready"
    b = call("/api/overview/Arsenal")
    assert b"content-encoding" not in b["h"] and json.loads(b["b"]) == {"team": "Arsenal"} and not calls
    assert call("/api/overview/Fulham")["b"] == b"live" and call("/api/overview/Arsenal", method="HEAD")["b"] == b"live"


def test_recap_picks_follow_home_card_rule() -> None:
    def m(i, comp, big, goals=2, d=0, ovr=80, upset=""):
        return {"event_id": i, "comp_code": comp, "big": big, "upset": upset, "d_day": d,
                "home": {"goals": goals, "ovr": ovr}, "away": {"goals": 0, "ovr": 70}}
    got = ps.recap_picks([m(1, "eng.1", 60), m(2, "eng.1", 55), m(3, "esp.1", 30), m(4, "ger.1", 30, upset="이변"), m(None, "ita.1", 99),
                          m(5, "ita.1", 40, d=-2)], n=4)
    assert got == [("1", "eng.1"), ("4", "ger.1"), ("3", "esp.1"), ("5", "ita.1")]   # 리그마다 하나씩, 지난 날일수록 뒤로
    assert ps.recap_picks([m(1, "eng.1", 60), m(2, "eng.1", 55)], n=4) == [("1", "eng.1"), ("2", "eng.1")]


def test_pages_travel_with_the_data_release(tmp_path, monkeypatch) -> None:
    import publish_data as pub
    monkeypatch.setattr(pub, "ROOT", tmp_path)
    assert pub.pages_date() == "" and pub.PAGES not in pub.db_group()
    p = tmp_path / pub.PAGES
    p.parent.mkdir(parents=True)
    c = sqlite3.connect(p)
    c.execute("CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT)")
    c.execute("INSERT INTO meta VALUES ('date', '\"2026-12-28\"')")
    c.commit()
    c.close()
    assert pub.pages_date() == "2026-12-28" and pub.PAGES in pub.db_group()


@pytest.mark.skipif(not (ROOT / "data" / "football.db").exists(), reason="서버 DB 필요(scripts/build_db.py)")
def test_built_page_equals_live_answer(tmp_path) -> None:
    """실제로 만들어 보고(리눅스 = fork · 윈도 = spawn), 서버가 그 자리에서 계산한 답과 같은지."""
    import api.main as M
    out = ps.build(tmp_path / "pages.db", leagues=["DanishSuperliga"], procs=2, budget=100, home=False, names=("overview", "influence"))
    assert out["skipped"] == 0 and out["pages"] == 2 * out["leagues"][0]["teams"] >= 20
    s = ps.Shelf(tmp_path / "pages.db")
    from code_sig import code_sig
    assert s.refresh(M.ds.DB_PATH, code_sig, (1,), M._news_injury_rows, M.ds.available_leagues()) and not s.changed
    team = str(M.ds.read_table("standings", league="DanishSuperliga")["squad"].iloc[0])
    for name in ("overview", "influence"):
        got = s.get(f"/api/{name}/{team}", "league=DanishSuperliga", M.ds.DB_PATH)
        assert json.loads(gzip.decompress(got)) == json.loads(ps.fetch(M.app, f"/api/{name}/{team}", {"league": "DanishSuperliga"})), name
    s.close()
