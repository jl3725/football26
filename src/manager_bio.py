"""
감독 소개 검증 — 소속은 우리 데이터로, 위키 글은 그 소속과 맞을 때만. 매일 감독 수집 단계들이 모두 끝난 뒤 돈다.

2026-12-23 사용자 '포체티노가 맨유 감독인데 미국 대표팀 감독이라고 나온다'. 전 리그 258자리를 재 보니 원인이 넷이었다.
  1) EPL 소개는 한 번 받으면 다시 안 받아 위키가 고쳐져도(12/7) 11월 글이 남음
  2) 한국어 위키 자체가 옛 팀(본머스 로제 → '라이프치히 감독')
  3) 이름을 문서 제목으로 써서 동명이인 안내문이 소개로 들어감(토마스 프랭크·미첼 등 17명) — 경력 표도 비었다
  4) 공석 'Vacant' 라는 낱말 풀이가 소개로 들어감
또 FotMob 이 막힌 11/29 뒤로 라이트 리그 감독 교체를 아무도 몰랐다.

하는 일(전부 규칙, 팀·사람별 예외 없음):
  문서   = 구단 위키 인포박스의 감독 링크 → 지금 제목 → '이름 (football manager)' 꼴. 축구인 인포박스가 있고 그 구단이 나오는 문서만
  교체   = 구단 문서의 감독이 다르고, 그 사람 문서도 '지금 이 구단'이라 하고, 우리 감독 문서는 아니라고 할 때만 바꾼다(문서 둘이 같은 말)
  떠남   = 우리 감독 본인 문서가 다른 팀을 지금 맡고 있거나 '가장 최근 이 구단'이라고 하는데 후임을 못 찾음 → departed(화면 '후임 확인 중')
  소개   = 한국어 위키(이 구단이 나올 때) → 영어 위키 번역(이 구단이 나올 때) → 소속 얘기가 없는 한국어·영어 글 → 빈칸.
           다른 팀을 '현재' 맡고 있다는 문장은 어느 경우에도 내보내지 않는다
  경력   = 인포박스에서 이 구단 직전에 맡은 팀(prev_job) — 화면 첫 줄 '맨체스터 유나이티드 감독 · 2026.11.18 부임 · 직전 …'
받은 글·번역은 data/manager_bio.json 에 남는다. 위키가 막힌 날엔 지난 결과를 다시 입힌다(수집기가 매일 프로필을 새로 쓰므로).

    python src/manager_bio.py [--league EPL] [--write]
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import json
import re
import sys
import time
import unicodedata
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from leagues import LEAGUES, data_path  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
STORE = ROOT / "data" / "manager_bio.json"
UA = {"User-Agent": "wiki-summary-check/1.0"}
API = "https://{}.wikipedia.org/w/api.php"
VACANT = {"", "vacant", "tba", "tbd", "tbc", "n/a", "-"}
BIO_KEYS = ("bio_ko", "bio_source")

# ── 글자 맞추기 ────────────────────────────────────────────────────────────────
_ORG = {"fc", "cf", "afc", "sc", "sv", "ac", "as", "bk", "if", "fk", "sk", "cd", "ud", "kv", "cp", "rc", "ssc", "us", "jk",
        "sd", "rcd", "ca", "acf", "vfb", "vfl", "tsg", "tsv", "rsc", "krc", "kaa", "club", "football", "calcio", "f", "c", "s", "k", "j", "a"}


def fold(s) -> str:
    """'D.C. United' → 'd c united' · 'Atlético' → 'atletico' — 소문자·악센트·구두점 제거."""
    from unidecode import unidecode  # noqa: PLC0415
    return " ".join(re.sub(r"[^a-z0-9]+", " ", unidecode(str(s or "")).lower()).split())


def _core(s) -> str:
    """앞뒤 단체 약자를 뗀 이름 — 'Manchester United F.C.' → 'manchester united'. 다 떼이면 원래 이름."""
    w = fold(s).split()
    while len(w) > 1 and w[-1] in _ORG:
        w.pop()
    while len(w) > 1 and w[0] in _ORG:
        w.pop(0)
    return " ".join(w)


def _has(phrase: str, folded: str) -> bool:
    return bool(phrase) and f" {phrase} " in f" {folded} "


class Clubs:
    """구단 이름 대조 — 이름 전체(약자 뗀 것) 또는 그 구단에만 있는 낱말. 'madrid'·'manchester' 처럼 둘 이상이 쓰는 낱말은 안 쓴다
    (맨시티 감독 글에 'Manchester United' 만 있어도 맞다고 하면 안 된다)."""

    def __init__(self, names: dict[str, list[str]], ko: dict[str, str]):
        self.names = {k: list(dict.fromkeys(_core(x) for x in v if x)) for k, v in names.items()}
        self.ko = ko
        df = Counter(w for v in self.names.values() for w in {w for n in v for w in n.split()})
        self.only = {k: {w for n in v for w in n.split() if len(w) > 3 and df[w] == 1 and not w.isdigit()
                         and w not in ("united", "city", "town", "real", "royal", "sporting", "athletic", "union", "racing")}
                     for k, v in self.names.items()}

    def en(self, club: str, text) -> bool:
        t = fold(text)
        return any(_has(n, t) for n in self.names.get(club, []) if len(n) > 1) or any(_has(w, t) for w in self.only.get(club, ()))

    def ko_in(self, club: str, text: str) -> bool:
        k = ko_core(self.ko.get(club, ""))
        t = re.sub(r"\s", "", text or "")
        return bool(k) and re.sub(r"\s", "", k) in t


def _ko_plain(name: str) -> str:
    """괄호 설명을 떼고 대표팀 이름을 줄인다 — '미국 축구 국가대표팀' → '미국 대표팀'."""
    s = re.sub(r"\s*\([^)]*\)", "", str(name or "")).strip()
    s = re.sub(r"\s*(남자\s*)?축구\s*국가대표팀$", " 대표팀", s)
    return re.sub(r"\s*(?:남자\s*)?(?:(U-?\d{2}|올림픽)\s*)?축구\s*대표팀$", lambda m: f" {m.group(1)} 대표팀" if m.group(1) else " 대표팀", s).strip()


def ko_core(name: str) -> str:
    """본문에서 찾을 때 쓰는 알맹이 — '맨체스터 유나이티드 FC' → '맨체스터 유나이티드', 'AS 로마' → '로마'."""
    s = _ko_plain(name)
    s = re.sub(r"(\s+(?:\d{4}|칼초|[A-Z][A-Za-z]{0,3}\.?))+$", "", s) or s
    s = re.sub(r"^(?:\d+\.\s*)?(?:[A-Z][A-Za-z]{0,3}\s+|\d{4}\s+)+(?=[가-힣]{2})", "", s)
    return s.strip()


# 화면 이름에서 떼는 흔한 단체 약자 — PSV·AZ·RB·CSKA·AC 처럼 그 자체로 부르는 이름은 남긴다
_KO_ORG = r"(?:FC|CF|SC|SV|FK|SK|KV|RC|CD|UD|SD|CA|RCD|SS|SSC|US|ACF|KRC|KAA|VfB|VfL|TSV|SpVgg|BK|IF|OSC|SCO|BC|FR|PFC)"


def ko_show(name: str, others: set[str] | frozenset = frozenset()) -> str:
    """화면에 쓸 이름 — 약자를 떼되, 떼고 나면 다른 구단과 헷갈리면('파리 FC' ↔ '파리 생제르맹') 그대로 둔다."""
    s = _ko_plain(name)
    t = re.sub(rf"(\s+(?:\d{{4}}|칼초|{_KO_ORG}))+$", "", s) or s
    t = re.sub(rf"^(?:\d+\.\s*)?(?:{_KO_ORG}\s+)+(?=[가-힣]{{2}}|[A-Z]{{2,}}\s)", "", t)
    return s if t != s and any(o != s and (o == t or o.startswith(t + " ")) for o in map(_ko_plain, others)) else t


# ── 문서 읽기 ─────────────────────────────────────────────────────────────────
_PERSON_BOX = re.compile(r"\{\{\s*Infobox (?:football|soccer) biography", re.I)
_LEFT = re.compile(r"most recently|(?:he|who)? ?last (?:managed|coached|served|worked)|former (?:head coach|manager) of", re.I)
_PRESENT = re.compile(r"\bcurrent(?:ly)?\b|\bis (?:the )?(?:\w+[- ]){0,3}(?:head coach|manager|coach) (?:of|at|for)\b|"
                      r"\bwho (?:is|has been|serves|manages|coaches)\b[^.]{0,80}\b(?:manager|coach|charge|club)\b", re.I)
_NOT_BOSS = re.compile(r"\b(?:assistant|first[- ]team|technical|youth|academy|goalkeeping|under-\d+|u-?\d+)\b[^.]{0,30}\bcoach\b", re.I)
_KO_PRESENT = re.compile(r"현재|맡고 있|재직 중|이끌고 있|지휘봉을 잡고|(?:FC|팀|시티|유나이티드|[가-힣A-Z]{2,})의 (?:\S+ )?(?:감독|사령탑)(?:이다|으로 있|입니다)")


def sentences(text: str, ko: bool = False) -> list[str]:
    t = re.sub(r"\s+", " ", str(text or "")).strip()
    return [s.strip() for s in re.split(r"(?<=[다요]\.)\s*(?=\S)" if ko else r"(?:(?<=[a-z0-9)\]\"”]\.)|(?<=[A-Z]{2}\.))(?<!\bSt\.)(?<!\bJr\.)(?<!\bSr\.)(?<!\bNo\.)\s+(?=[A-Z])", t) if s.strip()]


def stints(box: str) -> list[dict]:
    """인포박스 감독 경력 [{club, title, start, end, role}] — title 은 링크 문서 제목(한글 이름을 찾는 열쇠)."""
    from fetch_manager_careers import KEYS, years  # noqa: PLC0415
    from fetch_wiki_squads import _fields, _link_text  # noqa: PLC0415
    f = _fields(box)
    out = []
    for n in range(1, 40):
        raw = next((f[k + str(n)] for k in KEYS["managerclubs"] if k + str(n) in f), None)
        if raw is None:
            continue
        raw = re.sub(r"<ref[^>]*/>|<ref.*?</ref>", "", raw, flags=re.S)
        club = re.sub(r"\s*\(.*?\)\s*", " ", _link_text(raw)).strip(" ,→")
        if not club:
            continue
        low, link = raw.lower(), re.search(r"\[\[([^\]|#]+)", raw)
        s, e = years(next((f[k + str(n)] for k in KEYS["manageryears"] if k + str(n) in f), ""))
        out.append({"club": club, "title": link.group(1).strip() if link else "", "start": s, "end": e,
                    "role": next((r for r in ("assistant", "caretaker", "interim", "youth", "reserves") if r in low), "")})
    return out


_STAFF = ("assistant", "youth", "reserves")


def verdict(club: str, doc: dict, clubs: Clubs) -> str:
    """이 사람 문서가 우리 구단에 대해 뭐라고 하나 — 'now'(지금 감독) · 'left'(떠났다고 함·다른 팀을 맡음) ·
    'ended'(경력 칸에서만 끝남 — 문서가 늦었을 수도 있다) · 'unknown'(말이 없음)."""
    st = [s for s in doc.get("stints") or [] if s["role"] not in _STAFF]      # 코치로 있는 팀은 감독직이 아니다
    mine = [s for s in st if clubs.en(club, f"{s['club']} | {s['title']}")]
    intro = " ".join(sentences(doc.get("en", ""))[:4])
    past = [s for s in sentences(doc.get("en", ""))[:4] if _LEFT.search(s) and clubs.en(club, s)]
    if any(s["end"] is None and s["start"] for s in mine):
        return "now" if not past else "unknown"
    if past:
        return "left"
    elsewhere = [s for s in st if s["end"] is None and s["start"] and s not in mine]
    said = [s for s in sentences(doc.get("en", ""))[:4] if _PRESENT.search(s)]
    if any(clubs.en(club, s) and not _NOT_BOSS.search(s) for s in said):       # '1군 코치'로 남은 전임 대행은 감독이 아니다(링컨)
        return "now"
    if mine and (elsewhere or _LEFT.search(intro)):
        return "left"
    return "ended" if mine else "unknown"


def prev_job(club: str, doc: dict, clubs: Clubs) -> dict | None:
    """이 구단 바로 전에 '감독'으로 맡은 팀. 지금 구단이 경력에 없으면(문서가 늦음) 모른다 — 직전을 지어내지 않는다."""
    st = [s for s in doc.get("stints") or [] if s["role"] not in _STAFF]
    i = next((i for i in range(len(st) - 1, -1, -1) if clubs.en(club, f"{st[i]['club']} | {st[i]['title']}")), None)
    if i is None:
        return None
    same = lambda a, b: fold(a["club"]) == fold(b["club"])                 # noqa: E731
    j = i - 1
    while j >= 0 and clubs.en(club, f"{st[j]['club']} | {st[j]['title']}"):
        j -= 1                                                             # 같은 구단 대행 → 정식은 한 재임으로
    if j < 0 or not st[j]["start"]:
        return None
    k = j
    while k > 0 and same(st[k - 1], st[j]):
        k -= 1
    return {"club": st[j]["club"], "title": st[j]["title"], "start": st[k]["start"], "end": st[j]["end"]}


# ── 소개 고르기 ────────────────────────────────────────────────────────────────
def para(text: str, limit: int = 420) -> str:
    """첫 문단(너무 짧으면 다음 문단까지), limit 자를 넘지 않는 문장 단위."""
    ps = [p.strip() for p in str(text or "").split("\n") if p.strip()]
    if not ps:
        return ""
    t = ps[0] if len(ps[0]) >= 60 or len(ps) == 1 else f"{ps[0]} {ps[1]}"
    ko = bool(re.search(r"[가-힣]", t))
    out = ""
    for s in sentences(t, ko):
        if out and len(out) + len(s) > limit:
            break
        out = f"{out} {s}".strip()
    return out


def clean_ko(club: str, text: str, clubs: Clubs) -> tuple[str, bool]:
    """한국어 글에서 다른 팀을 '지금' 맡고 있다는 문장을 뺀다 → (남은 글, 우리 구단이 나오나)."""
    keep = [s for s in sentences(text, ko=True) if clubs.ko_in(club, s) or not _KO_PRESENT.search(s)]
    t = " ".join(keep)
    return t, any(clubs.ko_in(club, s) for s in keep)


def clean_en(club: str, text: str, clubs: Clubs) -> tuple[str, bool]:
    keep = [s for s in sentences(text) if clubs.en(club, s) and not _LEFT.search(s) or not (_PRESENT.search(s) or _LEFT.search(s))]
    t = " ".join(keep)
    return t, any(clubs.en(club, s) and _PRESENT.search(s) for s in keep)


def choose(club: str, doc: dict, clubs: Clubs) -> tuple[str, str]:
    """(글, 출처 'ko'·'en'·'') — 우리 구단이 나오는 한국어 → 영어 → 소속 얘기가 없는 한국어 → 영어."""
    k, k_in = clean_ko(club, para(doc.get("ko", "")), clubs)
    e, e_in = clean_en(club, para(doc.get("en", "")), clubs)
    if k and k_in:
        return k, "ko"
    if e and e_in:
        return e, "en"
    if len(k) >= 25:
        return k, "ko"
    return (e, "en") if len(e) >= 40 else ("", "")


# ── 화면 첫 줄(API 가 부른다 — 네트워크 없음) ─────────────────────────────────────
_MON = {m: i + 1 for i, m in enumerate(("jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"))}


def when(v) -> str:
    """'18 November 2026' → '2026.11.18' · 'Jun 2026' → '2026.6' · '2026' → '2026'. 못 읽으면 ''."""
    t = str(v or "")
    y = re.search(r"\b(19|20)\d{2}\b", t)
    if not y:
        return ""
    m = next((n for k, n in _MON.items() if re.search(rf"\b{k}", t, re.I)), None)
    d = re.search(r"\b(\d{1,2})\b(?!\d)", t.replace(y.group(0), " "))
    return f"{y.group(0)}.{m}.{int(d.group(1))}" if m and d else (f"{y.group(0)}.{m}" if m else y.group(0))


def started(p: dict) -> tuple[str, str]:
    """(부임일 '2026-11-18' 또는 '', 화면 글 '2026.11.18'·'2026.11') — 우리가 알아챈 날은 쓰지 않는다."""
    iso = str(p.get("appointed_date") or "")[:10]
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", iso):
        w = when(p.get("appointed")).split(".")
        iso = f"{w[0]}-{int(w[1]):02d}-{int(w[2]):02d}" if len(w) == 3 else ""
    return iso, when(p.get("appointed")) or iso.replace("-", ".")


def span(s, e) -> str:
    """2024, 2026 → '2024~26' · 2018, 2018 → '2018' · 1999, 2001 → '1999~2001'."""
    if not s or s == e or not e:
        return str(s or "")
    return f"{s}~{str(e)[-2:]}" if str(s)[:2] == str(e)[:2] else f"{s}~{e}"


def headline(p: dict, team: str) -> str:
    """'맨체스터 유나이티드 감독 · 2026.11.18 부임 · 직전 미국 대표팀(2024~26)' — 우리 데이터만으로."""
    if not p.get("name") or p.get("departed"):
        return ""
    acting = bool(re.search(r"\((?:interim|caretaker|a\.?i\.?)\.?\)", str(p.get("name")), re.I)) or p.get("job_role") in ("interim", "caretaker")
    out = [f"{p.get('club_ko') or team} {'감독 대행' if acting else '감독'}"]
    j = p.get("prev_job") or {}
    w = when(p.get("appointed"))
    if w and not (j.get("end") and int(w[:4]) < int(j["end"])):     # 직전 팀을 떠난 해보다 이른 부임일은 다른 재임의 것 — 안 쓴다
        out.append(f"{w} 부임")
    if j.get("club"):
        yrs = span(j.get("start"), j.get("end"))
        out.append(f"직전 {j.get('club_ko') or j['club']}" + (f"({yrs})" if yrs else ""))
    return " · ".join(out)


def is_vacant(p) -> bool:
    """공석인가 — 이름으로만 본다. 예전 공석 표시('vacant')가 새 감독이 온 뒤에도 남아 왓퍼드·스완지·링컨·가지안테프 감독이
    화면에서 사라져 있었다(2026-12-23)."""
    return not isinstance(p, dict) or str(p.get("name") or "").strip().lower() in VACANT


# ── 위키 요청 ─────────────────────────────────────────────────────────────────
def same_words(fa: str, fb: str) -> bool:
    """접은 이름 둘이 같은 사람인지(규칙은 manager_fill.same_person 설명)."""
    if not fa or not fb:
        return False
    if fa == fb:
        return True
    wa, wb = fa.split(), fb.split()
    short, long_ = (wa, wb) if len(wa) <= len(wb) else (wb, wa)
    if len(short) >= 2 and short[0] == long_[0] and set(short) <= set(long_):
        return True
    return wa[-1] == wb[-1] and wa[0][0] == wb[0][0]


# NFKD 로 풀리지 않는 글자 — API(운영 서버)에는 unidecode 가 없다(requirements.txt)
_LETTERS = str.maketrans({"ø": "o", "ł": "l", "đ": "d", "ð": "d", "ı": "i", "ß": "ss", "æ": "ae", "œ": "oe", "þ": "th"})


def _plain(s) -> str:
    t = unicodedata.normalize("NFKD", re.sub(r"\([^)]*\)", "", str(s or "")).lower().translate(_LETTERS)).replace("ij", "y")   # 네덜란드식 Kuijt = Kuyt
    return " ".join(re.sub(r"[^a-z0-9]+", " ", "".join(c for c in t if not unicodedata.combining(c)).replace("'", "")).split())


def change_rows(rows: list[dict], current: dict[str, str]) -> list[dict]:
    """교체 기록 → 화면에 낼 줄(팀당 하나). 지금 감독과 맞는 마지막 줄만 — 옛 줄('→ 공석')이 새 감독 옆에 남지 않게.

    공석을 거친 교체(판페르시 → 공석 → 휠스호프)는 전임을 이어 '판페르시 → 휠스호프' 로. current = {팀: 감독 이름, 공석이면 ''}.
    """
    def same(a: str, b: str) -> bool:
        return same_words(_plain(a), _plain(b))

    last, out = {}, {}
    for r in sorted(rows, key=lambda r: (str(r.get("change_type") or "") != "season", str(r.get("detected_at") or ""))):
        if str(r.get("accepted", "true")).lower() not in ("true", "1", "1.0"):
            continue                                            # 감지만 된 줄('Fulham → TBD')
        t, a, b = (str(r.get(k) or "").strip() for k in ("team", "previous_manager", "detected_manager"))
        a, b = ("" if x.lower() in VACANT else x for x in (a, b))
        if a and b and same(a, b):                              # 표기만 바뀐 줄(Kuijt → Kuyt) — 앞의 진짜 교체를 지우지 않는다
            continue
        a = a or last.get(t, "")
        last[t] = b or a
        now = current.get(t)
        if now is None or (not same(b, now) if b and now else b != now):
            out.pop(t, None)
            continue
        out[t] = {**r, "team": t, "previous_manager": a or "Vacant", "detected_manager": now or "Vacant"}
    return list(out.values())


def last_manager(path: Path, team: str) -> str:
    """공석인 팀의 마지막 감독 — 프로필에 전임 이름이 없을 때 교체 기록(manager_changes)에서. 없으면 ''."""
    if not path.exists():
        return ""
    with path.open(encoding="utf-8", newline="") as f:
        r = change_rows([x for x in csv.DictReader(f) if x.get("team") == team], {team: ""})
    last = r[0]["previous_manager"] if r else ""
    return "" if last.lower() in VACANT or "|" in last or "=" in last else last     # '|league =' = 예전 파싱 오류


class Blocked(RuntimeError):
    pass


def _api(lang: str, **p) -> dict:
    import requests  # noqa: PLC0415
    for a in range(5):
        try:
            r = requests.get(API.format(lang), params={"action": "query", "format": "json", "formatversion": 2, "redirects": 1, **p},
                             headers=UA, timeout=40)
        except requests.RequestException:
            time.sleep(3 * (a + 1))
            continue
        if r.status_code in (429, 503):
            ra = r.headers.get("Retry-After") or ""
            time.sleep(min(int(ra) if ra.isdigit() else 5 * (a + 1), 60) + 1)
            continue
        if r.status_code in (401, 403):
            raise Blocked(f"{lang}.wikipedia {r.status_code}")
        r.raise_for_status()
        return r.json()
    raise Blocked(f"{lang}.wikipedia 응답 없음")


def pages(lang: str, titles, size: int, **p) -> dict[str, dict]:
    """{요청 제목: 페이지} — 넘겨주기·표기 정규화·이어받기(continue)까지 따라간다."""
    ts = sorted({t for t in titles if t})
    out: dict[str, dict] = {}
    for i in range(0, len(ts), size):
        part, cont = ts[i:i + size], {}
        back = {t: t for t in part}
        for _ in range(12):
            d = _api(lang, titles="|".join(part), **p, **cont)
            q = d.get("query", {})
            for m in q.get("normalized", []) + q.get("redirects", []):
                for k, v in list(back.items()):
                    if v == m["from"]:
                        back[k] = m["to"]
            got = {x["title"]: x for x in q.get("pages", [])}
            for k, v in back.items():
                for kk, vv in (got.get(v) or {}).items():
                    out.setdefault(k, {}).setdefault(kk, vv)
            if "continue" not in d:
                break
            cont = d["continue"]
        time.sleep(0.5)
    return out


def _wikitext(pg: dict) -> str:
    return ((pg.get("revisions") or [{}])[0].get("slots", {}).get("main", {}) or {}).get("content", "")


def read_people(titles) -> dict[str, dict]:
    """{제목: {title, en, ko, stints, photo}} — 축구인 인포박스가 있는 문서만."""
    from fetch_manager_careers import infobox  # noqa: PLC0415
    from fetch_wiki_squads import _fields  # noqa: PLC0415

    def full(box: str) -> str:
        f = _fields(box)
        return re.sub(r"<ref.*", "", next((f[k] for k in ("fullname", "full_name", "birth_name") if f.get(k)), ""), flags=re.S)

    en = pages("en", titles, 20, prop="revisions|extracts|langlinks|pageimages", rvprop="content", rvslots="main", rvsection=0,
               exintro=1, explaintext=1, exlimit=20, lllang="ko", lllimit=500, piprop="thumbnail", pithumbsize=250, pilimit=50)
    ok = {t: p for t, p in en.items() if _PERSON_BOX.search(_wikitext(p))}
    kt = {t: p["langlinks"][0]["title"] for t, p in ok.items() if p.get("langlinks")}
    ko = pages("ko", kt.values(), 20, prop="extracts", exintro=1, explaintext=1, exlimit=20)
    return {t: {"title": p["title"], "en": p.get("extract", ""), "ko": (ko.get(kt.get(t, "")) or {}).get("extract", ""),
                "stints": stints(infobox(_wikitext(p))), "full": full(infobox(_wikitext(p))), "photo": (p.get("thumbnail") or {}).get("source", "")} for t, p in ok.items()}


def ko_titles(titles) -> dict[str, str]:
    """{영어 문서 제목: 한국어 문서 제목 또는 ''}."""
    got = pages("en", titles, 50, prop="langlinks", lllang="ko", lllimit=500)
    return {t: ((got.get(t) or {}).get("langlinks") or [{}])[0].get("title", "") for t in {x for x in titles if x}}


# ── 한 번에 ──────────────────────────────────────────────────────────────────
def guesses(name: str) -> list[str]:
    n = re.sub(r"\s*\([^)]*\)", "", name).strip()
    return [f"{n} (football manager)", f"{n} (footballer)", f"{n} (soccer)", n]


def is_alias(name: str, doc: dict) -> bool:
    """등록명으로 적힌 같은 사람 — 우리 'Ricardo Silva' ↔ 문서 'Ricardo'(본명 Ricardo Jorge Ferreira Pinto da Silva)."""
    a, b = fold(name).split(), fold(doc.get("full")).split()
    return len(a) >= 2 and len(b) >= 2 and a[0] == b[0] and set(a) <= set(b)


def promoted(cur: list[dict], all_: list[dict]) -> bool:
    """본인 경력에 끝난 대행 임기 다음으로 정식 임기가 따로 있으면 — 구단 문서의 '(caretaker)' 가 옛말이다."""
    return bool(cur) and not cur[-1]["role"] and any(
        s["role"] in ("interim", "caretaker") and s["end"] is not None and s["end"] == cur[-1]["start"] and s["club"] == cur[-1]["club"] for s in all_)


def keep_change(r: dict, prev: dict, today: str) -> None:
    """교체 기록은 그 감독이 있는 동안 남긴다 — 수집기가 옛 감독을 다시 쓴 날 위키까지 막혀도 지난 결과로 되돌릴 수 있게."""
    if prev.get("name") == r["name"] and "changed_from" in prev:
        r.setdefault("changed_from", prev["changed_from"])
        r["changed_at"] = prev.get("changed_at") or today
    elif "changed_from" in r:
        r["changed_at"] = today


def resolve(profiles: dict[tuple, dict], clubs: Clubs, boxes: dict[tuple, list[dict]], docs: dict[str, dict]) -> dict[tuple, dict]:
    """{(리그, 팀): {name, title, state, acting, changed_from}} — 문서·교체·떠남 판정(순수 함수). boxes = 구단 문서의 감독(들)."""
    from manager_fill import same_person  # noqa: PLC0415
    out = {}
    for key, p in profiles.items():
        team = key[1]
        name = "" if is_vacant(p) else str(p["name"])
        box = boxes.get(key) or []
        me = next((c for c in box if name and (same_person(c["name"], name) or is_alias(name, docs.get(c["title"]) or {}))), None)
        linked = me["title"] if me else ""
        cand = ([linked] if me else []) + ([p.get("wiki_title")] if p.get("wiki_title") else []) + guesses(name)
        best, state = "", "none"
        for t in dict.fromkeys(cand if name else []):
            d = docs.get(t)
            if not d:
                continue
            v = verdict(team, d, clubs)
            if v == "ended":                                   # 구단 문서도 이 사람을 안 적으면 떠난 것, 적으면 모름
                v = "unknown" if me else "left"
            if v != "unknown":
                best, state = t, v
                break
            if t == linked and not best:                       # 구단 문서가 직접 가리킨 문서 — 말이 없어도 그 사람은 맞다
                best, state = t, "unknown"
        rec = {"name": name, "title": best, "state": state, "acting": bool(me and me["acting"])}
        new = next((c for c in box if c["title"] in docs and verdict(team, docs[c["title"]], clubs) == "now"), None)
        # 공석인데 구단 문서가 대행을 적어 둔 경우 — 대행은 개인 문서가 없는 일이 많다. 본인 문서가 '떠났다'고 하면 아니다(레체)
        if not new and not name and box and box[0]["acting"] and (
                box[0]["title"] not in docs or verdict(team, docs[box[0]["title"]], clubs) != "left"):
            new = box[0]
        if new and not me and state != "now":
            rec = {"name": new["name"], "title": new["title"] if new["title"] in docs else "", "state": "now", "acting": new["acting"], "changed_from": name}
        out[key] = rec
    return out


def _hash(s: str) -> str:
    return hashlib.sha1(s.encode("utf-8")).hexdigest()[:12]


def _load(p: Path) -> dict:
    try:
        return json.loads(p.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def apply(p: dict, r: dict, today: str) -> dict:
    """프로필 한 칸에 결과를 입힌다(지난 결과 다시 입히기도 같은 함수)."""
    if r.get("changed_from") is not None and p.get("name") != r["name"]:
        prev = "" if is_vacant(p) else p.get("name", "")
        p = {"nationality": "", "style": "", "formation": "", "focus": "", "appointed": "",
             **{k: p[k] for k in ("source",) if k in p}, "name": r["name"], "name_source": "wikipedia",
             "previous_name": prev or p.get("previous_name", ""), "previous_photo": p.get("photo_url", "") if prev else p.get("previous_photo", ""),
             "change_detected_at": r.get("changed_at") or today, "photo_url": r.get("photo", "")}
    if not is_vacant(p):
        p.pop("vacant", None), p.pop("vacant_since", None)
    for k in ("club_ko", "prev_job", "job_role", "departed"):
        p.pop(k, None)
        if r.get(k):
            p[k] = r[k]
    if r.get("title"):
        # 동명이인 문서에서 온 사진·전술은 딴 사람 것일 수 있다 — 문서가 바뀌면 그 문서의 사진으로
        if r.get("photo") and p.get("wiki_title") != r["title"] and not str(p.get("photo_url") or "").startswith("https://images.fotmob.com"):
            p["photo_url"] = r["photo"]
        p["wiki_title"] = r["title"]
    p["bio_ko"], p["bio_source"] = r.get("bio_ko", ""), r.get("bio_source", "")
    return p


def known_title(name: str) -> str:
    """지난 검증에서 확인한 문서 제목(전술 섹션 수집이 이름 대신 쓴다). 같은 이름이 둘이면 ''."""
    t = {v["title"] for v in (_load(STORE).get("people") or {}).values() if v.get("name") == name and v.get("title")}
    return next(iter(t)) if len(t) == 1 else ""


def collect(leagues: list[str], store: dict, today: str) -> tuple[dict, dict]:
    """위키를 읽어 {(리그, 팀): 결과} 를 만든다. 번역은 글이 바뀐 것만."""
    import fetch_belgian_managers as fbm  # noqa: PLC0415
    from manager_fill import club_titles, same_person  # noqa: PLC0415
    prof, ctitle = {}, {}
    for lg in LEAGUES:                                          # 구단 이름 대조는 늘 전 리그로(겹치는 낱말을 알아야 한다)
        t = club_titles(lg)
        for team, p in _load(data_path("manager_profiles", lg, ext="json")).items():
            ctitle[(lg, team)] = t.get(team, "")
            if lg in leagues and isinstance(p, dict):
                prof[(lg, team)] = p
    club_ko = dict(store.get("club_ko") or {})
    miss = [t for t in ctitle.values() if t and t not in club_ko]
    club_ko.update(ko_titles(miss) if miss else {})
    clubs = Clubs({k[1]: [k[1], v] for k, v in ctitle.items()}, {k[1]: club_ko.get(v, "") for k, v in ctitle.items()})
    page = pages("en", [ctitle[k] for k in prof], 50, prop="revisions", rvprop="content", rvslots="main", rvsection=0)
    boxes = {k: fbm.infobox_coaches(_wikitext(page.get(ctitle[k]) or {})) for k in prof}
    docs = read_people(c["title"] for b in boxes.values() for c in b)
    # 구단 문서 링크로 못 찾은 사람만 지금 제목·이름 꼴로
    more = {t for k, p in prof.items() if not is_vacant(p) and not any(same_person(c["name"], p["name"]) and c["title"] in docs for c in boxes[k])
            for t in [p.get("wiki_title"), *guesses(p["name"])] if t}
    docs.update(read_people(more - set(docs)))
    # 본문에서 부르는 짧은 이름은 경력 칸 링크 표기에서 배운다 — [[AZ Alkmaar|AZ]] → 'AZ'
    by_title = {v: k[1] for k, v in ctitle.items() if v}
    names = {k[1]: [k[1], v] for k, v in ctitle.items()}
    for d in docs.values():
        for s in d["stints"]:
            if s["title"] in by_title:
                names[by_title[s["title"]]].append(s["club"])
    clubs = Clubs(names, clubs.ko)
    res = resolve(prof, clubs, boxes, docs)
    old = store.get("people") or {}
    all_ko = {v for v in clubs.ko.values() if v}
    jobs = {}
    for k, r in res.items():
        d = docs.get(r["title"]) or {}
        prev = old.get("|".join(k)) or {}
        r["club_ko"] = ko_show(clubs.ko.get(k[1], ""), all_ko)
        r["photo"] = d.get("photo", "")
        r["prev_job"] = prev_job(k[1], d, clubs)
        cur = [s for s in d.get("stints") or [] if s["end"] is None and clubs.en(k[1], f"{s['club']} | {s['title']}")]
        r["job_role"] = "interim" if (r.pop("acting") and not promoted(cur, d.get("stints") or [])
                                      or cur and cur[-1]["role"] in ("interim", "caretaker")) else ""
        keep_change(r, prev, today)
        if r["state"] == "left":
            r["departed"] = True
        text, src = choose(k[1], d, clubs) if r["name"] and r["state"] != "left" else ("", "")
        r["src_hash"] = _hash(text) if text else ""
        if src == "ko":
            r["bio_ko"], r["bio_source"] = text, "ko-wiki"
        elif src == "en":
            if prev.get("src_hash") == r["src_hash"] and prev.get("bio_ko"):
                r["bio_ko"], r["bio_source"] = prev["bio_ko"], prev["bio_source"]
            else:
                jobs[k] = text
    # 직전 팀 한글 이름
    need = {r["prev_job"]["title"] for r in res.values() if r["prev_job"] and r["prev_job"]["title"]} - set(club_ko)
    club_ko.update(ko_titles(need) if need else {})
    for r in res.values():
        if r["prev_job"]:
            r["prev_job"]["club_ko"] = ko_show(club_ko.get(r["prev_job"].pop("title", ""), ""), all_ko)
    if jobs:
        from translate import translate_many  # noqa: PLC0415
        for (k, _t), ko in zip(jobs.items(), translate_many(list(jobs.values()), max_chars=1200)):
            if ko:
                res[k]["bio_ko"], res[k]["bio_source"] = ko, "en-wiki-translated"
            else:
                res[k]["src_hash"] = ""                         # 번역 실패 — 다음에 다시
    return res, {t: v for t, v in sorted(club_ko.items())}


def audit(today: dt.date) -> list[str]:
    """watchdog 용(매일) — 검증이 멈췄나, 화면에 나가는 소개가 검증한 글과 다른 팀, 감독이 떠났는데 후임을 못 찾은 팀.
    수집기가 프로필을 매일 새로 쓰므로 검증 단계가 빠지면 옛 소개가 그대로 다시 나온다."""
    store = _load(STORE)
    if not store.get("people"):
        return [f"{STORE.name} 없음 — daily_data 'Manager bio' 단계 확인"]
    out = []
    try:
        if (today - dt.date.fromisoformat(str(store.get("checked")))).days > 3:
            out.append(f"감독 소개 검증 마지막 {store.get('checked')} — daily_data 'Manager bio' 단계 확인")
    except ValueError:
        out.append("감독 소개 검증 날짜 없음 — daily_data 'Manager bio' 단계 확인")
    bad = []
    for lg in LEAGUES:
        for team, p in _load(data_path("manager_profiles", lg, ext="json")).items():
            r = store["people"].get(f"{lg}|{team}") or {}
            if isinstance(p, dict) and p.get("bio_ko") and p.get("name_source") != "fotmob" and p["bio_ko"] != r.get("bio_ko"):
                bad.append(f"{team} {p.get('name') or '공석'}")
    if bad:
        out.append(f"검증 안 된 감독 소개가 화면에 나가는 팀 {len(bad)}: " + ", ".join(bad[:8]))
    return out + problems(store["people"])


def problems(people: dict[str, dict]) -> list[str]:
    """떠난 감독(후임 못 찾음)."""
    out = []
    left = [f"{k.split('|')[1]} {v['name']}" for k, v in sorted(people.items()) if v.get("departed")]
    if left:
        out.append(f"감독이 떠났는데 후임을 못 찾은 팀 {len(left)}: " + ", ".join(left[:8]))
    return out


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("--league")
    ap.add_argument("--write", action="store_true")
    a = ap.parse_args()
    leagues = [a.league] if a.league else list(LEAGUES)
    today = dt.date.today().isoformat()
    store = _load(STORE)
    old_people = store.get("people") or {}
    people, code = dict(old_people), 0
    try:
        res, club_ko = collect(leagues, store, today)
        for k, r in res.items():
            people["|".join(k)] = {x: v for x, v in r.items() if v not in ("", None, False) or x == "changed_from"}   # '' = 공석이었음
        store = {"checked": today, "club_ko": club_ko, "people": people}
    except Blocked as e:
        print(f"[manager_bio] 위키 막힘 — 지난 결과를 다시 입힘: {e}")
        code = 75
    n = Counter()
    for lg in leagues:
        path = data_path("manager_profiles", lg, ext="json")
        if not path.exists():
            continue
        raw = path.read_text(encoding="utf-8")
        d, log = json.loads(raw), []
        for team, p in list(d.items()):
            if not isinstance(p, dict):
                continue
            r = people.get(f"{lg}|{team}")
            if not r:
                continue
            now = "" if is_vacant(p) else str(p["name"])
            same = now in (r.get("name", ""), r.get("changed_from"))
            if not same:
                continue                                        # 위키가 막힌 사이 수집기가 새 감독을 썼다 — 옛 결과를 입히지 않는다
            if "changed_from" in r and p.get("name") != r["name"]:
                if r.get("changed_at") == today and (old_people.get(f"{lg}|{team}") or {}).get("name") != r["name"]:
                    log.append({"team": team, "local": r["changed_from"] or "Vacant", "source": r["name"], "via": "Wikipedia(구단·감독 문서)",
                                "change_type": "interim" if r.get("job_role") else "detected"})
                n["교체"] += 1
                print(f"  {lg:18} {team:24} 감독 교체(위키 문서 둘): {r['changed_from'] or '공석'} → {r['name']}")
            d[team] = q = apply(p, r, today)
            if is_vacant(q) and (not q.get("vacant") or q.get("name") or not q.get("previous_name")):
                last = q.get("previous_name", "") or last_manager(data_path("manager_changes", lg), team)
                d[team] = {"name": "", "vacant": True, "previous_name": last, "vacant_since": q.get("vacant_since") or q.get("change_detected_at", "")[:10] or today}
            n["떠남"] += bool(q.get("departed"))
            n["소개"] += bool(q.get("bio_ko"))
            n["소개 없음"] += not q.get("bio_ko") and not is_vacant(q)
        if a.write:
            m = re.match(r"\{\r?\n( +)", raw)                  # 원래 들여쓰기 그대로(manager_fill 과 같은 이유)
            path.write_text(json.dumps(d, ensure_ascii=False, indent=len(m.group(1)) if m else 2)
                            + ("\n" if raw.endswith("\n") else ""), encoding="utf-8")
            if log:                                             # 홈 MANAGER CHANGES — 부임일은 모르면 비워 둔다(감지일을 부임일처럼 쓰지 않음)
                from sync_manager_profiles import append_change_log  # noqa: PLC0415
                append_change_log(data_path("manager_changes", lg), log, True)
    if a.write and not code:
        STORE.write_text(json.dumps(store, ensure_ascii=False, indent=1, sort_keys=True) + "\n", encoding="utf-8")
    print(f"manager_bio: {dict(n)} ({today})")
    for x in problems(people):
        print("  " + x)
    return code


if __name__ == "__main__":
    raise SystemExit(main())
