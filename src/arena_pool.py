"""ARENA(게임) 재료 — 카드로 나오는 선수와 상대 구단. 화면 /arena 가 한 번 받아 브라우저에서 전부 계산한다(팩·스쿼드·경기).

카드 OVR 은 사이트 OVR 그대로다(폼·대회 활약이 이미 들어 있어 게임용 보정을 따로 더하지 않는다). 카드는 MIN_OVR 이상만 —
전체 7천 명을 다 쓰면 91% 가 76 이하라 팩이 낯선 이름으로만 찬다(2026-12-28 분포). 경기에는 그 아래 선수도 선다 — 따로 둔 출전 명단(src/arena_men.py).
상대 구단 = 그 구단이 이번 시즌 리그에서 가장 자주 쓴 선발(부상자는 자리 순서대로 벤치가 대신) — 지어낸 팀이 아니다.
무거운 계산(구단별 선발)이라 배포본을 만들 때 미리 해 둔다(scripts/precompute_team_units.py).
"""
from __future__ import annotations

import datetime as dt
import json
import math

import kst

MIN_OVR = 72            # 카드로 나오는 가장 낮은 OVR
MIN_CLUB = 72           # 상대로 나오는 가장 약한 구단(베스트 XI 평균)
SHRINK = 700.0          # 분 — 적게 뛴 선수의 90분당 기록은 같은 자리 평균 쪽으로
# 자리별 90분당 득점·도움 기대 — 기록이 적을 때의 바탕(대략의 리그 평균)
PRIOR = {"GK": (0.0, 0.0), "CB": (0.04, 0.02), "LB": (0.03, 0.09), "RB": (0.03, 0.09), "DM": (0.05, 0.06), "CM": (0.09, 0.11),
         "AM": (0.20, 0.20), "LW": (0.27, 0.18), "RW": (0.27, 0.18), "ST": (0.42, 0.11)}
FIELDS = ("id", "name", "club", "lg", "ovr", "pos", "at", "age", "nat", "photo", "g", "a", "h", "ab", "dna", "st", "lv")      # dna = 성향(src/arena_dna) · st = 체력(src/arena_stamina, [값, 잰 선발 수, 끝까지 뛴 수]) · lv = 능력의 포지션 차이(levels) — entry 다음에 붙는다. 새 칸은 늘 맨 뒤에(옛 화면은 뒤를 안 읽는다)
# 카드 능력 6가지 — 같은 포지션 템플릿 안 백분위(src/position_templates.M 의 지표 묶음). 화면 web/lib/arena/tactics.ts 의 AB 와 순서가 같다
ABIL = {"PAS": ("pass", "long", "f3"), "CRE": ("kp", "xa", "bigc"), "DRI": ("drib", "dribp"), "DEF": ("tkl", "int", "rec", "clr", "blk", "press"),
        "PHY": ("aerp", "aer", "grdp", "duelp"), "FIN": ("npxg", "npg", "shots", "sot")}
# 포지션 사이의 차이를 재는 지표 — 모든 필드 선수를 한 줄로 세워 견준다. 성공률은 맡은 일과 맞서는 상대가 자리마다 달라(센터백은 쉬운 패스가 많고
# 공격수는 늘 센터백과 다툰다) 횟수만 쓴다
LEVEL = {"PAS": ("f3",), "CRE": ("kp", "xa", "bigc"), "DRI": ("drib",), "DEF": ("tkl", "int", "rec", "clr", "blk"), "PHY": ("aer",), "FIN": ("npxg", "npg", "shots", "sot")}
LEVEL_PT = 0.6          # 백분위 1 차이 = 0.6점 (그 능력을 가장 잘하는 자리의 평균 = 0)
LEVEL_OWN = ("PAS", "CRE", "DRI", "FIN")      # 공을 다루는 능력 — 자리 평균을 넘는 기록이면 그 선수는 그만큼 덜 깎는다. 수비·공중볼 횟수는 맡은 일의 양이라 자리 평균 그대로
LEVEL_MIN = 40          # 명 — 한 자리(또는 한 리그)에 이만큼은 있어야 잰다
AB_POOL = 450           # 분 — 견줄 무리에 드는 최소 출전
AB_FULL = 1200.0        # 분 — 이만큼 뛰어야 차이를 다 인정(그 아래는 0 쪽으로)
AB_SPREAD = 0.16        # 백분위 1 차이 = OVR 0.16 (같은 포지션 무리에서 맨 끝과 가운데가 약 ±8)
AB_MAX = 7              # 한 능력이 OVR 에서 벗어나는 한도
AB_NEED = 4             # 잴 수 있는 능력이 이보다 적으면 전부 OVR 그대로
DNA_MIN = 5             # 경기 — 이보다 적게 치른 구단은 성향을 재지 않는다

