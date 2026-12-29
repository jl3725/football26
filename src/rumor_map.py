"""
이적설 지도(NETWORK 탭 RUMOURS 렌즈 · 지식그래프 LINKED_TO) — 선수 → 클럽 '연결' 하나에 원천 여러 개를 모은다.

2026-10-21 사용자: "kg 에 뉴스나 gossip 루머 이런 거 넣어서 관계도를 넓히는 건?" → "이적설 지도 넣고".
원천
  TM 루머    data/transfer_rumors_{리그}_{시즌}.csv — 8개 리그 클럽마다 '이 클럽과 엮인 선수'(현 소속·확률·날짜)
  뉴스 루머  data/news_claims.csv 의 열린 이적시장 건(status=pending) — 기사 단계(관심·협상·합의·확정·부인), 매체·기자
  매체 신뢰  data/news_reliability.csv — 지난 닫힌 시장 적중률(베타 사전분포 score). 모르는 매체는 평균
연결 열기(heat 0~100) = 100·(1 − e^(−합/2)), 합 = Σ 원천 점수 × 최근성(반감기 뉴스 14일·TM 21일)
연결 단계 = 증거(SUPPORT_MIN) — 공식 이적 기록(TM)이면 확정, 아니면 매체별 한 표의 신뢰 합(확정은 서로 다른 매체 둘)
  TM 1건 = 1 + 확률/100 · 기사 1건 = 단계 가중(관심 1 · 협상 1.6 · 합의 2.4 · 확정 3 · 부인 −0.8) × 매체 신뢰(평균 대비 0.6~1.5)
한 선수에 여러 클럽이 엮이면 서로 '경쟁 구단'(같은 표적을 쫓는 클럽).
"""
from __future__ import annotations

import datetime as dt
import math
import re
from pathlib import Path

from unidecode import unidecode

STAGE_W = {"interest": 1.0, "talks": 1.6, "agreed": 2.4, "done": 3.0, "denied": -0.8}
STAGE_ORDER = ["denied", "rumour", "interest", "talks", "agreed", "done"]
HALF_NEWS, HALF_TM = 14.0, 21.0
MAX_AGE = 120                       # 이보다 오래된 원천은 버린다(지난 시장 얘기)
REL_LO, REL_HI = 0.6, 1.5
# 증거로 정하는 단계(2026-12-21 사용자 'KG 로 이적설·링크·done deal 을 — 이적은 실시간 핫이슈'). 예전엔 기사 하나가 말한 가장 높은
# 단계가 곧 연결 단계라, 단계 분류가 '확정'으로 잘못 본 기사 한 건이 그대로 DONE 이었다(비니시우스 → 아스날 DONE).
#   공식 기록(TM 이적 — 이번 창, 닫혀 있으면 지난 창)이 있으면 DONE(official)
#   아니면 매체마다 그 매체가 말한 가장 높은 단계를 한 표로, '그 단계 이상'을 말한 매체들의 신뢰(평균 매체 = 1.0) 합이 문턱을 넘는
#   가장 높은 단계 — 확정은 서로 다른 매체 둘(2.0), 합의 하나(1.0), 협상 0.6, 관심은 아무 매체
#   공식 기록이 다른 클럽이면(이미 X 로 옮김) 이 연결은 끝난 얘기 — moved_to = X, 열기 ×0.25, 화면 진행 중 목록에서 뺀다
SUPPORT_MIN = {"done": 2.0, "agreed": 1.0, "talks": 0.6, "interest": 0.0}
MOVED_HEAT = 0.25
# 남의 보도를 옮긴 기사 — 제목에 인용부호로 묶은 말('reach agreement')이나 '보도에 따르면'·'소식통' 같은 출처 표현이 있으면
# 같은 원 보도를 퍼 나른 것으로 보고, 한 연결에서 그런 기사는 모두 합쳐 한 표(2026-12-21 누사: 6개 매체 '합의'가 사실상 한 보도)
QUOTED = re.compile(r"[‘'\"“«]\s*[^‘’'\"“”«»]{3,40}[’'\"”»]")
CITES = re.compile(r"(?<![a-z])(per report|reports?|reportedly|according to|sources?|insider|journalist|claims?|per [a-z]+ [a-z]+|via)(?![a-z])")
STAGE_DAYS = 30                     # 합의·협상으로 부를 수 있는 보도의 나이(settle)
BLOCK_DAYS = 10                     # 막힘 표현은 최근 이만큼의 기사만 본다


def cites_other(headline: str) -> bool:
    """제목이 다른 매체·소식통의 말을 옮긴 꼴인가(인용부호로 묶은 말 · 출처 표현)."""
    h = str(headline or "")
    return bool(QUOTED.search(h) or CITES.search(norm(h)))


def norm(n) -> str:
    return " ".join(re.sub(r"[^a-z0-9 ]", " ", unidecode(str(n or "")).lower()).split())


