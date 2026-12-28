"""
미리 만든 화면(page shelf) — 팀 화면이 부르는 응답을 배포본을 만들 때(Publish Data) 미리 계산해 두고, 서버는 읽어서 보내기만 한다.

2026-12-28: 아무도 안 연 팀의 첫 화면이 운영에서 17~20초였다(바르셀로나 개요 20초 · 인터 스쿼드 19초, 홈 표지의 빅매치 두 팀
this-week 10초). 계산은 로컬 0.2~1초인데 Render 무료(0.1 CPU)가 여러 개를 한꺼번에 돌려 늘어난다. 선수 표를 미리 만들어 보내는
것(precompute_team_units)과 같은 방법을 응답까지 넓혔다.

  만들기  build() — scripts/precompute_team_units.py 마지막 단계. 앱을 그대로 불러(ASGI) 받은 JSON 을 gzip 으로 pages.db 에.
  보내기  Middleware — 아래가 모두 맞을 때만 미리 만든 것을 보내고, 하나라도 다르면 지금처럼 그 자리에서 계산한다.
          · 같은 서버 DB(sha256) · 같은 코드 지문 · 같은 한국 날짜(D-3 같은 말이 날짜로 정해진다) — 오후 배포본은 '내일' 것도
            담는다(NEXT_FROM). 자정부터 새벽 첫 배포본(01:40~02:30)까지 두 시간 넘게 모든 팀 화면을 서버가 계산했다(2026-12-28)
          · 그 화면이 쓰는 팀(SCOPE)의 '뉴스 부상 보도'가 만들 때와 같음 — 뉴스는 배포본과 따로 2시간마다 들어온다. 다른
            뉴스에 기대는 응답(뉴스 탭·IN THE NEWS 등)은 여기 넣지 않는다. 서버가 막 떠서 뉴스가 아직 없으면 만들 때의 뉴스를
            믿는다(12/28 첫 배포: 뉴스를 받기 전 4분 동안 보도가 있던 25팀과 그 상대 화면을 전부 버렸다).
"""
from __future__ import annotations

import datetime as dt
import gzip
import hashlib
import json
import os
import sqlite3
import sys
import threading
import time
from pathlib import Path
from urllib.parse import parse_qsl, quote, urlencode

import kst

ROOT = Path(__file__).resolve().parent.parent
FILE = ROOT / "data" / "runtime_cache" / "pages.db"
# 팀마다 만들 응답 — 앞쪽(첫 화면)을 모든 팀이 먼저 갖게 한 줄씩 돈다. 주소는 화면(web/lib/api.ts)이 부르는 꼴 그대로
FIRST = ("overview", "this-week", "inbox", "team-season")
REST = ("captains", "squad", "players", "schedule", "analytics", "lineup", "influence", "network", "team-trends", "identity", "heatmaps", "transfers", "needs")
# 부상 보도를 쓰는 범위 — own 그 팀만 · near 상대까지(예측·상대 결장) · league 리그 전체(받은 소식의 리그 소식). 없는 이름은 부상을
# 안 쓴다. 가짜 보도를 넣어 바뀌는 응답을 재서 정했다(tests/test_page_shelf.py 가 지킨다) — 상대까지 넓게 잡으면 12팀 보도에
# 4,134장 중 960장을 버렸다
SCOPE = {"overview": "own", "captains": "own", "squad": "own", "lineup": "own", "influence": "own", "network": "own", "needs": "own",
         "this-week": "near", "team-season": "near", "inbox": "league"}
# 홈이 부르는 응답 — 리그마다 하나씩(league-lab 은 주소에, 나머지는 쿼리에 리그) · 전체 하나(web/lib/api.ts 의 주소 그대로).
# 오늘 날짜·이적창 상태를 그대로 싣는 context·intl/hub·home/all 과 뉴스를 싣는 home 은 넣지 않는다(home/all 은 이미 만들어 둔 파일)
HOME_LEAGUE = {"league-lab": "league", "calendar": "", "standings-live": "", "teams": "", "teams/next": ""}
HOME_ONE = (("/api/hub/pulse", {}, True), ("/api/fixtures", {"days": 7, "limit": 6}, True),      # True = 나오는 팀의 부상 보도를 쓴다
            ("/api/league-map", {}, False), ("/api/prediction-league", {}, False))
