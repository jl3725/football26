"""
이적시장 날짜 — FIFA 가 공개하는 협회별 등록 기간에서 리그마다(src/season_context.league_window 가 읽는다).

2026-12-28: 전 리그를 1/1~2/3 으로 고정해 두어 세리에A 가 12/28 에 열렸는데 화면은 'D-4 개장', 마감은 빅5 전부 틀렸다(2/1).
FIFA 는 211개 협회가 직접 넣은 등록 기간을 공개 페이지에 싣는다 — 하루 한 번 그 페이지 한 장만 읽는다.
날짜까지만 있고 마감 '시각'은 없다(리그마다 다름) — 화면도 날짜로만 센다.

    python src/transfer_windows.py            # data/transfer_windows.csv 갱신
"""
from __future__ import annotations

import csv
import datetime as dt
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILE = ROOT / "data" / "transfer_windows.csv"
URL = "https://inside.fifa.com/transfer-system/player-transfers"
COLS = ["league", "window", "season_start", "opens", "closes", "source", "fetched"]
# FIFA 표기가 우리 leagues.py 의 나라 이름과 다른 것만
ALIAS = {"usa": "united states", "turkey": "türkiye"}
TZ = {"England": "Europe/London", "Spain": "Europe/Madrid", "Germany": "Europe/Berlin", "Italy": "Europe/Rome", "France": "Europe/Paris",
      "Portugal": "Europe/Lisbon", "Netherlands": "Europe/Amsterdam", "Belgium": "Europe/Brussels", "Türkiye": "Europe/Istanbul",
      "Austria": "Europe/Vienna", "Denmark": "Europe/Copenhagen", "Switzerland": "Europe/Zurich", "United States": "America/New_York"}


def window_of(opens: dt.date) -> tuple[str, int]:
    """여는 날 → (창 이름, 시즌 시작 연도). 12~3월에 열면 겨울(그 시즌은 전해 여름에 시작), 나머지는 여름."""
    if opens.month in (12, 1, 2, 3):
        return "winter", opens.year if opens.month == 12 else opens.year - 1
    return "summer", opens.year


def associations(html: str) -> list[dict]:
    """페이지에 실린 협회 목록(Next.js 데이터). 표가 없으면 빈 목록."""
    m = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', html, re.S)
    if not m:
        return []
    try:
        blocks = json.loads(m.group(1))["props"]["pageProps"]["pageData"]["content"]
    except (ValueError, KeyError, TypeError):
        return []
    for b in blocks if isinstance(blocks, list) else []:
        if isinstance(b, dict) and str(b.get("tableType") or "").startswith("Transfer Registration") and isinstance(b.get("data"), list):
            return b["data"]
    return []


def parse(html: str, countries: dict[str, str]) -> list[dict]:
    """협회 등록 기간 → 우리 리그 줄. countries = {리그: 나라}. 남자 프로만. 같은 창이 두 번 실려 있으면(미국 2026) 나중 것."""
    by: dict[str, dict] = {}
    for a in associations(html):
        name = str(a.get("country") or "").strip().lower()
        by[ALIAS.get(name, name)] = a
    out: dict[tuple, dict] = {}
    for lg, country in countries.items():
        a = by.get(country.lower())
        for t in (a or {}).get("data") or []:
            if not str(t.get("type") or "").lower().startswith("men"):
                continue
            for e in t.get("timelineItems") or []:
                if e.get("itemType") != "event":
                    continue
                try:
                    o, c = dt.date.fromisoformat(str(e["startDate"])[:10]), dt.date.fromisoformat(str(e["endDate"])[:10])
                except (KeyError, ValueError):
                    continue
                if not 10 <= (c - o).days <= 130:                   # 잘못 넣은 기간
                    continue
                w, season = window_of(o)
                n = int((re.match(r"\d+", str(e.get("id") or "")) or [0])[0])
                k = (lg, w, season)
                if k not in out or n >= out[k]["_n"]:
                    out[k] = {"league": lg, "window": w, "season_start": season, "opens": o.isoformat(), "closes": c.isoformat(), "_n": n}
    return [{k: v for k, v in r.items() if k != "_n"} for r in out.values()]


def read(file: Path | None = None) -> list[dict]:
    try:
        with (file or FILE).open(encoding="utf-8", newline="") as fh:
            return [{**r, "season_start": int(r["season_start"])} for r in csv.DictReader(fh)]
    except (OSError, ValueError, KeyError):
        return []


def merge(old: list[dict], new: list[dict], today: dt.date) -> list[dict]:
    """새로 받은 줄이 이긴다. FIFA 가 내린 지난 창(또는 이번에 빠진 리그)은 전에 받은 것을 남긴다. fetched = 날짜가 바뀐 날(같으면 그대로)."""
    keep = {(r["league"], r["window"], int(r["season_start"])): r for r in old}
    for r in new:
        k = (r["league"], r["window"], int(r["season_start"]))
        was = keep.get(k)
        if not was or (was["opens"], was["closes"]) != (r["opens"], r["closes"]):
            keep[k] = {**r, "source": "FIFA", "fetched": today.isoformat()}
    return sorted(keep.values(), key=lambda r: (r["league"], r["opens"]))


def main() -> int:
    import requests  # noqa: PLC0415

    from leagues import LEAGUES  # noqa: PLC0415
    for s in (sys.stdout, sys.stderr):
        if hasattr(s, "reconfigure"):
            s.reconfigure(encoding="utf-8", errors="replace")
    today = dt.date.today()
    try:
        r = requests.get(URL, timeout=60, headers={"User-Agent": "Mozilla/5.0 (compatible; football-dashboard)"})
    except requests.RequestException as e:
        print(f"[windows] 받기 실패 {type(e).__name__} — 기존 파일 유지")
        return 1
    if r.status_code in (401, 403, 429):
        print(f"[windows] FIFA 가 {r.status_code} 로 막음 — 기존 파일 유지")
        return 75
    new = parse(r.text, {k: c.country for k, c in LEAGUES.items()})
    ahead = {x["league"] for x in new if x["closes"] >= today.isoformat()}
    if len(ahead) < 0.7 * len(LEAGUES):
        print(f"[windows] 앞으로의 창이 있는 리그 {len(ahead)}/{len(LEAGUES)} — 페이지가 바뀐 듯, 기존 파일 유지")
        return 1
    rows = merge(read(), new, today)
    tmp = FILE.with_suffix(".tmp")
    with tmp.open("w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=COLS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    tmp.replace(FILE)
    miss = sorted(set(LEAGUES) - ahead)
    print(f"[windows] {len(rows)}줄 · 리그 {len({x['league'] for x in rows})}" + (f" · 앞으로의 창 없음 {miss}" if miss else ""))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
