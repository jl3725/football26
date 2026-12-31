"""미리 만든 캐시가 '지금 DB 로 만든 것'인지 — DB 지문(sha256)으로 가린다(2026-12-31).

예전엔 Render 에서 파일 크기만 봤다. 값만 바뀐 날은 SQLite 크기가 그대로라, 다른 코드로 만든 캐시를 안 받고 DB 만 바꾼 서버가
디스크에 남은 옛 DB 의 선수 표를 새 DB 의 것으로 읽었다. 반대로 멀쩡한 캐시를 버리면 0.1 CPU 가 몇 분을 다시 계산하므로,
받은 직후 · 실행 중 교체 뒤 · 새로 배포된 서버에서 그대로 쓰는지도 함께 본다."""
from __future__ import annotations

import gzip
import hashlib
import json
import os
import pickle
import sys
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "src")]
import datastore as ds  # noqa: E402
import live_sync  # noqa: E402
from api.services import player_data as P  # noqa: E402

OLD, NEW = b"SQLITE-OLD" * 50, b"SQLITE-NEW" * 50                       # 크기가 같은 두 DB


def _h(b: bytes) -> str:
    return hashlib.sha256(b).hexdigest()


class _Resp:
    status_code = 200

    def __init__(self, body: bytes):
        self.content = body

    def json(self):
        return json.loads(self.content)

    def raise_for_status(self):
        pass

    def iter_content(self, n):
        yield self.content

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def _at(root: Path, monkeypatch) -> None:
    """이 폴더에서 도는 서버(또는 배포본을 만드는 곳) — 메모리는 빈 채로."""
    (root / "data" / "runtime_cache").mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(live_sync, "ROOT", root)
    monkeypatch.setattr(live_sync, "_HASHES", {})
    monkeypatch.setattr(ds, "DB_PATH", root / "data" / "football.db")
    monkeypatch.setattr(P, "RUNTIME_CACHE", root / "data" / "runtime_cache")


@pytest.fixture()
def server(tmp_path, monkeypatch):
    """(배포본 만들기, 받기) — 만들기는 클라우드 폴더에서 진짜 disk_put 으로, 받기는 서버 폴더에서 진짜 sync_data 로."""
    monkeypatch.setenv("RENDER", "true")
    monkeypatch.setattr(live_sync, "_SIG", ["sig"])
    monkeypatch.setattr(live_sync, "_ON_DB_SWAP", [])
    monkeypatch.setattr(live_sync, "reset_caches", lambda: 0)
    monkeypatch.setattr(live_sync, "head", lambda *a, **k: "")
    for k, v in (("data_sha", ""), ("data_ref", ""), ("db_at", ""), ("warming", False), ("mark_read", True)):
        monkeypatch.setitem(live_sync.STATE, k, v)
    cloud, srv = tmp_path / "cloud", tmp_path / "srv"

    def release(db: bytes, main: str, sig: str = "sig", **frames) -> dict:
        _at(cloud, monkeypatch)
        monkeypatch.delenv("RENDER", raising=False)
        (cloud / "data" / "football.db").write_bytes(db)
        for n, x in frames.items():
            P.disk_put(f"{n}.pkl", x)
        files = {f"data/runtime_cache/{n}.pkl": (cloud / "data" / "runtime_cache" / f"{n}.pkl").read_bytes() for n in frames}
        man = {"main_sha": main, "db_sha": _h(db), "db_gz": "data/football.db.gz", "code_sig": sig, "files": {p: _h(b) for p, b in files.items()}}
        _at(srv, monkeypatch)
        monkeypatch.setenv("RENDER", "true")
        return {"manifest.json": json.dumps(man).encode(), "data/football.db.gz": gzip.compress(db), **files}

    def take(store: dict, notify: bool = False) -> int:
        live_sync.STATE["db_at"] = ""
        return live_sync.sync_data(lambda url, **k: _Resp(store[url.split("/data-live/", 1)[1]]), notify=notify)

    def reboot(monkey=monkeypatch) -> None:
        """새로 뜬 서버 — 메모리는 비고, 빌드한 폴더를 옮기며 파일 시각이 바뀌었다. DB 를 다시 읽으면(0.1 CPU 로 수 초) 실패로 본다."""
        _at(srv, monkeypatch)
        os.utime(srv / "data" / "football.db", (1, 1))

        class NoRead:
            def __init__(self, *a):
                raise AssertionError("시작할 때 DB 를 다시 읽음")
        monkey.setattr(live_sync, "hashlib", type("H", (), {"sha256": NoRead}))
    return release, take, reboot, srv


