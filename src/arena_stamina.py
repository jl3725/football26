"""ARENA 체력(STAMINA) — 선발로 나선 경기를 얼마나 끝까지 뛰나. 같은 자리 카드 선수끼리 견준 값(50 = 자리 평균)이다.

재료는 출전 기록뿐이다: 경기별 선발(espn_lineups)과 교체 시각(espn_subs), 리그와 컵·유럽 대회, 이번 + 지난 시즌.
뛴 거리·스프린트는 전 리그를 덮는 원천이 없어 쓰지 않는다(지어내지 않는다). 그래서 이 값은 '심폐 능력'이 아니라
'감독이 끝까지 세워 두는 정도'다 — 감독의 교체 방식, 팀 안 위상, 부상 복귀 관리가 섞여 있다.

구성과 근거(2026-12-31, 선발 10만 8천 건 중 카드 선수 4만 5천 건, 골키퍼 제외):
  완주율  선발 가운데 88분 넘게 뛴 비율 − 같은 자리 평균 − 같은 팀 동료의 몫(감독의 교체 방식). 같은 선수 지난 시즌 ↔ 이번 시즌 상관 0.41(619명)
  부하    팀 경기 가운데 선발로 뛴 분의 비율. 상관 0.33(827명). 다음 시즌 완주율을 완주율 다음으로 설명한다(t 7.6 · 2.6) → 무게 0.7 : 0.3
  뺀 것   나흘 안에 다시 선발로 나선 비율 — 시즌 사이 상관 0.27 이고, 위 둘을 알면 더 알려 주는 것이 없었다(t −0.6)
          나이 — 나이 많은 선발이 오히려 끝까지 뛴다(살아남은 선수만 선발로 남는다). 깎을 근거가 없어 넣지 않는다
  주의    팀을 옮긴 선수(132명)는 상관이 0.15 까지 떨어진다. 몸보다 팀에서의 역할이 많이 담긴 값이라 게임에서의 효과도 작게 둔다
부상으로 나간 교체는 세지 않는다. 선발이 적으면 50 쪽으로 당기고, MIN_STARTS 보다 적으면 화면이 '추정'으로 적는다.
골키퍼는 전원이 끝까지 뛰어(99%) 재지 않는다. OVR 과의 상관은 0.25 — 주전일수록 조금 높지만, 잘하는 선수라고 체력까지 높게 주는 값은 아니다.
"""
from __future__ import annotations

import math

from arena_dna import GROUP

FULL = 88.0             # 분 — 이만큼 뛰면 끝까지 뛴 것(추가 시간 직전의 교체 포함)
W_FIN, W_LOAD = 0.7, 0.3
SHRINK = 25.0           # 선발 수 — 이만큼이면 절반만 믿는다(시즌 사이 상관 0.41 에서 거꾸로)
TEAM_K = 30.0           # 같은 팀 동료의 몫 — 동료 선발이 이만큼이면 절반
POOL = 12               # 선발 — 자리 평균·표준편차를 재는 무리
MIN_STARTS = 10         # 이보다 적으면 추정
SPREAD = 22.0           # 표준점수 1 = 22 — 선발이 많은 선수끼리 표준편차가 15 안팎이 되게
LO, HI = 5, 95


def _yes(v) -> bool:
    return str(v) in ("1", "1.0", "True", "true")


def _eid(v) -> str:
    s = str(v)
    return s[:-2] if s.endswith(".0") else s


def _pid(v) -> int | None:
    try:
        x = float(v)
    except (TypeError, ValueError):
        return None
    return int(x) if math.isfinite(x) and x > 0 else None