def _s(v) -> str:
    """CSV 빈칸(NaN)·None → '' — 화면에 'nan' 이 찍히지 않게."""
    return "" if v is None or v != v else str(v).strip()


def parse_date(s) -> dt.date | None:
    s = str(s or "").strip()
    for fmt in ("%Y-%m-%d", "%d/%m/%Y", "%d.%m.%Y", "%b %d, %Y"):
        try:
            return dt.datetime.strptime(s[:10] if fmt == "%Y-%m-%d" else s, fmt).date()
        except ValueError:
            continue
    return None


def decay(days: float, half: float) -> float:
    return 0.5 ** (max(0.0, days) / half)


def heat(raw: float) -> int:
    return int(round(100 * (1 - math.exp(-max(0.0, raw) / 2))))


def outlet_factor(scores: dict[str, float]):
    """{매체: score} → 매체 → 신뢰 배수(평균 대비, REL_LO~REL_HI). 모르는 매체 1.0."""
    vals = [v for v in scores.values() if v == v]
    mean = sum(vals) / len(vals) if vals else 0.0

    def f(outlet: str) -> float:
        v = scores.get(outlet)
        if v is None or v != v or mean <= 0:
            return 1.0
        return max(REL_LO, min(REL_HI, v / mean))
    return f


# 2군·유스 표시 — 이런 이름은 1군(우리 클럽)으로 절대 묶지 않는다('Manchester City U18'·'RC Lens Espoir'·'Jong Ajax')
_RESERVE_ANY = {"espoir", "espoirs", "futuro", "futures", "reserve", "reserves", "youth", "academy", "primavera",
                "castilla", "juvenil", "atletic", "nextgen"}
_RESERVE_RE = re.compile(r"\b(u ?1[5-9]|u ?2[0-3]|sub \d\d|next gen)\b")


def reserve_marks(name) -> frozenset[str]:
    """이름에 붙은 2군·유스 표시(정규화). 'II'·'B' 는 끝, 'Jong' 은 앞에 올 때만('Willem II Tilburg' 은 1군),
    'Atlético' 는 다른 클럽 이름 뒤에 붙을 때만('Sevilla Atlético' 는 2군, 'Atlético Nacional'·'Atlético' 는 아님)."""
    n = norm(name)
    toks = n.split()
    if not toks:
        return frozenset()
    marks = {t for t in toks if t in _RESERVE_ANY} | {m.group(0).replace(" ", "") for m in _RESERVE_RE.finditer(n)}
    if len(toks) >= 2 and toks[-1] in ("ii", "b", "atletico"):
        marks.add(toks[-1])
    if len(toks) >= 2 and toks[0] == "jong":
        marks.add("jong")
    return frozenset(marks)


def own_reserve(raw, team: str) -> bool:
    """raw(원천 표기)가 team 의 2군·유스인가 — 'Manchester City U18' → Manchester City 는 이적설이 아니라 내부 승격.
    2군을 1군으로 묶지 않게 되면서(make_canon) 이런 행이 '영입 표적'으로 새지 않게 따로 거른다."""
    raw = _s(raw)
    if not raw or not team or not reserve_marks(raw):
        return False
    import squads  # noqa: PLC0415
    import team_names as tnm  # noqa: PLC0415
    if squads.is_own_reserve(raw, team):              # 이적 기록에서 학습한 2군 표 + 끝 표시(U21·II·B …)
        return True
    toks = [t for t in _RESERVE_RE.sub(" ", norm(raw)).split() if t not in _RESERVE_ANY]   # 'RC Lens Espoir'·'Sevilla Atlético'
    if len(toks) >= 2 and toks[-1] in ("ii", "b", "atletico"):
        toks = toks[:-1]
    if len(toks) >= 2 and toks[0] == "jong":
        toks = toks[1:]
    return bool(toks) and tnm.best(" ".join(toks), [team]) == team


# 전 소속팀으로 '돌아간다'는 말 — 있으면 지난 이적 얘기가 아니라 복귀다
RETURN = re.compile(r"\b(?:return\w*|back\s+(?:to|at)|recall\w*|reunion|comeback|buy\s+back|recompra|vuelve|vuelta|regres\w+|torna\w*|ritorn\w+|retour|"
                    r"zuruck|ruckkehr|terug\w*|geri\s+don\w+|retorn\w+|volta)\b")


def stays(headline: str, origin) -> bool:
    """지금 소속팀과 계약했다는 제목인가 — 'Jacob Murphy signs Newcastle deal after Liverpool enquiry'."""
    o = norm(origin).split()
    return bool(o and re.search(rf"\bsign(?:s|ed)?\s+(?:a\s+|new\s+)*(?:{re.escape(o[0])})\b", norm(headline)))


