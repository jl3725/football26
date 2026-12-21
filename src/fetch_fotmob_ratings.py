"""
FotMob 시즌 평점 → data/fotmob_ratings_{리그}_{시즌}.csv — Sofascore 와 함께 '두 출처 평균 평점'을 만든다.

2026-10-19 사용자 제안('Sofascore 하나는 이상할 때가 있다, 여러 사이트 평균'): WhoScored 는 봇 차단이 강해
자동 수집이 어렵고, FotMob 은 공개 JSON(리그 → 시즌별 통계 링크 → rating.json)이라 GH Actions 에서도 받는다.
- 이번 시즌 + 직전 + 2시즌 전(시즌 목록은 SEASON_START 기준 자동). 2시즌 전은 선수 OVR 의 hist_* 에 쓴다.
- 행: fotmob_id(시즌을 넘어 같은 선수), 이름, 팀(우리 표기로 맞춤), 평점, 출전 분·경기 수.
- 팀 이름은 그 시즌 우리 순위표 표기(team_names.best)로, 없으면 FotMob 표기 그대로.
- 끝난 시즌 파일이 이미 있으면 다시 받지 않는다(이번 시즌만 매번).

사용: python src/fetch_fotmob_ratings.py [--league EPL]
"""
from __future__ import annotations

import argparse
import gzip
import json
import os
import sys
import time
from pathlib import Path

import pandas as pd
import requests

from leagues import LEAGUES, SEASON_START, data_path, token_of_fm_season
import team_names as tn  # noqa: F401
from squads import to_ours

FOTMOB_ID = {"EPL": 47, "LaLiga": 87, "SerieA": 55, "Bundesliga": 54, "Ligue1": 53,
             "LigaPortugal": 61, "Eredivisie": 57, "BelgianProLeague": 40}
# 라이트 리그(2026-10-22~)는 리그 설정의 fotmob_id — 평점·경기 상세·부상·명단 수집기가 이 표 하나로 리그를 고른다
FOTMOB_ID.update({k: c.fotmob_id for k, c in LEAGUES.items() if c.fotmob_id and k not in FOTMOB_ID})
HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) football26-research"}
BACK = 2          # 직전 · 2시즌 전까지


# FotMob API 막힘 — 2026-12 초부터 www.fotmob.com/api 가 401(인증 요구), 12/20 부터 403 {"code":"TURNSTILE_SILENT"}
# (Cloudflare 봇 확인)를 준다. 수집기는 요청이 다 실패해도 exit 0 이라 3주 동안 '정상'으로 보였고, 실행마다 수백 번 재요청했다.
# 막힘이 BLOCK_STREAK 번 이어지면 그 실행의 API 요청을 멈추고(봇 확인은 풀지 않는다) 표시 파일을 남긴다 — 같은 실행의 다음
# 수집기(별도 프로세스)도 요청 없이 None 을 받고, 각 수집기는 exit_code() 로 원천 중단(75)을 적는다. 정적 통계 파일
# (data.fotmob.com)은 막히지 않아 그대로 받는다.
ROOT = Path(__file__).resolve().parent.parent
STOP_FILE = Path(os.environ.get("FOTMOB_STOP_FILE") or ROOT / ".cache" / "fotmob_blocked")
STOP_TTL_S = 3 * 3600          # 클라우드 러너는 실행마다 새로 시작, 집 PC 는 3시간 뒤 다시 시도
API = "https://www.fotmob.com/api/"
BLOCK_CODES = (401, 403)
BLOCK_STREAK = 3               # 한두 번 튄 거부로 실행 전체를 멈추지 않게
EX_SOURCE_DOWN = 75
_block_streak = 0


def blocked() -> bool:
    """이 실행(또는 3시간 안의 앞 실행)에서 FotMob API 가 막혀 요청을 멈췄는가."""
    try:
        return time.time() - STOP_FILE.stat().st_mtime < STOP_TTL_S
    except OSError:
        return False


def _stop(url: str, code: int, body: bytes) -> None:
    try:
        STOP_FILE.parent.mkdir(parents=True, exist_ok=True)
        STOP_FILE.write_text(f"{time.strftime('%Y-%m-%dT%H:%M:%S')} {code} {body[:80]!r} {url}\n", encoding="utf-8")
    except OSError:
        pass
    print(f"[fotmob] API 가 {code}({body[:40].decode('utf-8', 'replace')})로 막음 — 이 실행의 FotMob API 요청 멈춤(원천 중단)",
          flush=True)


def exit_code(code: int) -> int:
    """수집기 종료 코드 — FotMob API 가 막혔으면 원천 중단(75). 대체 원천으로 다 채운 수집기는 이걸 쓰지 않는다."""
    return EX_SOURCE_DOWN if blocked() else code


def _get(url: str):
    global _block_streak
    api = url.startswith(API)
    if api and blocked():
        return None
    for i in range(3):
        try:
            r = requests.get(url, headers=HEADERS, timeout=30)
            if r.status_code == 200:
                if api:
                    _block_streak = 0
                raw = r.content
                if raw[:2] == b"\x1f\x8b":            # data.fotmob.com 은 gzip 본문을 그대로 줄 때가 있다
                    raw = gzip.decompress(raw)
                return json.loads(raw)
            print(f"    [{r.status_code}] {url}")
            if api and r.status_code in BLOCK_CODES:   # 인증·봇 확인 거부는 다시 물어도 같다 — 재시도 없이
                _block_streak += 1
                if _block_streak >= BLOCK_STREAK:
                    _stop(url, r.status_code, r.content)
                return None
        except (requests.RequestException, ValueError) as e:
            print(f"    [재시도 {i + 1}] {e}")
        time.sleep(2 + 2 * i)
    return None


