"""시즌 표시와 이적시장 날짜 계산을 한곳에서 관리한다."""
from __future__ import annotations

import datetime as dt
import os
from collections import Counter
from functools import lru_cache

import kst
import transfer_windows
from leagues import LEAGUES, SEASON_START


GRACE = 1          # 마감일 다음 날(한국 날짜)까지 열린 것으로 — 유럽의 2/1 밤 마감은 한국 시각 2/2 새벽이다
DEADLINE = 2       # 마감 이틀 전부터 DEADLINE DAY 화면(closing)


def _today() -> dt.date:
    """오늘(한국 날짜 — 미리 만든 화면과 같은 시계, src/page_shelf.py). 화면 점검용으로 FB_WINDOW_TODAY=YYYY-MM-DD 를 주면 그 날로
    (이적시장 열림·마감 화면을 미리 보기). 운영엔 두지 않는다."""
    v = os.environ.get("FB_WINDOW_TODAY", "")
    try:
        return dt.date.fromisoformat(v) if v else kst.today()
    except ValueError:
        return kst.today()


def _calendar(today: dt.date) -> tuple[int, str]:
    """달력만으로 본 (시즌 시작 연도, 상태) — 시즌 전환(season_phase)과, FIFA 날짜가 아직 없는 창의 기본값에만 쓴다."""
    y, md = today.year, (today.month, today.day)
    if (6, 14) <= md <= (9, 1):
        return y, "summer"
    if md <= (2, 3):
        return y - 1, "winter"
    return (y if today.month >= 7 else y - 1), "closed"


def _default(window: str, season: int) -> dict:
    o, c = ((dt.date(season, 6, 14), dt.date(season, 9, 1)) if window == "summer"
            else (dt.date(season + 1, 1, 1), dt.date(season + 1, 2, 3)))
    return {"window": window, "season": season, "opens": o, "closes": c, "source": "default"}


@lru_cache(maxsize=4)
def _spans_all(file: str, stamp: float) -> dict[str, list[dict]]:
    """{리그: [창]} + '' = 전 리그가 가장 많이 쓰는 날짜(여는 날 동률이면 이른 쪽, 마감은 늦은 쪽). 원천 data/transfer_windows.csv(FIFA)."""
    from pathlib import Path  # noqa: PLC0415
    out: dict[str, list[dict]] = {}
    for r in transfer_windows.read(Path(file)):
        try:
            out.setdefault(r["league"], []).append({"window": r["window"], "season": int(r["season_start"]), "source": r.get("source") or "",
                                                    "opens": dt.date.fromisoformat(r["opens"]), "closes": dt.date.fromisoformat(r["closes"])})
        except (KeyError, ValueError):
            continue
    by: dict[tuple, list[dict]] = {}
    for spans in out.values():
        for x in spans:
            by.setdefault((x["window"], x["season"]), []).append(x)

    def most(days: list[dt.date], late: bool) -> dt.date:
        n = Counter(days)
        top = max(n.values())
        same = [d for d, c in n.items() if c == top]
        return max(same) if late else min(same)
    out[""] = [{"window": w, "season": s, "opens": most([x["opens"] for x in xs], False), "closes": most([x["closes"] for x in xs], True),
                "source": "FIFA"} for (w, s), xs in by.items() if len(xs) >= 3]
    return out


def _spans(league: str, today: dt.date) -> list[dict]:
    f = transfer_windows.FILE
    try:
        stamp = f.stat().st_mtime
    except OSError:
        stamp = 0.0
    all_ = _spans_all(str(f), stamp)
    have = {(x["window"], x["season"]): x for x in all_.get(league, [])}
    common = {(x["window"], x["season"]): x for x in all_.get("", [])}
    for season in range(today.year - 2, today.year + 2):              # FIFA 에 아직 없는 창 — 전 리그 공통 날짜, 그것도 없으면 기본값
        for w in ("summer", "winter"):
            have.setdefault((w, season), common.get((w, season)) or _default(w, season))
    return sorted(have.values(), key=lambda x: x["opens"])


