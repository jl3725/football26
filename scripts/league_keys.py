"""
리그 키 목록(공백 구분) — 워크플로가 리그 목록을 직접 적지 않게(새 리그는 src/leagues.py 한 곳).

    python scripts/league_keys.py            # 전 리그
    python scripts/league_keys.py --full     # 풀 리그(FBref·Sofascore·ESPN 수집기)
    python scripts/league_keys.py --lite     # 라이트 리그(FotMob·TM 만 — src/lite_league.py)
    python scripts/league_keys.py --statbunker   # StatBunker comp_id 가 있는 리그(src/fetch_statbunker_team_stats.py)
    python scripts/league_keys.py --stalest-first contracts transfers …   # 전 리그, 이 단계들을 가장 오래 못 받은 리그부터
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))
from leagues import FULL_LEAGUES, LEAGUES, LITE_LEAGUES  # noqa: E402


def stalest_first(keys: list[str], steps: set[str], entries: list[dict] | None = None) -> list[str]:
    """실행 도중 원천이 막히면(TM 405 → 그 실행의 요청 멈춤, src/tm_http.py) 늘 순서 뒤쪽 리그만 못 받았다
    (11/27 MLS · 11/28 쉬페르리그부터 20단계 · 11/29 덴마크·스위스·MLS). 실행 원장(data/ops/runs)에서 리그마다 이 단계들의
    마지막 성공 중 가장 오래된 시각이 이른 리그부터 — 한 번도 성공 못 한 리그가 맨 앞, 같으면 원래 순서(안정 정렬).
    다 받은 날엔 앞 실행과 같은 순서로 돌아온다."""
    if entries is None:
        import run_ledger  # noqa: PLC0415
        entries = run_ledger.read_all()
    last: dict[tuple[str, str], str] = {}
    for e in entries:
        lg, st = e.get("league"), e.get("step")
        if e.get("ok") and lg and st in steps and str(e.get("t") or "") > last.get((lg, st), ""):
            last[(lg, st)] = str(e["t"])
    return sorted(keys, key=lambda lg: min((last.get((lg, s), "") for s in steps), default=""))


if __name__ == "__main__":
    arg = sys.argv[1] if len(sys.argv) > 1 else ""
    if arg == "--statbunker":
        from fetch_statbunker_team_stats import COMP_IDS  # noqa: E402
        keys = [k for k in LEAGUES if k in COMP_IDS]
    elif arg == "--stalest-first":
        keys = list(LEAGUES)
        steps = {s for a in sys.argv[2:] for s in a.replace(",", " ").split()}
        if steps:
            try:
                keys = stalest_first(keys, steps)
            except Exception as e:  # noqa: BLE001 — 원장을 못 읽어도 수집은 원래 순서로
                print(f"[league_keys] 원장 읽기 실패 — 원래 순서: {e}", file=sys.stderr)
    else:
        keys = FULL_LEAGUES if arg == "--full" else LITE_LEAGUES if arg == "--lite" else list(LEAGUES)
    print(" ".join(keys))
