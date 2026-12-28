"""오늘(한국 날짜) — 화면의 D-3 같은 말과 미리 만든 화면(src/page_shelf.py)이 같은 시계를 쓰게 한 곳에."""
from __future__ import annotations

import datetime as dt

OVERRIDE: dt.date | None = None      # 배포본을 만들 때만 — '내일' 화면을 미리 만드는 프로세스가 자기 안에서만 바꾼다. 서버에선 늘 None


def clock(now: dt.datetime | None = None) -> dt.date:
    """실제 시계."""
    return ((now or dt.datetime.now(dt.timezone.utc)) + dt.timedelta(hours=9)).date()


def today() -> dt.date:
    return OVERRIDE or clock()
