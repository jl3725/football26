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
    c.execute("CREATE TABLE pages (key TEXT, day TEXT, body BLOB, teams TEXT, PRIMARY KEY (key, day))")
    c.execute("CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT)")
    c.executemany("INSERT INTO pages VALUES (?,?,?,?)", [
        (AR, "", gzip.compress(b'{"team":"Arsenal"}'), json.dumps(["Arsenal", "Leeds United"])),
        (CH, ps.kst_date(), gzip.compress(b'{"team":"Chelsea"}'), json.dumps(["Chelsea"]))])
    meta = {"db_sha": ps.sha256(db), "code_sig": "sig", "date": ps.kst_date(), "days": {ps.kst_date(): ps.news_sigs(rows, ["EPL"])}}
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


def test_evening_build_carries_tomorrow(shelf, monkeypatch) -> None:
    """자정이 지나면 배포본 없이도 '내일' 화면으로 — 날이 바뀌어 기간에서 빠진 부상 보도는 내일 지문이 이미 알고 있다."""
    import datetime as dt
    s, db = shelf
    c = sqlite3.connect(s.file)
    c.execute("INSERT INTO pages VALUES (?,?,?,?)", (CH, "2099-01-01", gzip.compress(b'{"team":"Chelsea D-2"}'), json.dumps(["Chelsea"])))
    c.execute("UPDATE meta SET v = ? WHERE k = 'days'", (json.dumps({ps.kst_date(): ps.news_sigs(rows, ["EPL"]), "2099-01-01": {}}),))
    c.commit()
    c.close()
    assert refresh(s, db) and ask(s, db, "Chelsea") == "Chelsea" and s.status()["until"] == "2099-01-01"
    monkeypatch.setattr(ps, "kst_date", lambda now=None: "2099-01-01")
    assert ask(s, db) == "Arsenal" and ask(s, db, "Chelsea") == "Chelsea D-2"   # 두 날 같은 화면은 한 벌 · 다른 화면은 내일 것
    NEWS["EPL"] = []                                                    # 어제 보도가 사흘을 넘겨 빠졌다
    assert s.stale(db, (1,)) and refresh(s, db) and not s.changed and not s.stale(db, (1,))
    assert ask(s, db, "Chelsea") == "Chelsea D-2"
    monkeypatch.setattr(ps, "kst_date", lambda now=None: "2099-01-02")  # 담지 않은 날
    assert ask(s, db) is None and refresh(s, db) and ask(s, db) is None
    at = lambda h: ps.days_for(dt.datetime(2026, 12, 28, h, 0, tzinfo=dt.timezone.utc))  # noqa: E731
    assert at(5) == ["2026-12-28"] and at(6) == ["2026-12-28", "2026-12-29"]     # 한국 15시부터
    assert at(13) == ["2026-12-28", "2026-12-29"] and at(15) == ["2026-12-29"]   # 22시 배포본 · 자정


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


def test_server_without_news_trusts_the_build(shelf) -> None:
    """막 뜬 서버는 뉴스를 몇 분 뒤에 받는다 — 그동안 보도가 있던 팀 화면을 버리지 않는다(2026-12-28 첫 배포에서 25팀)."""
    s, db = shelf
    NEWS.clear()                                                        # 뉴스 파일이 없어 보도 0건
    assert refresh(s, db, key=()) and not s.stale(db, ())
    assert ask(s, db, "Chelsea") == "Chelsea" and not s.changed
    assert s.stale(db, (5,)) and refresh(s, db, key=(5,)) and ask(s, db, "Chelsea") is None   # 뉴스가 오면 그때 센다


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


def test_news_key_is_empty_until_news_arrives(tmp_path, monkeypatch) -> None:
    import api.main as M
    monkeypatch.setattr(M.ds, "NEWS_VIEW_PATH", tmp_path / "news_view.db")
    assert M._news_key() == ()                                          # 뉴스 표가 없으면 서버 DB 시각으로 대신하지 않는다
    (tmp_path / "news_view.db").write_bytes(b"x")
    assert M._news_key()[1] == M._today_kst().isoformat() and M._news_key()[0] > 0


