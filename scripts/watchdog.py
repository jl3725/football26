"""
운영 감시(Watchdog) — 사람이 화면을 보고 알아채기 전에 '조용한 고장'을 잡는다.

배경: 2026-07~10 사이 프론트 배포가 석 달간 실패(홈에 25/26 문구 잔류), 뉴스가 원문으로 쌓이고,
홈 스냅샷이 7/7 에 멈추고, TM 수집이 차단됐는데 아무도 몰랐다. 전부 '실행은 초록, 결과는 고장'.

점검 항목
  season    운영 /api/context — 데이터 시즌이 달력 시즌보다 뒤처졌는가(phase=stale)
  hub       운영 /api/home/all — 시즌 라벨이 context 와 같은가, 스냅샷 생성 36시간 이내인가
  frontend  web/ 를 바꾼 최신 커밋이 Vercel Production 에 배포됐는가
  backend   api·src·requirements 최신 커밋이 Render 운영에 떠 있는가(/api/health commit)
  workflows daily_data·daily_news·keep_alive·CI 최근 실행이 성공인가
  news      news.db 마지막 수집 1일 이내, 최근 2일 번역률 50% 이상, 넓힌 원천(wire·fotmob) 최근 2일 기사 있음,
            압축본 70MB 미만(50~60MB 는 자동 정리가 관리하는 톱니 구간)
  tm_agent  로컬 TM agent(이 PC 작업 스케줄러) 산출물이 최근에 커밋됐는가
  coverage  현재 시즌 팀 전원에게 감독 프로필이 있는가(시즌 전환 뒤 승격팀 누락·강등팀 잔류 탐지)
  rating_history  선수 평점 일일 기록(▲▼ 추이 원천)이 3일 안에 갱신됐는가
  ratings   평점 자체 검증(data/eval/rating_audit.json, daily_data 가 매일 생성) — 사용자 기준(golden) 위반,
            스카우트 기준표 3 이상 이탈, 자동 점검(한 시즌 급등·급락·고평점 이상치) 한도 초과
  names     선수 이름 레지스트리(data/eval/name_audit.json) 3일 내 갱신, 기준 명단 밖 선발 3경기+ 이름 30개 이하
  arena_data  ARENA 카드·상대 구단을 새로 못 만들어 지난 자료로 제공 중인가, 능력·성향·체력이 비었는가
  ovr       OVR 검증(data/eval/ovr_audit.json) — 같은 선수 OVR 이 화면마다 같은가
  xg        Understat 리그에서 출전은 있는데 xG 합이 0 인 팀(팀 이름 매칭 실패)
  expectations  전문가 기대치(영향력·주장·포지션·유사 선수·누적 스탯) — data/eval/expectations_audit.json
  identity  클럽 표기 대조에서 자동 등록 못 한 애매한 이름(data/eval/identity_audit.json review)
  agents    실행 원장(data/ops/runs) — 에이전트 feed 의 마지막 성공이 허용 지연(agent_registry max_age_h)을 넘었는가
            (로컬 PC 작업이 꺼져 있거나 워크플로가 통째로 안 돈 경우). --issue 때 결과를 data/ops/watchdog.json 에 남긴다

사용:
  python scripts/watchdog.py            # 결과 출력, 실패가 있으면 종료코드 1
  python scripts/watchdog.py --issue    # (GH Actions) 'watchdog' 이슈 열기·갱신·닫기 — 알림(댓글)은 새 문제가 생길 때만
환경변수: GITHUB_TOKEN(또는 gh 로그인), GITHUB_REPOSITORY, BACKEND_URL
"""
from __future__ import annotations

import datetime as dt
import json
import os
import re
import sqlite3
import subprocess
import sys
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))

from leagues import LEAGUES, data_path  # noqa: E402

REPO = os.getenv("GITHUB_REPOSITORY", "jl3725/football26")
BACKEND = os.getenv("BACKEND_URL", "https://football26-api.onrender.com").rstrip("/")
WORKFLOWS = ["daily_data.yml", "daily_news.yml", "match_refresh.yml", "match_watch.yml", "tm_data.yml",
             "transfer_watch.yml", "news_relay.yml", "kg_reload.yml", "keep_alive.yml", "ci.yml", "deploy_backend.yml"]
NOW = dt.datetime.now(dt.timezone.utc)
LABEL = "watchdog"


