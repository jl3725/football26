"""ARENA 특별 카드 — HOT FORM(주간 베스트 11 + 벤치 7)과 MONTHLY(월간). 실제 경기 기록으로 뽑아 data/arena/special.json 에 더한다.

뽑는 기준(사람도 AI 도 고르지 않는다 — 같은 기록이면 늘 같은 결과):
  경기 점수 = 평점 + 상대 수준(위 14명 평균 OVR 10 차이 = 0.22) · 출전 시간 가중(75분이면 1)
  선수 점수 = (경기 점수 − 같은 자리 시즌 평균)의 가중 평균(적게 뛴 선수는 0 쪽으로) + 시즌 평균보다 오른 만큼 × 0.15
  자리 = GK 1 · LB 1 · CB 2 · RB 1 · 미드필더 3 · LW 1 · ST 1 · RW 1, 벤치 GK 1 · 수비 2 · 미드필더 2 · 공격 2. 한 구단은 주간 3명, 월간 2명까지
한 번 나온 카드는 고치지 않는다 — 그때 OVR·소속·기록을 그대로 담아 둔다. 주간은 화~월. 겨울 휴식기에도 프리미어리그가 한 라운드를 치르면 내고, 큰 리그가 다 쉬는 대표팀 기간(후보 MIN_POOL 미만)만 다음 주와 합친다.

    python src/arena_special.py                       # 나올 때가 됐으면 발행(매일 Match Refresh 가 부른다)
    python src/arena_special.py --from 2026-12-15 --to 2026-12-21 [--kind form] [--out 파일]     # 정한 기간으로(시험·처음 채우기)
"""
from __future__ import annotations

import argparse
import collections
import datetime as dt
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from leagues import LEAGUES, data_path  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
FILE, PHOTOS = ROOT / "data/arena/special.json", ROOT / "data/arena/special_photos.json"
MIN_POOL, MIN_MIN, DONE, FORCE_H = 180, 20, .9, 48          # 후보가 이만큼은 있어야 발행(26/27: 보통 주 890~1,054명 · 12월 마지막 주 328명 · 대표팀 기간 3~27명) · 출전 20분 이상 · 평점이 이만큼 모이면 · 모자라도 이 시간이 지나면
OPP, RISE = .22, .15
KIND = {"form": dict(k=.6, games=1, cap=3, up=(2, 1)), "month": dict(k=2.5, games=3, cap=2, up=(3, 2))}
XI = [("GK", ("GK",), 1), ("LB", ("LB",), 1), ("CB", ("CB",), 2), ("RB", ("RB",), 1), ("MID", ("DM", "CM", "AM"), 3), ("LW", ("LW",), 1), ("ST", ("ST",), 1), ("RW", ("RW",), 1)]
LINE = {"GK": "GK", "CB": "DEF", "LB": "DEF", "RB": "DEF", "DM": "MID", "CM": "MID", "AM": "MID", "LW": "ATT", "RW": "ATT", "ST": "ATT"}
BENCH = (("GK", 1), ("DEF", 2), ("MID", 2), ("ATT", 2))
MON = ("JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC")
LONG = ("JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER")


def _read(kind: str) -> pd.DataFrame:
    xs = []
    for lg in LEAGUES:
        p = data_path(kind, lg)
        if p.exists():
            t = pd.read_csv(p, low_memory=False)
            if not t.empty:
                xs.append(t.assign(lg=lg))
    return pd.concat(xs, ignore_index=True) if xs else pd.DataFrame()


def tag_of(kind: str, to: str) -> str:
    d = dt.date.fromisoformat(to)
    return LONG[d.month - 1] if kind == "month" else f"{MON[d.month - 1]} W{(d.day + 6) // 7}"