class Starts:
    """선수 → 선발 경기들. 번호(TM)로 묶어 리그를 옮긴 선수도 지난 시즌이 이어진다. read = datastore.read_table, norm = positions.norm_name."""

    def __init__(self, read, leagues, seasons, norm):
        self.rows: dict[object, list[tuple]] = {}        # 열쇠 → [(시즌, 팀, 날짜, 뛴 분, 부상 교체)]
        self.games: dict[tuple[str, str], list[str]] = {}      # (시즌, 팀) → 교체 기록이 있는 경기 날짜들
        self.key: dict[tuple[str, str], object] = {}
        seen: set[tuple] = set()
        for y in seasons:
            for lg in leagues:
                f = read("players_full", league=lg, season=y)
                ids: dict[str, object] = {}
                if f is not None and "norm_key" in f.columns:
                    for k, t in zip(f["norm_key"].astype(str), f["tm_id"] if "tm_id" in f.columns else [None] * len(f)):
                        ids[k] = _pid(t) or f"{lg}|{k}"
                        self.key.setdefault((lg, k), ids[k])
                for a, b in (("espn_lineups", "espn_subs"), ("espn_lineups_cups", "espn_subs_cups")):
                    lu, su = read(a, league=lg, season=y), read(b, league=lg, season=y)
                    if lu is None or su is None or lu.empty or su.empty:
                        continue
                    src = su["player_out_src"] if "player_out_src" in su.columns else su["player_out"]      # 이름을 정리하기 전 원문에 부상 표시가 있다
                    off, known = {}, set()
                    for e, h, m, p, s in zip(su["event_id"], su["home_away"], su["minute_sec"], su["player_out"].astype(str), src.astype(str)):
                        e = _eid(e)
                        known.add(e)
                        if m == m:
                            off[(e, h, norm(p.split(" because of")[0]))] = (float(m) / 60, "injury" in s)
                    for sq, d, h, st, p, e in zip(lu["squad"].astype(str), lu["date"].astype(str), lu["home_away"], lu["starter"], lu["player"].astype(str), lu["event_id"]):
                        e = _eid(e)
                        if e not in known:
                            continue
                        if (e, sq) not in seen:
                            seen.add((e, sq))
                            self.games.setdefault((y, sq), []).append(d[:10])
                        k = ids.get(norm(p))
                        if k is None or not _yes(st) or (e, k) in seen:
                            continue
                        seen.add((e, k))
                        mins, hurt = off.get((e, h, norm(p)), (90.0, False))
                        self.rows.setdefault(k, []).append((y, sq, d[:10], mins, hurt))

    def of(self, league: str, key: str, tm_id=None) -> list[tuple]:
        return self.rows.get(_pid(tm_id) or self.key.get((league, key)), [])

    def load(self, rows: list[tuple]) -> float:
        """그 팀에서 처음 선발로 나선 날부터 — 팀 경기 시간 가운데 선발로 뛴 비율."""
        got = tot = 0.0
        for t in {(r[0], r[1]) for r in rows}:
            own = [r for r in rows if (r[0], r[1]) == t]
            first = min(r[2] for r in own)
            tot += 90.0 * sum(d >= first for d in self.games.get(t, ()))
            got += sum(min(90.0, r[3]) for r in own)
        return got / tot if tot else 0.0


def score(people: dict[str, tuple[str, list[tuple]]], load, more: dict | None = None) -> dict[str, list[int]]:
    """카드 번호 → (자리, 선발들) 을 [체력 5~95, 잰 선발 수, 그중 끝까지 뛴 수] 로. 선발이 하나도 없거나 골키퍼면 줄을 넣지 않는다.
    more = 견주는 무리(자리 평균 · 팀 동료의 몫 · 눈금)에는 넣지 않고 재기만 하는 선수(팩에 안 나오는 선수) — 이들이 늘어도 카드의 값은 그대로다."""
    def ready(who: dict) -> dict:
        got = {k: (GROUP.get(pos), [r for r in rows if not r[4]], rows) for k, (pos, rows) in who.items() if GROUP.get(pos) not in (None, "GK")}
        return {k: v for k, v in got.items() if v[1]}
    use = ready(people)
    rest = {k: v for k, v in ready(more or {}).items() if k not in use}
    out: dict[str, list[int]] = {}
    base = {}
    for g in {v[0] for v in use.values()}:
        xs = [r[3] >= FULL for v in use.values() if v[0] == g for r in v[1]]
        base[g] = sum(xs) / len(xs)
    team: dict[tuple, list[float]] = {}                  # (시즌, 팀) → [자리 평균과의 차이 합, 선발 수]
    for g, ok, _all in use.values():
        for r in ok:
            t = team.setdefault((r[0], r[1]), [0.0, 0.0])
            t[0] += (r[3] >= FULL) - base[g]
            t[1] += 1
    fin, share = {}, {}
    for k, (g, ok, rows) in {**use, **rest}.items():
        if g not in base:
            continue
        own: dict[tuple, list[float]] = {}
        for r in ok:
            t = own.setdefault((r[0], r[1]), [0.0, 0.0])
            t[0] += (r[3] >= FULL) - base[g]
            t[1] += 1
        me = k in use                                    # 팀 합에 이 선수가 들어 있으면 빼고 동료만 본다
        fin[k] = sum(s - n * (ts - s * me) / (tn - n * me + TEAM_K) for t, (s, n) in own.items() for ts, tn in (team.get(t, (0.0, 0.0)),)) / len(ok)
        share[k] = load(rows)

    def scale(vals: dict[str, float], ks: list[str]) -> tuple[float, float]:
        m = sum(vals[k] for k in ks) / len(ks)
        return m, math.sqrt(sum((vals[k] - m) ** 2 for k in ks) / len(ks))
    for g in base:
        ks = [k for k, v in use.items() if v[0] == g and len(v[1]) >= POOL]
        if len(ks) < 12:
            continue
        (mf, sf), (ml, sl) = scale(fin, ks), scale(share, ks)
        mix = {k: W_FIN * (fin[k] - mf) / (sf or 1) + W_LOAD * (share[k] - ml) / (sl or 1) for k, v in {**use, **rest}.items() if v[0] == g}
        m, sd = scale(mix, ks)
        for k, v in mix.items():
            ok = (use.get(k) or rest[k])[1]
            n = len(ok)
            out[k] = [int(max(LO, min(HI, round(50 + SPREAD * (v - m) / (sd or 1) * n / (n + SHRINK))))), n, sum(r[3] >= FULL for r in ok)]
    return out
