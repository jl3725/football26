"""WORK RATE — 공을 되찾는 행동(90분당)으로 본 활동량. 같은 포지션(템플릿) 선수 안 백분위 0~99. 보여 주기만 한다(OVR 미반영).

뛴 거리·스프린트가 아니다 — 그 기록을 무료로 받을 수 있는 곳은 분데스리가 공식·UEFA 대회뿐이고(2026-12-29 조사) 약관은
자동 수집을 금지한다. 그래서 이미 가진 경기 기록(Sofascore 시즌 기록 → src/position_templates.py 지표)으로 만든다.

구성 = 볼 회수 0.30 + 태클 성공 0.25 + 인터셉트 0.25 + 전방 볼 탈취 0.20 의 백분위 가중 평균 → 같은 무리 안에서 다시 백분위.
가중치 = 시즌이 바뀌어도 되풀이되는 정도(25/26 900분+ → 26/27 600분+ 같은 선수 946명, 같은 포지션 안 순위 상관):
  볼 회수 0.53 · 인터셉트 0.48 · 태클 성공 0.46 · 전방 볼 탈취 0.29 → 비례 0.30 · 0.27 · 0.26 · 0.17 을 0.05 단위로.
  전방 볼 탈취는 90분당 0.5회 안팎이라 반 시즌이면 몇 번 차이로 순위가 크게 갈린다(EPL 중앙 미드필더 하위 10% 0.31 · 중간 0.48).
  처음엔 절반을 줬더니(다음 시즌 평점과 이어진다는 라인 단위 백테스트 근거) 깊은 자리에서 많이 끊는 선수가 평균 아래로 나왔다
  (라이스 볼 회수 88 · 인터셉트 86 · 태클 72 인데 지수 47). 꾸준함 기준으로 바꿨다.
OVR 에 넣지 않는 까닭: 전방 볼 탈취를 CM·DM 역할 기여(레이더 평균)에 넣어도 다음 시즌 평점을 더 맞히지 못했다
  (CM 202 · DM 122명, 설명력 +0.0005 · −0.0056 — src/position_templates.py 주석). 리더십 백테스트(2026-11-09)와 같은 원칙.
수비 횟수 셋은 팀 점유율 보정값(position_templates.PADJ_COLS), 전방 볼 탈취는 그대로다.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

import position_templates as ptpl

PARTS: tuple[tuple[str, float], ...] = (("rec", 0.30), ("tkl", 0.25), ("int", 0.25), ("press", 0.20))
LEAD = "press"          # 이 지표가 없으면(Sofascore 시즌 기록이 없는 리그) 값을 내지 않는다 — 넷이 같은 원천이라 함께 빈다
MIN_PARTS = 3
MIN_POOL = 12           # 비교 대상이 이보다 적으면 백분위가 뜻이 없다


def _sorted(pool: pd.DataFrame) -> dict[str, np.ndarray]:
    out = {}
    for key, _w in PARTS:
        col = ptpl.M[key][1]
        if col in pool.columns:
            v = pd.to_numeric(pool[col], errors="coerce").dropna().to_numpy(dtype=float)
            if v.size:
                out[key] = np.sort(v)
    return out


def _pct(srt: np.ndarray, v: np.ndarray) -> np.ndarray:
    """중간 순위 백분위(동률 절반) — 화면 템플릿(position_templates.percentile)과 같은 규칙."""
    lo, hi = np.searchsorted(srt, v, "left"), np.searchsorted(srt, v, "right")
    return (lo + 0.5 * (hi - lo)) / srt.size * 100.0


def _values(frame: pd.DataFrame, key: str) -> np.ndarray:
    col = ptpl.M[key][1]
    if col not in frame.columns:
        return np.full(len(frame), np.nan)
    return pd.to_numeric(frame[col], errors="coerce").to_numpy(dtype=float)


def composite(frame: pd.DataFrame, pool: pd.DataFrame) -> tuple[np.ndarray, dict[str, np.ndarray]]:
    """frame 의 줄마다 (가중 평균 백분위, {지표: 백분위}). 지표가 MIN_PARTS 미만이거나 LEAD 가 없으면 NaN."""
    srt = _sorted(pool)
    acc, wsum, cnt = np.zeros(len(frame)), np.zeros(len(frame)), np.zeros(len(frame))
    pcts: dict[str, np.ndarray] = {}
    for key, w in PARTS:
        if key not in srt:
            continue
        v = _values(frame, key)
        ok = ~np.isnan(v)
        p = np.where(ok, _pct(srt[key], np.nan_to_num(v)), np.nan)
        pcts[key] = p
        acc += np.where(ok, p * w, 0.0)
        wsum += np.where(ok, w, 0.0)
        cnt += ok
    lead = ~np.isnan(pcts[LEAD]) if LEAD in pcts else np.zeros(len(frame), dtype=bool)
    good = lead & (cnt >= MIN_PARTS) & (wsum > 0)
    return np.where(good, acc / np.where(wsum > 0, wsum, 1.0), np.nan), pcts


def profile(row, pool: pd.DataFrame) -> dict | None:
    """한 선수 → {"index": 백분위, "n": 비교 인원, "parts": [{"key", "label", "pct", "raw", "w"}]}. 낼 수 없으면 None.
    pool = 같은 템플릿 비교 대상(출전 기준 통과, api _stat_frame 줄). row 가 pool 밖(출전 부족)이어도 같은 잣대로 잰다."""
    if pool is None or len(pool) < MIN_POOL:
        return None
    mine, pcts = composite(pd.DataFrame([dict(row)]), pool)
    if np.isnan(mine[0]):
        return None
    base, _ = composite(pool, pool)
    base = np.sort(base[~np.isnan(base)])
    if base.size < MIN_POOL:
        return None
    parts = []
    for key, w in PARTS:
        p = pcts.get(key)
        if p is None or np.isnan(p[0]):
            continue
        parts.append({"key": key, "label": ptpl.M[key][0], "pct": int(round(float(p[0]))),
                      "raw": round(float(row.get(ptpl.M[key][1])), 2), "w": w})
    return {"index": int(min(99, round(float(_pct(base, mine)[0])))), "n": int(base.size), "parts": parts}