RECAPS = 6                      # 홈 경기 리뷰 카드(3장)가 고를 만한 경기 수
BUDGET = 150.0                  # 만드는 시간 상한(초, 하루치마다) — 넘으면 만든 데까지만 싣는다(나머지는 서버가 계산)
NEXT_FROM = 15                  # 한국 시각 이 시부터 만드는 배포본은 내일 화면도 — 자정 전 마지막 배포본(22시쯤)이 새벽을 맡는다
# 앞 단계가 데워 둔 계산 중 날짜와 상관없는 것(일정·이름 색인·지난 시즌 라인업) — '내일' 프로세스가 물려받아도 되는 것
DATELESS = {"_fx_sources", "_people_where", "_prev_index", "_prev_lineup_pairs"}


def key_of(path: str, query: str | dict = "") -> str:
    """주소 → 열쇠. 쿼리 순서가 달라도 같게."""
    pairs = query.items() if isinstance(query, dict) else parse_qsl(query, keep_blank_values=True)
    return path + "?" + urlencode(sorted((str(k), str(v)) for k, v in pairs))


def kst_date(now: dt.datetime | None = None) -> str:
    return kst.clock(now).isoformat()


def days_for(now: dt.datetime | None = None) -> list[str]:
    """이번 배포본이 담을 한국 날짜 — 오늘, 오후부터는 내일도."""
    now = now or dt.datetime.now(dt.timezone.utc)
    today = kst.clock(now)
    late = (now + dt.timedelta(hours=9)).hour >= NEXT_FROM
    return [today.isoformat()] + ([(today + dt.timedelta(days=1)).isoformat()] if late else [])


def news_sigs(rows_fn, leagues) -> dict[str, str]:
    """{팀: 뉴스 부상 보도 지문} — rows_fn(league, days) = api.main._news_injury_rows. 보도가 없는 팀은 없음."""
    by: dict[str, list] = {}
    for lg in leagues:
        for days in (3, 7):                               # 결장 표가 쓰는 창(3일) · 부상 신호가 쓰는 창(7일)
            for r in rows_fn(lg, days):
                by.setdefault(str(r["squad"]), []).append((days, str(r["player"]), str(r["expected_return"]), str(r["match_date"])))
    return {t: hashlib.sha1(json.dumps(sorted(v), ensure_ascii=False).encode()).hexdigest()[:12] for t, v in by.items()}


# ── 만들기 ──────────────────────────────────────────────────────────────────────────────────────────────────────────

def fetch(app, path: str, query: dict) -> bytes | None:
    """앱을 네트워크 없이 불러 응답 본문을 받는다 — 화면이 받는 것과 글자까지 같다. 200 이 아니면 None."""
    import asyncio
    got: dict = {"status": 0, "body": b""}

    async def receive():
        return {"type": "http.request", "body": b"", "more_body": False}

    async def send(m):
        if m["type"] == "http.response.start":
            got["status"] = m["status"]
        elif m["type"] == "http.response.body":
            got["body"] += m.get("body", b"")
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": "GET", "scheme": "http",
             "path": path, "raw_path": quote(path).encode(), "query_string": urlencode(query).encode(), "root_path": "",
             "headers": [], "client": ("127.0.0.1", 0), "server": ("127.0.0.1", 80)}
    asyncio.run(app(scope, receive, send))
    return got["body"] if got["status"] == 200 else None


def recap_picks(results: list[dict], n: int = RECAPS) -> list[tuple[str, str]]:
    """홈 경기 리뷰 카드가 고를 경기(event_id, comp) — web/components/MatchReview.tsx pickRecap 과 같은 점수, 넉넉히 n 개."""
    def score(r: dict) -> float:
        h, a = r["home"], r["away"]
        top = max(h.get("ovr") or 0, a.get("ovr") or 0)
        return ((r.get("big") or 0) + (15 if r.get("upset") else 0) + 3 * min((h.get("goals") or 0) + (a.get("goals") or 0), 7)
                + max(0, top - 80) * 1.5 + 12 * min(0, r.get("d_day") or 0))
    rows = sorted((r for r in results if r.get("event_id")), key=score, reverse=True)
    out: list[dict] = []
    seen: set = set()
    for r in rows:                                        # 리그마다 한 경기씩 먼저, 모자라면 나머지에서
        k = r.get("comp_code") or r["home"].get("league") or ""
        if k not in seen:
            seen.add(k)
            out.append(r)
    out += [r for r in rows if r not in out]
    return [(str(r["event_id"]), str(r.get("comp_code") or "")) for r in out[:n]]