def _token() -> str:
    tok = os.getenv("GITHUB_TOKEN") or os.getenv("GH_TOKEN")
    if tok:
        return tok
    try:
        return subprocess.run(["gh", "auth", "token"], capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


_S = requests.Session()
_S.headers.update({"Accept": "application/vnd.github+json", "User-Agent": "football26-watchdog"})
if _token():
    _S.headers["Authorization"] = f"Bearer {_token()}"


def gh(path: str, method: str = "GET", **kw):
    r = _S.request(method, f"https://api.github.com/repos/{REPO}/{path}", timeout=30, **kw)
    r.raise_for_status()
    return r.json() if r.content else None


def _ts(s: str) -> dt.datetime:
    return dt.datetime.fromisoformat(s.replace("Z", "+00:00"))


def _age_h(s: str) -> float:
    return (NOW - _ts(s)).total_seconds() / 3600


def _api(path: str) -> dict:
    # Render 무료 티어는 잠들어 있으면 깨어나는 데 1분 가까이 걸린다
    for attempt in range(3):
        try:
            r = requests.get(f"{BACKEND}{path}", timeout=90)
            r.raise_for_status()
            return r.json()
        except requests.RequestException:
            if attempt == 2:
                raise
    return {}


# ── 점검 ─────────────────────────────────────────────────────────────────────
def check_season() -> list[str]:
    ctx = _api("/api/context")
    w = ctx.get("window") or {}
    if w.get("phase") == "stale":
        return [f"운영 데이터 시즌 {ctx.get('data_season')} 이 달력 시즌 {w.get('label')} 보다 뒤처짐 "
                f"(Render FB_SEASON_START·시즌 빌드 확인)"]
    return []


def check_hub() -> list[str]:
    ctx, hub = _api("/api/context"), _api("/api/home/all")
    out = []
    if (hub.get("window") or {}).get("label") != ctx.get("data_season"):
        out.append(f"홈 스냅샷 시즌 {hub.get('window', {}).get('label')} ≠ 운영 시즌 {ctx.get('data_season')}")
    gen = hub.get("generated_at")
    if not gen:
        out.append("홈 스냅샷에 생성 시각 없음(precompute_hub 가 예전 코드로 돈 것)")
    elif _age_h(gen) > 36:
        out.append(f"홈 스냅샷이 {_age_h(gen):.0f}시간 전 생성 — daily_data 의 precompute_hub 확인")
    return out


def check_frontend() -> list[str]:
    web = gh("commits", params={"sha": "main", "path": "web", "per_page": 1})[0]
    web_sha, web_at = web["sha"], web["commit"]["committer"]["date"]
    deps = gh("deployments", params={"environment": "Production", "per_page": 15})
    latest_ok = None
    for d in deps:                                        # 최신순
        st = gh(f"deployments/{d['id']}/statuses", params={"per_page": 1})
        if st and st[0]["state"] == "success":
            latest_ok = d
            break
    if latest_ok is None:
        return ["Vercel Production 성공 배포 기록이 없음"]
    if latest_ok["sha"] == web_sha:
        return []
    cmp = gh(f"compare/{web_sha}...{latest_ok['sha']}")
    if cmp["status"] in ("identical", "ahead"):
        return []
    if _age_h(web_at) < 1:
        return []                                         # 방금 커밋 — 빌드 중일 수 있음
    return [f"web/ 변경 {web_sha[:7]}({web_at[:16]}) 이 운영에 없음 — 마지막 성공 배포 {latest_ok['sha'][:7]}"
            f"({latest_ok['created_at'][:16]}). Vercel 빌드 로그 확인"]


from deploy_backend import BACKEND_PATHS  # noqa: E402 — 배포 판단과 같은 목록
# 배포는 하루 한 번(scripts/deploy_backend.py, 2026-10-29 자동 배포 끔) — 커밋 뒤 다음 예약 배포(GH 예약 지연 포함)까지 기다린다
BACKEND_GRACE_H = 36
# 운영 서버 메모리(Render 512MB) — 넘으면 재시작되어 화면이 안 뜬다. 데우기 뒤 390MB 안팎(2026-11-03 메모리 점검 후)
BACKEND_MEM_WARN = 450


def _backend_memory(h: dict) -> list[str]:
    """/api/health proc.mem_mb 가 BACKEND_MEM_WARN 을 넘으면 경고(데우는 중엔 판단 보류)."""
    p = h.get("proc") or {}
    mem = p.get("mem_mb")
    if mem is None or p.get("warming"):
        return []
    if mem > BACKEND_MEM_WARN:
        return [f"운영 서버 메모리 {mem:.0f}MB / 512MB — {BACKEND_MEM_WARN}MB 넘음(넘치면 재시작). "
                "src/memtrim.py · 큰 캐시(_MEMO·_STAT_FRAME·transfer_fit 풀) 확인"]
    return []


RESTART_WARN = 3     # 24시간 안 재시작(up_since 가 바뀜) 이 횟수 이상이면 — 수면(15분 무요청)·메모리 초과 의심


def _backend_restarts(h: dict) -> list[str]:
    """/api/health 의 up_since 를 이어 기록해 하루 재시작 횟수를 센다(data/ops/backend_uptime.json). 2026-11-05 사용자
    '서버가 죽나요' — 10분마다 깨우는 GitHub 작업이 실제론 6~8시간에 한 번 돌아 자주 잠들었다(이제 서버가 스스로 핑)."""
    up = str(h.get("up_since") or "")
    if not up:
        return []
    p = ROOT / "data" / "ops" / "backend_uptime.json"
    try:
        hist = json.loads(p.read_text(encoding="utf-8")) if p.exists() else []
    except ValueError:
        hist = []
    if up not in hist:
        hist = (hist + [up])[-60:]
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(hist, indent=0), encoding="utf-8")
    day = [u for u in hist if _age_h(u) <= 24]
    pings = (h.get("live_sync") or {}).get("pings")
    if len(day) >= RESTART_WARN:
        return [f"운영 서버 재시작 {len(day)}회/24h(마지막 {up[:16]}) — 수면(15분 무요청)·메모리 초과 의심"
                + (f" · 자체 핑 {pings}회" if pings is not None else "")]
    return []


def check_backend() -> list[str]:
    """운영 백엔드(Render)가 최신 코드 커밋을 담고 있나 — /api/health 의 commit 과 api·src·requirements 최신 커밋 비교.
    2026-10-20: requirements 에 requests 가 빠져 a7cdee9 부터 새 배포가 시작 단계에서 실패, 운영이 4시간 넘게 옛 버전에 머묾."""
    try:
        h = requests.get(f"{BACKEND}/api/health", timeout=90).json()
    except (requests.RequestException, ValueError) as e:
        return [f"/api/health 실패 — {type(e).__name__}"]
    out = _backend_memory(h) + _backend_restarts(h)
    prod = str(h.get("commit") or "")
    if not prod:
        return out                                        # commit 을 싣기 전 버전(첫 배포 전) — 판단 보류
    latest = None
    for path in BACKEND_PATHS:
        c = gh("commits", params={"sha": "main", "path": path, "per_page": 1})
        if c and (latest is None or c[0]["commit"]["committer"]["date"] > latest["commit"]["committer"]["date"]):
            latest = c[0]
    if latest is None or latest["sha"].startswith(prod):
        return out
    cmp = gh(f"compare/{latest['sha']}...{prod}")
    if cmp.get("status") in ("identical", "ahead"):
        return out
    at = latest["commit"]["committer"]["date"]
    if _age_h(at) < BACKEND_GRACE_H:
        return out                                        # 다음 예약 배포 전
    return out + [f"운영 백엔드가 옛 버전({prod[:7]}) — 최신 코드 {latest['sha'][:7]}({at[:16]}) {BACKEND_GRACE_H}시간 넘게 미반영. "
            "Deploy Backend 워크플로·Render Events 확인(빌드 분 한도·시작 실패면 requirements 누락 의심)"]