# 화면(web/lib/arena/types.ts)이 꼭 있어야 읽는 이름들 — 선택(?)으로 적힌 것은 없어도 된다. 지난번에 만든 것을 보내도 되는지 가린다
NEED = {"card": ("id", "name", "club", "lg", "ovr", "pos", "at", "age", "nat", "photo", "g", "a"),
        "club": ("team", "league", "logo", "color", "formation", "ovr", "style", "xi"), "man": ("name", "role", "x", "y", "ovr", "photo"),
        "issue": ("key", "kind", "tag", "from", "to", "at", "of", "cards")}
LEAST = (300, 20)       # 카드 · 상대 구단 — 이보다 적으면 팩과 오늘의 경기가 안 만들어진다


def readable(body: bytes) -> bool:
    """/api/arena 본문을 지금 화면이 읽을 수 있나."""
    try:
        x = json.loads(body)
        men = [m for c in x["clubs"] for m in c["xi"]]
        return (set(NEED["card"]) <= set(x["fields"]) and len(x["players"]) >= LEAST[0] and len(x["clubs"]) >= LEAST[1] and isinstance(x["crests"], dict)
                and all(len(r) >= len(x["fields"]) for r in x["players"]) and all(set(NEED["club"]) <= set(c) for c in x["clubs"])
                and all(set(NEED["man"]) <= set(m) for m in men) and all(set(NEED["issue"]) <= set(i) for i in x.get("issues") or []))
    except (ValueError, KeyError, TypeError, AttributeError):
        return False


def dated(body: bytes, at: str) -> bytes:
    """지난번에 만든 본문 — 만든 날(한국 날짜)을 맨 앞에 적는다. 화면이 그 날짜를 보여 주고 매일 점검(watchdog)이 알아본다."""
    day = kst.clock(dt.datetime.fromisoformat(at)).isoformat() if at else ""
    return b'{"old":"' + day.encode() + b'",' + body[1:]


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


def entry(row, league: str, ovr: int, positions: list[dict], photo: str, past: list | None = None, ab: list | None = None) -> list | None:
    """선수 한 명 → FIELDS 순서의 줄. 자리를 모르는 선수는 뺀다(스쿼드에 놓을 수 없다)."""
    at = {p["role"]: int(p["ovr"]) for p in positions}
    if not at and "GK" in str(row.get("pos") or "").upper():      # 골키퍼는 자리별 OVR 표가 없다 — 한 자리뿐
        at, positions = {"GK": int(ovr)}, [{"role": "GK"}]
    if not at:
        return None
    main = positions[0]["role"]
    g, a = rates(row, main)
    return [card_id(row), str(row.get("player")), str(row.get("squad") or ""), league, int(ovr), main, at,
            int(num(row.get("age")) or 0), nation(row.get("nationality")), photo or "", g, a, past or [], ab or 0]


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


_NEAR = {"LB": ("CB", "LW"), "RB": ("CB", "RW"), "CB": ("LB", "RB", "DM"), "DM": ("CM", "CB"), "CM": ("DM", "AM"), "AM": ("CM", "LW", "RW", "ST"),
         "LW": ("RW", "AM", "ST", "LB"), "RW": ("LW", "AM", "ST", "RB"), "ST": ("AM", "LW", "RW")}
_LINE = {"GK": "GK", "LB": "D", "CB": "D", "RB": "D", "DM": "M", "CM": "M", "AM": "M", "LW": "F", "RW": "F", "ST": "F"}


def slot_ovr(at: dict, pos: str, ovr: int, role: str) -> int:
    """그 자리에 섰을 때의 OVR — 화면(web/lib/arena/squad.ts slotOvr)과 같은 규칙: 뛰어 본 자리는 포지션별 OVR, 아니면 멀수록 깎는다."""
    if at.get(role) is not None:
        return at[role]
    if role == "GK" or pos == "GK":
        return ovr - 40
    return ovr - (6 if role in _NEAR.get(pos, ()) else 8 if _LINE.get(pos) == _LINE.get(role) else 12)