def league_window(league: str | None, today: dt.date | None = None) -> dict:
    """그 리그의 이적시장 상태(날짜 = FIFA 등록 기간). league=None 이면 전 리그 공통(가장 많은 리그가 쓰는 날짜) = current_window.

    열림: window·season_id·opens·closes = 이번 창. 닫힘: window·season_id = 가장 최근에 닫힌 창, opens = 다음 창 여는 날.
    closing = 마감 이틀 전 ~ 마감 다음 날(DEADLINE DAY). days = 마감까지(열림) 또는 개장까지(닫힘) 남은 날.
    """
    today = today or _today()
    spans = _spans(league or "", today)
    cal_season, cal_state = _calendar(today)
    grace = dt.timedelta(days=GRACE)
    now = next((x for x in spans if x["opens"] <= today <= x["closes"] + grace), None)
    if now:
        season, state, window = now["season"], now["window"], now["window"]
        opens, closes = now["opens"], now["closes"]
    else:
        last = max((x for x in spans if x["closes"] < today), key=lambda x: x["closes"], default=None)
        opens, closes, state = min(x["opens"] for x in spans if x["opens"] > today), None, "closed"
        # 6/14~ 새 시즌 여름인데 이 리그 창은 아직(독일·스페인 7/1) — 다음 시즌으로 넘어간 것은 그대로
        season, window = (cal_season, "summer") if cal_state == "summer" or last is None else (last["season"], last["window"])
    is_open = state != "closed"
    return {
        "season_id": season,
        "window": window,
        "label": season_label(season),
        "state": state,
        "is_open": is_open,
        "kr": {"summer": "여름", "winter": "겨울"}.get(state),
        "phase": season_phase(cal_season, cal_state),
        "data_season_id": SEASON_START,
        "opens": opens.isoformat(),
        "closes": closes.isoformat() if closes else None,
        "next_kr": None if is_open else ("겨울" if opens.month in (12, 1, 2, 3) else "여름"),
        "days": (closes - today).days if closes else (opens - today).days,
        "closing": bool(closes) and (closes - today).days <= DEADLINE,
        "last_closed": None if is_open or last is None else last["closes"].isoformat(),
        "tz": transfer_windows.TZ.get(LEAGUES[league].country, "Europe/London") if league in LEAGUES else "Europe/London",
    }


def current_window(today: dt.date | None = None) -> dict:
    """전 리그 공통 이적시장 상태 — 리그 하나를 볼 때는 league_window(league)."""
    return league_window(None, today)


def all_windows(today: dt.date | None = None) -> dict[str, dict]:
    """{리그: league_window} — 화면이 리그마다 다른 날짜를 보일 때."""
    return {lg: league_window(lg, today) for lg in LEAGUES}


def season_phase(calendar_season: int, state: str, data_season: int | None = None) -> str:
    """데이터 시즌(FB_SEASON_START)과 달력상 시즌의 관계.

    - ``in_season`` : 달력 시즌 == 데이터 시즌 → 이번 시즌 순위·라인업 중심, '다음 시즌' 뷰 숨김
    - ``offseason`` : 달력 시즌이 한 시즌 앞서고 여름 창이 열림(6/14~9/1) → 다음 시즌 로스터·예상 XI
    - ``stale``     : 달력 시즌이 앞섰는데 이적시장도 닫힘 → 새 시즌이 시작됐는데 데이터 전환이 안 됨
    """
    data_season = SEASON_START if data_season is None else data_season
    gap = calendar_season - data_season
    if gap <= 0:
        return "in_season"
    if gap == 1 and state == "summer":
        return "offseason"
    return "stale"


def season_label(start_year: int = SEASON_START) -> str:
    """2025 -> ``25/26`` 표시 문자열."""
    return f"{start_year % 100:02d}/{(start_year + 1) % 100:02d}"
