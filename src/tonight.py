"""TONIGHT PACK 재료 — 곧 경기하는 카드 선수, 고를 때 보여 줄 힌트, AI(예상 평점), 끝난 경기의 실제 결과. 화면 /arena 가 받아 브라우저에서 고르고 채점한다.

카드 등급은 뽑는 순간이 아니라 그 선수의 다음 실제 경기가 정한다(web/lib/arena/tonight.ts). 여기서는 사실만 준다.
  cards = 앞으로 AHEAD_H 시간 안에 경기가 있고, 뛸 만한 선수(최근 팀 경기 4번 중 2번 이상 45분+, 결장 명단에 없음)
  done  = 지난 BACK_D 일의 경기 결과. 그 경기 **전까지**의 기록으로 만든 힌트·예상도 함께 — 연습(지난 경기로 해 보기)이 결과를 미리 알려 주지 않게
  next  = AHEAD_H 시간 안에 경기가 없을 때 화면에 적을 다음 경기 시각(대표팀 기간·겨울 휴식기)
  older = 그보다 오래된 결과(OLD_D 일까지). 두세 주 쉬었다 온 사람의 봉인을 푸는 데만 쓰여 따로 준다 — 매번 내려받는 양은 그대로
평점이 모이지 않는 대회(튀르키예 컵 예선·포르투갈컵)의 경기는 후보로 내지 않는다 — 등급이 영영 안 나온다. 시즌 중 옮긴 선수는 옛 구단 경기까지 한 사람의 기록으로 본다.
힌트는 1~5 단계만 보낸다. 정확한 값을 주면 사이트에서 검색해 누구인지 찾을 수 있다.
예상 평점 = 자리 평균 + 시즌 평점(수축) + 홈 + 두 팀 전력 차. 2026/27 경기 12,272줄로 맞춤(2026-12-29): 같은 라인 3명 중 최고 평점을 43~48% 맞힌다(찍기 33%).
"""
from __future__ import annotations

import datetime as dt

import pandas as pd

from arena_pool import num

AHEAD_H, BACK_D, OLD_D = 72, 10, 45
DAY = pd.Timedelta(days=1)
LINE = {"GK": "GK", "CB": "DEF", "LB": "DEF", "RB": "DEF", "DM": "MID", "CM": "MID", "AM": "MID", "LW": "ATT", "RW": "ATT", "ST": "ATT"}
MEAN = {"ATT": 7.27, "MID": 7.26, "DEF": 7.08, "GK": 7.12}
C0, B_SEASON, B_HOME, B_GAP = -0.17, 0.85, 0.17, 0.23      # B_GAP = 전력 차 10 마다
SHRINK, MIN_GAMES = 8, 5
CARD = ("id", "g", "home", "exp", "form", "season", "threat", "match")
DONE = CARD + ("min", "rating", "goals", "assists")
GAME = ("id", "ko", "comp", "h", "a", "hs", "as")
OLD = ("id", "g", "home", "min", "rating", "goals", "assists")


def expect(line: str, season: float, home: bool, gap: float | None) -> float:
    m = MEAN[line]
    return round(m + C0 + B_SEASON * (season - m) + B_HOME * home + B_GAP * (gap or 0) / 10, 2)


def cuts(xs: list[float]) -> list[float]:
    """다섯 단계의 경계(20·40·60·80%)."""
    s = sorted(x for x in xs if x is not None and x == x)
    return [s[min(len(s) - 1, int(len(s) * q))] for q in (.2, .4, .6, .8)] if s else [0.0] * 4


def level(x: float | None, c: list[float]) -> int:
    """1~5. 모르면 0(화면은 빈 막대)."""
    return 0 if x is None or x != x else 1 + sum(x >= k for k in c)


