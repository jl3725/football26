"""키퍼 OVR — 해마다 흔들리는 선방률 몫을 줄이고 큰 무대(유럽·A매치) 몫을 넣음. 2026-12-31 사용자: 스빌라르(로마) 88."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]

import ratings_v3 as rv3  # noqa: E402

GK = dict(value=35e6, prev_value=35e6, age=27, pos_group="GK", league_level=100, prev_league_level=100, ss_rating=7.1, minutes=1500,
          prev_ss_rating=7.0, prev_minutes=3200, gk_save_pct=68.0, gk_cs_pct=30.0, prev_gk_save_pct=68.0, prev_gk_cs_pct=30.0)


def _v(**kw) -> float:
    return rv3.absolute_ovr(exact=True, **{**GK, **kw})


def test_half_season_of_saves_moves_little() -> None:
    assert 0 < _v(gk_save_pct=80.0) - _v() < 1.0                              # 예전엔 약 +2.4
    assert 0 < _v(gk_save_pct=77.0, prev_gk_save_pct=77.0) - _v() < 2.2       # 두 시즌 내내 좋으면 조금 더(예전 +4.0 상한)


def test_big_stage_counts_by_minutes_and_level() -> None:
    none, some, full = _v(), _v(x_minutes=600, x_level=100), _v(x_minutes=900, x_level=100, prev_x_minutes=1200, prev_x_level=100)
    assert none < some < full and abs((full - none) - rv3._GK_STAGE_MAX) < 0.35      # 끝까지 채우면 최대 몫(88 위 압축 전)
    assert _v(x_minutes=1800, x_level=75) == none                             # 하부 리그 상대 컵 경기는 큰 무대가 아님
    parts: list = []
    rv3.absolute_ovr(_parts=parts, **{**GK, "x_minutes": 900, "x_level": 100})
    assert dict(parts)["gk_stage"] > 0 and "big" not in dict(parts)


def test_unknown_last_season_is_not_zero() -> None:
    # 25/26 유럽 기록을 모으지 않은 리그(쉬페르리그·MLS…)의 키퍼 — 이번 시즌만큼 뛴 것으로
    kw = dict(x_minutes=600, x_level=100)
    assert _v(**kw) < _v(prev_x_known=False, **kw) == _v(prev_x_minutes=600, prev_x_level=100, **kw)
    assert _v(prev_x_known=False, prev_x_minutes=300, prev_x_level=100, **kw) == _v(prev_x_minutes=300, prev_x_level=100, **kw)
    assert rv3._x_args({"x_minutes": 1})["prev_x_known"] is True and rv3._x_args({"_prev_x_known": False})["prev_x_known"] is False


def test_big_stage_is_goalkeepers_only() -> None:
    kw = dict(value=35e6, age=27, pos_group="DEF", league_level=100, ss_rating=7.0, minutes=1500)
    parts: list = []
    rv3.absolute_ovr(_parts=parts, x_minutes=1800, x_level=100, x_ss_rating=7.0, **kw)
    assert "gk_stage" not in dict(parts)


def test_veteran_on_the_big_stage_beats_a_hot_half_season() -> None:
    # 쿠르투아(34세 €14M · 유럽 두 시즌) ≥ 반 시즌 선방률 80% 인 €40M 24세
    vet = _v(value=14e6, prev_value=14e6, age=34, x_minutes=540, x_level=100, prev_x_minutes=945, prev_x_level=100, prev_nt_minutes=500, prev_nt_level=95,
             gk_save_pct=74.0, prev_gk_save_pct=71.0, gk_cs_pct=41.0, prev_gk_cs_pct=40.0)
    hot = _v(value=40e6, prev_value=20e6, age=24, gk_save_pct=80.0, gk_cs_pct=44.0, prev_minutes=360)
    assert vet > hot