def span(kind: str, issues: list[dict], today: dt.date) -> tuple[str, str] | None:
    """다음에 낼 기간 — 주간은 지난 호 다음 날부터 가장 가까운 월요일까지(화~월), 월간은 지난달. 낼 것이 없으면 None."""
    last = max((i["to"] for i in issues if i["kind"] == kind), default="")
    if kind == "month":
        to = today.replace(day=1) - dt.timedelta(days=1)
        return None if last >= to.isoformat() else (to.replace(day=1).isoformat(), to.isoformat())
    to = today - dt.timedelta(days=(today.weekday() or 7))
    if last >= to.isoformat():
        return None
    a = dt.date.fromisoformat(last) + dt.timedelta(days=1) if last else to - dt.timedelta(days=6)
    return max(a, to - dt.timedelta(days=20)).isoformat(), to.isoformat()


def ready(ratings: pd.DataFrame, schedule: pd.DataFrame, a: str, b: str) -> float:
    """그 기간에 끝난 경기 중 평점이 들어온 비율(팀 경기 기준)."""
    s = schedule[(schedule["date"] >= a) & (schedule["date"] <= b) & (schedule["status"] == "completed") & schedule["squad"].isin(set(ratings["squad"]))]
    if s.empty:
        return 0.0
    have = set(zip(ratings["squad"], ratings["date"]))
    near = [any((q, (dt.date.fromisoformat(d) + dt.timedelta(days=k)).isoformat()) in have for k in (0, -1, 1)) for q, d in zip(s["squad"], s["date"])]
    return float(np.mean(near))


def build(kind: str, a: str, b: str, pool: list[dict], ratings: pd.DataFrame, hist: pd.DataFrame, conceded: dict, today: str) -> dict:
    """한 호 — 카드 18장에 그때의 모습과 기록을 담는다. 재료를 전부 받아 계산만 한다(시험하기 쉽게)."""
    cfg, by = KIND[kind], {(p["club"], p["name"]): p for p in pool}
    level = hist.sort_values("date").groupby(["squad", "player"]).tail(1).sort_values("ovr", ascending=False).groupby("squad")["ovr"].apply(lambda x: x.head(14).mean()).to_dict()
    low = float(np.percentile(list(level.values()), 25)) if level else 70.0
    then = hist[hist["date"] <= b].sort_values("date").groupby(["squad", "player"]).tail(1).set_index(["squad", "player"])["ovr"].to_dict()
    r = ratings[(ratings["date"] <= b) & (ratings["minutes"] >= MIN_MIN)].copy()
    r["p"] = [by.get(k) for k in zip(r["squad"], r["player"])]
    r = r[r["p"].notna()]
    r["id"], r["pos"] = [p["id"] for p in r["p"]], [p["pos"] for p in r["p"]]
    r["w"], r["adj"] = np.minimum(r["minutes"] / 75, 1), r["rating"] + OPP * (r["opponent"].map(level).fillna(low) - 76) / 10
    r["aw"], r["rw"] = r["adj"] * r["w"], r["rating"] * r["w"]
    base, sea = r.groupby("pos")["adj"].mean(), r.groupby("id")[["aw", "rw", "w"]].sum()
    rows = []
    for i, g in r[r["date"] >= a].groupby("id"):
        if len(g) < cfg["games"]:
            continue
        p, w = g["p"].iloc[0], g["w"].sum()
        s = ((g["adj"] - base[p["pos"]]) * g["w"]).sum() / (w + cfg["k"]) + RISE * float(np.clip(g["aw"].sum() / w - sea.at[i, "aw"] / sea.at[i, "w"], 0, 1.5)) * w / (w + cfg["k"])
        rows.append({"p": p, "s": float(s), "gs": g, "avg": sea.at[i, "rw"] / sea.at[i, "w"] if sea.at[i, "w"] > w + 2 else None})
    rows.sort(key=lambda x: (-x["s"], -(x["gs"]["goals"].sum() * 2 + x["gs"]["assists"].sum()), -x["gs"]["minutes"].sum(), x["p"]["id"]))
    rank, used, picked = collections.defaultdict(list), collections.Counter(), []
    for x in rows:
        rank[x["p"]["pos"]].append(x["p"]["id"])

    def take(ok, n: int, role: str, first: bool) -> None:
        for x in rows:
            if n and ok(x["p"]) and used[x["p"]["club"]] < cfg["cap"] and all(q["id"] != x["p"]["id"] for q, *_ in picked):
                used[x["p"]["club"]] += 1
                picked.append((x["p"], x, role, first))
                n -= 1
    for role, ps, n in XI:
        take(lambda p, ps=ps: p["pos"] in ps, n, role, True)
    for ln, n in BENCH:
        take(lambda p, ln=ln: LINE[p["pos"]] == ln, n, ln, False)
    cards = []
    for p, x, role, first in picked:
        g, back = x["gs"], p["pos"] in ("GK", "CB", "LB", "RB")
        q = g.loc[g["adj"].idxmax()]
        clean = [int(back and m >= 45 and conceded.get((p["club"], d)) == 0) for d, m in zip(g["date"], g["minutes"])]
        one, o = kind == "form", int(then.get((p["club"], p["name"]), p["ovr"]))
        cards.append({"id": p["id"], "name": p["name"], "club": p["club"], "lg": p["lg"], "pos": p["pos"], "nat": p["nat"], "age": p["age"], "photo": p["photo"], "ovr": o, "at": {k: v + o - p["ovr"] for k, v in p["at"].items()},
                      "up": cfg["up"][0 if first else 1], "first": first, "role": role, "r": round(float(q["rating"] if one else g["rw"].sum() / g["w"].sum()), 2), "g": int(q["goals"] if one else g["goals"].sum()), "a": int(q["assists"] if one else g["assists"].sum()),
                      "cs": clean[list(g.index).index(q.name)] if one else sum(clean), "n": len(g), "min": int(q["minutes"] if one else g["minutes"].sum()), "opp": q["opponent"], "ha": "H" if str(q["home_away"]).lower().startswith("h") else "A", "on": q["date"],
                      "rank": rank[p["pos"]].index(p["id"]) + 1, "of": len(rank[p["pos"]]), "avg": round(float(x["avg"]), 2) if x["avg"] is not None else None})
    return {"key": f"{kind[0]}{b}", "kind": kind, "tag": tag_of(kind, b), "from": a, "to": b, "at": today, "of": len(rows), "cards": cards}