def lineup_of(placements: list[dict], bench: list[dict], gone: set[str] | None = None) -> list[dict]:
    """선발 11명 — 빈 칸·결장 선수는 벤치에서 그 자리 OVR 이 가장 높은 선수로(자리별 OVR 을 모르는 벤치면 같은 라인에서 OVR 이 높은 선수)."""
    grp = {"GK": "GK", "DF": "D", "MF": "M", "FW": "F"}

    def there(b: dict, role: str) -> int:
        return slot_ovr(b["at"], b["main"], b["ovr"], role) if b.get("at") else b["ovr"]

    def able(b: dict, want: str) -> bool:
        return (b["main"] == "GK") == (want == "GK") if b.get("at") else grp.get(str(b.get("pos") or "")[:2]) == want
    used = {p["player"] for p in placements if p.get("player") and not p.get("injured")}
    out = []
    for p in placements:
        who = p
        if not p.get("player") or p.get("player") == "—" or p.get("injured") or (gone and p["player"] in gone):
            want = _LINE.get(p.get("role") or "", "M")
            sub = max((b for b in bench if b["player"] not in used and able(b, want)), key=lambda b: there(b, p.get("role") or "CM"), default=None)
            if sub:
                used.add(sub["player"])
                who = {**p, "player": sub["player"], "ovr": there(sub, p.get("role") or "CM"), "photo": sub.get("photo") or ""}
            elif not p.get("player") or p.get("player") == "—":
                continue
        out.append({"name": who["player"], "role": p.get("role") or "CM", "x": round(float(p["x"]), 1), "y": round(float(p["y"]), 1),
                    "ovr": int(who.get("ovr") or 70), "photo": who.get("photo") or ""})
    return out


def _metric(k: str, ptpl) -> tuple:
    """지표 이름 → (열, 적을수록 좋은가, 시도 규칙). 블록은 수비 블록(outfielder_blocks) — Sofascore 의 blockedShots 는 '자기 슛이 막힌 횟수'다."""
    _label, c, inv, rule = ptpl.M[k]
    return ("outfielder_blocks_per90" if k == "blk" else c), inv, rule


def levels(frames, ptpl) -> list[dict]:
    """표마다 {선수 줄 → 능력 6개의 포지션 차이(0 이하의 점수)}. abilities() 는 같은 포지션 안의 차이만 말하므로, 화면에 능력을 적을 때 이 값을 더해야
    공격수의 수비와 센터백의 수비가 같은 눈금이 된다. 리그마다 모든 필드 선수를 한 줄로 세운 백분위에서, 그 능력을 가장 잘하는 포지션의 평균에 못 미치는 만큼 × LEVEL_PT."""
    import numpy as np  # noqa: PLC0415
    import pandas as pd  # noqa: PLC0415
    sheets = []
    for f in frames:
        if f is None or f.empty or not {"_template", "minutes"} <= set(f.columns):
            sheets.append(None)
            continue
        t = f["_template"].astype(str)
        t = t.where(~t.isin(["GK", "", "nan", "None"]))
        mins = pd.to_numeric(f["minutes"], errors="coerce").fillna(0)
        eff = pd.to_numeric(f["_eff_minutes"], errors="coerce").fillna(0) if "_eff_minutes" in f.columns else mins
        pool, row = (mins >= AB_POOL) & t.notna(), {"_t": t, "_w": (eff / AB_FULL).clip(0, 1)}
        for a, keys in LEVEL.items():
            got = []
            for c in (_metric(k, ptpl)[0] for k in keys):
                v = pd.to_numeric(f[c], errors="coerce") if c in f.columns else None
                srt = np.sort(v[pool].dropna()) if v is not None else ()
                if len(srt) >= LEVEL_MIN:
                    got.append(((np.searchsorted(srt, v, "left") + np.searchsorted(srt, v, "right")) / 2 / len(srt) * 100 + v * 0))      # 값이 없으면 NaN 그대로
            row[a] = pd.concat(got, axis=1).mean(axis=1) if got else np.nan
        sheets.append(pd.DataFrame(row).assign(_pool=pool))
    real = [s for s in sheets if s is not None]
    if not real:
        return [{} for _ in frames]
    g = pd.concat([s[s["_pool"]] for s in real], ignore_index=True).groupby("_t")
    base = g[list(LEVEL)].mean()[g.size() >= LEVEL_MIN].dropna()
    if base.empty:
        return [{} for _ in frames]
    top, out = base.max(), []
    for s in sheets:
        s = s[s["_t"].isin(base.index)] if s is not None else None
        if s is None or s.empty:
            out.append({})
            continue
        cols = []
        for a in LEVEL:
            m = s["_t"].map(base[a])
            own = m + s["_w"] * (s[a].fillna(m) - m) if a in LEVEL_OWN else m
            cols.append(((np.maximum(m, own).clip(upper=top[a]) - top[a]) * LEVEL_PT).round().astype(int))
        out.append(dict(zip(s.index, np.column_stack(cols).tolist())))
    return out


