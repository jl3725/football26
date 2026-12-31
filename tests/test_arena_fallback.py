"""ARENA 카드 자료를 새로 못 만들 때 — 지난번 것이 그때 날짜와 함께 이어지고, 운영 서버는 무거운 계산을 하지 않으며, 매일 점검에 보인다."""
import datetime as dt
import hashlib
import json
import pickle
import re
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
for p in (ROOT, ROOT / "src", ROOT / "scripts"):
    sys.path.insert(0, str(p))

import arena_pool as ap  # noqa: E402
import live_sync as ls  # noqa: E402
import run_ledger  # noqa: E402
from api.routers import arena as A  # noqa: E402  (ARENA 재료 — 캐시·계산이 여기 있다)
from api.services import player_data as pdx  # noqa: E402

AT = "2026-12-28T20:00:00+00:00"        # 한국 날짜로는 12월 29일


def _body(**up) -> bytes:
    man = {"name": "M", "role": "ST", "x": 50, "y": 20, "ovr": 80, "photo": ""}
    club = {"team": "T", "league": "EPL", "logo": "", "color": "#123456", "formation": "4-3-3", "ovr": 80, "style": "press", "xi": [man] * 11}
    row = ["1", "N", "T", "EPL", 80, "ST", {"ST": 80}, 25, "", "", .3, .1, 0, [1] * 6, [1] * 14, [50, 9, 3]]
    row += [0] * (len(ap.FIELDS) - len(row))                                  # 뒤에 새 칸이 붙어도
    return json.dumps({"fields": list(ap.FIELDS), "players": [row] * 300, "clubs": [club] * 20, "crests": {}, "h0": "2026-08-01", "issues": [], **up}).encode()


@pytest.fixture()
def box(tmp_path, monkeypatch):
    """작은 DB 와 빈 캐시 폴더 — 로컬의 진짜 캐시를 건드리지 않는다."""
    import datastore
    import api.main as M
    db = tmp_path / "football.db"
    db.write_bytes(b"one")
    monkeypatch.setattr(datastore, "DB_PATH", db)
    monkeypatch.setattr(ls, "_db", lambda: db)
    monkeypatch.setattr(ls, "_db_note", lambda: tmp_path / "db_sha.json")
    monkeypatch.setattr(pdx, "RUNTIME_CACHE", tmp_path / "rc")
    monkeypatch.setattr(run_ledger, "LEDGER_DIR", tmp_path / "runs")
    monkeypatch.setattr(A, "_ARENA_BODY", {"key": None, "body": None})
    monkeypatch.setattr(ls, "released", lambda name: None, raising=False)
    for k in ("RENDER", "LIVE_SYNC", "GITHUB_ACTIONS"):
        monkeypatch.delenv(k, raising=False)
    return M, db


def _broken(monkeypatch, M):
    """무거운 계산 — 부르면 기록하고 실패."""
    calls = []
    def boom():
        calls.append(1)
        raise RuntimeError("선발을 못 읽음")
    monkeypatch.setattr(A, "_arena_clubs", boom)
    monkeypatch.setattr(M.ds, "available_leagues", lambda: calls.append(1) or (_ for _ in ()).throw(RuntimeError("선수 표를 못 읽음")))
    return calls


