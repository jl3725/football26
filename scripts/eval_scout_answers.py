"""
Ask Scout 답 평가 — 운영(또는 로컬) /api/scout 에 data/eval/scout_answers.csv 질문을 실제로 던져 답을 채점한다.

eval_scout.py 는 규칙 라우터 파싱만 본다. 이건 Gemini 가 고른 도구·그래프 질의 결과·답 문장을 본다(2026-11-06 사용자
'그래프 RAG 강화' — '아스날 이적설 기자 보도' 가 원천 48건인데 '데이터 없음'으로 답했다).

checks(세미콜론):
  tool:<이름>          그 도구를 불렀다(여러 단계 중 하나)
  nonempty             마지막 결과가 비지 않았다(그래프 0행·오류·빈 결과가 아님)
  grounded             답 속 숫자가 도구 결과에 있다(서버 grounding.ok)
  contains_any:a|b     답에 a 또는 b 가 있다
  no_empty             '데이터 없음·조회되지 않습니다' 류 문장이 없다
결과 → data/eval/scout_answers.json(점수·실패 목록) — watchdog check_scout_answers 가 읽는다.

    python scripts/eval_scout_answers.py [--base https://football26-smoky.vercel.app] [--limit 5]
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
QUESTIONS = ROOT / "data" / "eval" / "scout_answers.csv"
OUT = ROOT / "data" / "eval" / "scout_answers.json"
BASE = "https://football26-smoky.vercel.app"
PASS_MIN = 0.8
EMPTY = ("데이터가 조회되지", "조회되지 않", "데이터가 없", "데이터 없음", "확인되지 않", "찾을 수 없", "no data")
EX_SOURCE_DOWN = 75


def _ask_once(base: str, q: str, team: str, league: str) -> dict:
    body = json.dumps({"q": q, "team": team or None, "league": league or "EPL"}).encode("utf-8")
    req = urllib.request.Request(f"{base}/api/scout", data=body, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=150) as r:
        return json.loads(r.read())


RETRY_WAIT = 30.0
BUDGET_MIN = 25.0     # 문항 묻기 시간 상한 — 넘으면 남은 문항은 건너뛰고 답한 것만 채점(작업 전체 제한에 걸려 결과를 통째로 잃지 않게)


def quota_hit(note: str) -> bool:
    """Gemini 무료 한도(429·RESOURCE_EXHAUSTED) — 곧바로 다시 물어도 같은 결과다. 11/24 평가는 이걸 문항마다 두 번 더 물어
    문항당 ~2분이 걸렸고, 23번째 문항쯤 kg_reload 작업 제한(60분)에 걸려 취소 — 평가 결과가 통째로 안 남았다."""
    return "429" in note or "RESOURCE_EXHAUSTED" in note


def wait_ready(base: str, max_wait: float = 900.0, sleep=time.sleep) -> bool:
    """운영 서버가 떠서 데우기를 마칠 때까지(/api/health proc.warming) — 11/10 평가가 정기 배포 재시작과 겹쳐 502·503 으로
    11문항이 '실패'였다(답이 나빠진 게 아님). 30초 간격, 최대 15분."""
    end = time.time() + max_wait
    while True:
        try:
            with urllib.request.urlopen(f"{base}/api/health", timeout=60) as r:
                h = json.loads(r.read())
            if not (h.get("proc") or {}).get("warming"):
                return True
        except Exception:  # noqa: BLE001 — 깨는 중
            pass
        if time.time() >= end:
            return False
        sleep(RETRY_WAIT)


def ask(base: str, q: str, team: str, league: str, tries: int = 3, sleep=time.sleep) -> dict:
    """502·503·504·연결 끊김은 서버가 다시 뜨는 중 — 기다렸다 다시(최대 tries 번). Gemini 일시 오류로 규칙 답이 나오면 한 번 더."""
    last: Exception | None = None
    for i in range(tries):
        try:
            res = _ask_once(base, q, team, league)
        except urllib.error.HTTPError as e:
            if e.code not in (502, 503, 504):
                raise
            last = e
        except (urllib.error.URLError, TimeoutError) as e:
            last = e
        else:
            note = str(res.get("note") or res.get("fallback") or "")
            if res.get("engine") == "rules" and "Gemini" in note and not quota_hit(note) and i < tries - 1:
                sleep(RETRY_WAIT / 2)                     # Gemini 503(과부하) — 잠깐 뒤 한 번 더
                continue
            return res
        if i < tries - 1:
            wait_ready(base, max_wait=300.0, sleep=sleep)
            sleep(RETRY_WAIT / 3)
    raise last if last else RuntimeError("응답 없음")


# 단계 기록(steps)이 없는 예전 서버 응답은 intent 로 도구를 거꾸로 찾는다
_INTENT_TOOL = {"graph": "graph_query", "lead": "team_leadership", "news": "player_news", "pform": "player_form",
                "team_now": "team_now", "week": "league_week", "tform": "team_form", "recommend": "recommend_players",
                "similar": "find_similar", "fit": "evaluate_fit", "identity": "club_identity", "managersim": "simulate_manager"}


def _nonempty(res: dict) -> bool:
    steps = res.get("steps") or []
    if steps:
        last = steps[-1]
        if last.get("error"):
            return False
        if last.get("tool") == "graph_query":
            return bool(last.get("count"))
    r = res.get("result")
    if isinstance(r, dict):
        if r.get("error") or r.get("available") is False:
            return False
        if "count" in r:
            return bool(r["count"])
        return any(v for k, v in r.items() if k not in ("team", "league", "player", "note"))
    return bool(r)


def grade(res: dict, checks: str) -> list[str]:
    """실패한 검사 이름들(빈 목록 = 통과)."""
    fails = []
    ans = str(res.get("answer") or "")
    tools = [s.get("tool") for s in res.get("steps") or []] or [_INTENT_TOOL.get(res.get("intent"), res.get("intent"))]
    for c in [x.strip() for x in checks.split(";") if x.strip()]:
        if c.startswith("tool:"):
            if c[5:] not in tools:
                fails.append(f"{c} (불린 도구 {tools or res.get('intent')})")
        elif c == "nonempty":
            if not _nonempty(res):
                fails.append("nonempty")
        elif c == "grounded":
            g = res.get("grounding") or {}
            if g.get("ok") is False:
                fails.append(f"grounded {g.get('unverified')}")
        elif c.startswith("contains_any:"):
            if not any(w and w in ans for w in c.split(":", 1)[1].split("|")):
                fails.append(c)
        elif c == "no_empty":
            if any(w in ans for w in EMPTY):
                fails.append("no_empty")
    if not ans.strip():
        fails.append("빈 답")
    if res.get("engine") != "gemini":
        fails.append(f"engine={res.get('engine')}{' · ' + str(res.get('note'))[:60] if res.get('note') else ''}")
    return fails


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=BASE)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--pause", type=float, default=3.0)
    ap.add_argument("--budget-min", type=float, default=BUDGET_MIN)
    a = ap.parse_args(argv)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    rows = list(csv.DictReader(QUESTIONS.open(encoding="utf-8")))
    if a.limit:
        rows = rows[:a.limit]
    if not wait_ready(a.base):
        print("[scout-eval] 서버가 15분 안에 데우기를 마치지 않음 — 그래도 진행")
    results, down, skipped = [], 0, 0
    start = time.time()
    for i, r in enumerate(rows):
        if i and time.time() - start > a.budget_min * 60:
            skipped = len(rows) - i
            print(f"[scout-eval] {a.budget_min:.0f}분 넘음 — 남은 {skipped}문항 건너뜀(답한 {i}문항만 채점)", flush=True)
            break
        t0 = time.time()
        try:
            res = ask(a.base, r["q"], r.get("team", ""), r.get("league", ""))
            fails = grade(res, r.get("checks", ""))
        except Exception as e:  # noqa: BLE001
            res, fails = {}, [f"요청 실패 {type(e).__name__}: {str(e)[:80]}"]
            down += 1
        results.append({"q": r["q"], "ok": not fails, "fails": fails, "sec": round(time.time() - t0, 1),
                        "tools": [s.get("tool") for s in res.get("steps") or []],
                        "counts": [s.get("count") for s in res.get("steps") or []],
                        "answer": str(res.get("answer") or "")[:240]})
        print(f"{'OK ' if not fails else 'FAIL'} {r['q']}" + (f"  ← {'; '.join(fails)}" if fails else ""), flush=True)
        if i < len(rows) - 1:
            time.sleep(a.pause)
    if down == len(results):
        print("[scout-eval] 서버에 닿지 않음 — 원천 중단(기존 결과 유지)")
        return EX_SOURCE_DOWN
    n_ok = sum(x["ok"] for x in results)
    score = round(n_ok / len(results), 3) if results else 0.0
    by = {}
    for x in results:
        for f in x["fails"]:
            k = f.split(" ")[0].split(":")[0]
            by[k] = by.get(k, 0) + 1
    OUT.write_text(json.dumps({"date": dt.date.today().isoformat(), "base": a.base, "n": len(results), "pass": n_ok,
                               "score": score, "min": PASS_MIN, "fail_by_check": by, "skipped": skipped,
                               "results": results}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"[scout-eval] {n_ok}/{len(results)} 통과 · 점수 {score:.0%} · 실패 유형 {by}"
          + (f" · 시간 초과로 {skipped}문항 건너뜀" if skipped else ""))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
