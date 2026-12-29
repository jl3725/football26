"""
이적 소식 검증 — 화면에 '합의·완료'로 올리기 전에 사실과 맞춰 본다(2026-12-29 사용자: '2024년 기사가 AGREED 로 떴다 …
최신 소스를 다양하게 가져오되 검증된 것만').

지엘린스키 → 인터: footballtransfers.com 의 2024년 기록 쪽을 Google News 가 '2026-12-27 발행'으로 넘겼고, 우리는 그 날짜와
한 매체의 말만 믿었다. 'Inter Milan' 은 Milan 으로 읽혀 '이미 그 팀 선수'라는 모순도 못 봤다. 그래서 세 겹으로 거른다.
  1) 출처   서로 다른 매체 둘 이상, 또는 공식 이적 기록(TM) — verified()
  2) 사실   이미 그 팀에 있는 선수의 '영입 완료', 지난 이적 기록 쪽(src/news_archive.py) 제외 — contradicts()
  3) AI     같은 선수의 제목 묶음 + 현 소속·입단일을 무료 Gemini 에 보여 주고 '지금 진행 중인 이적인가, 어느 단계인가'를 묻는다.
            AI 는 내리거나 빼기만 한다(올리지 못함) — 답이 없거나 실패하면 1)·2)만으로 판단. run()
결과 data/ai/news_verify.json {stories: {선수: {h, ok, stage, to, why, at}}} — 서버는 live_sync 로 받아 연결 단계에 적용(apply).

    python src/news_verify.py            # 검증 한 번(뉴스 수집 뒤, .github/workflows/daily_news.yml)
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import sys
from pathlib import Path

import pandas as pd

from rumor_map import STAGE_ORDER, norm

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
OUT = DATA / "ai" / "news_verify.json"
DAYS = 10                    # 이적 속보가 보는 기간(api _transfer_wire)
MIN_OUTLETS = 2              # 서로 다른 매체
RECENT = 14                  # 매체 수를 세는 기간
SETTLED = 45                 # 입단하고 이만큼 지난 선수의 '그 팀 영입 완료'는 지난 이적 얘기
DAILY, PER_RUN, BATCH = 40, 5, 12      # Gemini 호출 — 하루 상한, 한 번에, 한 묶음 선수 수
STAY = re.compile(r"\b(permanent\w*|option|obligation|riscatto|rachat|kauf\w*|extend\w*|extension|renew\w*|new (deal|contract)|contract)\b", re.I)
ARRIVE = re.compile(r"\b(signs?( for| with)?|joins?|joined|completes? (a )?(move|transfer) to|moves? to|unveiled (by|as|at))\b", re.I)

SYSTEM = ("You check football transfer news before it is published. Use only the headlines and facts given. "
          "Be strict: when headlines do not clearly support a claim, choose the lower stage.")
PROMPT = """For each player below you get facts from our database and recent headlines (date, outlet, language varies).
Decide what the headlines TOGETHER support about a move that is happening NOW (transfer, loan, loan recall or free agent signing).
Return a JSON array, one object per player:
{{"i": number, "ok": true or false, "stage": "interest" | "talks" | "agreed" | "done", "to": "destination club or empty", "why": "max 12 words"}}
If reports conflict but a move is really being discussed, keep ok=true and use the lower stage.
ok=false when: the headlines are about a past transfer the player already made, a match, an injury, another player, or there is no real move.
stage: interest = wanted/linked/offered; talks = clubs or player negotiating, bid made, "close to"; agreed = clubs reached agreement or medical booked;
done = officially announced or signed. Words like "could", "set to", "wants", "eyes" are never agreed or done.
to: pick exactly one name from "candidates", or "" if none fits.

