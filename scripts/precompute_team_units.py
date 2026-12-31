"""
배포 빌드 단계에서 런타임 계산을 미리 해 둔다(render.yaml) — 선수 표·출전 포지션 집계·세부 지표 표·선수 DB 응답
(data/runtime_cache/*.pkl)과
리그별 팀 라인 전력(_league_units → data/team_units.json).

Render 무료(0.1 CPU · 512MB)에서는 서버가 깰 때마다 8개 리그 전 팀을 계산하느라 홈·Overview 첫 요청이
70초를 넘겼다(2026-10-15). 빌드 머신에서 한 번 계산해 두면 서버는 파일을 읽기만 한다.
스탬프(시즌 + DB 지문)가 런타임 DB 와 다르면 API 가 무시하고 즉석 계산한다(안전).
커밋하지 않는다(.gitignore) — 로컬에서 돌리면 로컬 DB 기준으로만 유효.

사용: python scripts/build_db.py && python scripts/precompute_team_units.py
"""
from __future__ import annotations

import json
import os
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "src"))


def _arena(M, P) -> None:
    """ARENA(게임) 카드·상대 구단 — 구단별 선발까지라 서버에서 만들면 느리다. 못 만들면 지난번 것을 그때 날짜와 함께 그대로 싣는다: 게임 재료 때문에
    데이터 배포가 멈추면 안 되고, 빠진 채로 보내면 운영 서버가 0.1 CPU 로 같은 계산을 하다 또 실패했다(2026-12-31). 결과는 실행 원장에
    남아 DATA STATUS 와 매일 점검(watchdog arena_data)이 읽는다."""
    import arena_pool as ap  # noqa: PLC0415
    import live_sync  # noqa: PLC0415
    import run_ledger  # noqa: PLC0415
    from api.routers import arena as A  # noqa: PLC0415
    t0, old, why = time.time(), P.disk_old(A._ARENA_CACHE), ""
    (P.RUNTIME_CACHE / A._ARENA_CACHE).unlink(missing_ok=True)                # 지난번 것을 읽지 않고 새로 만들게
    try:
        body = A.arena().body
        if not ap.readable(body):
            raise ValueError("화면이 읽을 수 없는 모양")
        P.disk_put(A._ARENA_CACHE, body)
    except Exception as e:  # noqa: BLE001
        why = f"{type(e).__name__}: {str(getattr(e, 'detail', '') or e)[:120]}"
        fit = lambda x: x if x and ap.readable(x[0]) else None                # noqa: E731 — 지금 화면이 못 읽는 것은 잇지 않는다
        old = fit(old) or fit(live_sync.released(A._ARENA_CACHE))
        if old:
            P.disk_put(A._ARENA_CACHE, old[0], at=old[1])
            A._ARENA_BODY.update(key=M._db_mtime(), body=old[0])             # TONIGHT PACK 은 이 카드로 만든다
        print(f"::warning title=ARENA 재료 실패::{why} — {f'{old[1][:10]} 것을 그대로 싣는다' if old else '지난번 것도 없음'}")
    if os.getenv("GITHUB_ACTIONS"):
        run_ledger.record(run_ledger.runner_name(), "arena_live", 1 if why else 0, time.time() - t0, note=why)


def main() -> int:
    t0 = time.time()
    import api.main as M  # noqa: PLC0415
    from api.routers import arena as A  # noqa: PLC0415
    from api.services import player_data as P  # noqa: PLC0415
    # 1) 선수 표(이번·지난 시즌) · 출전 포지션 집계 → data/runtime_cache/*.pkl (같은 DB 일 때만 런타임이 씀)
    prev = f"{M.SEASON_START - 1}_{M.SEASON_START}"
    for lg in M.ds.available_leagues():
        for season in (None, prev):
            f = P.player_frame(lg, season)
            if f is not None:
                P.disk_put(P.frame_cache_name(lg, season), f)
    for start in (M.SEASON_START, M.SEASON_START - 1):
        P.disk_put(f"roles_{start}.pkl", P.role_counts(None if start == M.SEASON_START else f"{start}_{start + 1}"))
    print(f"[runtime_cache] 선수 표·포지션 집계 저장 ({time.time() - t0:.1f}s)")
    # 1-2) 선수 화면 세부 지표 표(점유율·유럽·컵·시즌 초 안정화 — 리그당 0.5초, 운영 0.1 CPU 에선 선수 첫 화면 15초)
    #      · 선수 DB 응답(/api/database — 3천여 명 프로필, 전역 검색·선수 미리보기)
    for lg in M.ds.available_leagues():
        for comps in ("all", "league"):
            f = M._stat_frame(lg, "blend", comps)
            if f is not None:
                P.disk_put(M._stat_frame_cache_name(lg, "blend", comps), f)
    P.disk_put(M._DATABASE_CACHE, M.database().body)
    _arena(M, P)
    try:
        P.disk_put(A._TONIGHT_CACHE, A.tonight().body)               # TONIGHT PACK — 앞으로 사흘 경기와 끝난 경기 결과
        P.disk_put(A._TONIGHT_OLD_CACHE, A.tonight_old().body)       # 〃 오래된 결과(45일) — 두세 주 쉬었다 온 사람이 부를 때만
    except Exception as e:  # noqa: BLE001 — 게임 재료 때문에 데이터 배포가 멈추면 안 된다
        print(f"::warning title=TONIGHT 재료 없음::{type(e).__name__}: {str(e)[:120]}")
    P.disk_put(M._PREV_PAIRS_CACHE, M._prev_lineup_pairs())          # NETWORK 전 소속 동료(지난 시즌 라인업 전부)
    print(f"[runtime_cache] 세부 지표 표·선수 DB 저장 ({time.time() - t0:.1f}s)")
    # 2) 리그별 팀 라인 전력
    leagues = {}
    for lg in M.ds.available_leagues():
        leagues[lg] = M._compute_league_units(lg)
    import live_sync  # noqa: PLC0415
    out = {"season": M.SEASON_START, "db_sha": live_sync.db_sha(),
           "built": time.strftime("%Y-%m-%d %H:%M:%S"), "leagues": leagues}
    M._UNITS_FILE.write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
    n = sum(len(v) for v in leagues.values())
    print(f"[team_units] {len(leagues)}개 리그 {n}팀 -> {M._UNITS_FILE.name} ({time.time() - t0:.1f}s)")
    # 3) 팀 화면 응답(src/page_shelf.py → runtime_cache/pages.db) — 위 캐시를 다 만든 뒤 프로세스 여럿이 읽어 쓴다.
    #    배포본 작업(Publish Data)에서만(PAGES=1) — 1~2분 걸려 서버 빌드·로컬에선 안 만든다. 실패해도 서버가 그 자리에서 계산한다
    if os.getenv("PAGES") == "1":
        try:
            import page_shelf  # noqa: PLC0415
            page_shelf.build()
        except Exception as e:  # noqa: BLE001
            print(f"::warning title=미리 만든 화면 없음::{type(e).__name__}: {str(e)[:120]}")
            (P.RUNTIME_CACHE / "pages.db").unlink(missing_ok=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
