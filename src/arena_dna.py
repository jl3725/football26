"""ARENA 선수 성향(PLAYER DNA) — '얼마나 잘하나'(능력, arena_pool.abilities)와 따로 '무엇을 자주 하나'만 잰다.

재료는 우리가 가진 실제 기록뿐이다: Sofascore 시즌 누적(8개 리그, 이번 + 지난 시즌)과 활동 위치 격자(player_heatmaps).
전부 비율(터치 100번당 · 패스 중 몇 % · 슛 하나의 기대 득점)이라 팀이 공을 많이 갖는 것과는 거의 무관하고,
카드로 나오는 같은 자리 선수끼리 견준 표준점수 × 10 (−25 ~ +25)이다. 출전이 적으면 0(같은 자리 평균) 쪽으로 당긴다.
기록이 없는 선수(라이트 리그·출전 부족)는 줄을 넣지 않는다 → 화면은 '같은 자리 평균'으로 계산하고 추정이라고 적는다.
속도·스프린트는 전 리그를 덮는 원천이 없어 넣지 않았다(지어내지 않는다).
"""
from __future__ import annotations

import math

# 필드 선수 성향 — 화면 web/lib/arena/dna.ts 의 순서와 같다. (이름, 분자, 분모, 절반만 믿는 분모 크기)
#   마지막 숫자는 같은 선수의 지난 시즌 ↔ 이번 시즌 상관(813명, 2026-12-30: 공중 .75 · 크로스 .73 · 관여 .73 · 1대1 .70 · 측면 .68 · 박스 .63 · 슛 .62 ·
#   높이 .62 · 롱패스 .60 · 달려들기 .57 · 침투 .43 · 결정적 패스 .42 · 슛 거리 .32 · 전방 탈취 .23)에서 거꾸로 낸 값 — 덜 이어지는 성향은 그만큼 덜 믿는다.
#   분모 "90" = 90분당. 숫자 하나로 나누는 게 아니라 '그 선수가 한 일 가운데'의 비율로.
TRAITS = [
    ("run", ("offsides_n",), "90", 2000),                                   # 뒷공간 침투 — 오프사이드에 걸린 횟수
    ("shoot", ("totalShots",), "touches", 735),                            # 슛 선택
    ("range", None, "xgshot", 74),                                         # 먼 거리 슛 — 슛 하나의 기대 득점이 낮을수록 +
    ("take", ("totalContest",), "touches", 520),                           # 1대1 시도
    ("cross", ("totalCross",), "touches", 450),                            # 크로스
    ("long", ("totalLongBalls",), "totalPasses", 470),                     # 롱패스
    ("key", ("keyPasses", "bigChancesCreated"), "totalPasses", 970),       # 결정적 패스 시도
    ("press", ("possessionWonAttThird",), "90", 5000),                      # 전방 탈취
    ("bite", ("tackles", "fouls"), "90", 1100),                             # 달려드는 정도
    ("air", ("aerialDuelsWon", "aerialLost"), "90", 500),                  # 공중 경합 빈도
    ("touch", ("touches",), "90", 550),                                    # 관여도(내려와 받는 공격수 ↔ 박스 안에서 기다리는 공격수)
    ("high", None, "heat", 300),                                           # 활동 높이(히트맵 무게중심)
    ("wide", None, "heat", 235),                                           # 측면에 붙는 정도(히트맵, 가운데에서 떨어진 거리)
    ("box", None, "heat", 290),                                            # 상대 박스 안 터치 비중
]
# 골키퍼 성향·발밑 — 박스 안·밖 선방률은 시즌 사이 상관이 0(74명, 2026-12-30)이라 넣지 않았다: 선방 능력은 골키퍼 OVR 이 말한다.
KEEPER = [
    ("claim", ("highClaims",), "90", 1000),                                # 크로스를 나와서 잡는다
    ("sweep", ("runsOut",), "90", 580),                                    # 뒷공간으로 나온다
    ("long", ("totalLongBalls",), "totalPasses", 340),                     # 길게 찬다
    ("feet", ("accuratePasses",), "totalPasses", 350),                     # 발밑
]
GROUP = {"GK": "GK", "CB": "CB", "LB": "FB", "RB": "FB", "DM": "DM", "CM": "CM", "AM": "AM", "LW": "W", "RW": "W", "ST": "ST"}
MIN_MINUTES = 300       # 이만큼은 뛰어야 성향을 잰다(그 아래는 추정 = 같은 자리 평균)
CAP = 25
COLS, ROWS = 12, 8      # 활동 위치 격자 — 열 0 = 자기 골문, 행 0 = 오른쪽


