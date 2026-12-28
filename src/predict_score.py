"""예측 성적표 계산 — 리그별 · 확률 구간별 실제 적중 · 최근 30/90일 · 모델 버전 · 치우침(홈·원정·강팀), 그리고 확률 보정 학습.

원천은 data/predictions_log.csv(경기 전 기록 + 결과) 한 곳. 화면(/api/prediction-league)과 보정(scripts/calibrate_model.py)이
같은 함수를 쓴다. 비교는 늘 '셋 다 예측한 같은 경기'로 한다(출처마다 경기 수가 다르면 공정하지 않다).
"""
from __future__ import annotations

import datetime as dt
import math

SOURCES = ("fans", "model", "elo")
OUT = ("H", "D", "A")
BANDS = ((0.0, 0.40), (0.40, 0.50), (0.50, 0.60), (0.60, 0.70), (0.70, 0.80), (0.80, 1.01))
MIN_LEAGUE = 20          # 리그별 표 — 이보다 적으면 빼지 않고 '표본 적음'으로 표시할 기준
FAV = 0.60               # '강팀' = 그 결과에 60% 이상을 준 경기
T_GRID = [round(0.50 + 0.02 * i, 2) for i in range(36)]      # 0.50 ~ 1.20
T_MIN_N = 120            # 이만큼 쌓이기 전엔 보정하지 않는다
T_PRIOR = 36.0           # 1(보정 없음) 쪽으로 당기는 힘 — 표본이 적은 시즌 초에 크게 흔들리지 않게


def blank(v) -> bool:
    return v is None or v != v or str(v).strip() in ("", "nan")


def probs(r: dict, k: str) -> dict | None:
    v = [r.get(f"{k}_{x}") for x in ("h", "d", "a")]
    return None if any(blank(x) for x in v) else {o: float(x) for o, x in zip(OUT, v)}


def temper(p: dict, t: float) -> dict:
    """확률을 온도 t 로 — t<1 이면 자신감을 낮춘다. 순서(가장 가능성 높은 결과)는 바뀌지 않는다."""
    q = {k: max(1e-6, v) ** t for k, v in p.items()}
    s = sum(q.values())
    return {k: v / s for k, v in q.items()}


def raw_model(r: dict) -> dict | None:
    """보정 전 모델 확률 — 기록할 때 쓴 온도(model_t)를 되돌린다. 비어 있으면 보정 전 기록."""
    p = probs(r, "model")
    t = r.get("model_t")
    return p if p is None or blank(t) or float(t) == 1.0 else temper(p, 1.0 / float(t))


def brier(p: dict, res: str) -> float:
    return sum((p[o] - (o == res)) ** 2 for o in OUT)


def score(rows: list[dict], k: str, get=probs) -> dict:
    n = hit = 0
    br = ll = 0.0
    for r in rows:
        p = get(r, k)
        if not p:
            continue
        n += 1
        hit += max(p, key=p.get) == r["result"]
        br += brier(p, r["result"])
        ll -= math.log(max(1e-6, p[r["result"]]))
    return {"n": n, "acc": round(hit / n, 3) if n else None, "brier": round(br / n, 3) if n else None,
            "logloss": round(ll / n, 3) if n else None, "hits": hit}


def finished(rows: list[dict]) -> list[dict]:
    return [r for r in rows if r.get("result") in OUT]


def common(rows: list[dict]) -> list[dict]:
    """셋 다 예측한 끝난 경기."""
    return [r for r in finished(rows) if all(probs(r, k) for k in SOURCES)]


def league_of(r: dict) -> str:
    """리그 경기면 그 리그, 다른 리그끼리·우리 리그 밖 팀이 낀 경기는 CROSS(유럽대회·컵)."""
    h, a = r.get("home_league"), r.get("away_league")
    return str(h) if not blank(h) and not blank(a) and str(h) == str(a) else "CROSS"


def by_league(rows: list[dict]) -> list[dict]:
    by: dict[str, list] = {}
    for r in rows:
        by.setdefault(league_of(r), []).append(r)
    out = [{"league": lg, "n": len(xs), "thin": len(xs) < MIN_LEAGUE, **{k: score(xs, k) for k in SOURCES}} for lg, xs in by.items()]
    return sorted(out, key=lambda x: -x["n"])


def bands(rows: list[dict]) -> list[dict]:
    """가장 가능성 높다고 본 결과의 확률 구간마다 — 말한 확률(p)과 실제 적중률(acc). 둘이 같을수록 믿을 수 있는 확률."""
    out = []
    for lo, hi in BANDS:
        b: dict = {"lo": lo, "hi": min(hi, 1.0)}
        for k in SOURCES:
            xs = [(max(p.values()), max(p, key=p.get) == r["result"]) for r in rows if (p := probs(r, k)) and lo <= max(p.values()) < hi]
            b[k] = {"n": len(xs), "p": round(sum(x for x, _ in xs) / len(xs), 3), "acc": round(sum(h for _, h in xs) / len(xs), 3)} if xs else {"n": 0, "p": None, "acc": None}
        out.append(b)
    return out


