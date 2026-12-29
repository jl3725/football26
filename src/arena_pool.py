"""ARENA(게임) 재료 — 카드로 나오는 선수와 상대 구단. 화면 /arena 가 한 번 받아 브라우저에서 전부 계산한다(팩·스쿼드·경기).

카드 OVR 은 사이트 OVR 그대로다(폼·대회 활약이 이미 들어 있어 게임용 보정을 따로 더하지 않는다). 카드는 MIN_OVR 이상만 —
전체 7천 명을 다 쓰면 91% 가 76 이하라 팩이 낯선 이름으로만 찬다(2026-12-28 분포).
상대 구단 = 그 구단이 이번 시즌 리그에서 가장 자주 쓴 선발(부상자는 자리 순서대로 벤치가 대신) — 지어낸 팀이 아니다.
무거운 계산(구단별 선발)이라 배포본을 만들 때 미리 해 둔다(scripts/precompute_team_units.py).
"""
from __future__ import annotations

import math

MIN_OVR = 72            # 카드로 나오는 가장 낮은 OVR
MIN_CLUB = 72           # 상대로 나오는 가장 약한 구단(베스트 XI 평균)
SHRINK = 700.0          # 분 — 적게 뛴 선수의 90분당 기록은 같은 자리 평균 쪽으로
# 자리별 90분당 득점·도움 기대 — 기록이 적을 때의 바탕(대략의 리그 평균)
PRIOR = {"GK": (0.0, 0.0), "CB": (0.04, 0.02), "LB": (0.03, 0.09), "RB": (0.03, 0.09), "DM": (0.05, 0.06), "CM": (0.09, 0.11),
         "AM": (0.20, 0.20), "LW": (0.27, 0.18), "RW": (0.27, 0.18), "ST": (0.42, 0.11)}
FIELDS = ("id", "name", "club", "lg", "ovr", "pos", "at", "age", "nat", "photo", "g", "a", "h")


def num(v) -> float | None:
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return x if math.isfinite(x) else None


def card_id(row) -> str:
    """이적해도 같은 카드 — 선수 번호(TM → FotMob), 없으면 이름과 리그."""
    for k, pre in (("tm_id", ""), ("fotmob_id", "f"), ("fm_id", "f")):
        v = num(row.get(k))
        if v:
            return f"{pre}{int(v)}"
    return f"{row.get('norm_key') or row.get('player')}|{row.get('league') or ''}"


def rates(row, role: str) -> tuple[float, float]:
    """(득점, 도움) 90분당 — 실제 골과 기대 득점의 가운데. 골을 누가 넣었는지 고르는 무게로만 쓴다."""
    mins = num(row.get("minutes")) or 0.0
    pg, pa = PRIOR.get(role, (0.08, 0.08))

    def mix(*ks: str) -> float | None:
        xs = [x for x in (num(row.get(k)) for k in ks) if x is not None]
        return sum(xs) / len(xs) if xs else None
    g = mix("npg_per90", "npxg_p90") if num(row.get("npxg_p90")) is not None else mix("npg_per90", "ss_npxg_p90")
    a = mix("ast_per90", "xa_p90") if num(row.get("xa_p90")) is not None else mix("ast_per90", "ss_xa_p90")
    w = mins / (mins + SHRINK)
    return (round(pg if g is None else g * w + pg * (1 - w), 3), round(pa if a is None else a * w + pa * (1 - w), 3))


def nation(v) -> str:
    """국가 이름 — TM 표기 'Korea, South' 는 'South Korea' 로, 'Cote d'Ivoire' 는 악센트를 붙여. 값이 없으면 빈칸."""
    s = "" if v is None or v != v else str(v).strip()
    if ", " in s:
        a, b = s.split(", ", 1)
        s = f"{b} {a}"
    return {"Cote d'Ivoire": "Côte d'Ivoire", "nan": "", "None": ""}.get(s, s)


def entry(row, league: str, ovr: int, positions: list[dict], photo: str, past: list | None = None) -> list | None:
    """선수 한 명 → FIELDS 순서의 줄. 자리를 모르는 선수는 뺀다(스쿼드에 놓을 수 없다)."""
    at = {p["role"]: int(p["ovr"]) for p in positions}
    if not at and "GK" in str(row.get("pos") or "").upper():      # 골키퍼는 자리별 OVR 표가 없다 — 한 자리뿐
        at, positions = {"GK": int(ovr)}, [{"role": "GK"}]
    if not at:
        return None
    main = positions[0]["role"]
    g, a = rates(row, main)
    return [card_id(row), str(row.get("player")), str(row.get("squad") or ""), league, int(ovr), main, at,
            int(num(row.get("age")) or 0), nation(row.get("nationality")), photo or "", g, a, past or []]


def styles(vals: list[tuple[float | None, float | None]]) -> list[str]:
    """구단들의 (점유율, 태클)을 서로 견줘 성향 하나씩 — 점유 상위 30% = possession, 하위 30% = counter, 가운데는 태클이 많은 절반이 press.
    상대로 나오는 구단은 강팀이 많아 리그 평균과 견주면 60% 가 점유형이 된다(2026-12-28: 84곳 중 49곳) → 나오는 구단끼리 견준다."""
    ps, ts = sorted(v[0] for v in vals if v[0] is not None), sorted(v[1] for v in vals if v[1] is not None)

    def rank(xs: list[float], x: float | None) -> float:
        return .5 if x is None or not xs else (sum(v < x for v in xs) + sum(v <= x for v in xs)) / (2 * len(xs))
    out = []
    for p, t in vals:
        r = rank(ps, p)
        out.append("possession" if r >= .7 else "counter" if r <= .3 else "press" if t is not None and rank(ts, t) >= .5 else "balanced")
    return out


def lineup_of(placements: list[dict], bench: list[dict], gone: set[str] | None = None) -> list[dict]:
    """선발 11명 — 빈 칸·결장 선수는 벤치에서 같은 라인의 OVR 높은 선수로."""
    line = {"GK": "GK", "LB": "D", "CB": "D", "RB": "D", "DM": "M", "CM": "M", "AM": "M", "LW": "F", "RW": "F", "ST": "F"}
    grp = {"GK": "GK", "DF": "D", "MF": "M", "FW": "F"}
    used = {p["player"] for p in placements if p.get("player") and not p.get("injured")}
    out = []
    for p in placements:
        who = p
        if not p.get("player") or p.get("player") == "—" or p.get("injured") or (gone and p["player"] in gone):
            want = line.get(p.get("role") or "", "M")
            sub = next((b for b in bench if b["player"] not in used and grp.get(str(b.get("pos") or "")[:2]) == want), None)
            if sub:
                used.add(sub["player"])
                who = {**p, "player": sub["player"], "ovr": sub["ovr"], "photo": sub.get("photo") or ""}
            elif not p.get("player") or p.get("player") == "—":
                continue
        out.append({"name": who["player"], "role": p.get("role") or "CM", "x": round(float(p["x"]), 1), "y": round(float(p["y"]), 1),
                    "ovr": int(who.get("ovr") or 70), "photo": who.get("photo") or ""})
    return out