def check_workflows() -> list[str]:
    out = []
    for wf in WORKFLOWS:
        runs = gh(f"actions/workflows/{wf}/runs",
                  params={"branch": "main", "status": "completed", "per_page": 1}).get("workflow_runs", [])
        if not runs:
            continue
        r = runs[0]
        if r["conclusion"] not in ("success", "skipped"):
            out.append(f"{wf} 최근 실행 {r['conclusion']} ({r['created_at'][:16]}) {r['html_url']}")
    return out


def check_news() -> list[str]:
    import news_store  # noqa: PLC0415 — main 이력 밖 data-news 보관소에서 받아 본다
    db = news_store.ensure()
    if db is None:
        return ["data/news.db 없음 — data-news 보관소에서도 받지 못함"]
    c = sqlite3.connect(db)
    last = c.execute("SELECT max(first_seen) FROM articles").fetchone()[0] or ""
    since = (NOW.date() - dt.timedelta(days=2)).isoformat()
    tot, bad = c.execute(
        "SELECT count(*), sum(CASE WHEN headline_ko IS NULL OR headline_ko='' OR headline_ko=headline "
        "THEN 1 ELSE 0 END) FROM articles WHERE first_seen>=?", (since,)).fetchone()
    out = []
    if last < (NOW.date() - dt.timedelta(days=1)).isoformat():
        out.append(f"뉴스 마지막 수집 {last} — daily_news 확인")
    if tot and (tot - (bad or 0)) / tot < 0.5:
        out.append(f"최근 2일 뉴스 번역률 {100 * (tot - (bad or 0)) / tot:.0f}% ({bad}/{tot}건 원문) — "
                   "GEMINI_API_KEY·구글 차단 여부 확인")
    vias = dict(c.execute("SELECT via, count(*) FROM articles WHERE first_seen>=? GROUP BY via", (since,)).fetchall())
    for v, what in (("wire", "매체 RSS"), ("fotmob", "FotMob 팀 뉴스")):
        if not vias.get(v):
            out.append(f"최근 2일 {what}({v}) 기사 0건 — src/news_wires.py·daily_news 로그의 [wires] 줄 확인")
    # 압축본 크기 — 50~60MB 는 자동 정리(SOFT, 넓힌 원천 14일 지난 비이적 기사)가 관리하는 톱니 구간이라(11/15 60.0 → 49.0)
    # 실패로 보지 않는다(2026-11-18: xz 전환·뉴스 이어 달리기 뒤 거의 매일 빨간불). 정리하고도 SOFT 를 넘거나 HARD 에 가까우면 실패
    size = int(news_store.read_ref().get("bytes") or 0)
    warn = news_store.SOFT_BYTES + (news_store.HARD_BYTES - news_store.SOFT_BYTES) // 3      # 70MB
    if size > warn:
        out.append(f"news.db 압축본 {size / 1e6:.0f}MB — 자동 정리({news_store.SOFT_BYTES / 1e6:.0f}MB 초과 시)로도 안 줄어듦, "
                   f"{news_store.HARD_BYTES / 1e6:.0f}MB 넘으면 올리기 거부(src/news_store.py) — 기본 원천 보관 기간 정하기")
    return out


def _last_commit_h(path: Path) -> float | None:
    rel = path.relative_to(ROOT).as_posix()
    c = gh("commits", params={"sha": "main", "path": rel, "per_page": 1})
    return _age_h(c[0]["commit"]["committer"]["date"]) if c else None


def check_tm_agent() -> list[str]:
    # 부상 목록은 8개 리그 중 어디선가 거의 매일 바뀐다 — 가장 최근 커밋이 3일을 넘으면 agent 정지로 본다
    ages = [a for a in (_last_commit_h(data_path("transfermarkt_injuries", lg)) for lg in LEAGUES) if a is not None]
    if not ages:
        return ["TM 부상 파일 커밋 기록 없음"]
    if min(ages) > 72:
        return [f"TM 수집 산출물이 {min(ages) / 24:.1f}일째 그대로 — GitHub Actions 'TM Data' 실행 기록 확인"
                "(WAF 토큰 실패면 로그에 '[tm_http]')"]
    return []


def check_coverage() -> list[str]:
    import csv
    out = []
    for lg in LEAGUES:
        st, mp = data_path("standings", lg), data_path("manager_profiles", lg, ext="json")
        if not st.exists():
            out.append(f"{lg} 현재 시즌 순위표 없음({st.name})")
            continue
        if not mp.exists():
            continue                                      # 감독 수집 미지원 리그(벨기에 — 위키 시즌 문서에 감독표 없음)
        with st.open(encoding="utf-8") as fh:
            teams = {r["squad"] for r in csv.DictReader(fh) if r.get("squad")}
        prof = set(json.loads(mp.read_text(encoding="utf-8")))   # 공석 기록(vacant — lite_league)도 '있음'
        miss, extra = sorted(teams - prof), sorted(prof - teams)
        if miss:
            out.append(f"{lg} 감독 프로필 누락 {miss}" + (f" · 다른 시즌 팀 잔류 {extra}" if extra else "")
                       + " — daily_data 감독 수집 단계 확인")
    return out