def fixtures(sch: pd.DataFrame) -> dict[str, dict]:
    """{경기 번호: {ko, comp, h, a, hs, as, done}} — 일정표는 팀마다 한 줄이라 홈 기준으로 합친다."""
    out: dict[str, dict] = {}
    for r in sch.to_dict("records"):
        eid, ko = str(r.get("event_id") or "").replace(".0", ""), str(r.get("kickoff") or "")
        if not eid or eid == "nan" or "T" not in ko:
            continue
        home = str(r.get("home_away") or "").upper().startswith("H")
        me, op, gf, ga = str(r.get("squad")), str(r.get("opponent")), num(r.get("gf")), num(r.get("ga"))
        h, a, hs, as_ = (me, op, gf, ga) if home else (op, me, ga, gf)
        e = out.setdefault(eid, {"ko": ko, "comp": str(r.get("comp") or ""), "h": h, "a": a, "hs": None, "as": None, "done": False})
        e["h" if home else "a"] = me                                    # 우리 표기를 상대 줄의 원문 표기보다 먼저
        if str(r.get("status")) == "completed" and gf is not None and ga is not None:
            e.update({"hs": int(hs), "as": int(as_), "done": True})
    return out


def _ko(s: str) -> pd.Timestamp:
    return pd.to_datetime(s, utc=True, errors="coerce")


def _clean(ratings: pd.DataFrame) -> pd.DataFrame:
    r = ratings[pd.to_numeric(ratings["rating"], errors="coerce").notna()]
    return r.assign(_d=r["date"].astype(str).str[:10]).sort_values("_d")


def careers(pool: list[dict], r: pd.DataFrame, now: pd.Timestamp) -> dict[tuple[str, str], list[dict]]:
    """{(지금 구단, 이름): 경기 줄} — 시즌 중 옮긴 선수는 옛 구단 경기까지. 같은 이름 다른 사람(로드리)이 섞이지 않게 FotMob 번호가 같을 때만 잇고,
    새 구단 기록이 아직 없으면 그 이름이 한 구단에만 있고 거기 그런 카드 선수가 없을 때만 잇는다."""
    rows: dict[tuple[str, str], list[dict]] = {}
    names, have = {p["name"] for p in pool}, {(p["club"], p["name"]) for p in pool}
    for x in r[[c for c in ("squad", "player", "_d", "minutes", "rating", "goals", "assists", "fotmob_id") if c in r]].to_dict("records"):      # 한 번에 풀어 나눈다 — 묶음마다 풀면 세 배 걸린다
        if x["player"] in names:
            rows.setdefault((str(x["squad"]), str(x["player"])), []).append(x)
    by: dict[str, list[tuple[str, str]]] = {}
    for s, n in rows:
        by.setdefault(n, []).append((s, n))

    def fids(k) -> set[str]:
        return {f for x in rows[k] if (f := str(x.get("fotmob_id") or "").replace(".0", "")).isdigit()} - {"0"}
    out = {}
    for key in have:
        mine, other = rows.get(key) or [], [k for k in by.get(key[1], []) if k != key and k not in have]
        if other:
            me, since = fids(key) if mine else set(), str((now - OLD_D * DAY).date())
            more = [k for k in other if me & fids(k)] if mine else other if len(other) == 1 and rows[other[0]][-1]["_d"] >= since else []
            mine = sorted(mine + [x for k in more for x in rows[k]], key=lambda x: x["_d"]) if more else mine
        if mine:
            out[key] = mine
    return out


def unrated(fx: dict[str, dict], days: dict[str, set], now: pd.Timestamp) -> set[str]:
    """평점이 모이지 않는 대회 — 끝난 경기 다섯 이상인데 절반 넘게 기록이 없는 곳."""
    n: dict[str, list[int]] = {}
    for e in fx.values():
        k = _ko(e["ko"])
        if not e["done"] or k != k or k < now - 150 * DAY:
            continue
        for club in (e["h"], e["a"]):
            if club in days:                                             # 우리가 기록을 모으는 구단만
                n.setdefault(e["comp"], []).append(int(any(str((k + i * DAY).date()) in days[club] for i in (-1, 0, 1))))
    return {c for c, xs in n.items() if len(xs) >= 5 and sum(xs) < len(xs) / 2}


def _played(x: dict) -> list:
    return [int(num(x.get("minutes")) or 0), round(float(x["rating"]), 2), int(num(x.get("goals")) or 0), int(num(x.get("assists")) or 0)]


