"""예측 성적표 계산과 확률 보정(src/predict_score.py) — 2026-12-28 모델이 '70~80%'라 한 경기의 실제 적중이 53%였다."""
from __future__ import annotations

import datetime as dt
import random

import predict_score as ps


def _row(day: str, res: str, model, elo=(0.4, 0.3, 0.3), fans=(0.5, 0.2, 0.3), lg=("EPL", "EPL"), **kw) -> dict:
    r = {"date": day, "result": res, "home_league": lg[0], "away_league": lg[1], **kw}
    for k, v in (("model", model), ("elo", elo), ("fans", fans)):
        r.update({f"{k}_{x}": p for x, p in zip("hda", v)})
    return r


def _overconfident(n: int = 400) -> list[dict]:
    """모델은 80% 라고 말하지만 실제는 60% 인 가상 기록."""
    rnd = random.Random(7)
    d0 = dt.date(2026, 9, 1)
    return [_row((d0 + dt.timedelta(days=i // 8)).isoformat(), "H" if (x := rnd.random()) < 0.6 else "D" if x < 0.8 else "A", (0.8, 0.1, 0.1)) for i in range(n)]


def test_temper_keeps_order_and_sums_to_one() -> None:
    p = {"H": 0.8, "D": 0.12, "A": 0.08}
    q = ps.temper(p, 0.7)
    assert abs(sum(q.values()) - 1) < 1e-9 and q["H"] < p["H"]
    assert sorted(q, key=q.get) == sorted(p, key=p.get)
    back = ps.temper(q, 1 / 0.7)
    assert all(abs(back[k] - p[k]) < 1e-9 for k in p)


def test_calibration_learns_from_overconfidence_and_does_not_feed_back() -> None:
    rows = _overconfident()
    t = ps.fit_temperature(rows)
    assert t < 0.8
    wf = ps.walk_forward(rows)
    assert wf["n"] == 400 and wf["after"] < wf["before"]
    # 보정한 값을 기록했어도(model_t) 원래 확률로 되돌려 배우므로 온도가 그대로
    done = []
    for r in rows:
        q = ps.temper(ps.probs(r, "model"), t)
        done.append({**r, "model_h": q["H"], "model_d": q["D"], "model_a": q["A"], "model_t": t})
    assert ps.fit_temperature(done) == t


def test_too_few_matches_means_no_calibration() -> None:
    assert ps.fit_temperature(_overconfident(60)) == 1.0


def test_breakdowns_use_the_same_matches() -> None:
    rows = [_row("2026-12-20", "H", (0.7, 0.2, 0.1)), _row("2026-10-01", "A", (0.7, 0.2, 0.1), lg=("EPL", "LaLiga")),
            _row("2026-12-21", "D", (0.3, 0.3, 0.4), lg=("LaLiga", "LaLiga"), model_ver="v3"), _row("2026-12-22", "", (0.5, 0.3, 0.2))]
    rows.append({**_row("2026-12-20", "H", (0.7, 0.2, 0.1)), "fans_h": None})      # 팬 예측이 없는 경기는 빠진다
    c = ps.common(rows)
    assert len(c) == 3
    assert {x["league"]: x["n"] for x in ps.by_league(c)} == {"EPL": 1, "CROSS": 1, "LaLiga": 1}
    assert [w["n"] for w in ps.windows(c, dt.date(2026, 12, 28))] == [2, 3, 3]
    b = next(x for x in ps.bands(c) if x["lo"] == 0.70)
    assert b["model"] == {"n": 2, "p": 0.7, "acc": 0.5}
    assert [v["ver"] for v in ps.versions(c)] == ["v2", "v3"]
    home = next(x for x in ps.bias(c) if x["key"] == "HOME")["model"]
    assert home["said"] == round((0.7 + 0.7 + 0.3) / 3, 3) and home["real"] == round(1 / 3, 3) and home["diff"] > 0
    assert ps.edge(c, "model", "elo")["clear"] is False                             # 3경기로는 우열을 말하지 않는다


def test_bad_or_missing_file_is_no_calibration(tmp_path, monkeypatch) -> None:
    import predict_model as pm
    monkeypatch.setattr(pm, "__file__", str(tmp_path / "src" / "predict_model.py"))
    (tmp_path / "data").mkdir()
    pm._WDL.clear()
    assert pm.wdl_temperature() == 1.0
    (tmp_path / "data" / "model_wdl.json").write_text('{"t": 9}', encoding="utf-8")
    assert pm.wdl_temperature() == 1.0
    pm._WDL.clear()