def load() -> list[dict]:
    return json.loads(FILE.read_text(encoding="utf-8"))["issues"] if FILE.exists() else []


def public() -> list[dict]:
    """화면에 줄 모습 — 특별판만의 사진이 있으면 붙인다(special_photos.json: '호:선수' 또는 '선수' → 주소). 발행 기록은 건드리지 않는다."""
    pics = json.loads(PHOTOS.read_text(encoding="utf-8")) if PHOTOS.exists() else {}
    return [{**i, "cards": [{**c, **({"pic": v} if (v := pics.get(f"{i['key']}:{c['id']}") or pics.get(c["id"])) else {})} for c in i["cards"]]} for i in load()]


def materials() -> tuple[pd.DataFrame, pd.DataFrame, dict, pd.DataFrame]:
    r = _read("match_ratings")
    r["date"] = r["date"].astype(str).str[:10]
    for c in ("minutes", "rating"):
        r[c] = pd.to_numeric(r[c], errors="coerce")
    for c in ("goals", "assists"):
        r[c] = pd.to_numeric(r[c], errors="coerce").fillna(0)
    r = r.dropna(subset=["minutes", "rating"]).drop_duplicates(["match_id", "squad", "player"])
    h = _read("rating_history")
    h["ovr"], h["date"] = pd.to_numeric(h["ovr"], errors="coerce"), h["date"].astype(str).str[:10]
    e = _read("player_match_stats")
    e["date"], e["conceded"] = e["date"].astype(str).str[:10], pd.to_numeric(e["conceded"], errors="coerce")
    s = _read("schedule_full")
    s["date"] = s["date"].astype(str).str[:10]
    return r, h.dropna(subset=["ovr"]), e.groupby(["squad", "date"])["conceded"].max().to_dict(), s