{items}"""


def load() -> dict:
    try:
        return json.loads(OUT.read_text(encoding="utf-8")).get("stories") or {}
    except (OSError, ValueError):
        return {}


def _csv(lg: str):
    from news_reliability import data_path  # noqa: PLC0415
    p = data_path("transfermarkt_contracts", lg)
    return pd.read_csv(p) if p.exists() else None


def facts(read=_csv) -> dict[str, dict]:
    """선수(norm) → {club, joined} — TM 계약 표(이번 시즌). 같은 이름이 두 클럽에 있으면(동명이인) 뺀다. read = 리그 → 표."""
    from leagues import LEAGUES  # noqa: PLC0415
    out: dict[str, dict] = {}
    twice = set()
    for lg in LEAGUES:
        d = read(lg)
        if d is None or not {"player", "joined_date"} <= set(d.columns):
            continue
        for r in d[[c for c in ("player", "squad", "club", "joined_date") if c in d.columns]].to_dict("records"):
            k = norm(r.get("player"))
            club = str(r.get("squad") or r.get("club") or "")
            if k in out and out[k]["club"] != club:
                twice.add(k)
            j = str(r.get("joined_date") or "")[:10]
            out[k] = {"club": club, "joined": j if re.match(r"\d{4}-\d\d-\d\d$", j) else ""}
    return {k: v for k, v in out.items() if k and k not in twice}


def contradicts(player: str, dest: str, stage: str, date: str, fact: dict[str, dict], headline: str = "") -> bool:
    """'합의·완료'라는데 이미 그 팀에 있는 선수인가(임대 → 완전 이적·재계약은 예외)."""
    f = fact.get(norm(player))
    if stage not in ("agreed", "done") or not f or not f["joined"] or norm(f["club"]) != norm(dest) or STAY.search(headline or ""):
        return False
    try:
        return (dt.date.fromisoformat(date[:10]) - dt.date.fromisoformat(f["joined"])).days > SETTLED
    except ValueError:
        return False


def settle_old(links: dict, fact: dict[str, dict]) -> int:
    """지난 창에 이미 옮긴 선수 — 공식 기록이 있어도 새 소식은 아니다(휘터커 콜로라도 이적은 9월, 12월 골 기사가 DONE 으로).
    lk['settled'] 를 달아 속보·단계 배지에서 뺀다."""
    n = 0
    for lk in links.values():
        day = max((str(x.get("date") or "") for x in lk.get("news") or []), default="")
        if day and contradicts(lk["player"], lk["to"], lk["stage"], day, fact):
            lk["settled"] = True
            n += 1
    return n


def outlets(link: dict, today: dt.date) -> int:
    """최근 RECENT 일에 이 이야기를 쓴 서로 다른 매체 수 — 몇 달 전 보도는 세지 않는다."""
    since = (today - dt.timedelta(days=RECENT)).isoformat()
    return len({n["outlet"] for n in link.get("news") or [] if n.get("outlet") and str(n.get("date") or "") >= since})


def old_arrival(headline: str, players, team: str, terms, date: str, fact: dict[str, dict]) -> bool:
    """'X signs for 이 팀' 인데 X 가 그 팀에 온 지 SETTLED 일이 넘은 지난 입단 기사인가(뮐러 밴쿠버 입단이 1년 반 뒤 헤드라인에)."""
    from news_relevance import mentions  # noqa: PLC0415
    m = ARRIVE.search(headline or "")
    if not m or not mentions(headline[m.end():], terms):
        return False
    return any(contradicts(p, team, "done", date, fact, headline) for p in players or [])


def verified(link: dict, today: dt.date) -> bool:
    """화면에 올릴 수 있는 연결인가 — 공식 이적 기록, 또는 최근 서로 다른 매체 둘 이상."""
    return bool(link.get("official")) or outlets(link, today) >= MIN_OUTLETS


def lower(a: str, b: str) -> str:
    return a if STAGE_ORDER.index(a) <= STAGE_ORDER.index(b) else b


def apply(links: dict, verdicts: dict, today: dt.date) -> int:
    """AI 판정을 연결에 — 내리거나 빼기만. 공식 기록이 있거나 판정이 낡았으면(DAYS) 그대로. 바뀐 연결 수."""
    n = 0
    for lk in links.values():
        v = verdicts.get(lk["key"])
        if not v or lk.get("official") or lk["stage"] not in STAGE_ORDER or not lk.get("news"):
            continue
        try:
            if (today - dt.date.fromisoformat(str(v.get("at"))[:10])).days > DAYS:
                continue
        except ValueError:
            continue
        before = lk["stage"]
        if not v.get("ok"):
            lk["stage"], lk["unverified"] = lower(before, "rumour"), True
        elif v.get("stage") in STAGE_ORDER:
            # 다른 행선지로 확인됐으면 이 클럽은 관심 단계까지만
            lk["stage"] = lower(before, "interest" if v.get("to") and norm(v["to"]) != norm(lk["to"]) else v["stage"])
        if lk["stage"] != before:
            lk["agree"] = lk.get("agree", "") if lk["stage"] in ("agreed", "done") else ""
            n += 1
    return n


def stories(claims: pd.DataFrame, today: dt.date) -> list[dict]:
    """검증할 선수 — 최근 DAYS 일에 서로 다른 매체 둘 이상. 단계가 높고 매체가 많은 순."""
    if claims.empty:
        return []
    c = claims[(claims["date"].astype(str) >= (today - dt.timedelta(days=DAYS)).isoformat()) & (claims["stage"].astype(str) != "denied")]
    out = []
    for p, g in c.groupby("player"):
        g = g.sort_values("date", ascending=False).drop_duplicates(["source", "headline"])
        if g["source"].nunique() < MIN_OUTLETS:
            continue
        top = max(STAGE_ORDER.index(s) for s in g["stage"] if s in STAGE_ORDER)
        g = g.assign(_r=g["stage"].map(lambda s: STAGE_ORDER.index(s) if s in STAGE_ORDER else 0)).sort_values(
            ["_r", "date"], ascending=False).drop_duplicates("source").head(7)
        heads = [f"{r.date} [{r.source}] {str(r.headline)[:150]}" for r in g.itertuples()]
        out.append({"key": norm(p), "player": str(p), "origin": str(g["origin"].iloc[0]), "dests": list(dict.fromkeys(g["dest"].astype(str))),
                    "heads": heads, "top": top, "n": len(g),
                    "h": hashlib.sha1("\n".join(sorted(heads)).encode()).hexdigest()[:12]})
    return sorted(out, key=lambda s: (-s["top"], -s["n"], s["key"]))


def _item(i: int, s: dict, fact: dict) -> str:
    f = fact.get(s["key"]) or {}
    now = f.get("club") or s["origin"]
    return (f"{i}. {s['player']} — current club: {now}" + (f" (joined {f['joined']})" if f.get("joined") else "")
            + f"; candidates: {', '.join(s['dests'])}\n" + "\n".join(f"   - {h}" for h in s["heads"]))


def parse(out, batch: list[dict], at: str) -> dict[str, dict]:
    """AI 답 → 판정. 모르는 단계·목록에 없는 행선지는 버린다."""
    res = {}
    for o in out if isinstance(out, list) else []:
        try:
            s = batch[int(o.get("i"))]
        except (TypeError, ValueError, IndexError, AttributeError):
            continue
        stage = str(o.get("stage") or "").lower()
        if not isinstance(o.get("ok"), bool) or (o["ok"] and stage not in STAGE_ORDER[2:]):
            continue
        to = next((d for d in s["dests"] if norm(d) == norm(o.get("to"))), "")
        res[s["key"]] = {"h": s["h"], "ok": o["ok"], "stage": stage if o["ok"] else "", "to": to,
                         "why": str(o.get("why") or "")[:120], "at": at}
    return res


def run(today: dt.date | None = None, per_run: int = PER_RUN) -> dict:
    import llm  # noqa: PLC0415
    today = today or dt.date.today()
    p = DATA / "news_claims.csv"
    if not p.exists():
        return {"stories": 0}
    todo_all = stories(pd.read_csv(p), today)
    have = load()
    todo = [s for s in todo_all if (have.get(s["key"]) or {}).get("h") != s["h"]]
    out = {"stories": len(todo_all), "todo": len(todo), "checked": 0, "dropped": 0}
    if todo and llm.available():
        llm.start("news_verify", DAILY)
        fact = facts()
        for b in range(min(per_run, -(-len(todo) // BATCH))):
            if llm.remaining() <= 0:
                break
            batch = todo[b * BATCH:(b + 1) * BATCH]
            got = parse(llm.generate_json(PROMPT.format(items="\n".join(_item(i, s, fact) for i, s in enumerate(batch))), SYSTEM, temperature=0.0),
                        batch, today.isoformat())
            have.update(got)
            out["checked"] += len(got)
            out["dropped"] += sum(not v["ok"] for v in got.values())
        out["llm"] = llm.finish()
    old = (today - dt.timedelta(days=DAYS + 4)).isoformat()
    have = {k: v for k, v in sorted(have.items()) if str(v.get("at")) >= old}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"stories": have}, ensure_ascii=False, indent=0), encoding="utf-8")
    return out


def audit(today: dt.date) -> list[str]:
    """매일 점검(scripts/watchdog.py) — 검증이 하루 넘게 멈췄는지, 최근 사흘 '합의·완료' 가운데 이미 그 팀 선수인 모순이 매체 둘 이상으로 쌓였는지."""
    p = DATA / "news_claims.csv"
    if not p.exists():
        return []
    out, c = [], pd.read_csv(p)
    at = max((str(v.get("at") or "") for v in load().values()), default="")
    if stories(c, today) and at < (today - dt.timedelta(days=1)).isoformat():
        out.append(f"이적 소식 검증(AI) 마지막 {at or '없음'} — daily_news 의 news_verify 단계·Gemini 한도 확인")
    fact, bad = facts(), {}
    for r in c[c["date"].astype(str) >= (today - dt.timedelta(days=3)).isoformat()].itertuples():
        if contradicts(r.player, str(r.dest), str(r.stage), str(r.date), fact, str(r.headline)):
            bad.setdefault((r.player, r.dest), set()).add(r.source)
    many = [f"{p}→{d}({len(s)}곳)" for (p, d), s in bad.items() if len(s) >= MIN_OUTLETS]
    if len(many) >= 5:                     # 몇 건은 settle_old 가 화면에서 뺀다 — 한꺼번에 늘면 새 기록 쪽이 들어온 것
        out.append(f"이미 그 팀 선수인데 '합의·완료' {len(many)}건: {', '.join(many[:5])} — 지난 이적 기사가 새 날짜로 들어왔는지(src/news_archive.py)")
    return out


if __name__ == "__main__":
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    print("[news-verify]", run())
