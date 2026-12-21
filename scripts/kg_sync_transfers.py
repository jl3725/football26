"""
이적 그래프 증분 반영 — 뉴스 수집(daily_news, 2시간마다) 끝에 이적 부분만 AuraDB 에 MERGE 한다.

2026-12-21 사용자: '이적설·링크·done deal 을 KG 로 — 이적은 실시간성이 핫이슈'. 지금까지 그래프의 이적설(LINKED_TO)·루머 주장
(Claim·REPORTED·WRITES_FOR)은 하루 한 번(build_kg --fast) · 주 한 번(kg_reload)이라 화면(1시간)보다 늦었다. 같은 함수
(build_kg.sync_transfers — 증거 단계·공식 기록·옮긴 곳)를 뉴스 주장이 바뀔 때마다 돌린다. 수십 초.
- 이번 실행에 다시 확인 안 된 LINKED_TO·REPORTED·WRITES_FOR 는 지운다(전체 적재와 같은 정리 규칙). 다른 관계는 건드리지 않는다.
- 이적설 이력 파일(data/rumor_history.csv)은 쓰지 않는다 — 이 작업은 그 파일을 커밋하지 않는다(이력은 매일 build_kg 가).
- AuraDB 접속 정보가 없으면 건너뜀(exit 0), 접속이 안 되면 원천 중단(75 — 무료 AuraDB 가 쉬는 중일 수 있다).

    python scripts/kg_sync_transfers.py
"""
from __future__ import annotations

import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "scripts"), str(ROOT / "src"), str(ROOT)]

import build_kg as kg  # noqa: E402

CLEAN = ("LINKED_TO", "REPORTED", "WRITES_FOR")
EX_SOURCE_DOWN = 75


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if not os.getenv("NEO4J_URI"):
        print("[kg-transfers] NEO4J_URI 없음 — 건너뜀")
        return 0
    from neo4j import GraphDatabase  # noqa: PLC0415
    try:
        driver = GraphDatabase.driver(kg.NEO4J_URI, auth=(kg.NEO4J_USER, kg.NEO4J_PASSWORD))
        driver.verify_connectivity()
    except Exception as e:  # noqa: BLE001 — 무료 AuraDB 가 쉬는 중·네트워크
        print(f"[kg-transfers] 그래프 접속 실패 — 원천 중단: {type(e).__name__}: {str(e)[:120]}")
        return EX_SOURCE_DOWN
    n2p_by_league = {lg: kg._players_and_map(lg)[1] for lg in kg.LEAGUE_META}
    with driver.session() as s:
        n = kg.sync_transfers(s, n2p_by_league, history=False, run=kg.RUN)
        for rel in CLEAN:
            k = s.run(f"MATCH ()-[r:{rel}]-() WHERE coalesce(r.seen, '') <> $run WITH DISTINCT r DELETE r RETURN count(r) AS n",
                      run=kg.RUN).single()["n"]
            print(f"  정리 {rel}: {k}")
    driver.close()
    print(f"[kg-transfers] 이적설 {n['rumors']} · 주장 {n['claims']} · 보도 {n['reports']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