_CLUB_TAIL = {"united", "utd", "city", "town", "rovers", "athletic", "hotspur", "albion", "wanderers", "real", "forest"}


def wrong_way(headline: str, player, origin) -> bool:
    """이적설이 아니거나 방향이 거꾸로인 제목인가(2026-12-29 점검 — 지도에 '크리스탈 팰리스 → 미트윌란 합의'로 나왔다).
      지금 소속팀으로 '왔다'는 얘기 — "Midtjylland's Osorio sale to Crystal Palace complete"(지금 팰리스)
      다른 선수를 빗댄 이름 — 'race to sign the next Erling Haaland'"""
    h, name = f" {norm(headline)} ", norm(player).split()
    if not name:
        return False
    s = re.escape(name[-1])
    if re.search(rf" (?:next|(?:the|a) new) (?:[a-z]+ )?{s} (?!deal|contract|offer|bid|twist|update)", h):
        return True
    o = [t for t in norm(origin).split() if t not in ("fc", "cf", "sc", "ac", "afc")]
    m = re.search(rf" {s} (?:[a-z]+ ){{0,2}}to (?:the )?([a-z]+) ([a-z]*)", h)
    if not o or not m or re.search(r" (exit|exits|departure|goodbye|farewell|leave|leaves|leaving) ", h[m.start():] + " "):      # 'close to Napoli exit' 는 떠난다는 말
        return False
    same = lambda a, b: len(a) >= 3 and (a.startswith(b) or b.startswith(a))  # noqa: E731
    a, b = m.group(1), m.group(2)
    return same(a, o[0]) and (len(o) == 1 or same(b, o[1]) or b not in _CLUB_TAIL)


def settle(stage: str, news: list[dict], today: dt.date) -> str:
    """합의·협상은 '지금도 그런가'까지 본다 — 표(stage_from_votes)는 120일 동안의 가장 높은 단계라, 한 매체가 몇 주 전에 쓴 '합의' 한 건이
    그 뒤로 부인이 이어져도 초록 '합의'로 남았다(홀란 → 바르셀로나, EPL 합의 25건 중 15건이 매체 하나 이하, 2026-12-29).
      확정·합의 = 최근 STAGE_DAYS 일에 서로 다른 매체 둘 이상 · 협상 = 하나 이상
      마지막으로 그렇게 말한 날 뒤에 서로 다른 매체 둘 이상이 부인했으면 한 단계 아래로"""
    if stage not in ("done", "agreed", "talks"):
        return stage
    since = (today - dt.timedelta(days=STAGE_DAYS)).isoformat()
    fresh = [n for n in news if n["date"] >= since]
    for st, need in (("done", 2), ("agreed", 2), ("talks", 1)):
        if STAGE_ORDER.index(st) > STAGE_ORDER.index(stage):
            continue
        up = [n for n in fresh if n["stage"] != "denied" and STAGE_ORDER.index(n["stage"]) >= STAGE_ORDER.index(st)]
        if len({n["outlet"] for n in up}) < need:
            continue
        last = max(n["date"] for n in up)
        if len({n["outlet"] for n in fresh if n["stage"] == "denied" and n["date"] > last}) < 2:
            return st
    return "interest"


def past_sellers(tables, canon) -> dict[str, set[str]]:
    """{선수 norm: 그 선수를 완전 이적으로 판 전 소속팀} — 지난 두 시즌 이적 표에서. 임대는 돌아갈 수 있어 뺀다."""
    from deadline_board import _back, _is_loan  # noqa: PLC0415
    out: dict[str, set[str]] = {}
    for t in tables:
        if t is None or getattr(t, "empty", True) or "fee_text" not in t.columns:
            continue
        for p, d, c, f in zip(t["player"], t["direction"], t["club"], t["fee_text"]):
            if d == "in" and not _is_loan(f) and not _back(f):
                out.setdefault(norm(p), set()).add(canon(str(c)) or str(c))
    return out


