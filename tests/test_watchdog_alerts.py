"""경보 — 새 문제만 알리기, 알려진 예외."""
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "src"), str(ROOT / "scripts")]

import eval_ratings as er  # noqa: E402
import watchdog as wd  # noqa: E402


def test_same_problem_with_new_numbers_is_not_new() -> None:
    a = "SerieA StatBunker 팀 통계 늦음: 팀당 7경기분 · 일정 16경기(가운데 값 9경기 늦음)"
    b = "SerieA StatBunker 팀 통계 늦음: 팀당 7경기분 · 일정 17경기(가운데 값 10경기 늦음)"
    assert wd.problem_key("progress", a) == wd.problem_key("progress", b)
    x = "ci.yml 최근 실행 failure (2026-12-22T01:01) https://github.com/x/y/actions/runs/1"
    y = "ci.yml 최근 실행 failure (2026-12-23T02:08) https://github.com/x/y/actions/runs/2"
    assert wd.problem_key("workflows", x) == wd.problem_key("workflows", y)
    assert wd.problem_key("screen", "team_xg Arsenal: 1 ≠ 2") != wd.problem_key("screen", "team_xg Elche: 1 ≠ 2")


def test_new_line_inside_an_already_failing_check_is_new() -> None:
    seen, new, old = wd.split_new({"ratings": ["Doku 89 (기대 82~86)"]}, {}, "2026-12-01")
    assert [x["text"] for x in new] == ["Doku 89 (기대 82~86)"] and not old
    seen, new, old = wd.split_new({"ratings": ["Doku 90 (기대 82~86)", "골 원천 멈춤: EPL"]}, seen, "2026-12-05")
    assert [x["text"] for x in new] == ["골 원천 멈춤: EPL"]
    assert [(x["text"], x["days"]) for x in old] == [("Doku 90 (기대 82~86)", 4)]


def test_flapping_problem_is_remembered_then_forgotten() -> None:
    seen, _, _ = wd.split_new({"news": ["번역률 낮음"]}, {}, "2026-12-01")
    seen, new, old = wd.split_new({"news": []}, seen, "2026-12-02")
    assert not new and not old and seen
    _, new, old = wd.split_new({"news": ["번역률 낮음"]}, seen, "2026-12-03")
    assert not new and old[0]["days"] == 2
    seen, _, _ = wd.split_new({"news": []}, seen, "2026-12-10")
    assert not seen


def test_issue_comments_only_on_new_problems(monkeypatch) -> None:
    calls = []

    def fake(path, method="GET", **kw):
        calls.append((method, path, kw.get("json")))
        return [{"number": 2, "body": ""}] if method == "GET" else {"number": 2}

    monkeypatch.setattr(wd, "gh", fake)
    item = {"check": "news", "text": "번역률 낮음", "first": "2026-12-01", "days": 3}
    wd.file_issue({"news": ["번역률 낮음"]}, [], [item])
    assert [c[:2] for c in calls if c[0] != "GET"] == [("PATCH", "issues/2")]
    calls.clear()
    wd.file_issue({"news": ["번역률 낮음"]}, [item], [])
    assert ("POST", "issues/2/comments") in [c[:2] for c in calls]
    calls.clear()
    wd.file_issue({"news": []}, [], [])
    assert calls[-1][2]["state"] == "closed"


def _row(ovr: float) -> pd.DataFrame:
    return pd.DataFrame([{"league": "EPL", "player": "X", "minutes": 900, "ovr": ovr}])


def test_known_exception_covers_only_the_allowed_gap(tmp_path, monkeypatch) -> None:
    (tmp_path / "golden.csv").write_text("kind,league,player,metric,lo,hi,league_b,player_b,note\nrange,EPL,X,ovr,81,84,,,기준\n",
                                         encoding="utf-8")
    (tmp_path / "known_exceptions.csv").write_text(
        "kind,league,player,metric,allow_lo,allow_hi,since,review,reason\nrange,EPL,X,ovr,80,84,2026-12-23,2027-03-01,이유\n",
        encoding="utf-8")
    monkeypatch.setattr(er, "EVAL_DIR", tmp_path)
    known: list[dict] = []
    assert er.golden(_row(80), known) == [] and known[0]["resolved"] is False
    assert len(er.golden(_row(79))) == 1                     # 더 벗어나면 다시 위반
    known = []
    assert er.golden(_row(82), known) == [] and known[0]["resolved"] is True
    assert len(er.golden(_row(80), exceptions={})) == 1       # 기준 자체는 그대로


def test_every_exception_points_at_a_real_standard() -> None:
    import csv
    with (er.EVAL_DIR / "golden.csv").open(encoding="utf-8") as fh:
        std = {(r["league"], r["player"], r["metric"]) for r in csv.DictReader(fh) if r["kind"] == "range"}
    assert set(er.known_exceptions()) <= std