def _names_in(body: bytes, squads: set[str]) -> str:
    """응답에 나오는 우리 팀 이름(JSON) — 여러 리그 경기를 싣는 홈 응답의 관련 팀."""
    found: set[str] = set()

    def walk(x) -> None:
        if isinstance(x, str):
            if x in squads:
                found.add(x)
        elif isinstance(x, (list, dict)):
            for v in x.values() if isinstance(x, dict) else x:
                walk(v)
    walk(json.loads(body))
    return json.dumps(sorted(found), ensure_ascii=False)


def _league_pages(league: str, until: float, names: tuple[str, ...] = FIRST + REST, home: bool = True) -> tuple[list, dict]:
    """한 리그의 모든 팀 응답 — (행 [(열쇠, gzip 본문, 관련 팀 JSON)], 통계). 프로세스 하나가 리그 하나를 맡는다."""
    import api.main as M  # noqa: PLC0415
    import match_center as mc  # noqa: PLC0415
    t0, rows, skipped = time.time(), [], 0
    st = M.ds.read_table("standings", league=league)
    teams = [] if st is None or st.empty else sorted(set(st["squad"].astype(str)))
    src = M._fx_sources()["rows"]
    uses: dict[tuple[str, str], str] = {}                 # (범위, 팀) → 관련 팀 JSON
    for t in teams:
        ms = mc.matches_from(src, M._today_kst(), 45, team=t) + mc.results_from(src, M._today_kst(), 75, team=t)[:6]
        near = {t} | {str(m[s]["team"]) for m in ms for s in ("home", "away")}
        for k, v in (("own", {t}), ("near", near), ("league", near | set(teams)), ("", set())):
            uses[k, t] = json.dumps(sorted(v), ensure_ascii=False)
    if home:
        # 마감 이틀 전부터만 — 홈 DEADLINE DAY 의 '아직 못 메운 자리'(팀마다 계산이라 서버에서 하면 무겁다)
        extra = {"deadline/needs": "league"} if M._league_window(league)["closing"] else {}
        for name, scope in {**HOME_LEAGUE, **extra}.items():
            path, q = (f"/api/{name}/{league}", {}) if name == "league-lab" else (f"/api/{name}", {"league": league})
            try:
                body = fetch(M.app, path, q)
            except Exception as e:  # noqa: BLE001
                print(f"[pages] {name} {league} 실패 {type(e).__name__}: {str(e)[:80]}")
                body = None
            if body:
                rows.append((key_of(path, q), gzip.compress(body, 6, mtime=0), json.dumps(teams if scope else [], ensure_ascii=False)))
    for name in names:
        for t in teams:
            if time.time() > until:
                skipped += 1
                continue
            path, q = f"/api/{name}/{t}", {"league": league}
            try:
                body = fetch(M.app, path, q)
            except Exception as e:  # noqa: BLE001 — 한 화면이 안 되면 서버가 예전처럼 계산한다
                print(f"[pages] {name} {t} 실패 {type(e).__name__}: {str(e)[:80]}")
                body = None
            if body:
                rows.append((key_of(path, q), gzip.compress(body, 6, mtime=0), uses[SCOPE.get(name, ""), t]))
    return rows, {"league": league, "teams": len(teams), "pages": len(rows), "skipped": skipped, "sec": round(time.time() - t0, 1)}


def _home_pages() -> tuple[list, dict]:
    """홈 전체 응답(결과·빅매치·리그 지도·예측 성적)과 경기 리뷰 카드 — 리뷰는 끝난 경기만(진행 중은 1분마다 바뀐다)."""
    import api.main as M  # noqa: PLC0415
    t0, rows = time.time(), []
    squads: set[str] = set()
    for lg in M.ds.available_leagues():
        st = M.ds.read_table("standings", league=lg)
        squads |= set() if st is None or st.empty else set(st["squad"].astype(str))
    extra = (("/api/deadline", {}, False),) if any(w["closing"] for w in M._all_windows().values()) else ()
    for path, q, injuries in HOME_ONE + extra:
        body = fetch(M.app, path, q)
        if body:
            rows.append((key_of(path, q), gzip.compress(body, 6, mtime=0), _names_in(body, squads) if injuries else "[]"))
    for eid, comp in recap_picks(M.hub_pulse()["results"]):
        path, q = f"/api/review/{eid}", ({"comp": comp} if comp else {})
        try:
            body = fetch(M.app, path, q)
        except Exception:  # noqa: BLE001 — 원천이 안 되면 서버가 예전처럼
            body = None
        if body and json.loads(body).get("state") == "post":
            rows.append((key_of(path, q), gzip.compress(body, 6, mtime=0), "[]"))
    return rows, {"league": "home", "pages": len(rows), "skipped": 0, "sec": round(time.time() - t0, 1)}