def windows(rows: list[dict], today: dt.date) -> list[dict]:
    out = []
    for days in (30, 90, 0):
        lo = (today - dt.timedelta(days=days)).isoformat() if days else ""
        xs = [r for r in rows if str(r.get("date"))[:10] >= lo]
        out.append({"days": days, "n": len(xs), **{k: score(xs, k) for k in SOURCES}})
    return out


def versions(rows: list[dict]) -> list[dict]:
    """모델 버전마다 — 같은 경기의 Elo 기준과 나란히(버전마다 경기가 달라 서로 바로 비교할 수 없다)."""
    by: dict[str, list] = {}
    for r in rows:
        v = "v2" if blank(r.get("model_ver")) else str(r["model_ver"])
        by.setdefault(v if blank(r.get("model_t")) else f"{v}+", []).append(r)
    return [{"ver": v, "since": min(str(r["date"])[:10] for r in xs), "model": score(xs, "model"), "elo": score(xs, "elo")} for v, xs in sorted(by.items())]


def bias(rows: list[dict]) -> list[dict]:
    """치우침 — 말한 확률의 평균과 실제 비율. 홈·무·원정, 강팀(60%+)이 이긴 비율. diff>0 = 실제보다 높게 봄."""
    out = []
    for key, en in (("H", "HOME"), ("D", "DRAW"), ("A", "AWAY"), ("FAV", "FAVOURITE")):
        row: dict = {"key": en}
        for k in SOURCES:
            if key == "FAV":
                xs = [(p[o], r["result"] == o) for r in rows if (p := probs(r, k)) for o in ("H", "A") if p[o] >= FAV]
            else:
                xs = [(p[key], r["result"] == key) for r in rows if (p := probs(r, k))]
            said, real = (sum(x for x, _ in xs) / len(xs), sum(h for _, h in xs) / len(xs)) if xs else (None, None)
            row[k] = {"n": len(xs), "said": None if said is None else round(said, 3), "real": None if real is None else round(real, 3),
                      "diff": None if said is None else round(said - real, 3)}
        out.append(row)
    return out


def edge(rows: list[dict], a: str, b: str) -> dict:
    """a 와 b 의 브라이어 차(경기마다 짝지어) — 표준오차의 2배를 넘어야 '차이 있음'."""
    d = [brier(pa, r["result"]) - brier(pb, r["result"]) for r in rows if (pa := probs(r, a)) and (pb := probs(r, b))]
    n = len(d)
    if n < 30:
        return {"n": n, "diff": None, "clear": False}
    m = sum(d) / n
    se = math.sqrt(sum((x - m) ** 2 for x in d) / (n - 1) / n)
    return {"n": n, "diff": round(m, 4), "clear": abs(m) > 2 * se}


# ── 확률 보정 ──────────────────────────────────────────────────────────────────────────────────────────────────────

def fit_temperature(rows: list[dict]) -> float:
    """끝난 경기로 브라이어를 가장 줄이는 온도. 보정 전 확률로 배운다(이미 보정된 값으로 다시 배우면 되먹임)."""
    xs = [(p, r["result"]) for r in finished(rows) if (p := raw_model(r))]
    if len(xs) < T_MIN_N:
        return 1.0
    return min(T_GRID, key=lambda t: sum(brier(temper(p, t), res) for p, res in xs) + T_PRIOR * 0.5 * (t - 1) ** 2)


def walk_forward(rows: list[dict]) -> dict:
    """날짜를 따라가며 '그날 이전 기록만'으로 배운 온도를 그날 경기에 — 앞날을 보지 않은 효과."""
    xs = sorted((r for r in finished(rows) if raw_model(r)), key=lambda r: str(r["date"]))
    before = after = 0.0
    diffs: list[float] = []
    for day in sorted({str(r["date"])[:10] for r in xs}):
        t = fit_temperature([r for r in xs if str(r["date"])[:10] < day])
        for r in (r for r in xs if str(r["date"])[:10] == day):
            p = raw_model(r)
            b0, b1 = brier(p, r["result"]), brier(temper(p, t), r["result"])
            before, after = before + b0, after + b1
            diffs.append(b1 - b0)
    n = len(diffs)
    if n < 2:
        return {"n": n, "before": None, "after": None, "se": None}
    m = sum(diffs) / n
    return {"n": n, "before": round(before / n, 4), "after": round(after / n, 4),
            "se": round(math.sqrt(sum((x - m) ** 2 for x in diffs) / (n - 1) / n), 4)}