def _match(team: list[tuple[pd.Timestamp, str]], fx: dict[str, dict], day: str, lo: pd.Timestamp, hi: pd.Timestamp) -> str | None:
    """기록의 날짜 → 끝난 경기. 한국·현지 날짜가 하루까지 어긋날 수 있다."""
    d = pd.Timestamp(day, tz="UTC")
    hit = min(((abs((k.normalize() - d).days), e) for k, e in team if fx[e]["done"] and lo <= k <= hi), default=None)
    return hit[1] if hit and hit[0] <= 1 else None


def older(pool: list[dict], ratings: pd.DataFrame, sched: pd.DataFrame, now: dt.datetime) -> dict:
    """BACK_D 일보다 오래된 결과 — 등급을 정하는 데 필요한 것만(힌트 없음)."""
    now = pd.Timestamp(now)
    fx, r = fixtures(sched), _clean(ratings)
    byteam: dict[str, list[tuple[pd.Timestamp, str]]] = {}
    lo, hi = now - OLD_D * DAY, now - (BACK_D - 1) * DAY
    for eid, e in fx.items():
        k = _ko(e["ko"])
        if k == k and lo <= k <= hi:
            for side in ("h", "a"):
                byteam.setdefault(e[side], []).append((k, eid))
    games: dict[str, int] = {}
    glist, done, seen = [], [], set()
    since, mine = str((lo - DAY).date()), careers(pool, r, now)
    for p in pool:
        for x in mine.get((p["club"], p["name"])) or []:
            eid = _match(byteam.get(str(x["squad"])) or [], fx, x["_d"], lo, hi) if x["_d"] >= since and LINE.get(p["pos"]) else None
            if not eid or (p["id"], eid) in seen:
                continue
            seen.add((p["id"], eid))
            e = fx[eid]
            if eid not in games:
                games[eid] = len(glist)
                glist.append([eid, e["ko"], e["comp"], e["h"], e["a"], e["hs"], e["as"]])
            done.append([p["id"], games[eid], int(e["h"] == str(x["squad"])), *_played(x)])
    return {"built": now.isoformat(), "from": lo.isoformat(), "doneFields": OLD, "games": glist, "done": done}