def _n(v) -> float:
    try:
        x = float(v)
    except (TypeError, ValueError):
        return 0.0
    return x if math.isfinite(x) else 0.0


def heat(grids: list[tuple[str, float]]) -> dict[str, float] | None:
    """활동 위치 격자(한 선수의 시즌별 문자열과 점 수) → 무게중심 높이(m)·가운데에서 떨어진 거리(m)·상대 박스 안 비중."""
    acc = [0.0] * (COLS * ROWS)
    pts = 0.0
    for g, n in grids:
        v = [_n(x) for x in str(g).split()]
        s = sum(v)
        if len(v) != COLS * ROWS or s <= 0 or n <= 0:
            continue
        for i, x in enumerate(v):
            acc[i] += x / s * n
        pts += n
    if pts < 40:
        return None
    x = y = box = 0.0
    for i, w in enumerate(acc):
        r, c = divmod(i, COLS)
        x += w * (c + .5) * 105 / COLS
        y += w * abs((r + .5) * 68 / ROWS - 34)
        box += w if c >= COLS - 2 and 2 <= r <= ROWS - 3 else 0.0
    return {"n": pts, "high": x / pts, "wide": y / pts, "box": box / pts}


def raw(rows: list[dict], grids: list[tuple[str, float]]) -> dict[str, tuple[float, float]]:
    """한 선수의 시즌 누적 줄들 → 성향마다 (값, 믿을 만한 정도 0~1). 줄이 여러 개면 합쳐서 잰다."""
    def tot(ks) -> float:
        return sum(_n(r.get(k)) for r in rows for k in ks)
    mins = tot(("minutesPlayed",))
    out: dict[str, tuple[float, float]] = {}
    if mins < MIN_MINUTES:
        return out
    h = heat(grids)
    for name, num, den, full in TRAITS:
        if den == "90":
            got = [r for r in rows if any(r.get(k) is not None and r.get(k) == r.get(k) for k in num)]
            m = sum(_n(r.get("minutesPlayed")) for r in got)
            if m >= MIN_MINUTES:
                out[name] = (sum(_n(r.get(k)) for r in got for k in num) / m * 90, m / (m + full))
        elif den == "xgshot":
            # 페널티킥은 빼고 — 기대 득점 0.79
            sh = tot(("totalShots",)) - tot(("penaltiesTaken",))
            xg = tot(("expectedGoals",)) - .79 * tot(("penaltiesTaken",))
            if sh >= 5 and xg > 0:
                out[name] = (-math.log(max(.02, xg / sh)), sh / (sh + full))
        elif den == "heat":
            if h:
                out[name] = (h[name], h["n"] / (h["n"] + full))
        else:
            d = tot((den,))
            if d >= 60:
                out[name] = (math.sqrt(tot(num) / d), d / (d + full))      # 제곱근 — 몇 명의 큰 값에 끌려가지 않게
    return out


def raw_keeper(rows: list[dict]) -> dict[str, tuple[float, float]]:
    def tot(ks) -> float:
        return sum(_n(r.get(k)) for r in rows for k in ks)
    mins = tot(("minutesPlayed",))
    out: dict[str, tuple[float, float]] = {}
    if mins < MIN_MINUTES:
        return out
    for name, num, den, full in KEEPER:
        d = mins / 90 if den == "90" else tot(den if isinstance(den, tuple) else (den,))
        if d > 0:
            w = mins if den == "90" else d
            out[name] = (tot(num) / d, w / (w + full))
    return out


