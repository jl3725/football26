"""WORK RATE — 같은 포지션 안 활동량 백분위(전방 볼 탈취 중심). 지수 순서·가중치·낼 수 없는 경우."""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "src")]

import position_templates as pt  # noqa: E402
import work_rate as wr  # noqa: E402

COL = {k: pt.M[k][1] for k, _w in wr.PARTS}


def _pool(n: int = 40) -> pd.DataFrame:
    """지표마다 0..n-1 이 고르게 깔린 비교 대상 — 서로 엇갈리게 섞어 지표끼리 상관이 없게 한다."""
    rng = np.random.default_rng(7)
    return pd.DataFrame({col: rng.permutation(n).astype(float) for col in COL.values()})


def test_weights_sum_to_one_and_noisy_pressing_weighs_least() -> None:
    w = dict(wr.PARTS)
    assert sum(w.values()) == pytest.approx(1.0)
    assert w["press"] == min(w.values()) and w["rec"] == max(w.values())      # 시즌 간 꾸준함 순서(0.29 < 0.46·0.48 < 0.53)
    assert wr.LEAD in w and all(k in pt.M for k in w)


def test_index_orders_players_and_stays_in_range() -> None:
    pool = _pool()
    top = wr.profile({c: 39.0 for c in COL.values()}, pool)
    mid = wr.profile({c: 19.5 for c in COL.values()}, pool)
    low = wr.profile({c: 0.0 for c in COL.values()}, pool)
    assert top and mid and low
    assert low["index"] < mid["index"] < top["index"] <= 99        # 99 를 넘지 않는다
    assert 40 <= mid["index"] <= 60
    assert top["n"] == len(pool) and [p["key"] for p in top["parts"]] == [k for k, _w in wr.PARTS]


def test_deep_ball_winner_is_not_dragged_below_average() -> None:
    # 깊은 자리에서 많이 끊는 선수(전방 볼 탈취만 낮음) — 예전 가중치(전방 볼 탈취 절반)로는 평균 아래였다
    pool = _pool()
    deep = wr.profile({COL["rec"]: 35.0, COL["tkl"]: 29.0, COL["int"]: 34.0, COL["press"]: 4.0}, pool)
    assert deep and deep["index"] >= 62
    base = {c: 19.5 for c in COL.values()}
    assert wr.profile({**base, COL["rec"]: 39.0}, pool)["index"] > wr.profile({**base, COL["press"]: 39.0}, pool)["index"]


def test_none_without_lead_metric_small_pool_or_too_few_parts() -> None:
    pool = _pool()
    full = {c: 20.0 for c in COL.values()}
    assert wr.profile({k: v for k, v in full.items() if k != COL["press"]}, pool) is None      # 전방 볼 탈취 기록 없음
    assert wr.profile({COL["press"]: 20.0, COL["rec"]: 20.0}, pool) is None                     # 지표 둘뿐
    assert wr.profile(full, pool.head(wr.MIN_POOL - 1)) is None                                 # 비교 대상 부족
    assert wr.profile(full, pool.drop(columns=[COL["press"]])) is None                          # 리그에 기록 자체가 없음
    three = wr.profile({k: v for k, v in full.items() if k != COL["int"]}, pool)                # 셋이면 남은 가중치로
    assert three and len(three["parts"]) == 3


def test_midfield_pressing_stays_out_of_position_ovr() -> None:
    # 2026-12-29: 중앙·수비형 미드필더의 전방 볼 탈취는 WORK RATE 에서만 보여 준다. 레이더(= 포지션 OVR 역할 기여)·세부 지표 묶음 평균에는
    # 넣지 않는다 — 넣어도 다음 시즌 평점을 더 맞히지 못했다(src/position_templates.py 주석). 넣으려면 그 검증을 다시 하고 이 줄을 고칠 것.
    for key in ("CM", "DM"):
        tpl = pt.TEMPLATES[key]
        assert "press" not in tpl["radar"]
        assert not any("press" in keys for _name, keys in tpl["cats"])
    assert "press" in dict(wr.PARTS)
