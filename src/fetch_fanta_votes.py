"""
판타칼초 평점 → data/fanta_votes_SerieA_2026_2027.csv (세리에A 전용) — 경기별 평점 합본(src/match_ratings.py)의 원천 하나.

fantacalcio.it '경기별 평점' 페이지(서버가 그린 HTML — /voti-fantacalcio-serie-a/{시즌}/{라운드}, robots.txt 허용)에
선수마다 평점 세 개가 있다: 편집부(Redazione Fantacalcio)·통계(Voto Statistico)·Voto Italia. 숫자인 것의 평균을 쓴다
('sv' = 너무 짧게 뛰어 평점 없음 → 뺀다). 4~8 척도라 합본이 FotMob·Sofascore 와 겹치는 경기로 라인별 척도를 맞춘다.
출전 시간이 없어 이름이 우리 선수 표·FotMob 이름과 맞을 때만 합본에 들어간다(match_ratings REQUIRE_KNOWN).
이름은 성 위주(Sportiello, Martinez L.) — 끝의 머리글은 앞으로 옮긴다(L. Martinez).

받는 범위: 파일이 없으면 1라운드부터 지금 라운드까지, 있으면 지금·직전 라운드(평점이 경기 뒤 고쳐진다) + 빠진 라운드.

    python src/fetch_fanta_votes.py
"""
from __future__ import annotations

import html as _html
import re
import sys
import time
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from leagues import SEASON_START, data_path  # noqa: E402

BASE = "https://www.fantacalcio.it/voti-fantacalcio-serie-a"
H = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36",
     "Accept-Language": "it-IT,it;q=0.9,en;q=0.8"}
COLS = ["match_id", "matchweek", "date", "squad", "opponent", "home_away", "player", "role", "rating",
        "v_red", "v_stat", "v_ita", "goals", "assists"]
SLUG = f"{SEASON_START}-{(SEASON_START + 1) % 100:02d}"          # 2026-27

_TABLE = re.compile(r'<table class="grades-table">')
_DATE = re.compile(r'class="match-date ml-auto">\s*(\d{2})/(\d{2})/(\d{4})')
_TEAM = re.compile(r'class="team-name team-link[^"]*"[^>]*>\s*<meta itemprop="name" content="([^"]+)"')
_ROW = re.compile(r"<tr>(.*?)</tr>", re.S)
_ROLE = re.compile(r'class="role" data-value="(\w+)"')
_NAME = re.compile(r'class="player-name player-link"[^>]*>\s*<span>([^<]+)</span>')
_GRADE = re.compile(r'class="player-grade[^"]*" data-value="([^"]*)"')
_SPAN = re.compile(r'<span class="([^"]*)">([^<]*)</span>')
_BONUS = re.compile(r'data-value="(-?\d+)" title="([^"]+)"')


class SourceDown(Exception):
    pass


def _get(url: str) -> str:
    import requests  # noqa: PLC0415
    try:
        r = requests.get(url, headers=H, timeout=40)
    except requests.RequestException as e:
        raise SourceDown(f"{url}: {type(e).__name__}") from e
    if r.status_code != 200:
        raise SourceDown(f"{url}: HTTP {r.status_code}")
    return r.text


def _num(s: str) -> float | None:
    try:
        return float(str(s).replace(",", "."))
    except ValueError:
        return None


def tidy_name(s: str) -> str:
    """'Martinez L.' → 'L. Martinez' (끝 머리글을 앞으로 — 성 맞추기가 마지막 낱말을 성으로 본다)."""
    s = _html.unescape(str(s)).strip()
    m = re.match(r"^(.*\S)\s+((?:[A-Z][a-z]?\.)+)$", s)          # 'Martinez L.' · 'Rrahmani Al.'
    return f"{m.group(2)} {m.group(1)}" if m else s


def current_matchweek(page: str) -> int | None:
    m = re.search(r"<!-- Matchweek: (\d+) -->", page)
    return int(m.group(1)) if m else None