def abilities(frame, ptpl) -> dict:
    """선수 줄(frame 의 index) → 능력 6개가 OVR 에서 벗어난 정도(ABIL 순서의 작은 정수). frame = 세부 지표 표(api.main._stat_frame).
    같은 포지션 템플릿 안 백분위에서 그 선수 자신의 평균을 뺀다 — 수준은 OVR 이 이미 말하므로 여기는 '무엇을 더 잘하나'만 남긴다(합이 0 근처).
    세부 기록이 없거나 잴 수 있는 능력이 AB_NEED 개 미만이면 줄을 넣지 않는다(화면은 OVR 그대로 쓴다). 골키퍼는 재지 않는다."""
    import numpy as np  # noqa: PLC0415
    import pandas as pd  # noqa: PLC0415
    if frame is None or frame.empty or "_template" not in frame.columns:
        return {}

    def col(c):
        return pd.to_numeric(frame[c], errors="coerce").to_numpy(dtype=float)
    n = len(frame)
    mins = col("minutes") if "minutes" in frame.columns else np.zeros(n)
    eff = col("_eff_minutes") if "_eff_minutes" in frame.columns else mins
    weight = np.clip(np.nan_to_num(eff) / AB_FULL, 0.0, 1.0)
    tpl = frame["_template"].astype(str).to_numpy()
    recs, att = None, {}
    pct = np.full((n, len(ABIL)), np.nan)
    for t in sorted(set(tpl) - {"GK", "", "nan", "None"}):
        own = tpl == t
        pool = own & (np.nan_to_num(mins) >= AB_POOL)
        if pool.sum() < 8:
            continue
        for j, keys in enumerate(ABIL.values()):
            acc, cnt = np.zeros(n), np.zeros(n)
            for k in keys:
                c, inv, rule = _metric(k, ptpl)
                if c not in frame.columns:
                    continue
                v = col(c)
                srt = np.sort(v[pool & ~np.isnan(v)])
                if srt.size < 8:
                    continue
                lo, hi = np.searchsorted(srt, v, "left"), np.searchsorted(srt, v, "right")
                p = ((srt.size - hi) if inv else lo) / srt.size * 100 + 50.0 * (hi - lo) / srt.size
                ok = own & ~np.isnan(v)
                if rule:                               # 시도가 너무 적은 성공률은 화면처럼 뺀다
                    if rule not in att:
                        recs = recs if recs is not None else frame.to_dict("records")
                        att[rule] = np.array([ptpl.attempts(r, rule) for r in recs], dtype=float)
                    ok &= ~(att[rule] < ptpl.MIN_ATTEMPTS)
                acc += np.where(ok, p, 0.0)
                cnt += ok
            pct[own, j] = np.where(cnt[own] > 0, acc[own] / np.maximum(cnt[own], 1), np.nan)
    have = (~np.isnan(pct)).sum(axis=1)
    out = {}
    mean = np.nansum(pct, axis=1) / np.maximum(have, 1)
    for i in np.nonzero((have >= AB_NEED) & (weight > 0))[0]:
        dev = [0 if np.isnan(x) else int(max(-AB_MAX, min(AB_MAX, round((x - mean[i]) * AB_SPREAD * weight[i])))) for x in pct[i]]
        if any(dev):
            out[frame.index[i]] = dev
    return out


def _pct(vals: dict) -> dict:
    """구단 → 리그 안 순위(1~99, 가운데 순위)."""
    xs = sorted(vals.values())
    return {k: int(max(1, min(99, round((sum(x < v for x in xs) + sum(x <= v for x in xs)) / (2 * len(xs)) * 100)))) for k, v in vals.items()}


def _z(vals: dict) -> dict:
    xs = list(vals.values())
    m = sum(xs) / len(xs)
    sd = (sum((x - m) ** 2 for x in xs) / len(xs)) ** .5
    return {k: (v - m) / sd if sd > 1e-9 else 0.0 for k, v in vals.items()}


