"""예측 확률 보정 — 모델이 말한 확률과 실제 적중률을 맞춘다(매일 daily_data, 예측 기록 뒤).

2026-12-28: 70~80%라고 한 경기의 실제 적중이 53%, 80% 이상은 75%였다(691경기). 끝난 경기의 '보정 전 확률'로 온도 하나를
배워 data/model_wdl.json 에 쓰고, api._attach_model 이 승·무·패 확률에 적용한다. 예상 결과(가장 높은 쪽)는 바뀌지 않는다.
앞날을 보지 않는 시험(walk-forward)에서 나아지지 않으면 1(보정 없음)로 둔다.

사용법: python scripts/calibrate_model.py [--write]
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "src"))

import kst  # noqa: E402
import predict_score as ps  # noqa: E402

LOG, OUT = ROOT / "data" / "predictions_log.csv", ROOT / "data" / "model_wdl.json"


def learn(rows: list[dict]) -> dict:
    wf, t = ps.walk_forward(rows), ps.fit_temperature(rows)
    if wf["after"] is None or wf["after"] >= wf["before"]:
        t = 1.0
    return {"t": t, "n": wf["n"], "brier_before": wf["before"], "brier_after": wf["after"], "se": wf["se"], "asof": kst.today().isoformat()}


def main() -> int:
    out = learn(pd.read_csv(LOG, dtype={"event_id": str}).to_dict("records"))
    print(f"[calibrate] 온도 {out['t']} · {out['n']}경기 · 브라이어 {out['brier_before']} → {out['brier_after']} (표준오차 {out['se']})")
    if "--write" in sys.argv:
        OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