def names_from_moves(tables, clubs) -> dict[str, str]:
    """이적 기록 양쪽 줄에서 배운 클럽 줄임말 {'Man United': 'Manchester Utd', 'QPR': …} — 이적 하나는 두 구단에 한 줄씩 남는다:
    우리 표기 구단의 '나감 → Man United' 와 같은 선수·같은 창의 'Manchester Utd ← 들어옴' 이 만나면 한 표(선수 한 명 = 한 표).
    두 표 이상이고 2등의 네 배일 때만 — 한 창에 두 번 옮긴 선수가 섞여도 흔들리지 않고 'Without Club' 은 어디로도 안 간다.
    뉴스 이적설은 이 줄임말로 쌓여 맨유가 '밖의 경쟁 구단 Man United' 로 따로 나왔다(2026-12-28, 이름 121개를 배우고 틀린 것 0)."""
    clubs = set(clubs)
    rows = [(norm(r["player"]), str(r["season_id"]), str(r["window"]), str(r["direction"]), str(r["squad"]), _s(r["club"]))
            for t in tables if t is not None and {"player", "season_id", "window", "direction", "squad", "club"} <= set(t.columns)
            for r in t[["player", "season_id", "window", "direction", "squad", "club"]].to_dict("records")]
    own: dict[tuple, set[str]] = {}
    for p, y, w, d, sq, _ in rows:
        own.setdefault((p, y, w, d), set()).add(sq)
    votes: dict[str, dict[str, set[str]]] = {}
    for p, y, w, d, sq, raw in rows:
        if not raw or raw in clubs:
            continue
        for s in own.get((p, y, w, "in" if d == "out" else "out"), ()):
            if s != sq and s in clubs:
                votes.setdefault(raw, {}).setdefault(s, set()).add(p)
    out = {}
    for raw, cs in votes.items():
        top = sorted(((len(v), s) for s, v in cs.items()), reverse=True)
        if top[0][0] >= 2 and (len(top) == 1 or top[0][0] >= 4 * top[1][0]) and not (reserve_marks(raw) - reserve_marks(top[0][1])):
            out[raw] = top[0][1]
    return out


def make_canon(club_league: dict[str, str], player_clubs: dict[str, set[str]], tm_rows: list[dict],
               moves: dict[str, str] | None = None):
    """원천 클럽 표기 → 우리 클럽(8개 리그 squad) — canon(이름, league_hint=None) → 우리 표기 | None(8개 리그 밖, 원래 이름 유지).

    예전엔 우리 클럽 전체에서 team_names.best(단어 포함 0.9)로 골라 다른 클럽이 묶였다
    ('RCD Espanyol Barcelona'→Barcelona, 'Grêmio … Porto Alegrense'→Porto, 'Atlético Nacional'→Nacional, 2군·유스→1군).
    1) 우리 표기 그대로면 그대로
    2) 학습 — TM 루머 행의 선수가 우리 선수면 그 행의 현 소속 표기를 그 선수의 클럽으로(후보를 그 클럽 하나로만 좁혀
       best 가 받아들일 때만 — 다른 클럽으로 샐 수 없음). 한 표기가 두 클럽으로 학습되면 애매해서 버린다
    3) 리그를 알면(TM target_club 은 리그별 파일) squads.canonical_squad → 그 리그 클럽 안에서만 best
       리그를 모르면 사람이 확인·자동 등록한 별칭표(squads.canonical_squad)에서 한 클럽으로만 풀릴 때
    3') moves(names_from_moves) — 이적 기록 양쪽 줄에서 배운 줄임말. 리그를 알면 그 리그 클럽일 때만
    4) 그 밖은 None. 2군·유스 표시가 붙은 이름은 어느 단계에서도 그 표시가 없는 1군으로 묶지 않는다."""
    import squads  # noqa: PLC0415
    import team_names as tnm  # noqa: PLC0415

    by_league: dict[str, list[str]] = {}
    for c, lg in club_league.items():
        by_league.setdefault(lg, []).append(c)
    pc: dict[str, set[str]] = {}
    for k, v in player_clubs.items():                  # 호출부 정규화가 달라도(build_kg _norm) 같은 키로
        pc.setdefault(norm(k), set()).update(v)

    def ok(raw: str, c) -> bool:
        return bool(c) and c in club_league and not (reserve_marks(raw) - reserve_marks(c))

    seen: dict[str, set[str]] = {}
    for r in tm_rows:
        raw = _s(r.get("current_club"))
        if not raw or raw in club_league:
            continue
        for c in pc.get(norm(r.get("player")), ()):
            if ok(raw, c) and tnm.best(raw, [c]) == c:
                seen.setdefault(raw, set()).add(c)
    learned = {raw: next(iter(cs)) for raw, cs in seen.items() if len(cs) == 1}
    cache: dict[tuple, str | None] = {}

    def canon(name, league_hint: str | None = None) -> str | None:
        n = _s(name)
        key = (n, league_hint)
        if key in cache:
            return cache[key]
        out = None
        if not n:
            pass
        elif n in club_league:
            out = n
        elif n in learned:
            out = learned[n]
        elif moves and ok(n, moves.get(n)) and league_hint in (None, club_league[moves[n]]):
            out = moves[n]
        elif league_hint in by_league:
            c = squads.canonical_squad(n, league_hint)
            if c != n and club_league.get(c) == league_hint and ok(n, c):
                out = c
            else:
                b = tnm.best(n, by_league[league_hint])
                out = b if ok(n, b) else None
        else:
            hits = {c for lg in by_league for c in [squads.canonical_squad(n, lg)] if c != n and club_league.get(c) == lg}
            out = next(iter(hits)) if len(hits) == 1 and ok(n, next(iter(hits))) else None
        cache[key] = out
        return out
    return canon