def _as_day(day: str) -> None:
    """만드는 프로세스를 그 날로 맞춘다 — 날짜가 든 계산은 비우고, 날짜와 상관없는 큰 색인만 물려받는다."""
    import api.main as M  # noqa: PLC0415
    kst.OVERRIDE = dt.date.fromisoformat(day)
    SHELF.file = FILE.with_name("pages.building")         # 이미 있는 pages.db 의 답을 다시 담지 않게 — 늘 새로 계산
    if day != kst_date():
        for k in [k for k in list(M._MEMO) if k[0] not in DATELESS]:
            M._MEMO.pop(k, None)
        M._RUMOR_LINKS.clear()


def _day_news(leagues: list[str]) -> dict[str, str]:
    import api.main as M  # noqa: PLC0415
    return news_sigs(M._news_injury_rows, leagues)


def _build_day(day: str, todo: list[str], all_lg: list[str], procs: int, budget: float, home: bool, names: tuple[str, ...],
               put) -> tuple[dict, list[dict]]:
    """하루치 — 리그마다 프로세스 하나. put(행들)으로 넘긴다. (그 날 기준 부상 보도 지문, 통계)."""
    from concurrent.futures import ProcessPoolExecutor, TimeoutError, as_completed  # noqa: PLC0415, A004
    from multiprocessing import get_context  # noqa: PLC0415
    until, stats = time.time() + budget, []
    # 리눅스(배포본 작업)는 fork — 앞 단계가 이미 데워 둔 선수 표·색인을 그대로 물려받는다. 리그마다 7~10초이던 준비가 없어진다
    with ProcessPoolExecutor(max_workers=procs, mp_context=get_context("spawn" if sys.platform == "win32" else "fork"),
                             initializer=_as_day, initargs=(day,)) as ex:
        news = ex.submit(_day_news, all_lg)
        jobs = ([ex.submit(_home_pages)] if home else []) + [ex.submit(_league_pages, lg, until, names, home) for lg in todo]
        try:
            for f in as_completed(jobs, timeout=budget + 60):
                try:
                    rows, s = f.result()
                except Exception as e:  # noqa: BLE001 — 한 리그가 안 돼도 나머지는 싣는다
                    print(f"[pages] 건너뜀 {type(e).__name__}: {str(e)[:120]}")
                    continue
                put(rows)
                stats.append({**s, "day": day})
            return news.result(timeout=60), stats
        except TimeoutError:                                            # 멈춘 프로세스가 데이터 배포를 붙잡지 않게 — 만든 데까지만
            print(f"::warning title=미리 만든 화면 시간 초과::{day} {len(stats)}/{len(jobs)}묶음까지만")
            sigs = news.result() if news.done() and not news.exception() else {}
            for p in list((ex._processes or {}).values()):
                p.kill()
            return sigs, stats