def dna(ms, goals=None, players=None) -> dict[str, dict[str, int]]:
    """리그 한 곳의 구단 → 전술 성향 축(그 리그 안 순위 1~99). 재료가 있는 축만 넣는다 — 없는 축을 짐작으로 채우지 않는다.
    ms = 경기별 팀 기록(match_stats), goals = 골 상황(fotmob_goals), players = 선수 표(크로스 수).
      poss   점유율 평균
      press  상대가 공을 가진 시간 대비 태클·가로채기·파울 (빅5 는 Understat PPDA 와 평균 — 둘의 상관 0.5~0.7, 2026-12-29)
      line   상대가 걸린 오프사이드 수(수비 라인이 높을수록 많다)
      direct 같은 점유율에서 패스 성공률이 낮은 정도 + 속공 골 비중
      wide   90분당 크로스(선수 기록의 합 — 세부 기록이 있는 리그만)
      set    세트피스 골 비중 + 코너킥 수"""
    import pandas as pd  # noqa: PLC0415
    if ms is None or ms.empty or "squad" not in ms.columns:
        return {}
    t = pd.DataFrame({c: pd.to_numeric(ms[c], errors="coerce") for c in ("poss", "pass_pct", "tackles", "interceptions", "fouls", "corners", "opp_offsides", "ppda") if c in ms.columns})
    t["squad"] = ms["squad"].astype(str).to_numpy()
    g = t.groupby("squad")
    n = g.size()
    keep = [c for c in n.index if n[c] >= DNA_MIN]
    if len(keep) < 6:
        return {}
    avg = g.mean(numeric_only=True).loc[keep]

    def have(c: str) -> dict:
        return {} if c not in avg.columns else {k: float(v) for k, v in avg[c].items() if v == v}
    full = lambda d: len(d) >= .8 * len(keep)  # noqa: E731 — 구단 대부분에 값이 있어야 순위를 매긴다
    out: dict[str, dict[str, int]] = {c: {} for c in keep}

    def put(axis: str, vals: dict) -> None:
        if full(vals):
            for k, v in _pct(vals).items():
                out[k][axis] = v

    def add(a: dict, b: dict, w: float = 1.0) -> dict:
        za, zb = _z(a), _z(b) if full(b) else {}
        return {k: v + w * zb[k] for k, v in za.items() if k in zb} if zb else za
    poss, pas = have("poss"), have("pass_pct")
    put("poss", poss)
    tk, it, fl = have("tackles"), have("interceptions"), have("fouls")
    if full(poss) and full(tk):
        act = {k: (tk[k] + it.get(k, 0.0) + fl.get(k, 0.0)) / max(20.0, 100.0 - poss[k]) for k in tk if k in poss}
        pp = have("ppda")
        put("press", add(act, {k: -v for k, v in pp.items()}) if full(act) else {})
    put("line", have("opp_offsides"))
    situ: dict[str, dict[str, float]] = {}
    if goals is not None and not goals.empty and {"squad", "situation"} <= set(goals.columns):
        gg = goals[~goals["situation"].astype(str).isin(["OwnGoal", "none", "nan", ""])]
        for (sq, si), k in gg.groupby([gg["squad"].astype(str), gg["situation"].astype(str)]).size().items():
            situ.setdefault(sq, {})[si] = float(k)

    def share(kinds: tuple, prior: float, k: float = 20.0) -> dict:      # 골이 적은 구단은 리그 평균 쪽으로
        return {c: (sum(situ[c].get(x, 0.0) for x in kinds) + prior * k) / (sum(situ[c].values()) + k) for c in keep if c in situ}
    if full(poss) and full(pas):
        xs, ys = [poss[k] for k in pas if k in poss], [pas[k] for k in pas if k in poss]
        mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
        b = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / max(1e-9, sum((x - mx) ** 2 for x in xs))
        put("direct", add({k: -(pas[k] - (my + b * (poss[k] - mx))) for k in pas if k in poss}, share(("FastBreak",), .11), .6))
    cor = have("corners")
    if full(cor):
        put("set", add(cor, share(("FromCorner", "SetPiece", "FreeKick", "ThrowInSetPiece"), .19)))
    if players is not None and not players.empty and {"squad", "minutes", "crosses_per90"} <= set(players.columns):
        p = pd.DataFrame({"squad": players["squad"].astype(str), "m": pd.to_numeric(players["minutes"], errors="coerce").fillna(0), "c": pd.to_numeric(players["crosses_per90"], errors="coerce")})
        tot, got = p.groupby("squad")["m"].sum(), p[p["c"].notna()].assign(x=lambda d: d["c"] * d["m"]).groupby("squad").agg(m=("m", "sum"), x=("x", "sum"))
        put("wide", {c: float(got.at[c, "x"] / got.at[c, "m"] * 11) for c in keep if c in got.index and got.at[c, "m"] >= .7 * tot.get(c, 0) and got.at[c, "m"] > 0})
    return {c: v for c, v in out.items() if v}