def official_moves(tables: dict, win, canon=None) -> dict[str, dict[str, dict]]:
    """TM 이적 기록 → {선수 norm: {클럽: {fee, from, league}}} — 이번 창(닫혀 있으면 지난 창). win = 창 하나 또는 리그 → 창(season_context.league_window — 리그마다 여닫는 날이 다르다).
    IN 은 우리 클럽(squad)으로, OUT 은 행선지(club — 우리 리그 밖이면 TM 이름 → canon). 임대도 이적으로 보고 임대 복귀는 뺀다.
    달력 연도 리그(MLS)의 겨울 창은 다음 해 시즌 행(api._window_filter 와 같은 규칙)."""
    from leagues import is_calendar  # noqa: PLC0415
    out: dict[str, dict[str, dict]] = {}
    for lg, t in (tables or {}).items():
        if t is None or getattr(t, "empty", True) or not {"season_id", "window", "direction", "player"} <= set(t.columns):
            continue
        w = win(lg) if callable(win) else win
        sid = w["season_id"] + (1 if w.get("window") == "winter" and is_calendar(lg) else 0)
        sub = t[(t["season_id"].astype(str).str.replace(r"\.0$", "", regex=True) == str(sid))
                & (t["window"].astype(str) == str(w["window"]))]
        for r in sub.to_dict("records"):
            fee = _s(r.get("fee_text"))
            if fee.lower().startswith("end of loan"):
                continue
            if str(r.get("direction")) == "in":
                to, frm = _s(r.get("squad")), _s(r.get("club"))
            elif str(r.get("direction")) == "out":
                to, frm = _s(r.get("club")), _s(r.get("squad"))
                to = ((canon(to) if canon else None) or to) if to else ""
            else:
                continue
            k = norm(r.get("player"))
            if k and to:
                out.setdefault(k, {}).setdefault(to, {"fee": fee, "from": frm, "league": lg})
    return out


def stage_from_votes(votes: dict[str, tuple[str, float]]) -> tuple[str, float]:
    """매체별 (가장 높은 단계, 신뢰) → (연결 단계, 그 단계의 신뢰 합). 부인만 있으면 denied, 아무것도 없으면 rumour."""
    for st in ("done", "agreed", "talks", "interest"):
        need = STAGE_ORDER.index(st)
        sup = sum(w for s, w in votes.values() if s != "denied" and STAGE_ORDER.index(s) >= need)
        if sup > 0 and sup >= SUPPORT_MIN[st]:
            return st, round(sup, 2)
    if votes and all(s == "denied" for s, _ in votes.values()):
        return "denied", 0.0
    return "rumour", 0.0