def test_one_failed_build_from_the_release_to_the_server(box, monkeypatch, tmp_path):
    """배포본 만들기(main) → 운영 서버(/api/arena) 전체 순서. 예전엔 본문이 빠진 채 나가 서버가 같은 계산을 다시 했다."""
    import precompute_team_units as pre
    M, db = box
    (tmp_path / "rc").mkdir()
    (tmp_path / "rc" / A._ARENA_CACHE).write_bytes(pickle.dumps({"db": "어제", "at": AT, "data": _body()}))
    calls = []
    monkeypatch.setattr(M.ds, "available_leagues", lambda: calls.append(1) or [])       # 선수 표를 하나도 못 읽은 날 — arena() 는 404
    monkeypatch.setattr(pdx, "role_counts", lambda *a: {})
    for mod, name in ((M, "database"), (A, "tonight")):
        monkeypatch.setattr(mod, name, lambda: type("R", (), {"body": b"[]"})())
    monkeypatch.setattr(M, "_prev_lineup_pairs", lambda: {})
    monkeypatch.setattr(M, "_UNITS_FILE", tmp_path / "units.json")
    assert pre.main() == 0
    calls.clear()
    A._ARENA_BODY.update(key=None, body=None)
    monkeypatch.setenv("LIVE_SYNC", "1")
    x = json.loads(A.arena().body)
    assert not calls and x["old"] == "2026-12-29" and len(x["players"]) == 300


def test_failed_build_carries_the_last_good_body_with_its_date(box, monkeypatch):
    import precompute_team_units as pre
    M, db = box
    pdx.disk_put(A._ARENA_CACHE, _body(), at=AT)
    db.write_bytes(b"two")
    _broken(monkeypatch, M)
    monkeypatch.setenv("GITHUB_ACTIONS", "true")
    monkeypatch.setenv("LEDGER_RUNNER", "publish_data")
    pre._arena(M, pdx)
    assert pdx.disk_old(A._ARENA_CACHE) == (_body(), AT)                     # 그때 시각 그대로 — 며칠 이어져도 날짜가 새로 찍히지 않는다
    assert pdx._disk_get(A._ARENA_CACHE) is None                             # 지금 DB 의 것으로는 읽히지 않는다
    assert A._ARENA_BODY["body"] == _body() and A._ARENA_BODY["key"] == M._db_mtime()   # TONIGHT PACK 이 이 카드로 만들어진다
    last = run_ledger.read_all()[-1]
    assert (last["step"], last["ok"]) == ("arena_live", False) and "못 읽음" in last["note"]


def test_failed_build_takes_it_from_the_last_release_on_an_empty_machine(box, monkeypatch):
    import precompute_team_units as pre
    M, _ = box
    monkeypatch.setattr(ls, "released", lambda name: (_body(), AT) if name == A._ARENA_CACHE else None)
    _broken(monkeypatch, M)
    pre._arena(M, pdx)
    assert pdx.disk_old(A._ARENA_CACHE) == (_body(), AT)


def test_body_the_screen_cannot_read_is_not_carried_or_served(box, monkeypatch):
    import precompute_team_units as pre
    M, _ = box
    bad = _body(fields=[f for f in ap.FIELDS if f != "at"])
    pdx.disk_put(A._ARENA_CACHE, bad, at=AT)
    monkeypatch.setenv("LIVE_SYNC", "1")
    assert A._arena_old() is None
    _broken(monkeypatch, M)
    pre._arena(M, pdx)
    assert pdx.disk_old(A._ARENA_CACHE) is None
    # 새로 만든 것이 못 읽을 모양이어도 실패로 친다
    monkeypatch.setattr(ls, "released", lambda name: (_body(), AT))
    monkeypatch.setattr(A, "arena", lambda: type("R", (), {"body": bad})())
    pre._arena(M, pdx)
    assert pdx.disk_old(A._ARENA_CACHE) == (_body(), AT)


def test_production_serves_the_old_body_without_computing(box, monkeypatch):
    M, db = box
    pdx.disk_put(A._ARENA_CACHE, _body(), at=AT)
    db.write_bytes(b"two")
    calls = _broken(monkeypatch, M)
    monkeypatch.setenv("LIVE_SYNC", "1")
    x = json.loads(A.arena().body)
    assert x["old"] == "2026-12-29" and len(x["players"]) == 300 and not calls


