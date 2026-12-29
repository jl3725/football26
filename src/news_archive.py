"""옛 이적 기록 쪽 — 이적 소식이 아니라 매체가 선수별로 만들어 둔 지난 이적 기록이 새 날짜로 다시 올라온 것.

2026-12-28: footballtransfers.com 의 "CONFIRMED: Giovanni Simeone signs for Genoa CFC" 같은 쪽 146건이 12월에 새 기사로 들어와
이적설 '합의'의 절반, 홈 이적 속보의 '완료'(엠볼로 → 샬케, 지엘린스키 → 인터)가 되었다. 매체 이름을 막지 않고 문틀로 안다 —
한 선수가 한 시장에 두 클럽과 계약할 수는 없으니, 한 매체가 같은 문틀로 여러 선수를 저마다 두 클럽 이상에 '완료'시키면
그 문틀은 지난 기록이다. 진짜 이적은 다른 매체와 공식 기록이 따로 받쳐 준다.
"""
from __future__ import annotations

import csv
import re
import time
from pathlib import Path

from unidecode import unidecode

CLAIMS = Path(__file__).resolve().parents[1] / "data" / "news_claims.csv"
MIN_PLAYERS = 3                        # 두 클럽 이상에 '완료'된 선수가 이만큼이면 지난 기록 문틀
RUMOUR_PAGE = re.compile(r"transfer rumou?r: .+ from .+ to .+", re.I)      # 지난 기록 문틀이 있는 매체(learn)에만 쓴다
_cache: dict = {}


def _fold(s) -> str:
    return " ".join(re.sub(r"[^a-z0-9 ]", " ", unidecode(str(s or "")).lower()).split())


def _outlet(s) -> str:
    return re.sub(r"^www\.", "", str(s or "").strip().lower())


def _shape(headline: str, player: str) -> tuple[str, str] | None:
    """(선수 이름 앞의 말, 뒤의 두 낱말) — 'CONFIRMED: Moses Simon signs for Levante UD' → ('confirmed', 'signs for')."""
    h, p = _fold(headline), _fold(player)
    if not p or p not in h:
        return None
    lead, _, tail = h.partition(p)
    verb = tail.split()[:2]
    return (lead.strip(), " ".join(verb)) if lead.strip() and len(verb) == 2 else None


def learn(claims) -> set[tuple[str, str, str]]:
    """주장(news_claims 행) → 지난 기록 문틀 {(매체, 앞말, 뒷말)}."""
    seen: dict[tuple, dict[str, set]] = {}
    for r in claims:
        if r.get("stage") == "done" and (s := _shape(r.get("headline"), r.get("player"))):
            seen.setdefault((_outlet(r.get("source")), *s), {}).setdefault(_fold(r["player"]), set()).add(str(r.get("dest")))
    return {k for k, v in seen.items() if sum(len(d) > 1 for d in v.values()) >= MIN_PLAYERS}


def hit(headline: str, outlet: str, forms: set[tuple[str, str, str]] | None = None) -> bool:
    """이 제목이 지난 이적 기록 쪽인가. forms 를 안 주면 모아 둔 주장(news_claims.csv)에서 배운 문틀로."""
    o, h = _outlet(outlet), None
    for src, lead, verb in saved() if forms is None else forms:
        if src == o:
            if RUMOUR_PAGE.match(str(headline or "").strip()):      # 같은 매체의 지난 '이적설' 기록 쪽(스켈로토 인터 → 스토크, 2016년)
                return True
            h = h or _fold(headline)
            if h.startswith(lead + " ") and f" {verb} " in h:
                return True
    return False


def saved() -> set[tuple[str, str, str]]:
    now = time.time()
    if _cache.get("until", 0) > now:
        return _cache["v"]
    try:
        m = CLAIMS.stat().st_mtime
        if _cache.get("m") != m:
            with CLAIMS.open(encoding="utf-8", newline="") as f:
                _cache.update(m=m, v=learn(csv.DictReader(f)))
    except OSError:
        _cache.setdefault("v", set())
    _cache["until"] = now + 60
    return _cache["v"]