def collect(tm_rows: list[dict], claims: list[dict], canon, rel, today: dt.date,
            official: dict[str, dict[str, dict]] | None = None,
            sellers: dict[str, set[str]] | None = None) -> dict[tuple[str, str], dict]:
    """원천 → {(선수 norm, 행선지 클럽): 연결}. canon(이름[, 리그]) = 우리 클럽 표기(8개 리그 밖이면 None → 원래 이름).
    tm_rows: {player, target_club, current_club, probability, date, age, pos, value, league(target_club 의 리그)}
    claims : {player, origin, dest, stage, source, journalists, date, link, headline}
    official: official_moves() — 공식 이적 기록(있으면 단계를 증거로 정한다, SUPPORT_MIN).
    sellers : past_sellers() — 선수를 판 전 소속팀. 그 팀 이름이 든 '완료' 기사는 대개 지난 이적 얘기다(돌아간다는 말이 없으면)."""
    out: dict[tuple[str, str], dict] = {}
    official = official or {}

    def club(n, hint=None) -> str:
        n = str(n or "").strip()
        if not n:
            return ""
        return (canon(n, hint) if hint else canon(n)) or n

    def link(player, frm, to, hint=None) -> dict | None:
        k, to = norm(player), club(to, hint)
        if not k or not to or club(frm) == to or own_reserve(frm, to):   # 같은 클럽이거나 자기 2군·유스 → 연결 아님
            return None
        lk = out.setdefault((k, to), {"player": str(player), "key": k, "from": club(frm), "to": to, "raw": 0.0,
                                      "stage": "rumour", "tm": None, "news": [], "last": None, "info": {}, "_votes": {},
                                      "_agree": set(), "_blocked": False})
        if not lk["from"] and frm:
            lk["from"] = club(frm)
        return lk

    def seen(lk: dict, d: dt.date) -> None:
        if lk["last"] is None or d > lk["last"]:
            lk["last"] = d

    for r in tm_rows:
        d = parse_date(r.get("date")) or today
        age = (today - d).days
        if age > MAX_AGE:
            continue
        lk = link(r.get("player"), r.get("current_club"), r.get("target_club"), _s(r.get("league")) or None)
        if lk is None:
            continue
        try:
            p = float(r.get("probability"))
            p = None if p != p else p
        except (TypeError, ValueError):
            p = None
        lk["raw"] += (1.0 + (p or 0) / 100) * decay(age, HALF_TM)
        if lk["tm"] is None or d > parse_date(lk["tm"]["date"]):
            lk["tm"] = {"prob": p, "date": d.isoformat()}
        for f in ("age", "pos", "value"):
            if r.get(f) is not None and r.get(f) == r.get(f):
                lk["info"].setdefault(f, r.get(f))
        seen(lk, d)
    try:   # 이미 쌓인 주장도 제목의 유보 표현('urged'·'plan … confirmed')으로 낮추고, 합의 종류·막힘을 본다
        from news_classify import agree_kind, is_blocked, stage_cap  # noqa: PLC0415
    except ImportError:
        stage_cap = lambda h, st: st  # noqa: E731
        agree_kind = lambda h: ""  # noqa: E731
        is_blocked = lambda h: False  # noqa: E731
    import news_archive  # noqa: PLC0415 — 새 날짜로 다시 올라온 지난 이적 기록 쪽은 이적설이 아니다
    claims = list(claims)
    old_pages = news_archive.learn(claims)
    for c in claims:
        if old_pages and news_archive.hit(_s(c.get("headline")), _s(c.get("source")), old_pages):
            continue
        d = parse_date(c.get("date"))
        st = stage_cap(_s(c.get("headline")), str(c.get("stage") or ""))
        if d is None or st not in STAGE_W or (today - d).days > MAX_AGE:
            continue
        head = _s(c.get("headline"))
        if wrong_way(head, c.get("player"), c.get("origin")):
            continue
        if st in ("agreed", "done") and (stays(head, c.get("origin")) or (
                club(c.get("dest")) in (sellers or {}).get(norm(c.get("player")), ()) and not RETURN.search(norm(head)))):
            st = "interest"
        lk = link(c.get("player"), c.get("origin"), c.get("dest"))
        if lk is None:
            continue
        src = _s(c.get("source"))
        lk["raw"] += STAGE_W[st] * rel(src) * decay((today - d).days, HALF_NEWS)
        lk["news"].append({"outlet": src, "journalists": _s(c.get("journalists")), "stage": st, "date": d.isoformat(),
                           "link": _s(c.get("link")) or None, "headline": _s(c.get("headline")), "trust": round(rel(src), 2)})
        # 매체 한 곳 = 한 표(그 매체가 말한 가장 높은 단계 — 부인은 다른 단계가 없을 때만). 같은 매체 기사 여러 건은 한 표,
        # 남의 보도를 옮긴 기사(인용부호·'보도에 따르면')는 매체와 상관없이 한 연결에서 모두 합쳐 한 표
        vk = "cited" if st in ("talks", "agreed", "done") and cites_other(head) else (src or _s(c.get("link")))
        if st in ("agreed", "done"):
            k_ = agree_kind(head)
            if k_:
                lk["_agree"].add(k_)
        if (today - d).days <= BLOCK_DAYS and is_blocked(head):
            lk["_blocked"] = True
        prev = lk["_votes"].get(vk)
        w = max(rel(src), prev[1]) if prev and vk == "cited" else rel(src)
        if prev is None or prev[0] == "denied" or (st != "denied" and STAGE_ORDER.index(st) > STAGE_ORDER.index(prev[0])):
            lk["_votes"][vk] = (st, w)
        elif vk == "cited":
            lk["_votes"][vk] = (prev[0], w)
        seen(lk, d)
    for lk in out.values():
        votes = lk.pop("_votes", {})
        st, sup = stage_from_votes(votes)
        st = settle(st, lk["news"], today)
        if st == "denied" and lk["tm"]:
            st = "rumour"                                   # TM 이 아직 엮어 두면 부인 기사만으로 끝내지 않는다(예전과 같음)
        moves = {c: m for c, m in (official.get(lk["key"]) or {}).items()
                 if not (lk["from"] and m.get("from") and club(m["from"]) != lk["from"])}   # 동명이인(출발 클럽이 다름) 제외
        lk["official"] = lk["to"] in moves
        lk["moved_to"] = None if lk["official"] or not moves else sorted(moves)[0]
        if lk["official"]:
            st, sup = "done", max(sup, SUPPORT_MIN["done"])
        lk["stage"] = st
        kinds, blocked = lk.pop("_agree", set()), lk.pop("_blocked", False)
        # 합의 종류: 구단 간(이적료) 보도가 하나라도 있으면 club, 개인 조건만이면 personal. 공식 확정이면 둘 다 필요 없음
        lk["agree"] = "" if lk["official"] or st not in ("agreed", "done") else ("club" if "club" in kinds else "personal" if "personal" in kinds else "")
        lk["blocked"] = bool(blocked and not lk["official"])
        lk["evidence"] = {"official": lk["official"], "outlets": len({n["outlet"] for n in lk["news"] if n["outlet"]}),
                          "sources": len(votes), "support": sup}
        lk["heat"] = heat(lk["raw"] * (MOVED_HEAT if lk["moved_to"] else 1.0))
        lk["news"].sort(key=lambda x: x["date"], reverse=True)
        lk["outlets"] = sorted({n["outlet"] for n in lk["news"] if n["outlet"]})
        lk["last"] = lk["last"].isoformat() if lk["last"] else None
    return out