def parse(page: str, matchweek: int) -> list[dict]:
    """한 라운드 페이지 → 선수 행. 팀 표마다 머리(<header>)에 경기(홈 이름·점수·원정 이름, 이 표 팀 = class current)와 날짜."""
    tables = [m.start() for m in _TABLE.finditer(page)] + [len(page)]
    out = []
    for i, pos in enumerate(tables[:-1]):
        head = page[page.rfind("<header", 0, pos):pos]
        d = _DATE.search(head)
        spans = _SPAN.findall(head[head.find("match-score"):]) if "match-score" in head else []
        if not d or len(spans) < 2:
            continue
        day = f"{d.group(3)}-{d.group(2)}-{d.group(1)}"
        (hc, home), (ac, away) = spans[0], spans[-1]
        home, away = _html.unescape(home).strip(), _html.unescape(away).strip()
        side = "home" if "current" in hc else "away" if "current" in ac else None
        seg = page[pos:tables[i + 1]]
        seg = seg[:seg.find("</table>")] if "</table>" in seg else seg
        if side is None:                                   # 머리에 표시가 없으면 표 안 팀 이름으로
            t = _TEAM.search(seg)
            side = "home" if t and _html.unescape(t.group(1)).strip() == home else "away"
        team, opp = (home, away) if side == "home" else (away, home)
        body = seg[seg.find("<tbody"):] if "<tbody" in seg else ""
        for r in _ROW.findall(body):
            nm, role = _NAME.search(r), _ROLE.search(r)
            if not nm:
                continue
            g = [_num(x) for x in _GRADE.findall(r)[:3]]
            g = [x if x is not None and 0 < x <= 10 else None for x in g]   # 55 = s.v.(평점 없음)
            g += [None] * (3 - len(g))
            vals = [x for x in g if x is not None]
            if not vals:
                continue
            bonus = {title: int(v) for v, title in _BONUS.findall(r)}
            out.append({"match_id": f"{matchweek}:{home}-{away}", "matchweek": matchweek, "date": day, "_team": team,
                        "_opp": opp, "home_away": side, "player": tidy_name(nm.group(1)),
                        "role": (role.group(1) if role else "").upper(), "rating": round(sum(vals) / len(vals), 3),
                        "v_red": g[0], "v_stat": g[1], "v_ita": g[2],
                        "goals": bonus.get("Gol segnati", 0) + bonus.get("Rigori segnati", 0),
                        "assists": bonus.get("Assist", 0)})
    return out


def main(get=_get) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    from squads import to_ours  # noqa: PLC0415
    path = data_path("fanta_votes", "SerieA")
    old = pd.read_csv(path) if path.exists() else pd.DataFrame(columns=COLS)
    try:
        first = get(f"{BASE}/{SLUG}")
    except SourceDown as e:
        print(f"  [fanta] 원천 막힘 — {e}")
        return 75
    cur = current_matchweek(first)
    if not cur:
        print("  [fanta] 지금 라운드를 못 찾음(페이지 꼴 바뀜?)")
        return 1
    have = set(pd.to_numeric(old.get("matchweek"), errors="coerce").dropna().astype(int)) if not old.empty else set()
    weeks = sorted({w for w in range(1, cur + 1) if w not in have} | {w for w in (cur - 1, cur) if w >= 1})
    try:
        ours = sorted(set(pd.read_csv(data_path("players_full", "SerieA"), usecols=["squad"])["squad"].astype(str)))
    except (OSError, ValueError):
        ours = []
    new = []
    for w in weeks:
        try:
            page = first if w == cur else get(f"{BASE}/{SLUG}/{w}")
        except SourceDown as e:
            print(f"  [fanta] {w}라운드 실패 — {e}")
            if not new:
                return 75
            break
        rows = parse(page, w)
        for r in rows:
            r["squad"] = to_ours(r.pop("_team"), "SerieA", ours) or r.get("squad")
            opp = r.pop("_opp")
            r["opponent"] = (to_ours(opp, "SerieA", ours) or opp) if opp else None
        new.extend(rows)
        print(f"  [fanta] {w}라운드 {len(rows)}명", flush=True)
        time.sleep(1.0)
    if not new:
        return 0
    add = pd.DataFrame(new, columns=COLS)
    keep = old[~pd.to_numeric(old["matchweek"], errors="coerce").isin(add["matchweek"].unique())] if not old.empty else old
    df = add if keep.empty else pd.concat([keep, add], ignore_index=True)
    df = df.sort_values(["date", "squad", "player"])
    df.to_csv(path, index=False, encoding="utf-8", lineterminator="\n")
    print(f"  [fanta] 판타칼초 평점 {len(df)}줄 · 라운드 {df['matchweek'].nunique()} · 마지막 {df['date'].max()}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