def the_pool() -> list[dict]:
    sys.path.insert(0, str(ROOT))
    from api.routers import arena as m  # noqa: PLC0415  (ARENA 재료 — 사이트 계산은 부를 때 api.main 에서 찾는다)
    x = json.loads(m.arena().body)
    return [dict(zip(x["fields"], r)) for r in x["players"]]


def audit(today: dt.date, issues: list[dict] | None = None, ratings: pd.DataFrame | None = None) -> list[str]:
    """발행이 멈췄는지(watchdog) — 합치는 기간(20일)까지 지나도록 새 주간 호가 없는데 그 사이 평점은 충분하면. 시즌 사이 쉬는 때는 조용하다."""
    issues = load() if issues is None else issues
    out = []
    for kind, days in (("form", 24), ("month", 36)):
        last = max((i["to"] for i in issues if i["kind"] == kind), default="")
        if not last or (today - dt.date.fromisoformat(last)).days <= days:
            continue
        r = materials()[0] if ratings is None else ratings
        n = r[(r["date"] > last) & (r["minutes"] >= MIN_MIN)].drop_duplicates(["squad", "player"]).shape[0]
        if n >= MIN_POOL:
            out.append(f"ARENA {'HOT FORM' if kind == 'form' else 'MONTHLY'} 발행 멈춤 — 마지막 {last}, 이후 후보 {n}명 (match_refresh 'arena_special' 단계 확인)")
    return out


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--from", dest="a")
    ap.add_argument("--to", dest="b")
    ap.add_argument("--kind", default="form", choices=list(KIND))
    ap.add_argument("--out")
    z = ap.parse_args()
    now, issues = dt.datetime.now(dt.timezone.utc), load()
    due = [(z.kind, (z.a, z.b))] if z.a and z.b else [(k, s) for k in KIND if (s := span(k, issues, now.date()))]
    if not due:
        print("[arena_special] 낼 호 없음")
        return 0
    r, h, con, sch = materials()
    pool, new = None, []
    for kind, (a, b) in due:
        if any(i["key"] == f"{kind[0]}{b}" for i in issues):
            print(f"[arena_special] {kind} {b} 이미 발행")
            continue
        got, late = ready(r, sch, a, b), (now - dt.datetime.fromisoformat(b + "T23:59:59+00:00")).total_seconds() / 3600 > FORCE_H
        if not z.a and got < DONE and not late:
            print(f"[arena_special] {kind} {a}~{b} 평점 {got:.0%} — 다음 실행에서")
            continue
        pool = pool or the_pool()
        x = build(kind, a, b, pool, r, h, con, now.date().isoformat())
        if x["of"] < MIN_POOL and not z.a and kind == "form" and (dt.date.fromisoformat(b) - dt.date.fromisoformat(a)).days < 20:
            print(f"[arena_special] {a}~{b} 후보 {x['of']}명 — 다음 주와 합침")
            continue
        if len(x["cards"]) < 18:
            print(f"::warning title=HOT FORM 발행 못 함::{kind} {a}~{b} 카드 {len(x['cards'])}장")
            continue
        new.append(x)
        print(f"[arena_special] {x['tag']} {a}~{b} · 후보 {x['of']} · 평점 {got:.0%} · " + ", ".join(f"{c['name']} {c['ovr']}+{c['up']}" for c in x["cards"][:11]))
    if new:
        out = Path(z.out) if z.out else FILE
        old = json.loads(out.read_text(encoding="utf-8"))["issues"] if out.exists() else []
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps({"issues": sorted(old + new, key=lambda i: (i["to"], i["kind"]))}, ensure_ascii=False, separators=(",", ":")).replace('{"id":', '\n{"id":').replace('{"key":', '\n{"key":') + "\n", encoding="utf-8", newline="\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
