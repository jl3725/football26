"""서비스 메타데이터와 상태 확인 라우트."""
from __future__ import annotations

import os

from fastapi import APIRouter, Response

import api.bootstrap  # noqa: F401
import datastore as ds
from leagues import ACTIVE_LEAGUE, league_config
import infra_health
import live_sync
import page_shelf
import memtrim
import kst
from season_context import all_windows, current_window, season_label

router = APIRouter(prefix="/api", tags=["meta"])


@router.get("/context")
def context():
    return {
        "today": kst.today().isoformat(),   # 한국 날짜 — 화면의 다른 날짜와 같게
        "data_season": season_label(),
        "window": current_window(),
        "windows": all_windows(),      # 리그마다 다른 이적시장 날짜(FIFA 등록 기간)
    }


@router.get("/leagues")
def leagues():
    result = []
    for league in ds.available_leagues():
        try:
            config = league_config(league)
            result.append(
                {"key": league, "name": config.name, "country": config.country}
            )
        except KeyError:
            result.append({"key": league, "name": league, "country": ""})
    return result


@router.head("/health")
async def health_head():
    """UptimeRobot 같은 감시는 HEAD 로 살핀다 — FastAPI 는 GET 경로에 HEAD 를 자동으로 안 붙여 405 를 돌려줬고, 감시가 10/14 부터
    '다운'으로 보였다(2026-11-05 사용자). 몸체 없이 200 만."""
    return Response(status_code=200)


@router.get("/health")
async def health():
    # async = 일꾼 스레드 40개를 거치지 않는다. 무거운 첫 계산을 기다리는 요청이 40개 쌓이면 상태 확인도 함께 막혀, 살아 있는 서버를
    # Render 가 죽은 것으로 볼 수 있었다(2026-12-29 테스트 서버에서 3분). 잠금·네트워크를 기다리는 일은 넣지 않는다
    return {
        "ok": True,
        "active_league": ACTIVE_LEAGUE,
        "leagues": ds.available_leagues(),
        "infra": infra_health.status(),   # 차단 중인 선택 인프라(neo4j·qdrant)
        # 운영이 어느 커밋으로 떠 있나 — watchdog 이 최신 코드 커밋과 비교(배포 실패로 옛 버전에 머무는 걸 잡는다)
        "commit": os.getenv("RENDER_GIT_COMMIT", "")[:12],
        # 이 프로세스가 언제 떴나(재시작·재배포 횟수 확인) + 실행 중 데이터 받기 상태(src/live_sync.py)
        "up_since": live_sync.STATE["started"],
        "live_sync": {k: live_sync.STATE[k] for k in ("enabled", "data_sha", "data_at", "db_at", "data_files",
                                                       "news_sha", "news_at", "small_at", "small_updated", "last_error",
                                                       "ping_at", "pings", "ping_fail",
                                                       "swap_wait", "swaps_deferred")},
        # 미리 데우기 상태 · 메모리(512MB 서버 — 넘치면 재시작) — '운영이 느리다'를 숫자로 보려고(2026-11-03)
        "proc": {"warming": live_sync.STATE["warming"], "warm_at": live_sync.STATE["warm_at"],
                 "warm_sec": live_sync.STATE["warm_sec"], "mem_mb": memtrim.rss_mb(), **memtrim.STATE},
        "pages": page_shelf.SHELF.status(),   # 미리 만든 팀 화면 — 준비됐나 · 뉴스로 제외된 팀 수 · 쓴 횟수
    }


@router.get("/ops/status")
def ops_status(view: str = ""):
    """DATA STATUS(기본 = 공개용: 상태·마지막 갱신·주기·출처만, view=admin = 관리용 전체) — 에이전트 레지스트리 × 실행 원장(data/ops/runs) × watchdog 결과.
    에이전트·feed 별 마지막 성공, 허용 지연 초과(지연), 최근 실패 단계. 화면: /status · /status/admin."""
    import ops_status as ops   # noqa: PLC0415 — 요청 때만
    live_sync.refresh_small()  # 원장이 5분 넘게 묵었으면 지금 받는다 — 깨어난 직후 하루 전 원장으로 '지연 19건'(2026-11-05)
    full = ops.build_status()
    return full if view == "admin" else ops.public_view(full)