def check_rating_history() -> list[str]:
    """평점 추이 기록(daily_data → record_ratings)이 멈추면 ▲▼ 가 조용히 사라진다."""
    p = data_path("rating_history", "EPL")
    if not p.exists():
        return [f"{p.name} 없음 — daily_data 'Record player ratings' 단계 확인"]
    last = max((ln.split(",", 1)[0] for ln in p.read_text(encoding="utf-8").splitlines()[1:] if ln), default="")
    if last < (NOW.date() - dt.timedelta(days=3)).isoformat():
        return [f"평점 추이 마지막 기록 {last} — daily_data 'Record player ratings' 단계 확인"]
    return []


def check_ratings() -> list[str]:
    """선수 OVR 이 사람 눈에 이상해지기 전에 — daily_data 의 eval_ratings --audit-json 결과를 읽는다."""
    p = ROOT / "data" / "eval" / "rating_audit.json"
    if not p.exists():
        return [f"{p.name} 없음 — daily_data 'Rating audit' 단계 확인"]
    a = json.loads(p.read_text(encoding="utf-8"))
    out = []
    if a.get("date", "") < (NOW.date() - dt.timedelta(days=3)).isoformat():
        out.append(f"평점 자체 검증 마지막 실행 {a.get('date')} — daily_data 'Rating audit' 단계 확인")
    out += [f"사용자 기준 위반: {b}" for b in a.get("golden", [])]
    # 알려진 예외(data/eval/known_exceptions.csv)는 문제로 세지 않되, 다시 볼 날이 지나면 알린다
    out += [f"알려진 예외 다시 볼 날 지남: {k['player']} {k['metric']} (기대 {k['lo']}~{k['hi']}, {k['review']})"
            for k in a.get("golden_known", []) if not k.get("resolved") and k.get("review", "9") <= NOW.date().isoformat()]
    out += [f"스카우트 기준 이탈: {x['player']} {x['ovr']} (기대 {x['lo']}~{x['hi']})" for x in a.get("scout_far", [])]
    for k, v in (a.get("audit") or {}).items():
        if v.get("n", 0) > v.get("limit", 1e9):
            out.append(f"자동 점검 {k} {v['n']}건 > 한도 {v['limit']} — {v.get('desc', '')}: "
                       + ", ".join(v.get("examples", [])[:4]))
    return out


def check_names() -> list[str]:
    """선수 이름 레지스트리 — 기준 명단(players_full·TM 명단·위키) 밖에서 3경기+ 선발로 뛴 '고아' 이름이 많으면
    표기 규칙이 못 잡는 새 변형이 생긴 것(data/name_aliases.csv 에 수동 지정)."""
    p = ROOT / "data" / "eval" / "name_audit.json"
    if not p.exists():
        return [f"{p.name} 없음 — match_refresh·daily_data 'Player registry' 단계 확인"]
    a = json.loads(p.read_text(encoding="utf-8"))
    meta = a.get("_meta", {})
    out = []
    if meta.get("date", "") < (NOW.date() - dt.timedelta(days=3)).isoformat():
        out.append(f"이름 레지스트리 마지막 갱신 {meta.get('date')} — 'Player registry' 단계 확인")
    season = meta.get("season", "")
    orph = [(o["name"], o["squad"], o["starts"]) for k, v in a.items() if k != "_meta" and k.endswith(season)
            for s in v.values() for o in s.get("orphans", []) if o.get("starts", 0) >= 3]
    if len(orph) > 30:
        top = sorted(orph, key=lambda x: -x[2])[:6]
        out.append(f"기준 명단 밖 선발 3경기+ 이름 {len(orph)}개(>30) — 표기 변형 확인: "
                   + ", ".join(f"{n}({q} {s})" for n, q, s in top))
    return out


def check_ovr() -> list[str]:
    """OVR 검증 에이전트(scripts/check_ovr_consistency.py, daily_data) — 같은 선수 OVR 이 화면마다 다르면 알린다.
    2026-10-19 사용자: 하베르츠 포메이션 83 · 프로필 84."""
    p = ROOT / "data" / "eval" / "ovr_audit.json"
    if not p.exists():
        return [f"{p.name} 없음 — daily_data 'OVR consistency' 단계 확인"]
    a = json.loads(p.read_text(encoding="utf-8"))
    out = []
    if a.get("date", "") < (NOW.date() - dt.timedelta(days=3)).isoformat():
        out.append(f"OVR 검증 마지막 실행 {a.get('date')} — daily_data 'OVR consistency' 단계 확인")
    mism = a.get("mismatches") or []
    if mism:
        out.append(f"화면별 OVR 불일치 {len(mism)}건: " + ", ".join(
            f"{x['team']} {x['player']} {x['source']} {x['shown']}≠{x['final']}" for x in mism[:5]))
    return out


def check_squads() -> list[str]:
    """스쿼드 빈칸 — FotMob 1군 명단 중 화면 스쿼드에 없는 선수·나이 없음(scripts/audit_squads.py). 2026-10-22 첼시 펜더르스·'0세'."""
    sys.path.insert(0, str(ROOT / "scripts"))
    import audit_squads  # noqa: PLC0415
    try:
        res = audit_squads.audit()
    except Exception as e:  # noqa: BLE001
        return [f"스쿼드 점검 실패 — {type(e).__name__}: {e}"]
    miss = sum(s["missing"] for s in res["leagues"].values())
    no_age = sum(s["no_age"] for s in res["leagues"].values())
    reg = sum(s["registered"] for s in res["leagues"].values()) or 1
    out = []
    if miss > max(30, reg * 0.01):
        ex = ", ".join(f"{x['squad']}·{x['player']}" for x in res["missing"][:6])
        out.append(f"FotMob 1군 명단 중 화면 스쿼드에 없는 선수 {miss}명(등록 {reg}) — 예: {ex}")
    if no_age > 80:
        out.append(f"나이 없는 선수 {no_age}명 — src/fotmob_squads.py(생년월일 보강) 확인")
    return out


