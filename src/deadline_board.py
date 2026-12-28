"""DEADLINE DAY 화면 — 마감 이틀 전부터: 리그별 남은 날 · 방금 들어온 영입 · 막판 협상 · 아직 못 메운 자리.

날짜 = FIFA 등록 기간(src/transfer_windows.py), 영입 = 이적 표(TM)와 '처음 본 시각'(first_seen, src/fetch_transfers.py),
협상 = 이적설 연결의 단계(src/rumor_map.py), 자리 = 포지션 니즈(api.main._position_needs). 여기서는 고르고 줄 세우기만 한다.
"""
from __future__ import annotations

import datetime as dt

import pandas as pd

from leagues import is_calendar
from rumor_map import own_reserve

LATE_DAYS = 3          # 방금 들어온 영입 — 최근 사흘에 처음 보인 것
TALK_DAYS = 4          # 막판 협상 — 나흘 안에 보도가 있던 것
STAGE_RANK = {"agreed": 0, "talks": 1}


def _is_loan(fee) -> bool:
    return "loan" in str(fee or "").lower()


def _back(fee) -> bool:
    return str(fee or "").lower().startswith("end of loan")


def window_rows(table: pd.DataFrame | None, win: dict, league: str) -> pd.DataFrame:
    """이 창의 영입 줄(임대 복귀·자기 2군에서 올린 선수 제외) — 달력 연도 리그(MLS)의 1월은 다음 시즌 겨울이다."""
    if table is None or table.empty or "squad" not in table.columns:
        return pd.DataFrame()
    sid = win["season_id"] + (1 if win.get("window") == "winter" and is_calendar(league) else 0)
    t = table[(pd.to_numeric(table["season_id"], errors="coerce") == sid) & (table["window"].astype(str) == win["window"])
              & (table["direction"] == "in")]
    keep = [not _back(f) and not own_reserve(c, str(q)) for f, c, q in zip(t["fee_text"], t["club"], t["squad"])]
    return t[pd.Series(keep, index=t.index, dtype=bool)]                  # 빈 창에서도 칸이 남게(빈 목록으로 고르면 칸이 사라진다)


def kst_time(utc: str) -> str:
    """'2027-02-01T14:40Z' → '2027-02-01 23:40'(한국)."""
    return (dt.datetime.strptime(utc, "%Y-%m-%dT%H:%MZ") + dt.timedelta(hours=9)).strftime("%Y-%m-%d %H:%M")


def league_row(league: str, win: dict, rows: pd.DataFrame) -> dict:
    """리그 한 줄 — 남은 날과 이번 창 영입 수(완전 이적·임대)·이적료 합."""
    keep = ("state", "is_open", "opens", "closes", "days", "closing", "last_closed", "tz", "window", "next_kr", "kr")
    loan = rows["fee_text"].map(_is_loan) if len(rows) else pd.Series(dtype=bool)
    fee = pd.to_numeric(rows["fee_eur"], errors="coerce").fillna(0)[~loan] if len(rows) else pd.Series(dtype=float)
    return {"league": league, **{k: win.get(k) for k in keep},
            "signings": int((~loan).sum()) if len(rows) else 0, "loans": int(loan.sum()) if len(rows) else 0, "spend_eur": float(fee.sum())}


def late_moves(rows: pd.DataFrame, league: str, today: dt.date) -> list[dict]:
    """최근 사흘에 처음 보인 영입 — 최신순. 같은 시각이면 이적료가 큰 쪽 먼저."""
    if rows.empty or "first_seen" not in rows.columns:
        return []
    since = (today - dt.timedelta(days=LATE_DAYS)).isoformat()
    out = []
    for r in rows.to_dict("records"):
        seen = str(r.get("first_seen") or "")
        if len(seen) != 17 or kst_time(seen)[:10] < since:
            continue
        frm = str(r.get("club") or "")
        fee, ph = pd.to_numeric(r.get("fee_eur"), errors="coerce"), str(r.get("photo") or "")
        out.append({"player": str(r.get("player") or ""), "to": str(r.get("squad") or ""), "from": "" if frm in ("Without Club", "Career break", "Unknown") else frm,
                    "pos": str(r.get("pos") or ""), "age": int(r["age"]) if str(r.get("age") or "").replace(".0", "").isdigit() else None,
                    "fee_eur": 0.0 if fee != fee else float(fee), "fee_text": str(r.get("fee_text") or ""), "loan": _is_loan(r.get("fee_text")),
                    "photo": ph if ph.startswith("http") and "default" not in ph else "", "league": league, "seen": kst_time(seen)})
    return sorted(out, key=lambda x: (x["seen"], x["fee_eur"]), reverse=True)


def on_table(links: dict, club_league: dict[str, str], open_leagues: set[str], today: dt.date, per_league: int = 8) -> list[dict]:
    """막판 협상 — 창이 열린 리그로 가는, 아직 공식 기록이 없는 연결. 최근 나흘 보도만 보고 서로 다른 매체 둘 이상이 말한 단계로 다시 정한다:
    합의·확정 보도 둘 → agreed, 협상까지 둘 → talks. 연결의 단계(rumor_map)는 120일을 보므로 몇 주 전 기사 하나로도 '합의'다
    (2026-12-28 점검: 홀란 → 바르셀로나, 인터 마이애미의 루이스 수아레스 → 인테르가 AGREED 로 올라왔다)."""
    since = (today - dt.timedelta(days=TALK_DAYS)).isoformat()
    by: dict[str, list[dict]] = {}
    for lk in links.values():
        lg = club_league.get(lk["to"])
        if lg not in open_leagues or lk.get("official") or lk.get("moved_to") or lk.get("stage") not in STAGE_RANK:
            continue
        fresh = sorted((n for n in lk.get("news") or [] if n["date"] >= since and n["stage"] in ("talks", "agreed", "done")),
                       key=lambda n: n["date"], reverse=True)
        firm = [n for n in fresh if n["stage"] != "talks"]
        stage, news = ("agreed", firm) if len({n["outlet"] for n in firm}) >= 2 else ("talks", fresh)
        if len({n["outlet"] for n in news}) < 2:
            continue
        by.setdefault(lg, []).append({
            "player": lk["player"], "from": lk.get("from") or "", "to": lk["to"], "league": lg, "stage": stage,
            "agree": (lk.get("agree") or "") if stage == "agreed" else "", "blocked": bool(lk.get("blocked")), "heat": lk.get("heat") or 0,
            "outlets": len({n["outlet"] for n in news}), "last": news[0]["date"],
            "headline": news[0]["headline"], "link": news[0]["link"], "source": news[0]["outlet"]})
    rank = lambda x: (STAGE_RANK[x["stage"]], -x["outlets"], -x["heat"])  # noqa: E731
    return sorted((x for rows in by.values() for x in sorted(rows, key=rank)[:per_league]), key=rank)


def open_roles(needs: list[dict], per_team: int = 2) -> list[dict]:
    """팀마다 아직 시급한 자리(많아야 둘) — [{team, roles:[{role, label, urgency, reason, in}]}]. 시급한 자리가 없는 팀은 빠진다."""
    out = []
    for n in needs:
        roles = [r for r in n.get("roles") or [] if r["level"] == "urgent" and r["demand"]][:per_team]
        if roles:
            out.append({"team": n["team"], "roles": [
                {"role": r["role"], "label": r["label"], "urgency": r["urgency"], "reason": (r["reasons"] or [""])[0],
                 "in": [x["player"] for x in r["window"]["in"]]} for r in roles]})
    return sorted(out, key=lambda t: -t["roles"][0]["urgency"])
