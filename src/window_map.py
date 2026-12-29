"""리그 이적 지도 — 리그 홈의 주인공 그림(web/components/window/WindowMap.tsx)이 쓰는 자료.

한 리그의 구단을 둥글게 놓고 이번 시즌 이적(확정)과 이적설(연결)을 선으로 잇는다. 여기서는 고르고 줄 세우기만 한다.
  확정 = 이적 표(TM, 임대 복귀·자기 2군에서 올린 선수 제외). 리그 안 이적은 판 쪽·산 쪽 표에 한 번씩 있어 하나로 합친다.
  연결 = 이적설 연결(src/rumor_map) 가운데 아직 안 끝난 것 — 들어오는 쪽·나가는 쪽 어느 한쪽이 이 리그.
"""
from __future__ import annotations

import pandas as pd

from deadline_board import _back, _is_loan
from leagues import is_calendar
from rumor_map import norm, own_reserve

PER_CLUB = 7                    # 구단마다 들어온·나간 선수 가운데 이적료 큰 순으로 싣는 수(나머지는 합계에만)
LINKS_PER_CLUB = 4
NOBODY = ("Without Club", "Career break", "Unknown", "Retired", "Ban", "-", "", "nan", "None")
STAGES = {"agreed": 3, "done": 3, "talks": 2, "interest": 1, "rumour": 1}


def season_rows(table: pd.DataFrame | None, win: dict, league: str) -> pd.DataFrame:
    """이번 시즌 여름·겨울 이적 줄. 달력 연도 리그(MLS)의 1월 창은 다음 해 시즌 몫."""
    if table is None or table.empty or "squad" not in table.columns:
        return pd.DataFrame()
    sid = pd.to_numeric(table["season_id"], errors="coerce")
    w = table["window"].astype(str)
    year = int(win["season_id"])
    winter = year + 1 if is_calendar(league) else year
    t = table[((w == "summer") & (sid == year)) | ((w == "winter") & (sid == winter))]
    keep = [not _back(f) and not own_reserve(c, str(q)) for f, c, q in zip(t["fee_text"], t["club"], t["squad"])]
    return t[pd.Series(keep, index=t.index, dtype=bool)]


def _deal(r: dict, canon) -> dict:
    sq, other = str(r.get("squad") or ""), str(r.get("club") or "")
    other = "" if other in NOBODY else canon(other)
    fee, age, ph = pd.to_numeric(r.get("fee_eur"), errors="coerce"), pd.to_numeric(r.get("age"), errors="coerce"), str(r.get("photo") or "")
    frm, to = (other, sq) if r.get("direction") == "in" else (sq, other)
    return {"player": str(r.get("player") or ""), "from": frm, "to": to, "pos": str(r.get("pos") or ""), "age": None if age != age else int(age),
            "fee_eur": 0.0 if fee != fee else float(fee), "fee_text": str(r.get("fee_text") or ""), "loan": _is_loan(r.get("fee_text")),
            "photo": ph if ph.startswith("http") and "default" not in ph else "", "window": str(r.get("window") or "")}


def deals(rows: pd.DataFrame, teams: list[str], canon) -> tuple[list[dict], dict[str, dict]]:
    """([이적], {구단: 창별 합계}). 리그 안 이적은 한 줄, 합계는 양쪽 구단에."""
    totals = {t: {} for t in teams}
    seen: dict[tuple, dict] = {}
    for r in rows.to_dict("records") if len(rows) else []:
        sq = str(r.get("squad") or "")
        if sq not in totals:
            continue
        d, side = _deal(r, canon), "in" if r.get("direction") == "in" else "out"
        t = totals[sq].setdefault(d["window"], {"in": 0, "out": 0, "spend": 0.0, "income": 0.0})
        t[side] += 1
        if not d["loan"]:                                             # 임대료는 지출에 안 넣는다(홈·DEADLINE DAY 와 같은 기준)
            t["spend" if side == "in" else "income"] += d["fee_eur"]
        k = (norm(d["player"]), d["window"], d["from"] if d["from"] in totals else "", d["to"] if d["to"] in totals else "")
        old = seen.get(k)
        if old is None or d["fee_eur"] > old["fee_eur"] or (not old["photo"] and d["photo"]):
            seen[k] = {**(old or {}), **d, "photo": d["photo"] or (old or {}).get("photo", "")}
    pick: set[tuple] = set()
    order = sorted(seen, key=lambda k: (-seen[k]["fee_eur"], seen[k]["loan"], seen[k]["player"]))
    for t in teams:
        for w in ("summer", "winter"):
            for side in ("to", "from"):
                pick.update([k for k in order if seen[k][side] == t and seen[k]["window"] == w][:PER_CLUB])
    return [seen[k] for k in order if k in pick], totals


def proof(news: list[dict]) -> dict:
    """이적설 하나의 근거 — 단계별 기사 수와 기사 두 건(가장 나아간 단계의 최신 · 전체 최신). 선수 창의 TRANSFER LINK 가 그대로 보인다."""
    name = {"done": "agreed", "rumour": "interest"}
    news = [{**n, "stage": name.get(str(n.get("stage") or ""), str(n.get("stage") or "interest"))} for n in sorted(news, key=lambda n: n["date"], reverse=True)]
    by: dict[str, int] = {}
    for n in news:
        by[n["stage"]] = by.get(n["stage"], 0) + 1
    top = max(news, key=lambda n: (STAGES.get(n["stage"], 0), n["date"]), default=None)
    rest = next((n for n in news if top and n.get("link") != top.get("link") and n["outlet"] != top["outlet"]), None)
    src = sorted((n for n in (top, rest) if n), key=lambda n: n["date"], reverse=True)
    return {"n": len(news), "by": by, "src": [{**{k: n.get(k) for k in ("outlet", "stage", "date", "link", "rate")},
                                               "headline": str(n.get("headline") or "")[:180]} for n in src]}


def links(all_links: dict, teams: list[str]) -> list[dict]:
    """이 리그 구단이 낀, 아직 안 끝난 이적설 — 열기 순. 구단마다 들어오는·나가는 쪽 몇 건씩."""
    mine = set(teams)
    live = [x for x in all_links.values()
            if (x["to"] in mine or x.get("from") in mine) and not x.get("official") and not x.get("moved_to") and x.get("stage") in STAGES]
    live.sort(key=lambda x: (-(x.get("heat") or 0), x["player"]))
    pick: dict[int, dict] = {}
    for t in teams:
        for side in ("to", "from"):
            for x in [x for x in live if x.get(side) == t][:LINKS_PER_CLUB]:
                pick[id(x)] = x
    out = []
    for x in live:
        if id(x) not in pick:
            continue
        info, news = x.get("info") or {}, x.get("news") or []
        out.append({"player": x["player"], "from": x.get("from") or "", "to": x["to"], "stage": x["stage"],
                    "heat": int(round(x.get("heat") or 0)), "outlets": len({n["outlet"] for n in news}),
                    "last": max([n["date"] for n in news] + [str((x.get("tm") or {}).get("date") or "")]),
                    "pos": str(info.get("pos") or ""), "blocked": bool(x.get("blocked")), "agree": x.get("agree") or "", "tm": x.get("tm"),
                    "first": min([n["date"] for n in news] + [str((x.get("tm") or {}).get("date") or "9999")]), **proof(news)})
    return out