def check_screen() -> list[str]:
    """화면 간 일치 점검(scripts/check_screen_consistency.py, daily_data) — 같은 숫자가 화면마다 다르면 알린다."""
    p = ROOT / "data" / "eval" / "screen_audit.json"
    if not p.exists():
        return [f"{p.name} 없음 — daily_data 'Screen consistency' 단계 확인"]
    a = json.loads(p.read_text(encoding="utf-8"))
    out = []
    if a.get("date", "") < (NOW.date() - dt.timedelta(days=3)).isoformat():
        out.append(f"화면 일치 점검 마지막 실행 {a.get('date')} — daily_data 확인")
    out += [f"{x['kind']} {x['team']}: {x['detail']}" for x in (a.get("issues") or [])[:8]]
    return out


def check_identity() -> list[str]:
    """IDENTITY 에이전트(src/identity.py, daily_data) — 자동 등록 못 한 애매한 클럽 표기만 '확인 필요'로 알린다.
    확인되면 src/squads.py ALIASES 에 한 줄 추가."""
    p = ROOT / "data" / "eval" / "identity_audit.json"
    if not p.exists():
        return [f"{p.name} 없음 — daily_data 'Club identity' 단계 확인"]
    a = json.loads(p.read_text(encoding="utf-8"))
    out = []
    if a.get("date", "") < (NOW.date() - dt.timedelta(days=3)).isoformat():
        out.append(f"클럽 표기 대조 마지막 실행 {a.get('date')} — daily_data 확인")
    out += [f"{x['league']} '{x['source_name']}' ≈ '{x['canonical']}'?({x['score']:.2f}·{', '.join(x['sources'][:3])}) — "
            "맞으면 src/squads.py ALIASES 에 추가" for x in a.get("review", [])]
    return out


def check_expectations() -> list[str]:
    """전문가 기대치(data/eval/golden_expectations.csv) — daily_data 가 매일 data/eval/expectations_audit.json 을 만든다.
    데이터(위키 주장단·선수 표)가 바뀌어 사용자 지적이 다시 생기면 알린다. 코드 변경은 CI 가 막는다."""
    p = ROOT / "data" / "eval" / "expectations_audit.json"
    if not p.exists():
        return [f"{p.name} 없음 — daily_data 'Expert expectations' 단계 확인"]
    a = json.loads(p.read_text(encoding="utf-8"))
    out = []
    if a.get("date", "") < (NOW.date() - dt.timedelta(days=3)).isoformat():
        out.append(f"전문가 기대치 마지막 점검 {a.get('date')} — daily_data 확인")
    out += [f"{x['kind']} {x['detail']} ({x.get('note', '')[:40]})" for x in a.get("results", []) if x.get("ok") is False]
    return out


def check_scout_answers() -> list[str]:
    """Ask Scout 답 평가(scripts/eval_scout_answers.py — kg_reload 주 1회, 운영 /api/scout 에 30문항) — 점수가 기준 아래거나
    9일 넘게 안 돌았으면 알린다. 그래프 질의 0행·결과에 없는 숫자·'데이터 없음' 답을 잡는다(2026-11-06)."""
    p = ROOT / "data" / "eval" / "scout_answers.json"
    if not p.exists():
        return [f"{p.name} 없음 — kg_reload 'Ask Scout 답 평가' 단계 확인"]
    a = json.loads(p.read_text(encoding="utf-8"))
    out = []
    if a.get("date", "") < (NOW.date() - dt.timedelta(days=9)).isoformat():
        out.append(f"Ask Scout 답 평가 마지막 {a.get('date')} — kg_reload 확인")
    if a.get("score", 1.0) < a.get("min", 0.8):
        bad = [x["q"] for x in a.get("results", []) if not x.get("ok")][:4]
        out.append(f"Ask Scout 답 평가 {a.get('pass')}/{a.get('n')}({a.get('score', 0):.0%}) < {a.get('min', 0.8):.0%} — "
                   f"실패 유형 {a.get('fail_by_check')} · 예: {' / '.join(bad)}")
    return out


def check_xg() -> list[str]:
    """출전은 있는데 xG 가 하나도 안 붙은 팀 — Understat 팀 이름 매칭이 어긋난 것(25/26 내내 19개 팀이 0 이었다).
    리그 30% 이상이면 validate_data 가 저장을 막고, 그 아래(한두 팀)는 여기서 팀 이름으로 알린다."""
    from validate_data import XG_LEAGUES, xg_zero_teams
    out = []
    for lg in XG_LEAGUES:
        zero, n = xg_zero_teams(lg)
        if zero:
            out.append(f"{lg} xG 0 팀 {len(zero)}/{n}: {', '.join(zero[:6])} — src/fetch_understat.py 팀 이름 매칭 확인")
    return out


def check_transfer_news() -> list[str]:
    """이적 소식 검증이 돌고 있는지, 지난 이적 기사가 새 소식으로 섞였는지(src/news_verify.py, 2026-12-29 지엘린스키)."""
    import news_verify
    return news_verify.audit(NOW.date())


