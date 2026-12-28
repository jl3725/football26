"""소식함 TIMELINE — 지난 5주 ~ 다음 2주의 경기와 결장 기간을 한 줄 시간표로(web/components/inbox/Timeline.tsx).

부상 발생·복귀 신호를 선수마다 짝지어 '언제부터 언제까지'로 바꾼다. 시작이나 끝을 모르면 비워 두고(화면에서 흐리게), 지어내지 않는다.
"""
from __future__ import annotations

import datetime as dt
import re

PAST, AHEAD, LANES = 35, 14, 8
MONTHS = {m: i for i, m in enumerate(("january", "february", "march", "april", "may", "june", "july", "august", "september", "october",
                                      "november", "december"), 1)}
PART = {"early": 5, "mid": 15, "late": 25, "초": 5, "중순": 15, "말": 25}


def _near(mo: int, day: int, today: dt.date) -> dt.date:
    """해가 없는 '1월 초' — 넉 달 전까지는 지난 일, 그보다 앞이면 다음 해."""
    old = today - dt.timedelta(days=120)
    return next(d for y in (today.year - 1, today.year, today.year + 1) if (d := dt.date(y, mo, day)) >= old)


def back_day(until, today: dt.date) -> tuple[str, bool]:
    """복귀 예상 글 → (날짜, 어림인가). TM '02/01/2027' 은 그 날, 결장 표의 '1월 초 복귀 예상'·FotMob 'Early January 2027' 은 5일쯤. 모르면 ('', False)."""
    t = str(until or "").strip()
    if m := re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})$", t):
        try:
            return dt.date(int(m[3]), int(m[2]), int(m[1])).isoformat(), False
        except ValueError:
            return "", False
    if (m := re.match(r"(\d{1,2})월 (초|중순|말)", t)) and 1 <= int(m[1]) <= 12:
        return _near(int(m[1]), PART[m[2]], today).isoformat(), True
    if (m := re.match(r"(early|mid|late)[\s-]+([a-z]+)(?:\s+(\d{4}))?$", t.lower())) and m[2] in MONTHS:
        mo = MONTHS[m[2]]
        return (dt.date(int(m[3]), mo, PART[m[1]]) if m[3] else _near(mo, PART[m[1]], today)).isoformat(), True
    return "", False


def note(until, back: str, today: dt.date) -> str:
    """날짜로 못 바꾸는 말은 그대로('시즌 아웃'·'출전 불투명'·'약 1~2주'), 예상일이 지났는데 아직 결장이면 그렇게."""
    t = str(until or "").strip()
    if back:
        return "예상일 지남" if back <= today.isoformat() else ""
    return "" if t in ("", "None", "nan", "복귀 시점 미정") or not re.search("[가-힣]", t) else t


def kst_day(date: str, kst: str) -> str:
    """일정 표의 한국 날짜 — date 는 현지, kst 는 '12/28(월) 04:00'."""
    m = re.match(r"(\d{1,2})/(\d{1,2})", str(kst or ""))
    if not m or not re.match(r"\d{4}-\d{2}-\d{2}", str(date)):
        return str(date or "")[:10]
    y, mo = int(date[:4]), int(m[1])
    return f"{y + (mo == 1 and date[5:7] == '12'):04d}-{mo:02d}-{int(m[2]):02d}"


def lanes(signals: list[dict], active: dict[str, dict], today: dt.date, norm) -> list[dict]:
    """선수마다 한 줄 {player, photo, now, why, spans: [{from, to, back, rough}]} — 지금 결장이 위, 그다음 최근에 돌아온 순."""
    by: dict[str, list[dict]] = {}
    for s in signals:
        if s.get("type") in ("injury_new", "injury_return") and s.get("player") and s.get("date"):
            by.setdefault(norm(s["player"]), []).append(s)
    first, t0 = (today - dt.timedelta(days=PAST)).isoformat(), today.isoformat()
    out = []
    for k, xs in by.items():
        xs.sort(key=lambda s: (str(s["date"])[:10], s["type"] == "injury_new"))
        spans, start, why = [], "", ""
        for s in xs:
            d = str(s["date"])[:10]
            if s["type"] == "injury_new":
                start, why = start or d, str(s.get("detail") or "").split(" · ")[0]
            else:
                spans.append({"from": start, "to": d, "back": "", "rough": False, "why": why or re.sub(r"\s*회복$", "", str(s.get("detail") or ""))})
                start, why = "", ""
        now = active.get(k)
        if now:
            back, rough = back_day(now.get("until"), today)
            spans.append({"from": start, "to": "", "back": back if back > t0 else "", "rough": rough, "note": note(now.get("until"), back, today), "why": now.get("injury") or why})
        spans = [s for s in spans if not s["to"] or s["to"] >= first]
        if spans:
            out.append({"player": xs[-1]["player"], "photo": str(xs[-1].get("photo") or ""), "now": bool(now), "why": spans[-1]["why"],
                        "ban": (now or {}).get("kind") == "suspension", "spans": spans})
    out.sort(key=lambda x: (x["now"], x["spans"][-1]["from"] if x["now"] else x["spans"][-1]["to"]), reverse=True)
    return out


def build(matches: list[dict], signals: list[dict], active: dict[str, dict], today: dt.date, norm) -> dict | None:
    a, b = (today - dt.timedelta(days=PAST)).isoformat(), (today + dt.timedelta(days=AHEAD)).isoformat()
    ms = []
    for m in matches:
        day = kst_day(str(m.get("date") or ""), m.get("kst"))
        if a <= day <= b:
            ms.append({"date": day, "kst": str(m.get("kst") or ""), "opp": m.get("opponent") or "", "logo": m.get("opp_logo") or "", "home": m.get("home_away") == "H",
                       "comp": m.get("comp") or "", "score": m.get("score") or "", "res": m.get("result") or "", "done": m.get("status") == "completed"})
    ls = lanes(signals, active, today, norm)
    if not ms and not ls:
        return None
    return {"from": a, "to": b, "today": today.isoformat(), "matches": sorted(ms, key=lambda m: m["date"]), "lanes": ls[:LANES],
            "more": max(0, len(ls) - LANES), "out": sum(x["now"] for x in ls)}
