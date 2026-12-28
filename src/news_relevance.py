"""
팀 뉴스 관련성 — 팀 피드(ESPN·RSS)에 섞여 들어온 남의 기사를 거른다.

브뤼헤 뉴스 18건 중 10건이 미국 대학 경기·CAF 챔스·Oxford 기사, 7건이 2023~24년 기사였다(2026-10-20 점검).
기사 제목·요약(원문)에 팀 이름(또는 구별되는 낱말)이 나오거나, 선수 태그(src/news_tags.py)에 이 팀 선수가 있으면 관련.
기간은 발행일(없으면 처음 본 날) 기준 최근 MAX_DAYS 일.
"""
from __future__ import annotations

import datetime as dt
import re
from functools import lru_cache

from unidecode import unidecode

import news_archive

MAX_DAYS = 60
# 여러 클럽 이름에 흔한 낱말 — 이것만으로는 그 팀 기사라고 볼 수 없다
GENERIC = {"city", "united", "town", "club", "real", "sporting", "athletic", "atletico", "olympique", "inter", "racing",
           "deportivo", "union", "royal", "county", "rovers", "wanderers", "albion", "paris", "football", "calcio",
           "fc", "cf", "sc", "ac", "afc", "as", "sv", "vfb", "vfl", "fk", "sk", "kv", "kaa", "rsc", "rc", "cd", "ud", "sd",
           "de", "la", "le", "les", "del", "der", "und", "the", "and", "1.", "04", "05",
           # 클럽 형태 약자(대문자 약자를 팀 이름으로 쓰기 시작해 — 'Grazer AK'의 AK·'Brøndby IF'의 IF 는 팀을 가리키지 못한다)
           "ak", "if", "bk", "ff", "ik", "bv", "ss", "us", "ad", "ca", "sl", "tsv", "tsg", "vv", "ssc", "ac", "rcd"}


# 같은 클럽의 다른 종목·여자팀·유소년 — 1군 남자 축구 기사만. 수집(news_sources.keep — 제목·매체)과 화면(relevant — 제목·요약·매체)이
# 같은 규칙. 2026-10-26: 화면 뉴스의 여자 축구 기사 312건 — 수집 거르개가 구글 뉴스·속보 제목에만 걸리고 구단 RSS 는 안 거쳤고,
# 'femenina'·'Frauenfußball'·'Liga F'·'WSL'·'kvinde'·'kadın' 과 여성형 표현('invictas'·'jugadoras')이 빠져 있었다.
# 여자팀·다른 종목 — 제목·요약·매체에서. 여성형 낱말은 뜻이 하나인 것만('invictas'·'campeãs' 는 포르투갈어 '팀(equipas)'이
# 여성명사라 남자팀 기사에도 쓰여 뺐다), 'handball' 은 영어로 축구의 핸드볼 반칙이라 뺐다(포르투갈어 andebol 만)
OTHER_SQUAD = re.compile(
    r"\b(women|womens|woman|ladies|lionesses|wsl|liga f|liga bpi|d1 arkema|copa de la reina|frauen\w*|damen\w*|dames|"
    r"femenin\w*|feminin\w*|femminil\w*|f[ée]minin\w*|vrouwen\w*|kvinde\w*|kad[ıi]n\w*|"
    r"jugadoras|campeonas|las chicas|jogadoras|giocatrici|calciatrici|joueuses|championnes|spielerinnen|trainerin|speelsters|"
    r"voleibol|volley(ball)?|basket(ball)?|futsal|hockey|h[óo]quei|andebol)\b", re.I)
# 유소년 — 제목에서만('Norway U21 international winger' 처럼 1군 선수 소개에 나오는 'U21' 은 아님, 스페인어 'primavera'(봄)는
# 아님 — 이탈리아 유소년 리그 'Primavera' 는 대문자로만)
YOUTH = re.compile(r"\b(?:[Jj]uvenil|[Jj]ugend\w*|Primavera|[Uu]\s?-?(?:1\d|2[0-3])(?!\s+(?:international|nationalspieler|"
                   r"internacional|internazionale|international\w*)))\b")


# 기사 주소의 여자 축구 경로 — 'mundodeportivo.com/futbol/femenino/…'·'…-wsl-match-report' 처럼 제목엔 낱말이 없어도
# 매체가 여자 축구 섹션에 둔 기사(10/26 화면에 30건 남아 있었다)
WOMEN_URL = re.compile(r"[/_-](?:women|womens|wsl|femenino|femenina|futbol-femenino|feminin\w*|frauen\w*|vrouwen\w*|kvinde\w*|"
                       r"kadin\w*|ladies|liga-f)(?=[/_.-]|$)", re.I)


# 베팅 상품 홍보('Bet Builder Tips', 'Bet £10 get £50 in free bets') — 팀 뉴스가 아니다. 'Sky Bet Championship'(대회 이름)·
# 'bet365 Stadium'(경기장)이 섞이지 않게 상품 표현만 본다. 업체 이름은 매체 칸에서만(2026-12-28 아스날 뉴스에 베팅 광고)
PROMO = re.compile(r"\bbet\s*builders?\b|\bfree\s+bets?\b|\bbet\s+[£€$]\s?\d|\bbest\s+bets?\b|\baccumulator\b|\bacca\b", re.I)
BOOKIE = re.compile(r"\bbet\s*club\b|\b(bet365|betfair|betfred|betway|betmgm|paddy\s*power|william\s*hill|ladbrokes|unibet|bwin|draftkings|fanduel|boylesports|betvictor)\b", re.I)


def promo(headline: str, outlet: str = "") -> bool:
    return bool(PROMO.search(headline or "") or BOOKIE.search(outlet or ""))


