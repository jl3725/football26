"""시즌 상승 상한 — 가산점은 있되 그 몫만으로 한 시즌 만에 엘리트 위로 뛰지 않는다. 2026-12-31 사용자: 반 헤케(토트넘 12위) 87."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "src"), str(ROOT)]

import position_ovr as po  # noqa: E402
import ratings_v3 as rv3  # noqa: E402

CB = dict(age=26, pos_group="DEF", league_level=100, prev_league_level=100, prev_minutes=3200, hist_minutes=2000)
HECKE = dict(CB, value=60e6, prev_value=45e6, moved=True, ss_rating=7.55, minutes=1500, prev_ss_rating=7.12, hist_ss_rating=6.92)


def _run(**kw) -> tuple[float, dict]:
    parts: list = []
    return rv3.absolute_ovr(_parts=parts, exact=True, **kw), dict(parts)


def _free(monkeypatch, **kw) -> tuple[float, dict]:
    """상한이 없을 때의 값."""
    with monkeypatch.context() as m:
        m.setattr(rv3, "RISE_ELITE", 999.0)
        return _run(**kw)


def test_breakout_season_does_not_pass_elite_door_by_bonus(monkeypatch) -> None:
    free, _ = _free(monkeypatch, **HECKE)
    got, parts = _run(**HECKE)
    assert free > rv3.RISE_ELITE + 0.8 and got < free                     # 예전엔 가산점으로 87 대
    assert parts["rise"] > 0 and parts["rise_cap"] < 0                    # 가산점도, 막힌 몫도 화면에 그대로 보인다
    base = got - parts["rise"] - parts["rise_cap"]
    assert got <= max(rv3.RISE_ELITE, base) + 0.11                        # 가산점 없는 값이 이미 86 을 넘으면 그 값 그대로


def test_bonus_below_elite_is_untouched(monkeypatch) -> None:
    low = dict(HECKE, value=18e6, prev_value=16e6, moved=False)
    free, _ = _free(monkeypatch, **low)
    got, parts = _run(**low)
    assert parts["rise"] > 0.5 and "rise_cap" not in parts and got == free


def test_already_elite_last_season_keeps_one_point_growth(monkeypatch) -> None:
    star = dict(CB, value=75e6, prev_value=75e6, ss_rating=8.1, minutes=1500, prev_ss_rating=7.4, hist_ss_rating=7.35)
    free, fp = _free(monkeypatch, **star)
    got, _ = _run(**star)
    last = rv3.absolute_ovr(value=75e6, ss_rating=7.4, minutes=3200, age=25, pos_group="DEF", league_level=100,
                            prev_ss_rating=7.35, prev_minutes=2000, prev_league_level=100, exact=True)
    assert last > rv3.RISE_ELITE and fp.get("rise", 0) > 0
    assert got <= max(last + rv3.RISE_GROWTH, free - fp["rise"]) + 0.11 and got >= free - fp["rise"] - 0.01


def test_limit_opens_when_the_level_is_repeated() -> None:
    # 같은 활약이 지난 시즌에도 있었다면(두 시즌째) 상한이 올라간다
    again = dict(HECKE, prev_ss_rating=7.55, prev_value=60e6, moved=False)
    assert _run(**again)[0] > _run(**HECKE)[0]
    assert "rise_cap" not in _run(**again)[1]


def test_more_form_never_lowers_and_no_cliff() -> None:
    seq = [_run(**dict(HECKE, value=v * 1e6, prev_value=v * 0.75e6))[0] for v in range(30, 100, 2)]
    assert all(b >= a - 1e-6 for a, b in zip(seq, seq[1:]))               # 몸값이 높을수록 낮아지는 구간 없음
    assert max(b - a for a, b in zip(seq, seq[1:])) < 1.2                 # 문턱에서 갑자기 뛰지 않음
    form = [_run(**dict(HECKE, ss_rating=r / 100))[0] for r in range(690, 800, 5)]
    assert all(b >= a - 1e-6 for a, b in zip(form, form[1:]))


def _final(kw: dict, pos: float) -> float:
    """자리 지표 몫까지 더해 화면에 나가는 값(반올림 전)."""
    info: dict = {}
    c = rv3.absolute_ovr(exact=True, _info=info, **kw)
    res = {"main": "CB", "ovr": round(c + pos), "raw": c + pos, "by_role": {"CB": round(c + pos)}, "fam": {}, "vals": {"CB": c + pos}}
    return po.limit(res, c, info.get("season_top"))["raw"]


def test_position_metrics_cannot_pass_the_limit_either() -> None:
    assert _final(HECKE, 0.7) <= rv3.RISE_ELITE + 0.6 and round(_final(HECKE, 0.7)) == 86     # 상승 몫만 막으면 86.7 → 87
    res = {"main": "CB", "ovr": 87, "raw": 86.51, "by_role": {"CB": 87, "RB": 82}, "fam": {}, "vals": {"CB": 86.51, "RB": 82.4}}
    got = po.limit(res, 85.81, 86.02)
    assert got["ovr"] == 86 and got["by_role"] == {"CB": 86, "RB": 82} and res["ovr"] == 87
    assert po.limit(res, 86.44, 86.0)["raw"] == 86.44                       # 활약 몫 없이도 상한 위 — 공통 OVR 은 지킨다
    assert po.limit(res, 85.81, None) is res and po.limit(res, 85.81, float("nan")) is res and po.limit(res, 85.81, 88.0) is res


def test_better_form_or_value_never_lowers_the_shown_value() -> None:
    # 상한에 걸리는 순간 자리 지표 몫이 통째로 사라져 평점이 오르면 OVR 이 내려가던 것(튀랑 87.1 → 86.5)
    for age in (22, 23, 24, 26, 29):
        for value in (45, 60, 80, 110):
            for resid in (-0.6, 0.0, 0.5):
                kw = dict(HECKE, age=age, value=value * 1e6, prev_value=value * 0.8e6, team_resid=resid, team_games=18)
                for pos in (0.0, 0.6):
                    seq = [_final(dict(kw, ss_rating=r / 100), pos) for r in range(690, 800, 2)]
                    assert min(b - a for a, b in zip(seq, seq[1:])) > -0.13, (age, value, resid, pos)   # −0.1 안쪽은 원래 있던 88 압축 경계


def test_limit_is_judged_on_the_final_scale(monkeypatch) -> None:
    # 잠재력 차감·팀 감점까지 다 거친 값이 엘리트 문턱 아래면 가산점은 그대로
    for kw in (dict(HECKE, age=22), dict(HECKE, team_resid=-0.8, team_games=18)):
        free, _ = _free(monkeypatch, **kw)
        got, parts = _run(**kw)
        assert free <= rv3.RISE_ELITE and got == free and "rise_cap" not in parts


def test_season_top_only_near_elite() -> None:
    info: dict = {}
    rv3.absolute_ovr(exact=True, _info=info, **HECKE)
    assert info["season_top"] >= rv3.RISE_ELITE
    info = {}
    rv3.absolute_ovr(exact=True, _info=info, **dict(HECKE, value=8e6, prev_value=8e6, moved=False))
    assert info == {}


def test_missing_last_season_value_is_not_treated_as_a_newcomer() -> None:
    # 지난 시즌 표·라이트 리그엔 그 전 몸값이 없다 — 그때도 지난 시즌 평점으로 수준을 가늠(케인 지난 시즌 94 → 92 로 내려가던 것)
    star = dict(CB, value=75e6, ss_rating=7.9, minutes=2800, prev_ss_rating=7.6, hist_ss_rating=7.4)
    assert _run(**star)[0] > rv3.RISE_ELITE + 1.0


def test_uncap_is_inverse_of_soft_cap() -> None:
    for v in (80.0, 88.0, 90.5, 95.0):
        assert abs(rv3._uncap(rv3._soft_cap(v)) - v) < 1e-9
