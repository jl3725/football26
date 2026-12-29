"""
ESPN 경기 교체 이벤트 스크래퍼 (2025/26 EPL).

espn_lineups_2025_2026.csv 의 event_id 별로 ESPN 요약 API를 호출해
교체(IN/OUT + 분)를 data/espn_subs_2025_2026.csv 로 저장한다.
컬럼: event_id, home_away(home/away), minute, minute_sec, player_in, player_out

사용:
    python src/fetch_espn_subs.py            # 전 경기 (이미 받은 event는 건너뜀)
    python src/fetch_espn_subs.py --refresh  # 처음부터 다시
"""
from __future__ import annotations

import re
import sys
import time
from pathlib import Path

import pandas as pd
import requests

from leagues import ACTIVE_LEAGUE, data_path

DATA = Path(__file__).resolve().parent.parent / "data"
LINEUPS = data_path("espn_lineups")
OUT = data_path("espn_subs")
ESPN_CODES = {
    "EPL": "eng.1",
    "LaLiga": "esp.1",
    "Bundesliga": "ger.1",
    "SerieA": "ita.1",
    "Ligue1": "fra.1",
    "LigaPortugal": "por.1",
    "Eredivisie": "ned.1",
    "BelgianProLeague": "bel.1",
}
API = f"https://site.api.espn.com/apis/site/v2/sports/soccer/{ESPN_CODES.get(ACTIVE_LEAGUE, 'eng.1')}/summary"
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
     "(KHTML, like Gecko) Chrome/126.0 Safari/537.36"}
SLEEP = 0.4

_RE = re.compile(r"\.\s*(.+?)\s+replaces\s+(.+?)\.?\s*$")
_RE_IN_ONLY = re.compile(r"^\s*(.+?)\s+\(.+?\)\s+Substitution\b", re.I)


def scrape_event(event_id) -> list[dict]:
    try:
        r = requests.get(API, headers=H, params={"event": event_id}, timeout=25)
    except requests.exceptions.RequestException:
        return []
    if r.status_code != 200:
        return []
    d = r.json()
    # team id → home/away
    ha: dict[str, str] = {}
    try:
        comps = d["header"]["competitions"][0]["competitors"]
        for c in comps:
            ha[str(c["team"]["id"])] = c.get("homeAway", "")
    except (KeyError, IndexError):
        pass
    out = []
    for ev in d.get("keyEvents", []):
        if (ev.get("type", {}) or {}).get("type") != "substitution":
            continue
        tid = str((ev.get("team", {}) or {}).get("id", ""))
        clock = (ev.get("clock", {}) or {})
        minute = clock.get("displayValue", "")
        minute_sec = clock.get("value", 0)
        m = _RE.search(ev.get("text", "") or "")
        p_in = m.group(1).strip() if m else ""
        p_out = m.group(2).strip() if m else ""
        if not (p_in or p_out):
            m_in = _RE_IN_ONLY.search(ev.get("text", "") or "")
            p_in = m_in.group(1).strip() if m_in else ""
        if p_in and not p_out:                       # 벨기에는 문장에 들어온 선수만 있다(교체 1,302건 모두 나간 선수 빈칸) — 이름표(participants)에서
            who = [str(((x or {}).get("athlete") or {}).get("displayName") or "").strip() for x in ev.get("participants") or []]
            p_out = next((w for w in who if w and w != p_in), "") if p_in in who else ""
        if not (p_in or p_out):
            continue
        out.append({"event_id": event_id, "home_away": ha.get(tid, ""),
                    "minute": minute, "minute_sec": minute_sec,
                    "player_in": p_in, "player_out": p_out})
    return out


def main(argv=None) -> int:
    args = list(argv if argv is not None else sys.argv[1:])
    refresh = "--refresh" in args

    if not LINEUPS.exists():
        print(f"[오류] {LINEUPS.name} 없음")
        return 1
    events = sorted(pd.read_csv(LINEUPS)["event_id"].astype(str).unique())

    done: set[str] = set()
    all_rows: list[dict] = []
    if OUT.exists() and not refresh:
        prev = pd.read_csv(OUT)
        prev["event_id"] = prev["event_id"].astype(str)
        all_rows = prev.to_dict("records")
        done = set(prev["event_id"].unique())
        # 나간 선수가 통째로 빈 경기(벨기에 144경기)는 하루 40경기씩 다시 받아 메운다 — 받은 경기만 옛 줄과 바꾼다
        blank = [e for e, n in prev.groupby("event_id")["player_out"].count().items() if n == 0][-40:]
        for e in blank:
            rows = scrape_event(e)
            if any(r["player_out"] for r in rows):
                all_rows = [r for r in all_rows if r["event_id"] != e] + rows
            time.sleep(SLEEP)
        if blank:
            print(f"나간 선수 빈 경기 {len(blank)}개 다시 받음")

    todo = [e for e in events if e not in done]
    print(f"이벤트 {len(events)}개 · 신규 {len(todo)}개 수집")
    for i, ev in enumerate(todo):
        rows = scrape_event(ev)
        all_rows += rows
        if (i + 1) % 25 == 0 or i + 1 == len(todo):
            pd.DataFrame(all_rows).to_csv(OUT, index=False, encoding="utf-8")
            print(f"  {i+1}/{len(todo)} · 누적 교체 {len(all_rows)}건 저장")
        time.sleep(SLEEP)

    pd.DataFrame(all_rows).to_csv(OUT, index=False, encoding="utf-8")
    print(f"[OK] 저장: {OUT.name} ({len(all_rows)}건 교체)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