def test_caches_are_used_right_after_download_and_in_a_fresh_deploy(server) -> None:
    release, take, reboot, _ = server
    assert take(release(OLD, "m1", frame="old", roles="r1")) == 3
    assert P._disk_get("frame.pkl") == "old" and P._disk_get("roles.pkl") == "r1"      # 빌드가 받은 직후
    reboot()
    assert P._disk_get("frame.pkl") == "old" and P._disk_get("roles.pkl") == "r1"      # 배포돼 새로 뜬 서버 — 지문을 다시 계산하지 않고


def test_caches_are_used_after_a_live_swap(server) -> None:
    release, take, reboot, _ = server
    take(release(OLD, "m1", frame="old"))
    assert P._disk_get("frame.pkl") == "old"
    assert take(release(NEW, "m2", frame="new"), notify=True) == 2
    assert P._disk_get("frame.pkl") == "new"
    reboot()
    assert P._disk_get("frame.pkl") == "new"


def test_cache_of_another_db_with_the_same_size_is_rejected(server) -> None:
    """다른 코드로 만든 배포본 — 캐시는 안 받고 DB 만 바뀐다. 디스크의 캐시는 옛 DB 의 것이다."""
    release, take, _, srv = server
    take(release(OLD, "m1", frame="old"))
    assert take(release(NEW, "m2", sig="other", frame="new"), notify=True) == 1
    assert (srv / "data" / "football.db").read_bytes() == NEW and len(OLD) == len(NEW)
    assert P._disk_get("frame.pkl") is None


def test_note_of_a_replaced_db_is_not_trusted(server) -> None:
    release, take, _, srv = server
    take(release(OLD, "m1", frame="old"))
    note = json.loads((srv / "data" / "runtime_cache" / "db_sha.json").read_text(encoding="utf-8"))
    assert note["sha"] == _h(OLD)
    take(release(NEW, "m2", frame="new"))
    P.disk_put("mine.pkl", 1)
    assert P._disk_get("mine.pkl") == 1
    assert json.loads((srv / "data" / "runtime_cache" / "db_sha.json").read_text(encoding="utf-8"))["sha"] == _h(NEW) == live_sync.db_sha()
    (srv / "data" / "football.db").write_bytes(OLD)                     # 도는 중에 다른 길로 바뀐 DB — 크기가 같아도 다시 읽는다
    os.utime(srv / "data" / "football.db", (9, 9))
    assert live_sync.db_sha() == _h(OLD) and P._disk_get("mine.pkl") is None


def test_local_rebuild_is_noticed(server, monkeypatch) -> None:
    """내 PC — DB 를 새로 만들면(크기가 같아도) 앞 DB 의 캐시와 지문 기록을 쓰지 않는다."""
    monkeypatch.delenv("RENDER")
    *_, srv = server
    _at(srv, monkeypatch)
    db = srv / "data" / "football.db"
    db.write_bytes(OLD)
    P.disk_put("frame.pkl", "old")
    assert P._disk_get("frame.pkl") == "old"
    db.write_bytes(NEW)
    os.utime(db, (5, 5))
    assert P._disk_get("frame.pkl") is None and live_sync.db_sha() == _h(NEW)
    src = (ROOT / "scripts" / "build_db.py").read_text(encoding="utf-8")
    assert '"db_sha.json").unlink(' in src                              # 서버 빌드가 DB 를 직접 만드는 길(받기 실패)


def test_db_is_read_once_for_many_requests(server, monkeypatch) -> None:
    *_, srv = server
    _at(srv, monkeypatch)
    (srv / "data" / "football.db").write_bytes(OLD)
    n, real = [], hashlib.sha256
    monkeypatch.setattr(live_sync, "hashlib", type("H", (), {"sha256": staticmethod(lambda *a: n.append(1) or real(*a))}))
    out: list = []
    ts = [threading.Thread(target=lambda: out.append(live_sync.db_sha())) for _ in range(12)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert set(out) == {_h(OLD)} and len(n) == 1


def test_cache_without_a_version_is_ignored(server, monkeypatch) -> None:
    """지문이 없는 옛 형식 — 새 코드는 이런 캐시를 받지 않지만(코드 지문이 다름), 디스크에 남아 있어도 쓰지 않는다."""
    *_, srv = server
    _at(srv, monkeypatch)
    db = srv / "data" / "football.db"
    db.write_bytes(OLD)
    (srv / "data" / "runtime_cache" / "x.pkl").write_bytes(pickle.dumps({"stamp": db.stat().st_mtime, "size": len(OLD), "data": 1}))
    assert P._disk_get("x.pkl") is None and not P.same_build(None) and not P.same_build("")