def team_map(team: str, links: dict[tuple[str, str], dict], roster: set[str], limit: int = 14) -> dict:
    """한 클럽 기준 — in(이 클럽이 쫓는 선수 + 경쟁 구단) · out(우리 선수에게 엮인 클럽) · competition · outlets.
    roster = 우리 선수 norm 이름(지금 스쿼드)."""
    by_player: dict[str, list[dict]] = {}
    for lk in links.values():
        if lk["heat"] > 0 and not lk.get("moved_to"):     # 이미 다른 클럽으로 옮긴 선수의 연결은 끝난 얘기
            by_player.setdefault(lk["key"], []).append(lk)
    ins, outs = [], []
    for k, ls in by_player.items():
        mine = next((x for x in ls if x["to"] == team), None)
        if mine and k not in roster:
            rivals = sorted((x for x in ls if x["to"] != team), key=lambda x: -x["heat"])
            ins.append({**_pub(mine), "rivals": [{"club": x["to"], "heat": x["heat"], "stage": x["stage"]} for x in rivals[:6]]})
        if k in roster or any(x["from"] == team for x in ls):
            suit = sorted((x for x in ls if x["to"] != team), key=lambda x: -x["heat"])
            if suit:
                outs.append({"player": suit[0]["player"], "key": k, "heat": max(x["heat"] for x in suit),
                             "suitors": [_pub(x) for x in suit[:6]]})
    ins.sort(key=lambda x: -x["heat"])
    outs.sort(key=lambda x: -x["heat"])
    comp: dict[str, dict] = {}
    for x in ins:
        for r in x["rivals"]:
            c = comp.setdefault(r["club"], {"club": r["club"], "players": [], "score": 0})
            c["players"].append(x["player"])
            c["score"] += min(x["heat"], r["heat"])
    outlets: dict[str, dict] = {}
    for x in [*ins, *(s for o in outs for s in o["suitors"])]:
        for n in x["news"]:
            o = outlets.setdefault(n["outlet"], {"outlet": n["outlet"], "n": 0, "trust": n["trust"]})
            o["n"] += 1
    return {"in": ins[:limit], "out": outs[:limit], "n_in": len(ins), "n_out": len(outs),
            "competition": sorted(comp.values(), key=lambda c: (-len(c["players"]), -c["score"]))[:8],
            "outlets": sorted(outlets.values(), key=lambda o: -o["n"])[:10]}


def _pub(lk: dict) -> dict:
    return {"player": lk["player"], "from": lk["from"], "to": lk["to"], "heat": lk["heat"], "stage": lk["stage"],
            "tm": lk["tm"], "news": lk["news"][:4], "n_news": len(lk["news"]), "outlets": lk["outlets"],
            "last": lk["last"], "info": lk["info"],
            # 단계 근거 — official(TM 이적 기록) · outlets(보도 매체 수) · support(그 단계를 말한 매체 신뢰 합)
            "official": bool(lk.get("official")), "evidence": lk.get("evidence"),
            # 합의 종류(club 구단 간 · personal 개인 조건) · 파는 쪽이 막는다는 보도(최근 10일)
            "agree": lk.get("agree") or "", "blocked": bool(lk.get("blocked"))}


# ── 이적설 이력(누적) ────────────────────────────────────────────────────────────
# 지금 이적설(LINKED_TO)은 TM 페이지에서 내려가거나 기사가 지워지면(30일) 사라진다. 2026-11-09 사용자 '예전에 누구랑 루머
# 났었지 하면 날아가지 않나' → (선수, 행선지, 이적시장)마다 처음·마지막 본 날·최고 열기·최고 단계·보도 수·매체를 쌓고 지우지 않는다.
HISTORY = Path(__file__).resolve().parent.parent / "data" / "rumor_history.csv"
HIST_COLS = ["pid", "name", "to", "window", "first", "last", "last_report", "peak_heat", "last_heat", "max_stage",
             "tm_prob_max", "news_max", "outlets", "active"]


def _window_of(day: str) -> str:
    """보도일 → 목표 이적시장('2026 winter') — news_reliability.target_window 와 같은 규칙."""
    d = parse_date(day)
    if d is None:
        return ""
    if (6, 1) <= (d.month, d.day) <= (9, 1):
        return f"{d.year} summer"
    if (d.month, d.day) > (9, 1):
        return f"{d.year} winter"
    return f"{d.year - 1} winter" if (d.month, d.day) <= (2, 3) else f"{d.year} summer"