def check_managers() -> list[str]:
    """감독 소개·교체(src/manager_bio.py) — 소개가 다른 팀 얘기거나(포체티노 '미국 대표팀 감독', 2026-12-23), 떠난 감독이 남아 있으면."""
    import manager_bio
    return manager_bio.audit(NOW.date())


def check_digest() -> list[str]:
    """AI 주간 서술 — 리그마다 마지막 갱신(at)이 DIGEST_STALE_DAYS 넘게 지났으면. 파일은 매일 다시 쓰여 파일 나이로는 안 보였다
    (세리에A 10/26·덴마크·스위스 10/23 문단이 11/03 까지, 2026-11-03 점검)."""
    from ai_notes import DIGEST_STALE_DAYS
    p = ROOT / "data" / "ai" / "digest_text.json"
    if not p.exists():
        return []
    store = json.loads(p.read_text(encoding="utf-8"))
    old = []
    for lg, v in store.items():
        at = str((v or {}).get("at") or "")[:10]
        if at and (NOW.date() - dt.date.fromisoformat(at)).days > DIGEST_STALE_DAYS:
            old.append(f"{lg}({at})")
    return [f"AI 주간 서술 낡음 {len(old)}개 리그: {', '.join(old)} — src/ai_notes.py run_digest 검증·예산 확인"] if old else []


def check_progress() -> list[str]:
    """수집 결과의 '내용' 신선도 — 표가 담은 팀당 경기 수 vs 일정(src/content_progress.py). 원장은 'ok' 인데 FBref 가 10/13
    캐시만 3주 다시 읽고(팀당 5~8경기), Understat 렌 선수가 PSG 로 들어간 것을 원장만 봐서는 못 잡았다(2026-11-03)."""
    import pandas as pd
    import content_progress as cp

    def read(table, lg):
        p = data_path(table, lg)
        return pd.read_csv(p, low_memory=False) if p.exists() else None
    return cp.check_all(read, skip=_fallback_tables())


def _fallback_tables() -> set[str]:
    """원천이 막혀(75) 대체 원천이 채우고 있는 피드의 표 — 내용 지연은 원천 탓이라 알리지 않는다(DATA 화면엔 '대체 원천 사용 중').
    Understat 가 11/02 부터 점검 페이지라 understat_players 가 매일 '2경기 늦음' 빨간불이었다(FotMob xG 가 대신 채움, xg 점검이 따로 봄)."""
    import ops_status
    out = set()
    for a in ops_status.build_status(now=NOW)["agents"]:
        for f in a["feeds"]:
            if f["state"] == "fallback":
                out |= {o.removesuffix("_*") for o in f["outputs"]}
    return out


def check_fair_price() -> list[str]:
    """적정 이적료(src/fee_comps.py) — 배수·범위가 지난 이적에 얼마나 맞는지. 하나 빼고 맞힌 오차 중앙값이 시장가치 하나만
    쓸 때보다 나빠지거나 45%를 넘으면, 또는 범위(가운데 50%) 적중이 35% 밑이면 알린다(2026-10-23 첫 측정 31%·50%)."""
    p = ROOT / "data" / "fee_model.json"
    if not p.exists():
        return ["data/fee_model.json 없음 — daily_data 'fee_comps' 단계 확인"]
    m = json.loads(p.read_text(encoding="utf-8"))
    a = m.get("acc") or {}
    out = []
    if not a:
        out.append(f"적정 이적료 배수 학습 안 됨(이적 직전 시장가치 사례 {m.get('n_mv', 0)}건 — 40건 필요)")
    else:
        if a.get("med_err", 0) > 0.45 or a.get("med_err", 0) > (a.get("mv_only_err") or 1) + 0.02:
            out.append(f"적정 이적료 오차 중앙값 {a['med_err']:.0%} (시장가치만 {a.get('mv_only_err', 0):.0%}) — 배수가 오히려 나빠짐")
        if a.get("in50", 1) < 0.35:
            out.append(f"적정 이적료 범위 적중 {a['in50']:.0%} — 가운데 50% 범위가 실제 이적료를 잘 못 담음")
    built = str(m.get("built") or "")
    if built and (NOW.date() - dt.date.fromisoformat(built)).days > 3:
        out.append(f"적정 이적료 배수가 {built} 이후 다시 안 배워짐")
    return out


def check_arena_special() -> list[str]:
    """ARENA 특별 카드(HOT FORM·MONTHLY) 발행이 멈췄는지(src/arena_special.py)."""
    import arena_special
    return arena_special.audit(NOW.date())


def check_arena_data() -> list[str]:
    """ARENA 카드·상대 구단(/api/arena) — 새로 못 만들어 지난 자료로 버티는 중인지, 능력·성향·체력이 통째로 비었는지. 게임은 그대로 열려서
    사람 눈에는 안 보인다(scripts/precompute_team_units.py, 2026-12-31)."""
    import arena_pool
    import kst
    import run_ledger
    last = next((e for e in reversed(run_ledger.read_all()) if e.get("step") == "arena_live"), {})
    why = "" if last.get("ok", True) else f" · 이유 {last.get('note') or '기록 없음'}"
    r = requests.get(f"{BACKEND}/api/arena", timeout=120)
    if r.status_code != 200 or not arena_pool.readable(r.content):
        return [f"ARENA 카드 자료를 읽을 수 없음(응답 {r.status_code}) — 게임이 안 열림{why}"]
    x, out = r.json(), []
    if why or (x.get("old") or "9") < kst.clock(NOW).isoformat():
        out.append(f"ARENA 카드 자료를 새로 못 만들어 {x.get('old') or '지난'} 자료로 제공 중{why} — publish_data 로그의 'ARENA 재료 실패' 확인")
    empty = [ko for f, ko in (("ab", "능력"), ("dna", "성향"), ("st", "체력")) if f in x["fields"] and not any(p[x["fields"].index(f)] for p in x["players"])]
    if empty:
        out.append(f"ARENA 선수 {'·'.join(empty)} 값이 전원 비어 있음 — 경기 계산이 자리 평균으로만 돎(publish_data 로그의 [arena] 줄 확인)")
    return out


