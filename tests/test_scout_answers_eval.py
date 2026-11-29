"""Ask Scout 답 평가 채점(scripts/eval_scout_answers.grade) — 서버 없이."""
from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "scripts")]

import eval_scout_answers as ev  # noqa: E402


def test_grade_catches_empty_graph_and_no_data_phrase() -> None:
    res = {"engine": "gemini", "intent": "graph", "answer": "현재 관련 데이터가 조회되지 않습니다.",
           "steps": [{"tool": "graph_query", "count": 0, "error": None}], "grounding": {"ok": True, "unverified": []}}
    fails = ev.grade(res, "tool:graph_query;nonempty;no_empty;grounded")
    assert fails == ["nonempty", "no_empty"]


def test_grade_passes_good_answer_and_reads_old_responses() -> None:
    res = {"engine": "gemini", "intent": "lead", "answer": "아스날 주장은 Martin Ødegaard 입니다.",
           "result": {"team": "Arsenal", "captains": [{"name": "Martin Ødegaard"}]}}          # 단계 기록 없는 예전 응답
    assert ev.grade(res, "tool:team_leadership;contains_any:Ødegaard|외데고르;grounded") == []


def test_grade_flags_rule_fallback_and_ungrounded_numbers() -> None:
    res = {"engine": "rules", "intent": "graph", "answer": "열기 88", "note": "Gemini 실패",
           "steps": [{"tool": "graph_query", "count": 2}], "grounding": {"ok": False, "unverified": ["88"]}}
    fails = ev.grade(res, "grounded")
    assert fails[0].startswith("grounded") and fails[-1].startswith("engine=rules")


def test_ask_does_not_retry_gemini_quota_429(monkeypatch) -> None:
    calls = []

    def once(base, q, team, league):
        calls.append(q)
        return {"engine": "rules", "answer": "규칙 답", "note": "Gemini 실패(Gemini 오류: gemini 429 RESOURCE_EXHAUSTED)"}
    monkeypatch.setattr(ev, "_ask_once", once)
    res = ev.ask("http://x", "질문", "", "", sleep=lambda s: None)
    assert res["engine"] == "rules" and len(calls) == 1          # 한도 초과는 다시 묻지 않음(11/24 문항당 ~2분)


def test_ask_retries_other_gemini_errors_once_more(monkeypatch) -> None:
    replies = [{"engine": "rules", "answer": "a", "note": "Gemini 실패(503)"}, {"engine": "gemini", "answer": "b"}]
    monkeypatch.setattr(ev, "_ask_once", lambda *a: replies.pop(0))
    assert ev.ask("http://x", "질문", "", "", sleep=lambda s: None)["engine"] == "gemini"


def test_budget_stops_asking_and_grades_answered_only(monkeypatch, tmp_path) -> None:
    q = tmp_path / "q.csv"
    q.write_text("q,team,league,checks\n하나,,EPL,\n둘,,EPL,\n셋,,EPL,\n", encoding="utf-8")
    out = tmp_path / "out.json"
    monkeypatch.setattr(ev, "QUESTIONS", q)
    monkeypatch.setattr(ev, "OUT", out)
    monkeypatch.setattr(ev, "wait_ready", lambda base, **k: True)
    monkeypatch.setattr(ev, "ask", lambda *a, **k: {"engine": "gemini", "answer": "답"})
    assert ev.main(["--budget-min", "0", "--pause", "0"]) == 0
    import json
    d = json.loads(out.read_text(encoding="utf-8"))
    assert d["n"] == 1 and d["skipped"] == 2 and d["score"] == 1.0