def other_squad(headline: str, rest: str = "", link: str = "") -> bool:
    """여자팀·다른 종목(제목·요약·매체·주소) 또는 유소년(제목) 기사인가."""
    return bool(OTHER_SQUAD.search(f"{headline} {rest}") or YOUTH.search(headline or "")
                or WOMEN_URL.search(str(link or "").split("?")[0]))


def _fold(s) -> str:
    return " ".join(re.sub(r"[^a-z0-9 ]", " ", unidecode(str(s or "")).lower()).split())


@lru_cache(maxsize=16384)
def _fold_word(w: str) -> str:
    """낱말 하나 — 한 팀 기사 700건에 같은 낱말이 수십 번씩 나온다(뉴스 탭 한 번에 5만 번 접었다, 2026-12-28)."""
    return _fold(w)


@lru_cache(maxsize=512)
def team_terms(team: str, extra: tuple = ()) -> tuple[str, ...]:
    """팀을 가리키는 말(접은 소문자) — 전체 이름, 구별되는 낱말(4자+), 추가 별칭(정식 이름·애칭)."""
    out: set[str] = set()
    for name in (team, *extra):
        f = _fold(name)
        if not f:
            continue
        out.add(f)
        for w in f.split():
            if len(w) >= 4 and w not in GENERIC:
                out.add(w)
        # 대문자 약자 — 언론은 'NEC Nijmegen'을 'NEC'로 쓴다(2026-10-27: NEC 구글 검색 55건 중 제목 판정 2건). FC·SC 같은 일반 약자 제외.
        # 3자 이하 한 낱말은 원문에 전부 대문자로 나올 때만 인정(_proper) — 덴마크 'OB' 가 독일어 'Ob'(~인지)와 섞이지 않게
        for tok in re.findall(r"(?<![A-Za-z])[A-Z]{2,4}(?![A-Za-z])", str(name or "")):
            if tok.lower() not in GENERIC:
                out.add(tok.lower())
    return tuple(sorted(out, key=len, reverse=True))


_WORD = re.compile(r"\w+", re.U)


def common_words(texts, terms, min_n: int = 5, share: float = 0.3) -> set[str]:
    """이 팀 기사 원문에서 소문자로 자주 쓰인 이름 낱말 = 흔한 말 — 팀을 가리키지 못한다.
    정식 이름의 'futbol'(Villarreal Club de Fútbol)·'clube'(Sporting Clube)·'1907'(Como 1907)이 그 낱말만으로 아무 기사나
    그 팀 기사로 만들었다(2026-10-26, 라리가 'futbol' 소문자 81~100%). 손으로 적은 목록 대신 그 팀 기사 묶음에서 잰다."""
    single = {t for t in terms if " " not in t}
    n: dict[str, int] = {}
    low: dict[str, int] = {}
    for s in texts:
        for w in _WORD.findall(str(s or "")):
            f = _fold_word(w)
            if f in single:
                n[f] = n.get(f, 0) + 1
                if not w[:1].isupper():
                    low[f] = low.get(f, 0) + 1
    return {w for w in single if n.get(w, 0) >= min_n and low.get(w, 0) / n[w] >= share}


def _proper(words: list[str], folded: list[str], term: str) -> bool:
    """원문에서 이름이 고유명사 꼴로 쓰였나 — 첫 낱말과 4자 이상 낱말은 대문자 시작('Vitória de Guimarães' 의 'de' 는 예외)."""
    tw = term.split()
    k = len(tw)
    caps = k == 1 and len(term) <= 3          # 'OB'·'AGF'·'NEC' — 약자는 원문도 전부 대문자여야
    for i in range(len(folded) - k + 1):
        if folded[i:i + k] == tw and all(w[:1].isupper() or w[:1].isdigit()
                                         for j, w in enumerate(words[i:i + k]) if j == 0 or len(w) >= 4):
            if caps and not words[i].isupper():
                continue
            return True
    return False


def mentions(text, terms) -> bool:
    """이름이 원문에서 고유명사(대문자 시작)로 쓰였을 때만 — 'four boys'·'two young boys murdered' 같은 일반 기사가
    영보이스 기사가 됐다(2026-10-26). 접은 글자로 먼저 거르고(빠름), 맞는 것만 원문 대소문자를 본다."""
    t = f" {_fold(text)} "
    words = folded = None
    for x in terms:
        if f" {x} " not in t:
            continue
        if words is None:
            words = _WORD.findall(str(text or ""))
            folded = [_fold_word(w) for w in words]
        if _proper(words, folded, x):
            return True
    return False


def recent(published, first_seen, today: dt.date | None = None, days: int = MAX_DAYS) -> bool:
    today = today or dt.date.today()
    for v in (published, first_seen):
        d = str(v or "")[:10]
        try:
            return dt.date.fromisoformat(d) >= today - dt.timedelta(days=days)
        except ValueError:
            continue
    return True                                         # 날짜를 모르면 남긴다


def relevant(row: dict, terms, tagged: bool) -> bool:
    """기사 하나(dict: headline, descr, published, first_seen)가 이 팀 기사인가."""
    if not recent(row.get("published"), row.get("first_seen")):
        return False
    if promo(str(row.get("headline") or ""), str(row.get("source") or "")):
        return False
    if news_archive.hit(str(row.get("headline") or ""), str(row.get("source") or "")):
        return False                                    # 새 날짜로 다시 올라온 지난 이적 기록 쪽
    if other_squad(str(row.get("headline") or ""), f"{row.get('descr') or ''} {row.get('source') or ''}", str(row.get("link") or "")):
        return False                                    # 여자팀·유소년·다른 종목 — 선수 태그가 있어도(동명이인·같은 성)
    return tagged or mentions(f"{row.get('headline') or ''} {row.get('descr') or ''}", terms)