def test_server_start_runs_the_warm_up(monkeypatch) -> None:
    """서버가 뜰 때 데우기와 데이터 자동 받기가 시작되나 — 시작 표시가 옆 함수로 옮겨 붙어 운영이 새 데이터를 못 받을 뻔했다(2026-12-28)."""
    import threading

    import api.main as M
    import live_sync
    assert [f.__name__ for f in M.app.router.on_startup] == ["_warm_up"]
    started, threads = [], []
    monkeypatch.setattr(live_sync, "start", lambda: started.append(1))
    monkeypatch.setattr(live_sync, "_ON_TICK", [])
    monkeypatch.setattr(live_sync, "_ON_DB_SWAP", [])
    monkeypatch.setattr(threading, "Thread", lambda *a, **k: type("T", (), {"start": lambda self: threads.append(k.get("name"))})())
    M._warm_up()
    assert started == [1] and threads == ["warm-up"] and live_sync._ON_TICK == [M._keep_home] and len(live_sync._ON_DB_SWAP) == 1


def test_home_pages_know_the_teams_inside() -> None:
    body = json.dumps({"results": [{"home": {"team": "Arsenal"}, "away": {"team": "Leeds United"}, "comp": "EPL"}], "note": "Chelsea wins"}).encode()
    assert json.loads(ps._names_in(body, {"Arsenal", "Leeds United", "Chelsea"})) == ["Arsenal", "Leeds United"]   # 이름 칸만


def test_home_is_computed_only_when_no_ready_page(shelf, monkeypatch) -> None:
    """자정 뒤·뉴스로 빠졌을 때만 서버가 1분마다 채운다 — 미리 만든 것이 있으면 계산하지 않는다."""
    import api.main as M
    ran = []
    for name in ("hub_pulse", "fixtures", "prediction_league", "home", "calendar", "league_lab", "league_window_map"):
        monkeypatch.setattr(M, name, lambda _n=name, **k: ran.append((_n, k)))
    monkeypatch.setattr(M, "_hub_leagues", lambda: ["EPL", "LaLiga"])
    # 이적 지도 — 창이 열렸거나 2주 안에 열리는 리그만(그때만 첫 화면에 온다)
    monkeypatch.setattr(M, "_league_window", lambda lg: {"is_open": lg == "EPL", "days": {"EPL": 20, "LaLiga": 4}.get(lg, 60)})
    ready = {"/api/hub/pulse", "/api/league-lab/EPL"}
    monkeypatch.setattr(ps.SHELF, "has", lambda path, query, db: path in ready)
    M._keep_home()
    assert [n for n, _ in ran[:5]] == ["fixtures", "prediction_league", "home", "calendar", "league_lab"] and ran[4][1] == {"league": "LaLiga"}
    # 리그 홈은 뉴스가 들어 있어 미리 못 만든다 — 큰 리그만 방문자보다 먼저, 시간 상한을 넘으면 다음 차례에
    from leagues import is_lite
    big = [x for x in M._LEAGUE_LEVEL if not is_lite(x)]
    assert [r for r in ran[5:] if r[0] == "home"] == [("home", {"league": x}) for x in big] and len(big) >= 8
    assert [r[1]["league"] for r in ran if r[0] == "league_window_map"] == [x for x in big if x in ("EPL", "LaLiga")]
    ran.clear()
    monkeypatch.setattr(M, "KEEP_SEC", -1.0)
    M._keep_home()
    assert [k for n, k in ran if n == "home"] == [{}]
    s, db = shelf
    refresh(s, db)
    assert s.has("/api/overview/Arsenal", "league=EPL", db) and not s.has("/api/overview/Fulham", "league=EPL", db) and s.hits == 0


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
    out = ps.build(tmp_path / "pages.db", leagues=["DanishSuperliga"], procs=2, budget=100, home=False, names=("overview", "influence"),
                   days=[ps.kst_date()])
    assert out["skipped"] == 0 and out["pages"] == 2 * out["leagues"][0]["teams"] >= 20
    s = ps.Shelf(tmp_path / "pages.db")
    from code_sig import code_sig
    assert s.refresh(M.ds.DB_PATH, code_sig, (1,), M._news_injury_rows, M.ds.available_leagues()) and not s.changed
    team = str(M.ds.read_table("standings", league="DanishSuperliga")["squad"].iloc[0])
    for name in ("overview", "influence"):
        got = s.get(f"/api/{name}/{team}", "league=DanishSuperliga", M.ds.DB_PATH)
        assert json.loads(gzip.decompress(got)) == json.loads(ps.fetch(M.app, f"/api/{name}/{team}", {"league": "DanishSuperliga"})), name
    s.close()