def test_fresh_body_has_no_date_and_local_still_computes(box, monkeypatch):
    M, db = box
    pdx.disk_put(A._ARENA_CACHE, _body())
    assert "old" not in json.loads(A.arena().body)
    db.write_bytes(b"two!")                                                   # 로컬 — 지난번 것이 있어도 새로 계산(여기가 만드는 곳)
    A._ARENA_BODY.update(key=None, body=None)
    calls = _broken(monkeypatch, M)
    with pytest.raises(RuntimeError):
        A.arena()
    assert calls


def test_required_names_follow_the_screen():
    """types.ts 에서 선택(?)이 아닌 이름 = NEED. 화면이 새 이름을 꼭 쓰게 되면 여기서 걸려 지난 자료의 판정도 같이 바뀐다."""
    src = re.sub(r"/\*.*?\*/", "", (ROOT / "web/lib/arena/types.ts").read_text(encoding="utf-8"), flags=re.S)

    def names(body: str) -> set:
        while re.search(r"[<{\[(][^<>{}\[\]()]*[>}\])]", body):                # 안쪽 묶음은 비운다
            body = re.sub(r"[<{\[(][^<>{}\[\]()]*[>}\])]", "", body)
        return set(re.findall(r"(?:^|;)\s*(\w+):", body))
    card, issue, club = (re.search(rf"export type {t} = \{{(.*)\}};", src).group(1) for t in ("Card", "Issue", "Club"))
    assert names(card) == set(ap.NEED["card"]) and names(issue) == set(ap.NEED["issue"]) and names(club) == set(ap.NEED["club"])
    assert names(re.search(r"xi: \{(.*)\}\[\]", club).group(1)) == set(ap.NEED["man"])
    assert ap.readable(_body()) and not ap.readable(b"{}") and not ap.readable(b"<html>") and not ap.readable(_body(players=[]))


def test_released_checks_the_hash_and_falls_back_to_the_release_date(monkeypatch):
    raw = pickle.dumps({"db_size": 1, "data": b"x"})                          # 지금까지의 배포본에는 만든 시각이 없다

    def get(url, **_):
        man = {"built_at": AT, "files": {"data/runtime_cache/arena_body.pkl": hashlib.sha256(raw).hexdigest()}}
        return type("R", (), {"json": staticmethod(lambda: man), "content": raw if ok else raw + b"!"})()
    monkeypatch.setattr(ls, "head", lambda get=None: "abc")
    ok = True
    assert ls.released("arena_body.pkl", get=get) == (b"x", AT)
    ok = False
    assert ls.released("arena_body.pkl", get=get) is None


def test_daily_check_reports_it(monkeypatch, tmp_path):
    import watchdog as wd
    monkeypatch.setattr(run_ledger, "LEDGER_DIR", tmp_path / "runs")
    monkeypatch.setattr(wd, "NOW", dt.datetime(2026, 12, 31, 3, tzinfo=dt.timezone.utc))
    body, code = _body(), 200
    monkeypatch.setattr(wd.requests, "get", lambda *a, **k: type("R", (), {"status_code": code, "content": body, "json": lambda s: json.loads(body)})())
    assert wd.CHECKS["arena_data"]() == []
    run_ledger.record("publish_data", "arena_live", 1, 3, note="RuntimeError: 선발을 못 읽음")
    body = ap.dated(_body(), AT)
    out = wd.CHECKS["arena_data"]()
    assert len(out) == 1 and "2026-12-29" in out[0] and "선발을 못 읽음" in out[0]
    run_ledger.record("publish_data", "arena_live", 0, 3)
    row = dict(zip(ap.FIELDS, json.loads(_body())["players"][0])) | {"ab": 0, "st": 0}
    body = _body(players=[[row[f] for f in ap.FIELDS]] * 300)
    assert len(wd.CHECKS["arena_data"]()) == 1 and "능력·체력" in wd.CHECKS["arena_data"]()[0]
    code = 503
    assert "503" in wd.CHECKS["arena_data"]()[0]


def test_ledger_step_is_registered():
    import agent_registry as reg
    assert "arena_live" in reg.step_index()