def score(people: dict[str, tuple[str, dict[str, tuple[float, float]]]], more: dict | None = None) -> dict[str, list[int]]:
    """선수 번호 → (자리, raw) 를 같은 자리끼리 견준 표준점수 × 10 × 믿을 만한 정도로. 절반 넘게 재지 못한 선수는 뺀다.
    more = 견주는 무리에는 넣지 않고 같은 눈금으로만 재는 선수(팩에 안 나오는 선수) — 이들이 늘어도 카드의 값은 그대로다."""
    out: dict[str, list[int]] = {}
    for g in sorted(set(GROUP.values())):
        names = [t[0] for t in (KEEPER if g == "GK" else TRAITS)]
        own, rest = ({k: v for k, (pos, v) in who.items() if GROUP.get(pos) == g and len(v) * 2 > len(names)} for who in (people, more or {}))
        if len(own) < 12:
            continue
        stat = {}
        for n in names:
            xs = [(v[n][0], v[n][1]) for v in own.values() if n in v]
            w = sum(b for _, b in xs)
            if len(xs) < 12 or w <= 0:
                continue
            m = sum(a * b for a, b in xs) / w
            sd = math.sqrt(sum(b * (a - m) ** 2 for a, b in xs) / w)
            if sd > 1e-9:
                stat[n] = (m, sd)
        for k, v in {**rest, **own}.items():
            out[k] = [int(max(-CAP, min(CAP, round((v[n][0] - stat[n][0]) / stat[n][1] * v[n][1] * 10)))) if n in v and n in stat else 0 for n in names]
    return out


class People:
    """선수 번호(Sofascore)로 묶은 두 시즌 기록 — 리그를 옮긴 선수도 지난 시즌이 이어진다. read = datastore.read_table."""

    def __init__(self, read, leagues, seasons):
        self.rows: dict[int, list[dict]] = {}
        self.grid: dict[int, list[tuple[str, float]]] = {}
        self.sid: dict[tuple[str, str], int] = {}
        for y in seasons:                                # 이번 시즌이 앞 — 같은 이름이면 이번 시즌 번호가 먼저
            for lg in leagues:
                s = read("players_sofascore_stats", league=lg, season=y)
                if s is None or s.empty or "sofascore_id" not in s.columns or "norm_key" not in s.columns:
                    continue
                f = read("players_full", league=lg, season=y)
                off = {}
                if f is not None and {"norm_key", "offsides_per90", "minutes"} <= set(f.columns):
                    off = {k: _n(v) * _n(m) / 90 for k, v, m in zip(f["norm_key"], f["offsides_per90"], f["minutes"]) if v == v and v is not None}
                own: dict[str, int] = {}
                for r in s.to_dict("records"):
                    i = int(_n(r.get("sofascore_id")))
                    if not i:
                        continue
                    k = str(r["norm_key"])
                    self.rows.setdefault(i, []).append({**r, "offsides_n": off.get(k)})
                    self.sid.setdefault((lg, k), i)
                    own[k] = i
                h = read("player_heatmaps", league=lg, season=y)
                if h is not None and {"norm_key", "grid", "n_points"} <= set(h.columns):
                    for k, g, n in zip(h["norm_key"], h["grid"], h["n_points"]):
                        if str(k) in own:
                            self.grid.setdefault(own[str(k)], []).append((g, _n(n)))

    def of(self, league: str, key: str, pos: str) -> dict[str, tuple[float, float]]:
        i = self.sid.get((league, key))
        if i is None:
            return {}
        return raw_keeper(self.rows[i]) if pos == "GK" else raw(self.rows[i], self.grid.get(i, []))