def _stage_max(a: str, b: str) -> str:
    """더 진전된 단계 — 부인(denied)은 다른 단계가 없을 때만."""
    a, b = (a or "rumour"), (b or "rumour")
    ra = STAGE_ORDER.index(a) if a in STAGE_ORDER else 1
    rb = STAGE_ORDER.index(b) if b in STAGE_ORDER else 1
    return a if ra >= rb else b


def update_history(rows: list[dict], today: dt.date | None = None, path: Path | None = None) -> list[dict]:
    """오늘의 이적설 연결(build_kg LINKED_TO 행: pid·name·to·heat·stage·prob·news·outlets·last)을 이력에 합친다.
    오늘 안 보인 연결은 active=0 으로 남는다(지우지 않음). 합친 전체 이력 행을 돌려준다."""
    import pandas as pd  # noqa: PLC0415
    today = today or dt.date.today()
    path = path or HISTORY
    old = pd.read_csv(path, dtype=str).fillna("") if path.exists() else pd.DataFrame(columns=HIST_COLS)
    hist = {(r["pid"], r["to"], r["window"]): dict(r) for r in old.to_dict("records")}
    for h in hist.values():
        h["active"] = "0"
    for r in rows:
        win = _window_of(r.get("last") or today.isoformat()) or _window_of(today.isoformat())
        k = (str(r["pid"]), str(r["to"]), win)
        h = hist.get(k) or {"pid": k[0], "name": r.get("name", ""), "to": k[1], "window": win, "first": today.isoformat(),
                            "peak_heat": "0", "max_stage": "rumour", "tm_prob_max": "", "news_max": "0", "outlets": ""}
        heat = int(float(r.get("heat") or 0))
        prob = r.get("prob")
        outs = sorted({*[x for x in str(h.get("outlets") or "").split("|") if x], *(r.get("outlets") or [])})
        h.update({"name": r.get("name") or h.get("name", ""), "last": today.isoformat(),
                  "last_report": str(r.get("last") or h.get("last_report") or ""),
                  "peak_heat": str(max(heat, int(float(h.get("peak_heat") or 0)))), "last_heat": str(heat),
                  "max_stage": _stage_max(str(h.get("max_stage") or ""), str(r.get("stage") or "")),
                  "tm_prob_max": str(max([float(x) for x in (h.get("tm_prob_max"), prob) if x not in (None, "", "nan")], default="") or ""),
                  "news_max": str(max(int(float(h.get("news_max") or 0)), int(r.get("news") or 0))),
                  "outlets": "|".join(outs[:15]), "active": "1"})
        hist[k] = h
    out = sorted(hist.values(), key=lambda h: (h["last"], int(float(h["peak_heat"] or 0))), reverse=True)
    pd.DataFrame(out, columns=HIST_COLS).to_csv(path, index=False, encoding="utf-8")
    return out


STAGE_KO = {"rumour": "루머", "interest": "관심", "talks": "협상", "agreed": "합의", "done": "확정", "denied": "부인"}


def insight(team: str, m: dict) -> dict | None:
    """NETWORK GRAPH INSIGHTS 카드 — 가장 뜨거운 영입설(경쟁 구단 수)과 우리 선수 이적설 수."""
    top = (m.get("in") or [None])[0]
    if not top and not m.get("out"):
        return None
    if top:
        riv = top.get("rivals") or []
        txt = (f"{top['player']}({top['from'] or '?'}) — {STAGE_KO.get(top['stage'], top['stage'])} · 열기 {top['heat']}"
               + (f" · 경쟁 {len(riv)}개 클럽" if riv else ""))
        ev = [f"{top['player']} ─LINKED_TO→ {team}"] + [f"{top['player']} ─LINKED_TO→ {r['club']}" for r in riv[:2]]
        return {"lens": "rumors", "icon": "⇢", "tone": "info", "title": "가장 뜨거운 영입설", "text": txt,
                "big": str(m.get("n_in", 0)), "unit": "명 표적", "who": [top["player"]], "line": txt, "evidence": ev}
    o = m["out"][0]
    txt = f"{o['player']} — " + " · ".join(f"{x['to']}({STAGE_KO.get(x['stage'], x['stage'])})" for x in o["suitors"][:3])
    return {"lens": "rumors", "icon": "⇢", "tone": "warn", "title": "소속 선수 이적설", "text": txt,
            "big": str(m.get("n_out", 0)), "unit": "명 이적설", "who": [o["player"]], "line": txt,
            "evidence": [f"{o['player']} ─LINKED_TO→ {x['to']}" for x in o["suitors"][:3]]}