@pytest.mark.skipif(not (ROOT / "data" / "football.db").exists(), reason="서버 DB 필요(scripts/build_db.py)")
def test_tomorrow_page_equals_tomorrows_answer(tmp_path, monkeypatch) -> None:
    """내일 것으로 담은 화면 = 내일이 됐을 때 서버가 계산할 답(D-1 이 하루 줄어 있다)."""
    import datetime as dt

    import api.main as M
    import kst
    import live_sync
    lg, day = "DanishSuperliga", (kst.clock() + dt.timedelta(days=1)).isoformat()
    out = ps.build(tmp_path / "pages.db", leagues=[lg], procs=2, budget=100, home=False, names=("overview", "squad"), days=[ps.kst_date(), day])
    n = out["leagues"][0]["teams"]
    assert out["skipped"] == 0 and out["pages"] == 2 * n and 2 * n <= out["stored"] <= 4 * n
    team = str(M.ds.read_table("standings", league=lg)["squad"].iloc[0])
    monkeypatch.setattr(ps.SHELF, "get", lambda *a, **k: None)
    monkeypatch.setattr(ps.SHELF, "refresh", lambda *a: False)
    monkeypatch.setattr(kst, "OVERRIDE", dt.date.fromisoformat(day))
    live_sync.reset_caches()
    c = sqlite3.connect(tmp_path / "pages.db")
    for name in ("overview", "squad"):
        body = c.execute("SELECT body FROM pages WHERE key = ? AND day IN (?, '')", (ps.key_of(f"/api/{name}/{team}", {"league": lg}), day)).fetchone()[0]
        assert json.loads(gzip.decompress(body)) == json.loads(ps.fetch(M.app, f"/api/{name}/{team}", {"league": lg})), name
    c.close()
    live_sync.reset_caches()


def test_pages_use_one_clock() -> None:
    """팀 화면은 한국 날짜만 쓴다 — 서버 날짜(UTC)를 섞으면 오전 9시에 부상 보도 기간·재직 기간이 바뀌어 미리 만든 것과 달라진다."""
    import re
    src = (ROOT / "api" / "main.py").read_text(encoding="utf-8")
    parts = re.split(r"^(?:async )?def (\w+)", src, flags=re.M)
    used = {name for name, body in zip(parts[1::2], parts[2::2]) if "date.today()" in body}
    assert used <= {"news", "scout_report", "_signals_league", "_compute_hub_body"}, used   # 미리 만들지 않는 것


@pytest.mark.skipif(not (ROOT / "data" / "football.db").exists(), reason="서버 DB 필요(scripts/build_db.py)")
def test_scope_covers_every_injury_report(monkeypatch) -> None:
    """가짜 '부상 보도'를 넣어 응답이 바뀌는 범위가 SCOPE 안인지 — 새 화면이 부상을 쓰기 시작하면 여기서 걸린다."""
    import api.main as M
    import live_sync
    lg, day = "DanishSuperliga", M._today_kst().isoformat()
    monkeypatch.setattr(ps.SHELF, "get", lambda *a: None)                # 미리 만든 것이 있어도 그 자리에서 계산
    monkeypatch.setattr(ps.SHELF, "refresh", lambda *a: False)
    pf = M._pf(lg)
    teams = sorted(set(M.ds.read_table("standings", league=lg)["squad"].astype(str)))
    team = teams[0]
    stars = {t: list(pf[pf["squad"].astype(str) == t].sort_values("minutes", ascending=False)["player"].astype(str)[:4]) for t in teams}

    def answers(hurt: list[str]) -> dict:
        live_sync.reset_caches()
        monkeypatch.setattr(M, "_news_injury_rows", lambda league, days=3, min_sources=2: [
            {"squad": t, "player": p, "fotmob_id": "", "kind": "reported", "expected_return": "보도 A 외 1곳", "match_id": "",
             "match_date": day, "fetched": day} for t in hurt for p in stars[t]] if league == lg else [])
        return {n: ps.fetch(M.app, f"/api/{n}/{team}", {"league": lg}) for n in ps.FIRST + ps.REST}
    none, others, every = answers([]), answers(teams[1:]), answers(teams)
    live_sync.reset_caches()
    assert all(none.values())
    wide = {n for n in none if none[n] != others[n]}
    own = {n for n in none if others[n] != every[n]}
    assert wide and wide <= {n for n, v in ps.SCOPE.items() if v != "own"}, wide
    assert {"overview", "squad"} <= own <= set(ps.SCOPE), own