def check_agents() -> list[str]:
    """에이전트 레지스트리 × 실행 원장 — 허용 지연을 넘긴 feed(DATA STATUS 화면과 같은 계산)."""
    import ops_status
    return ops_status.late_feeds(ops_status.build_status(now=NOW))


CHECKS = {"ovr": check_ovr, "arena_special": check_arena_special, "arena_data": check_arena_data, "transfer_news": check_transfer_news, "season": check_season, "hub": check_hub, "frontend": check_frontend, "backend": check_backend,
          "workflows": check_workflows, "news": check_news, "tm_agent": check_tm_agent,
          "coverage": check_coverage, "rating_history": check_rating_history, "ratings": check_ratings,
          "names": check_names, "xg": check_xg, "agents": check_agents, "expectations": check_expectations, "screen": check_screen, "squads": check_squads,
          "identity": check_identity, "fair_price": check_fair_price, "progress": check_progress, "digest": check_digest, "managers": check_managers,
          "scout_answers": check_scout_answers}


def run() -> dict[str, list[str]]:
    res = {}
    for name, fn in CHECKS.items():
        try:
            res[name] = fn()
        except Exception as e:  # noqa: BLE001 — 점검 자체가 깨져도 다른 점검은 계속
            res[name] = [f"점검 실패: {type(e).__name__}: {str(e)[:160]}"]
    return res


# ── 새 문제와 이어지는 문제 ───────────────────────────────────────────────────
# 예전엔 실패 '항목 이름'이 바뀔 때만 알려서, 이미 빨간 항목 안에 새 문제가 생겨도 조용했다(이슈 #2 가 두 달째 열린 채
# 시즌 골이 7주 멈춘 것을 놓침, 2026-12-23). 이제 문제 한 줄마다 처음 본 날을 기억하고 새 줄이 생길 때만 알린다.
SEEN_KEEP_DAYS = 3        # 이만큼 안 보이면 해결로 보고 잊는다 — 하루 걸러 나타나는 문제가 매번 '새 문제'가 되지 않게


def problem_key(check: str, text: str) -> str:
    """같은 문제인지 가르는 열쇠 — 날마다 바뀌는 숫자·날짜·실행 주소는 뺀다."""
    t = re.sub(r"https?://\S+", "", text)
    t = re.sub(r"[+\-−]?\d[\d.,:TZ%/\-]*", "#", t)
    return f"{check}|{' '.join(t.split()).lower()}"


def split_new(res: dict[str, list[str]], seen: dict[str, dict], today: str) -> tuple[dict[str, dict], list[dict], list[dict]]:
    """(새 seen, 새 문제, 이어지는 문제). 문제 = {check, text, first, days}."""
    out, new, old = {}, [], []
    for check, probs in res.items():
        for text in probs:
            k = problem_key(check, text)
            first = (seen.get(k) or {}).get("first")
            item = {"check": check, "text": text, "first": first or today,
                    "days": (dt.date.fromisoformat(today) - dt.date.fromisoformat(first or today)).days}
            if k not in out:
                (old if first else new).append(item)
            out[k] = {"first": first or today, "last": today}
    limit = (dt.date.fromisoformat(today) - dt.timedelta(days=SEEN_KEEP_DAYS)).isoformat()
    for k, v in seen.items():
        if k not in out and v.get("last", "") >= limit:
            out[k] = v
    return out, new, old


def read_seen() -> dict[str, dict]:
    p = ROOT / "data" / "ops" / "watchdog.json"
    try:
        return json.loads(p.read_text(encoding="utf-8")).get("seen") or {}
    except (OSError, ValueError):
        return {}


# ── 이슈 ─────────────────────────────────────────────────────────────────────
def _title(new: list[dict], old: list[dict]) -> str:
    parts = ([f"새 문제 {len(new)}건"] if new else []) + ([f"이어지는 문제 {len(old)}건"] if old else [])
    return "[watchdog] " + (" · ".join(parts) or "전부 정상")


def _body(res: dict[str, list[str]], new: list[dict], old: list[dict]) -> str:
    lines = [f"**{NOW:%Y-%m-%d %H:%M} UTC 점검 — 새 문제 {len(new)}건 · 이어지는 문제 {len(old)}건**", ""]
    if new:
        lines += ["### 🆕 새 문제", *[f"- `{x['check']}` {x['text']}" for x in new], ""]
    if old:
        lines += ["### ⏳ 이어지는 문제",
                  *[f"- `{x['check']}` {x['text']} — {x['days']}일째" for x in sorted(old, key=lambda x: x["days"])], ""]
    ok = [k for k, v in res.items() if not v]
    lines += [f"정상 {len(ok)}/{len(res)}: " + ", ".join(f"`{k}`" for k in ok), "",
              "scripts/watchdog.py 가 매일 갱신합니다. 댓글(알림)은 새 문제가 생길 때만 달리고, 전부 정상이 되면 자동으로 닫힙니다."]
    return "\n".join(lines)


CAUSE_PROMPT = """운영 점검에서 실패한 항목별로, 문제 문구(problems)와 관련된 최근 48시간 실패 단계 기록(related_failed_steps)이다.
가장 그럴듯한 원인과 먼저 확인할 것을 한국어 2~3줄, 각 줄 '- '로 시작하는 목록으로 써라.
- 각 점검은 그 점검의 related_failed_steps 만 근거로 써라. 다른 점검의 기록을 엮지 마라.
- related_failed_steps 가 비어 있으면 '원장에 관련 실패 없음 — 예약 실행이 늦거나 안 돌았을 가능성(Actions 실행 기록 확인)'처럼 써라.
- 줄마다 근거가 된 점검·단계 이름을 괄호로 붙여라. 확실하지 않으면 '추정'이라고 써라.
- 숫자는 데이터에 있는 것만. 데이터에 없는 원인을 단정하지 마라.
데이터:
{facts}"""