def build(pool: list[dict], ratings: pd.DataFrame, sched: pd.DataFrame, out_now: set[tuple[str, str]], power: dict[str, float],
          now: dt.datetime, norm=str) -> dict:
    """pool = 카드 선수(arena_pool.FIELDS 의 id·name·club·pos·g·a). out_now = 지금 결장 {(구단, norm(이름))}."""
    now = pd.Timestamp(now)
    fx = fixtures(sched)
    byteam: dict[str, list[tuple[pd.Timestamp, str]]] = {}
    clean: dict[str, list[tuple[pd.Timestamp, int]]] = {}
    for eid, e in fx.items():
        k = _ko(e["ko"])
        if k != k:
            continue
        for side, ga in (("h", e["as"]), ("a", e["hs"])):
            byteam.setdefault(e[side], []).append((k, eid))
            if e["done"]:
                clean.setdefault(e[side], []).append((k, int(ga == 0)))
    for v in byteam.values():
        v.sort()
    r = _clean(ratings)
    rows, days = careers(pool, r, now), {str(s): set(g) for s, g in r.groupby("squad")["_d"]}
    dates, dark = {s: sorted(g)[-4:] for s, g in days.items()}, unrated(fx, days, now)
    feats, base = [], []
    for p in pool:
        ln = LINE.get(p["pos"])
        mine = rows.get((p["club"], p["name"]))
        if not ln or not mine:
            continue
        m0, rt = MEAN[ln], [float(x["rating"]) for x in mine]

        def threat(i: int, end: pd.Timestamp, ln=ln, mine=mine, cs=clean.get(p["club"]) or []) -> float | None:   # i 번째 경기 전까지 — 공격·미드필더는 90분당 골+도움×0.7, 수비는 팀 무실점 비율
            if ln in ("ATT", "MID"):
                return sum((num(x.get("goals")) or 0) + .7 * (num(x.get("assists")) or 0) for x in mine[:i]) / (sum(num(x.get("minutes")) or 0 for x in mine[:i]) / 90 + 3)
            xs = [c for k, c in cs if k < end]
            return sum(xs) / len(xs) if xs else None

        def at(i: int, rt=rt, m0=m0) -> tuple[float, float]:               # (rt·m0 를 묶어 둔다 — 반복이 끝난 뒤 부른다) i 번째 경기 전까지의 (최근 5경기, 시즌 — 적게 뛰면 자리 평균 쪽)
            past = rt[:i]
            return sum(past[-5:]) / len(past[-5:]), (sum(past) + SHRINK * m0) / (len(past) + SHRINK)
        if len(rt) >= MIN_GAMES:
            base.append((ln, *at(len(rt)), threat(len(rt), now)))
        feats.append((p, ln, mine, threat, at))
    cut = {(ln, k): cuts([b[k] for b in base if b[0] == ln]) for ln in MEAN for k in (1, 2, 3)}

    games: dict[str, int] = {}
    glist: list[list] = []

    def game(eid: str) -> int:
        if eid not in games:
            e = fx[eid]
            games[eid] = len(glist)
            glist.append([eid, e["ko"], e["comp"], e["h"], e["a"], e["hs"], e["as"]])
        return games[eid]

    def edge(e: dict, club: str) -> tuple[bool, float | None, float | None]:
        home = e["h"] == club
        a, b = power.get(club), power.get(e["a"] if home else e["h"])
        gap = None if a is None or b is None else a - b
        return home, gap, None if gap is None else B_HOME * home + B_GAP * gap / 10
    lo, hi, back = now, now + pd.Timedelta(hours=AHEAD_H), now - pd.Timedelta(days=BACK_D)
    todo, past = [], []
    for p, ln, mine, threat, at in feats:
        team, n = byteam.get(p["club"]) or [], len(mine)
        if n >= MIN_GAMES and (p["club"], norm(p["name"])) not in out_now:
            nxt = next(((k, e) for k, e in team if lo < k <= hi and not fx[e]["done"] and fx[e]["comp"] not in dark), None)
            recent = sum((num(x.get("minutes")) or 0) >= 45 and x["squad"] == p["club"] and x["_d"] in dates[p["club"]] for x in mine[-4:])      # 막 옮긴 선수는 새 구단에서 뛴 경기만
            if nxt and recent >= 2:
                todo.append((p, ln, nxt[1], at(n), threat(n, now), edge(fx[nxt[1]], p["club"])))
        for i in range(max(MIN_GAMES, n - 6), n):                          # 끝난 경기 — 날짜가 하루까지 어긋날 수 있다(한국·현지)
            x = mine[i]
            if x["_d"] < str((back - DAY).date()):
                continue
            club = str(x["squad"])
            eid = _match(byteam.get(club) or [], fx, x["_d"], back, now)
            if eid:
                past.append((p, ln, eid, at(i), threat(i, _ko(fx[eid]["ko"])), edge(fx[eid], club), x))
    mc = cuts([t[5][2] for t in todo + past])

    def line_of(p, ln, eid, f, threat, e) -> list:
        return [p["id"], game(eid), int(e[0]), expect(ln, f[1], e[0], e[1]), level(f[0], cut[ln, 1]), level(f[1], cut[ln, 2]), level(threat, cut[ln, 3]), level(e[2], mc)]
    cards = [line_of(*t) for t in todo]
    done, seen = [], set()
    for *t, x in past:
        if (t[0]["id"], t[2]) in seen:
            continue
        seen.add((t[0]["id"], t[2]))
        done.append(line_of(*t) + _played(x))
    clubs = {p["club"] for p, *_ in feats}
    nxt = min((k for c in clubs for k, e in byteam.get(c) or [] if k > hi and not fx[e]["done"] and fx[e]["comp"] not in dark), default=None)
    return {"built": now.isoformat(), "next": nxt.isoformat() if nxt is not None else None, "gameFields": GAME, "cardFields": CARD, "doneFields": DONE, "games": glist, "cards": cards, "done": done}