def build(file: Path = FILE, leagues: list[str] | None = None, procs: int | None = None, budget: float = BUDGET, home: bool = True,
          names: tuple[str, ...] = FIRST + REST, days: list[str] | None = None) -> dict:
    """pages.db 를 새로 만든다 — 다른 캐시(선수 표 등)를 만든 뒤에. 임시 파일에 다 쓴 다음 바꿔 넣는다.
    days = 담을 한국 날짜(기본 days_for). 이틀치면 두 날이 같은 응답은 한 벌만(day = '')."""
    import api.main as M  # noqa: PLC0415
    from code_sig import code_sig  # noqa: PLC0415
    from leagues import is_lite  # noqa: PLC0415
    t0 = time.time()
    days = days or days_for()
    all_lg = list(M.ds.available_leagues())
    todo = sorted(leagues or all_lg, key=lambda x: (is_lite(x), x))       # 방문이 많은 리그부터
    meta = {"db_sha": sha256(M.ds.DB_PATH), "code_sig": code_sig(ROOT), "date": days[0], "days": {}}
    tmp = file.with_name(file.name + ".tmp")
    file.parent.mkdir(parents=True, exist_ok=True)
    tmp.unlink(missing_ok=True)
    c = sqlite3.connect(tmp)
    stats: list[dict] = []
    try:
        c.execute("CREATE TABLE pages (key TEXT, day TEXT, body BLOB, teams TEXT, PRIMARY KEY (key, day))")
        c.execute("CREATE TABLE meta (k TEXT PRIMARY KEY, v TEXT)")
        n = procs or min(4, os.cpu_count() or 1)
        if sys.platform != "win32":
            for fn in (M._fx_sources, M._people_where, M._rumor_links, M._prev_lineup_pairs, M._sim_engine):
                fn()
        for i, day in enumerate(days):
            def put(rows: list, day: str = day, first: bool = i == 0) -> None:
                if not first:                                            # 어제 것과 글자까지 같으면 그 줄을 두 날 모두에
                    same = [r for r in rows if c.execute("SELECT 1 FROM pages WHERE key = ? AND body = ? AND teams = ?", r).fetchone()]
                    c.executemany("UPDATE pages SET day = '' WHERE key = ?", [(r[0],) for r in same])
                    keys = {r[0] for r in same}
                    rows = [r for r in rows if r[0] not in keys]
                c.executemany("INSERT OR REPLACE INTO pages VALUES (?,?,?,?)", [(k, day, body, teams) for k, body, teams in rows])
            news, got = _build_day(day, todo, all_lg, n, budget, home, names, put)
            meta["days"][day] = news
            stats += got
        c.executemany("INSERT INTO meta VALUES (?,?)", [(k, json.dumps(v, ensure_ascii=False)) for k, v in meta.items()])
        c.commit()
        stored = c.execute("SELECT count(*) FROM pages").fetchone()[0]
    finally:
        c.close()
    os.replace(tmp, file)
    out = {"pages": sum(s["pages"] for s in stats if s["day"] == days[0]), "stored": stored, "days": days, "skipped": sum(s["skipped"] for s in stats),
           "mb": round(file.stat().st_size / 2**20, 1), "sec": round(time.time() - t0, 1), "leagues": stats}
    print(f"[pages] {'·'.join(days)} {out['pages']}장(담은 줄 {stored}) · 못 만든 것 {out['skipped']} · {out['mb']}MB ({out['sec']}s)")
    return out


def sha256(p: Path) -> str:
    from live_sync import _sha256  # noqa: PLC0415 — (수정 시각, 크기)로 기억해 같은 파일을 다시 읽지 않는다
    return _sha256(p) or ""


# ── 보내기 ──────────────────────────────────────────────────────────────────────────────────────────────────────────