def season_links(fid: int, league: str | None = None) -> dict[str, str]:
    """{'2026_2027': 'https://data.fotmob.com/stats/47/season/36781/rating.json', …} — 달력 연도 리그(MLS)는 '2026' → '2026_2027'
    (leagues.token_of_fm_season, 2027 단축 시즌도 같은 토큰 — 목록 앞(최신)이 이긴다)."""
    d = _get(f"https://www.fotmob.com/api/data/leagues?id={fid}")
    out, year = {}, {}
    for s in ((d or {}).get("stats") or {}).get("seasonStatLinks") or []:
        name = str(s.get("Name") or "")
        tok = token_of_fm_season(league, name)            # '2026/2027' → '2026_2027'
        y = int(name[:4]) if name[:4].isdigit() else 0
        if tok and s.get("TournamentId") and y >= year.get(tok, 0):   # 같은 토큰이면 뒤(예전 규칙)·해가 큰 쪽(MLS 2027 단축 시즌)
            out[tok], year[tok] = f"https://data.fotmob.com/stats/{fid}/season/{s['TournamentId']}/rating.json", y
    return out


def parse(j: dict, league: str, season: str) -> pd.DataFrame:
    rows = []
    for tl in (j or {}).get("TopLists") or []:
        for x in tl.get("StatList") or []:
            rows.append({"fotmob_id": x.get("ParticiantId") or x.get("ParticipantId"), "player": x.get("ParticipantName"),
                         "team_fm": x.get("TeamName"), "rating": x.get("StatValue"), "minutes": x.get("MinutesPlayed"),
                         "matches": x.get("MatchesPlayed"), "nat": x.get("ParticipantCountryCode")})
    df = pd.DataFrame(rows).drop_duplicates(subset=["fotmob_id"]) if rows else pd.DataFrame()
    if df.empty:
        return df
    try:
        st = pd.read_csv(data_path("standings", league, season))
        ours = list(st["squad"].astype(str))
    except (FileNotFoundError, KeyError):
        ours = []
    m = {t: to_ours(t, league, ours) or t for t in df["team_fm"].astype(str).unique()}
    df["squad"] = df["team_fm"].map(m)
    df["league"] = league
    df["season"] = season
    return df[["fotmob_id", "player", "squad", "team_fm", "rating", "minutes", "matches", "nat", "league", "season"]]


def parse_team(j: dict, league: str, season: str, stat: str = "possession") -> pd.DataFrame:
    """팀 통계 파일(possession_percentage_team.json 등) → [squad, team_fm, <stat>, league, season]."""
    rows = []
    for tl in (j or {}).get("TopLists") or []:
        for x in tl.get("StatList") or []:
            rows.append({"team_fm": x.get("ParticipantName"), stat: x.get("StatValue")})
    df = pd.DataFrame(rows).drop_duplicates(subset=["team_fm"]) if rows else pd.DataFrame()
    if df.empty:
        return df
    try:
        ours = list(pd.read_csv(data_path("standings", league, season))["squad"].astype(str))
    except (FileNotFoundError, KeyError):
        ours = []
    df["squad"] = df["team_fm"].map({t: to_ours(t, league, ours) or t for t in df["team_fm"].astype(str).unique()})
    df["league"], df["season"] = league, season
    return df[["squad", "team_fm", stat, "league", "season"]]


def fetch_possession(lg: str, links: dict[str, str], seasons: list[str]) -> None:
    """팀 점유율(%) — 선수 수비 횟수 점유율 보정(src/position_templates.py PAdj)용. 끝난 시즌은 한 번만."""
    for season in seasons:
        out = data_path("team_possession", lg, season)
        if season != seasons[0] and out.exists():
            continue
        url = links.get(season)
        if not url:
            continue
        df = parse_team(_get(url.replace("rating.json", "possession_percentage_team.json")), lg, season)
        time.sleep(1.0)
        if not df.empty:
            df.to_csv(out, index=False, encoding="utf-8", lineterminator="\n")
            print(f"  {lg:16} {season}: 점유율 {len(df)}팀 · 평균 {pd.to_numeric(df['possession'], errors='coerce').mean():.1f}% -> {out.name}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--league")
    a = ap.parse_args()
    seasons = [f"{y}_{y + 1}" for y in range(SEASON_START, SEASON_START - BACK - 1, -1)]
    bad = 0
    for lg in ([a.league] if a.league else LEAGUES):
        fid = FOTMOB_ID.get(lg)
        if not fid:
            continue
        links = season_links(fid, lg)
        for season in seasons:
            out = data_path("fotmob_ratings", lg, season)
            if season != seasons[0] and out.exists():
                continue                                  # 끝난 시즌은 한 번만
            url = links.get(season)
            if not url:
                print(f"  {lg:16} {season}: 링크 없음")
                continue
            df = parse(_get(url), lg, season)
            time.sleep(1.0)
            if df.empty:
                print(f"  {lg:16} {season}: 0명")
                bad += season == seasons[0]
                continue
            df.to_csv(out, index=False, encoding="utf-8", lineterminator="\n")
            print(f"  {lg:16} {season}: {len(df)}명 · 평균 {df['rating'].mean():.2f} -> {out.name}")
        fetch_possession(lg, links, seasons[:2])          # 이번·지난 시즌 팀 점유율(선수 수비 횟수 점유율 보정용)
        time.sleep(1.0)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(exit_code(main()))   # 막히면 원천 중단(75)