def ai_cause(res: dict[str, list[str]]) -> str:
    """실패가 있으면 Gemini 무료 등급으로 원인 추정 2~3줄(참고용, src/llm.py — 하루 4회 한도·숫자 대조).
    키가 없거나 숫자가 원자료와 안 맞으면 빈 문자열 — 이슈는 규칙 기반 본문 그대로."""
    failing = [k for k, v in res.items() if v]
    try:
        import llm  # noqa: PLC0415
        import run_ledger  # noqa: PLC0415
    except ImportError:
        return ""
    if not failing or not llm.available():
        return ""
    since = (NOW - dt.timedelta(hours=48)).isoformat()
    fails = [e for e in run_ledger.read_all() if not e.get("ok") and str(e.get("t", "")) >= since]
    try:
        import agent_registry as ar  # noqa: PLC0415
        agents = ar.AGENTS
    except ImportError:
        agents = ()
    facts = {}
    for k in failing:
        # 관련 기록은 코드가 고른다 — 점검 문구에 나온 워크플로·단계 이름, 에이전트면 그 피드의 단계·워크플로
        text = " ".join([k, *res[k]]).lower()
        names = set(text.replace(":", " ").replace(",", " ").split())
        for a in agents:
            if a.en.lower() in text or f"{a.key} " in text:
                names |= {s.lower() for f in a.feeds for s in (*f.steps, *f.runners)}
        rel = [e for e in fails if str(e.get("runner", "")).lower() in names or str(e.get("step", "")).lower() in names]
        facts[k] = {"problems": res[k][:6],
                    "related_failed_steps": [{x: e.get(x) for x in ("t", "runner", "step", "league", "code", "note") if e.get(x)}
                                             for e in rel[-8:]]}
    llm.start("watchdog", 4)
    try:
        text = (llm.generate(CAUSE_PROMPT.format(facts=json.dumps(facts, ensure_ascii=False)), temperature=0.2) or "").strip()
    finally:
        llm.finish()
    if not text or llm.unverified_numbers(text, facts):      # 이름은 일반 용어(cron 등)가 섞여 숫자만 대조
        return ""
    return "\n".join(ln for ln in text.splitlines() if ln.strip())[:1200]


def write_result(res: dict[str, list[str]], cause: str = "", seen: dict[str, dict] | None = None) -> None:
    """DATA STATUS 화면용 — 점검별 결과를 data/ops/watchdog.json 에(워크플로가 커밋)."""
    out = ROOT / "data" / "ops" / "watchdog.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps({"checked": NOW.isoformat(timespec="seconds"), "results": res,
                               **({"ai_cause": cause} if cause else {}), "seen": seen or {}},
                              ensure_ascii=False, indent=1), encoding="utf-8")


def file_issue(res: dict[str, list[str]], new: list[dict], old: list[dict], cause: str = "") -> None:
    open_ = gh("issues", params={"labels": LABEL, "state": "open", "per_page": 5})
    issue = open_[0] if open_ else None
    title, body = _title(new, old), _body(res, new, old)
    if not new and not old:
        if issue:
            gh(f"issues/{issue['number']}/comments", "POST", json={"body": body})
            gh(f"issues/{issue['number']}", "PATCH", json={"state": "closed", "title": title})
            print(f"이슈 #{issue['number']} 닫음 — 전부 정상")
        return
    if cause:
        body += "\n\n### AI 추정 원인 (참고용)\n" + cause
    if issue is None:
        try:
            gh("labels", "POST", json={"name": LABEL, "color": "d93f0b", "description": "운영 감시 자동 이슈"})
        except requests.HTTPError:
            pass                                          # 이미 있음
        made = gh("issues", "POST", json={"title": title, "body": body, "labels": [LABEL]})
        print(f"이슈 #{made['number']} 생성")
        return
    gh(f"issues/{issue['number']}", "PATCH", json={"title": title, "body": body})
    if new:                                               # 본문 갱신은 알림이 안 간다 — 새 문제가 있을 때만 댓글
        gh(f"issues/{issue['number']}/comments", "POST",
           json={"body": "\n".join(["새 문제가 생겼습니다.", "", *[f"- `{x['check']}` {x['text']}" for x in new]])
                 + (("\n\n### AI 추정 원인 (참고용)\n" + cause) if cause else "")})
    print(f"이슈 #{issue['number']} 갱신 — 새 문제 {len(new)}건 · 이어지는 문제 {len(old)}건")


def main(argv: list[str] | None = None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    args = argv if argv is not None else sys.argv[1:]
    res = run()
    for name, probs in res.items():
        print(f"[{'FAIL' if probs else ' OK '}] {name}")
        for p in probs:
            print(f"        {p}")
    if "--issue" in args:
        seen, new, old = split_new(res, read_seen(), NOW.date().isoformat())
        cause = ai_cause({c: [x["text"] for x in new if x["check"] == c] for c in {x["check"] for x in new}})   # 새 문제만
        if cause:
            print("AI 추정 원인:\n" + cause)
        write_result(res, cause, seen)
        file_issue(res, new, old, cause)
        return 0                                          # 알림은 이슈로 — 실행까지 빨갛게 해 이중 알림 내지 않음
    return 1 if any(res.values()) else 0


if __name__ == "__main__":
    raise SystemExit(main())