class Shelf:
    """열린 pages.db 하나 — 확인이 끝나기 전이거나 지금 데이터와 다르면 아무것도 안 보낸다."""

    def __init__(self, file: Path = FILE):
        self.file = file
        self.con: sqlite3.Connection | None = None
        self.meta: dict = {}
        self.tried: tuple = ()                            # 마지막으로 확인한 (pages.db, 서버 DB) 파일 모습
        self.changed: frozenset[str] = frozenset()
        self.news_key: tuple = ()
        self.day = ""                                     # changed 를 센 날
        self.lock = threading.Lock()
        self.hits = self.misses = 0

    def now(self, db: Path) -> tuple:
        def stat(p: Path) -> tuple:
            try:
                s = p.stat()
                return s.st_mtime_ns, s.st_size
            except OSError:
                return ()
        return stat(self.file), stat(db)

    def close(self) -> None:
        con, self.con = self.con, None
        if con:
            con.close()

    def _open(self, db: Path, sig: str, stamp: tuple) -> None:
        self.con, self.meta, self.changed, self.news_key = None, {}, frozenset(), ()
        try:
            if all(stamp):
                con = sqlite3.connect(f"file:{self.file.as_posix()}?mode=ro", uri=True, check_same_thread=False)
                meta = {k: json.loads(v) for k, v in con.execute("SELECT k, v FROM meta")}
                if meta.get("code_sig") == sig and meta.get("days") and meta.get("db_sha") and meta["db_sha"] == sha256(db):
                    self.meta, self.con = meta, con
                else:
                    con.close()
        except (sqlite3.Error, ValueError):
            self.con = None
        self.tried = stamp

    def stale(self, db: Path, news_key: tuple) -> bool:
        """다시 확인할 것이 있나 — 파일이 바뀌었거나, 뉴스나 날짜가 바뀌었는데 아직 안 셌거나."""
        return self.tried != self.now(db) or (self.con is not None and (self.news_key != news_key or self.day != kst_date()))

    def refresh(self, db: Path, sig_fn, news_key: tuple, rows_fn, leagues) -> bool:
        """지금 서버 DB·코드로 만든 것인지 확인하고 열고, 만든 뒤 '부상 보도'가 달라진 팀을 센다 — 그 팀이 나오는 화면은 미리
        만든 것을 안 쓴다. DB 지문·뉴스 조회가 있어 요청을 받는 줄이 아닌 스레드에서 부른다. 쓸 수 있으면 True."""
        if not self.lock.acquire(blocking=False):
            return self.con is not None                   # 다른 스레드가 확인 중
        try:
            stamp, day = self.now(db), kst_date()
            if stamp != self.tried:
                self._open(db, sig_fn() if stamp[0] else "", stamp)
            if self.con is not None and (not news_key or day not in self.meta["days"]):
                self.changed, self.news_key, self.day = frozenset(), news_key, day   # 뉴스가 아직 없다 — 만들 때의 뉴스가 가장 최근 것
            elif self.con is not None and (self.news_key, self.day) != (news_key, day):
                was, new = self.meta["days"][day], news_sigs(rows_fn, leagues)
                self.changed = frozenset(t for t in {*was, *new} if was.get(t) != new.get(t))
                self.news_key, self.day = news_key, day
        except Exception as e:  # noqa: BLE001 — 확인을 못 하면 쓰지 않는다(예전처럼 그 자리에서 계산)
            print(f"[pages] 확인 실패 {type(e).__name__}: {str(e)[:80]}", flush=True)
            self.con = None
        finally:
            self.lock.release()
        return self.con is not None

    def has(self, path: str, query: str, db: Path) -> bool:
        """지금 이 주소를 미리 만든 것으로 보낼 수 있나(세지 않는다)."""
        return self.get(path, query, db, count=False) is not None

    def get(self, path: str, query: str, db: Path, count: bool = True) -> bytes | None:
        """미리 만든 응답(gzip) — 못 쓰면 None."""
        con, day = self.con, kst_date()
        if con is None or day not in self.meta["days"] or self.tried != self.now(db):
            return None
        try:
            row = con.execute("SELECT body, teams FROM pages WHERE key = ? AND day IN (?, '')", (key_of(path, query), day)).fetchone()
        except sqlite3.Error:
            return None
        if row is None:                                   # 미리 만들지 않는 주소(뉴스·선수 상세 등)
            return None
        if self.changed and not self.changed.isdisjoint(json.loads(row[1])):
            self.misses += count                          # 있는데 뉴스가 달라져 못 쓴 것만 센다
            return None
        self.hits += count
        return row[0]

    def status(self) -> dict:
        days = self.meta.get("days") or {}
        return {"ready": self.con is not None and kst_date() in days, "date": self.meta.get("date"), "until": max(days, default=None),
                "changed_teams": len(self.changed), "hits": self.hits, "misses": self.misses}


SHELF = Shelf()


class Middleware:
    """미리 만든 응답이 있으면 계산 없이 보낸다(압축까지 끝난 상태 그대로). 데이터·뉴스가 바뀌었으면 뒤에서 다시 확인한다."""

    def __init__(self, app, db: Path, news_key, refresh, shelf: Shelf = SHELF):
        self.app, self.db, self.news_key, self.refresh, self.shelf = app, db, news_key, refresh, shelf

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] != "GET" or not scope["path"].startswith("/api/"):
            return await self.app(scope, receive, send)
        if not self.shelf.lock.locked() and self.shelf.stale(self.db, self.news_key()):
            threading.Thread(target=self.refresh, name="pages", daemon=True).start()
        body = self.shelf.get(scope["path"], scope["query_string"].decode("latin-1"), self.db)
        if body is None:
            return await self.app(scope, receive, send)
        head = [(b"content-type", b"application/json"), (b"vary", b"Accept-Encoding"), (b"x-page", b"ready")]
        if any(k == b"accept-encoding" and b"gzip" in v for k, v in scope["headers"]):
            head.append((b"content-encoding", b"gzip"))
        else:
            body = gzip.decompress(body)
        head.append((b"content-length", str(len(body)).encode()))
        await send({"type": "http.response.start", "status": 200, "headers": head})
        await send({"type": "http.response.body", "body": body})
