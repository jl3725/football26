"""
경기별 평점 — 여러 원천 평균 → data/match_ratings_{리그}_{시즌}.csv. LAST 5·SEASON LOG·TOP RATED·JUST PLAYED·출전 부담이 읽는다.

2026-12-21 사용자: '인카피에 어제 잘했는데 평점이 안 보인다 · 평점은 평균이라 하지 않았나 · 다른 원천 제대로 찾아봐 달라'.
경기별 화면은 FotMob 경기별 기록 하나만 읽었는데 FotMob API 가 12월 초 막혀(src/fetch_fotmob_ratings — 401 서명 요구 → 403 봇 확인)
11/29 이후 평점이 비었다. 시즌 평점(src/rating_blend)과 같은 원칙으로 경기별 평점도 원천 평균으로 바꾼다.

원천(있는 것만 — 파일이 없으면 그 원천은 건너뜀)
  fm     data/fotmob_match_ratings_*   FotMob(막히기 전 경기 · 컵·유럽 포함) — 척도 기준(fm_to_ss 로 Sofascore 척도)
  s365   data/s365_match_ratings_*     365Scores(클라우드, 14개 리그 리그 경기)
  sofa   data/sofa_match_ratings_*     Sofascore(이 PC — 클라우드는 막힘, 14개 리그 + 컵·유럽), 기준 척도라 그대로
  fpl    data/fpl_match_bps_*          FPL BPS(EPL, Opta 기반 경기력 점수)
  fanta  data/fanta_votes_*            판타칼초 평점(세리에A, 편집부)
척도: 원천마다 '같은 선수·같은 경기'에 FotMob(또는 그것이 없으면 이미 맞춘 원천 평균)이 있는 짝으로 라인(GK·DEF·MID·ATT)별 평균·편차를
맞춰 Sofascore 척도로 옮긴다(표본이 모자라면 리그 전체, 그래도 모자라면 그 원천은 뺀다 — 365 는 rating_blend 기본값).
경기 = (날짜 ±1일, 팀, 선수). 선수 이름은 FotMob 이름이 있으면 그 이름·번호로(최근 폼이 FotMob 번호로 묶는다), 없으면 우리 선수 표 이름.
열은 FotMob 경기별 표와 같은 꼴 — rating 은 FotMob 척도(읽는 쪽이 fm_to_ss 로 다시 옮긴다) + rating_ss · n_src · srcs.

    python src/match_ratings.py [--league EPL]
"""
from __future__ import annotations

import argparse
import datetime as dt
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
from leagues import LEAGUES, data_path  # noqa: E402
from rating_blend import FM_MU, FM_SD, S365_MU, S365_REF_MU, S365_REF_SD, S365_SD, SS_MU, SS_SD, fm_to_ss  # noqa: E402

OUT_COLS = ["match_id", "date", "comp_code", "squad", "opponent", "home_away", "fotmob_id", "player", "minutes", "rating",
            "goals", "assists", "xg", "rating_ss", "n_src", "srcs", "comp_name"]
# 순서 = 척도 맞추는 순서 — Sofascore 가 기준 척도라 먼저(그대로 넣는다), 나머지는 FotMob·Sofascore 와 겹치는 경기로 맞춘다
SOURCES = (("sofa", "sofa_match_ratings"), ("s365", "s365_match_ratings"), ("fpl", "fpl_match_bps"), ("fanta", "fanta_votes"))
NATIVE = {"sofa"}                       # 이미 Sofascore 척도 — 맞추지 않는다
REQUIRE_KNOWN = {"fanta"}               # 출전 시간이 없어 지문으로 못 맞춘다 — 우리 선수 표·FotMob 이름과 맞은 줄만
CAL_N_LINE, CAL_N_POOL = 40, 60          # 라인별 짝 표본 · 리그 전체 짝 표본(경기 단위라 시즌 평점 쪽보다 크게)
DEFAULT = {"s365": (S365_MU, S365_SD, S365_REF_MU, S365_REF_SD), "sofa": (SS_MU, SS_SD, SS_MU, SS_SD)}
LINES = ("GK", "DEF", "MID", "ATT")


def ss_to_fm(x):
    """Sofascore 척도 → FotMob 척도(fm_to_ss 의 거꾸로)."""
    return FM_MU + (x - SS_MU) * FM_SD / SS_SD


def _read(stem: str, league: str) -> pd.DataFrame | None:
    p = data_path(stem, league)
    if not p.exists():
        return None
    try:
        d = pd.read_csv(p, dtype={"match_id": str})
    except (OSError, ValueError):
        return None
    return d if not d.empty else None


def _lines(league: str) -> dict[tuple[str, str], str]:
    """(팀, 이름 정규) → 라인 — 우리 선수 표(포지션)."""
    import ratings_v3 as rv3  # noqa: PLC0415
    from rumor_map import norm  # noqa: PLC0415
    try:
        pf = pd.read_csv(data_path("players_full", league))
    except (OSError, ValueError):
        return {}
    return {(str(r.get("squad")), norm(r.get("player"))): rv3.line_of_row(r) for r in pf.to_dict("records")}


def _names(league: str) -> dict[str, list[str]]:
    try:
        pf = pd.read_csv(data_path("players_full", league), usecols=["squad", "player"])
    except (OSError, ValueError):
        return {}
    out: dict[str, list[str]] = {}
    for s, p in zip(pf["squad"].astype(str), pf["player"].astype(str)):
        out.setdefault(s, []).append(p)
    return out


TRANSLIT_MIN, TRANSLIT_GAP = 0.85, 0.08


def _translit(raw: str, names: list[str]) -> str | None:
    """음역 차이(Yegor Yarmolyuk ↔ Yehor Yarmoliuk) — 같은 팀 이름 중 글자 유사도가 0.85 이상이고 다음 후보보다 0.08 넘게
    앞설 때만. 같은 팀 다른 선수끼리 0.85 를 넘는 쌍은 14개 리그에 1쌍(Miguel·Mikel Rodríguez, 2026-12-21) — 간격으로 거른다."""
    from difflib import SequenceMatcher  # noqa: PLC0415
    from unidecode import unidecode  # noqa: PLC0415
    a = unidecode(str(raw)).lower()
    sc = sorted(((SequenceMatcher(None, a, unidecode(n).lower()).ratio(), n) for n in set(names)), reverse=True)
    if sc and sc[0][0] >= TRANSLIT_MIN and (len(sc) == 1 or sc[0][0] - sc[1][0] > TRANSLIT_GAP):
        return sc[0][1]
    return None


def _name_compat(a: str, b: str) -> bool:
    """두 표기가 같은 사람일 수 있나 — 성(마지막 낱말)이 상대 이름에 있고 약자 머리글이 맞거나(H. Freimann ↔ Bung Hua Freimann,
    형 Bung Meng 은 아님), 글자 유사도 0.7 이상(Manex Guibelalde ↔ Manex Gibelalde Mújika)."""
    from difflib import SequenceMatcher  # noqa: PLC0415
    from unidecode import unidecode  # noqa: PLC0415
    s = _surname_compat(a, b)
    if s is not None:
        return s
    ta, tb = (_toks(x) for x in (a, b))
    # 성 표기가 갈림(음역) — 첫 머리글이 같고 글자 유사도 0.7 이상
    return bool(ta and tb) and ta[0][:1] == tb[0][:1] and SequenceMatcher(None, " ".join(ta), " ".join(tb)).ratio() >= 0.7


def _toks(x: str) -> list[str]:
    from unidecode import unidecode  # noqa: PLC0415
    return [t.rstrip(".") for t in unidecode(str(x)).lower().replace("-", " ").split()]


def _surname_compat(a: str, b: str) -> bool | None:
    """성(마지막 낱말)이 상대 이름에 있으면 이름(앞 낱말)끼리 어울리는가 — 약자는 머리글(Jo. ↔ Josep), 한쪽에 이름이 없어도 됨.
    성이 안 겹치면 None(판단 못 함)."""
    ta, tb = _toks(a), _toks(b)
    if not ta or not tb:
        return None
    for x, y in ((ta, tb), (tb, ta)):
        if len(x[-1]) >= 3 and x[-1] in y:
            gx, gy = x[:-1], [t for t in y if t != x[-1]]
            return not gx or not gy or any(p.startswith(q) or q.startswith(p) for p in gx for q in gy)
    return None


def _by_initial(raw: str, names: list[str]) -> str | None:
    """성이 겹치는 같은 팀 이름 중 이름 머리글까지 맞는 것이 하나뿐이면 그것(Jo. Martinez → Josep Martínez, L. Martinez → Lautaro)."""
    hits = [n for n in set(names) if _surname_compat(raw, n)]
    return hits[0] if len(hits) == 1 else None


def _merge_fingerprint(rows: dict, known: set[str]) -> int:
    """이름으로 못 맞춘 같은 경기 두 줄(원천이 겹치지 않음) — 표기가 어울리고(_name_compat) 출전 시간이 ±3분이며 서로가 유일한
    짝이면 한 사람. 365 는 약자(H. Freimann), Sofascore 는 전체 이름(Bung Hua Freimann)이고 우리 선수 표에 없는 유망주라
    이름 규칙이 못 잡는다(출전 시간 지문 — src/live_roster 와 같은 생각). 남길 이름 = 우리 선수 표에 있는 쪽 → 긴 쪽."""
    groups: dict[tuple[str, str], list[tuple]] = {}
    for k in rows:
        groups.setdefault((k[0], k[1]), []).append(k)
    n = 0

    def mins(k):
        return pd.to_numeric(rows[k].get("minutes"), errors="coerce")

    for keys in groups.values():
        if len(keys) < 2:
            continue

        def partners(k, pool):
            m = mins(k)
            return [o for o in pool if o != k and o in rows and not set(rows[k]["_src"]) & set(rows[o]["_src"])
                    and not (k[2] in known and o[2] in known)             # 둘 다 우리 선수 표 이름 = 다른 사람
                    and m == m and mins(o) == mins(o) and abs(m - mins(o)) <= 3 and _name_compat(k[2], o[2])]
        for k in list(keys):
            if k not in rows:
                continue
            ps = partners(k, keys)
            if len(ps) != 1 or partners(ps[0], keys) != [k]:
                continue
            keep, drop = sorted((k, ps[0]), key=lambda x: (x[2] not in known, -len(x[2])))
            for src, v in rows[drop]["_src"].items():
                rows[keep]["_src"].setdefault(src, v)
            for c in ("fotmob_id", "goals", "assists", "opponent", "home_away", "comp_code", "comp_name"):
                v = rows[keep].get(c)
                if v is None or v == "" or (isinstance(v, float) and v != v):
                    rows[keep][c] = rows[drop].get(c)
            del rows[drop]
            n += 1
    return n


def _merge_season_names(rows: dict, known: set[str]) -> list[tuple[str, str, str]]:
    """원천마다 이름이 아예 다른 한 사람(Rodri ↔ Rodrigo Alonso, Juan Hernández ↔ Cucho) — 한 경기로는 모르지만 시즌으로는 보인다:
    같은 경기 3번 이상 함께 나오는데 원천이 한 번도 안 겹치고 출전 시간이 매번 ±3분 같다. 서로가 유일한 짝일 때만(여럿이면 이름
    조각이 이어지는 하나), 이름이 안 이어지면 90분이 아닌 경기가 2번 이상 맞아야(풀타임만 뛴 두 사람은 우연히 같다).
    갈라진 채 두면 평점 평균도 원천이 빠지고 선수 표에 같은 사람이 두 줄 생긴다(2026-12-23 포르투갈). [(팀, 남긴 이름, 지운 이름)]."""
    from live_roster import _name_kin  # noqa: PLC0415
    by_sq: dict[str, dict[str, dict[str, tuple]]] = {}
    for k in rows:
        by_sq.setdefault(k[1], {}).setdefault(k[2], {})[k[0]] = k
    done = []
    for sq, names in by_sq.items():
        mins = {n: {d: pd.to_numeric(rows[k].get("minutes"), errors="coerce") for d, k in ds.items()} for n, ds in names.items()}

        def twin(a: str, b: str) -> bool:
            sh = [d for d in names[a] if d in names[b]]
            if len(sh) < 3 or len(sh) < 0.8 * min(len(names[a]), len(names[b])) or (a in known and b in known):
                return False
            if any(set(rows[names[a][d]]["_src"]) & set(rows[names[b][d]]["_src"]) for d in sh):
                return False
            if not all(abs(mins[a][d] - mins[b][d]) <= 3 for d in sh):          # NaN 은 거짓
                return False
            return _name_kin(a, b) or sum(mins[a][d] < 88 for d in sh) >= 2
        part = {a: [b for b in names if b != a and twin(a, b)] for a in names if len(names[a]) >= 3}

        def only(a: str) -> str | None:
            ps = part.get(a, [])
            if len(ps) > 1:
                ps = [b for b in ps if _name_kin(a, b)]
            return ps[0] if len(ps) == 1 else None
        for a in list(part):
            b = only(a)
            if b is None or only(b) != a or a not in names or b not in names:
                continue
            keep, drop = sorted((a, b), key=lambda x: (x not in known, -len(names[x]), -len(x)))
            for d, k in list(names[drop].items()):
                row = rows.pop(k)
                if d not in names[keep]:
                    nk = (k[0], k[1], keep)
                    rows[nk] = {**row, "player": keep}
                    names[keep][d] = nk
                    continue
                tgt = rows[names[keep][d]]
                for src, v in row["_src"].items():
                    tgt["_src"].setdefault(src, v)
                for c, v in row.items():
                    if c not in ("_src", "player") and (tgt.get(c) is None or tgt.get(c) == "" or tgt.get(c) != tgt.get(c)):
                        tgt[c] = v
            fid = next((rows[k].get("fotmob_id") for k in names[keep].values() if rows[k].get("fotmob_id") == rows[k].get("fotmob_id")
                        and rows[k].get("fotmob_id")), None)
            for k in names[keep].values():
                if fid and (not rows[k].get("fotmob_id") or rows[k].get("fotmob_id") != rows[k].get("fotmob_id")):
                    rows[k]["fotmob_id"] = fid
            names.pop(drop)
            done.append((sq, keep, drop))
    return done


def _fit(x: pd.Series, y: pd.Series, lines: pd.Series, default=None) -> dict[str, tuple[float, float, float, float]] | None:
    """원천 값 x → 기준 y 의 라인별 (x 평균, x 편차, y 평균, y 편차). 표본이 모자라면 리그 전체 → 기본값 → None."""
    ok = x.notna() & y.notna()
    if ok.sum() >= CAL_N_POOL:
        pooled = (float(x[ok].mean()), float(x[ok].std()), float(y[ok].mean()), float(y[ok].std()))
    elif default is not None:
        pooled = default
    else:
        return None
    out = {}
    for ln in LINES:
        k = ok & (lines == ln)
        out[ln] = (float(x[k].mean()), float(x[k].std()), float(y[k].mean()), float(y[k].std())) if k.sum() >= CAL_N_LINE else pooled
    return out


def _apply(x: float, ln: str, cal: dict) -> float | None:
    mu, sd, rmu, rsd = cal.get(ln) or cal["MID"]
    if x != x or not sd or sd != sd or sd <= 0:
        return None
    return rmu + (x - mu) * rsd / sd


def build(league: str, quiet: bool = False) -> pd.DataFrame:
    """그 리그의 경기별 평점 합본(원천 평균). 원천이 하나도 없으면 빈 표."""
    import live_roster as lr  # noqa: PLC0415
    from rumor_map import norm  # noqa: PLC0415
    from season_totals import league_code  # noqa: PLC0415
    code = league_code(league)
    line_of = _lines(league)
    canon = _names(league)
    known = {n for ns in canon.values() for n in ns}
    rows: dict[tuple[str, str, str], dict] = {}        # (날짜, 팀, 선수) → 합칠 행
    _ln: dict[tuple[str, str], str] = {}

    def line(sq: str, name: str) -> str:
        """라인 — 이름 그대로 없으면 같은 팀 우리 선수 표 이름으로 맞춰서(FotMob·365 표기가 다를 때)."""
        k = (sq, name)
        if k not in _ln:
            hit = line_of.get((sq, norm(name)))
            if hit is None:
                c = lr.match_in_squad(name, canon.get(sq, []))
                hit = line_of.get((sq, norm(c))) if c else None
            _ln[k] = hit or "MID"
        return _ln[k]
    by_player: dict[tuple[str, str], list[str]] = {}   # (팀, 선수) → 날짜들(±1일 맞추기)

    def key_for(date: str, squad: str, player: str, fuzzy: bool = True) -> tuple[str, str, str]:
        """같은 경기 열쇠 — 다른 원천은 날짜 ±1일(원천마다 자정 넘는 경기 날짜가 다르다), FotMob 끼리는 같은 날짜만."""
        seen = by_player.get((squad, player), [])
        if date in seen:
            return (date, squad, player)
        for d in seen if fuzzy else ():
            if abs((dt.date.fromisoformat(d) - dt.date.fromisoformat(date)).days) <= 1:
                return (d, squad, player)
        by_player.setdefault((squad, player), []).append(date)
        return (date, squad, player)

    fm = _read("fotmob_match_ratings", league)
    fm_names: dict[str, list[str]] = {}
    fm_id: dict[tuple[str, str], str] = {}
    if fm is not None:
        for sq, pl in zip(fm["squad"].astype(str), fm["player"].astype(str)):
            if pl not in fm_names.setdefault(sq, []):
                fm_names[sq].append(pl)
    _nm: dict[tuple[str, str], str] = {}

    def resolve(sq: str, raw: str) -> str:
        """같은 사람 한 이름 — 우리 선수 표 이름(화면이 쓰는 이름) → FotMob 이름 → 원천 이름 그대로. FotMob 표 안에서도
        경기마다 표기가 갈려(Milos/Miloš Kerkez, Djordje Petrovic/Petrović — 2026-12-21) FotMob 행도 여기로 모은다."""
        k = (sq, raw)
        if k not in _nm:
            _nm[k] = lr.match_in_squad(raw, canon.get(sq, [])) or lr.match_in_squad(raw, fm_names.get(sq, [])) \
                or _by_initial(raw, canon.get(sq, [])) or _translit(raw, canon.get(sq, [])) or raw
        return _nm[k]
    if fm is not None:
        for r in fm.to_dict("records"):
            rt = pd.to_numeric(r.get("rating"), errors="coerce")
            sq, d = str(r.get("squad")), str(r.get("date"))[:10]
            pl = resolve(sq, str(r.get("player")))
            fid = str(r.get("fotmob_id") or "").replace(".0", "")
            if fid and fid != "nan":
                fm_id[(sq, pl)] = fid
            k = key_for(d, sq, pl, fuzzy=False)
            rows[k] = {**{c: r.get(c) for c in OUT_COLS if c in r}, "date": k[0], "player": pl,
                       "_src": {"fm": float(fm_to_ss(rt))} if rt == rt and rt > 0 else {}}
    # 다른 원천 — 이름을 FotMob 이름(있으면) → 우리 선수 표 이름으로 맞추고, FotMob 과 겹치는 경기로 척도를 맞춘다
    for src, stem in SOURCES:
        t = _read(stem, league)
        if t is None or not {"date", "squad", "player", "rating"} <= set(t.columns):
            continue
        recs = []
        for r in t.to_dict("records"):
            sq, raw, d = str(r.get("squad")), str(r.get("player")), str(r.get("date"))[:10]
            x = pd.to_numeric(r.get("rating"), errors="coerce")
            if not d or x != x:
                continue
            name = resolve(sq, raw)
            if src in REQUIRE_KNOWN and name not in known and name not in fm_names.get(sq, []):
                continue
            recs.append((d, sq, name, float(x), r))
        if not recs:
            continue
        # 척도 맞추기 짝: 이미 있는 행(FotMob·앞서 넣은 원천)의 평균 ↔ 이 원천 값
        xs, ys, ls = [], [], []
        for d, sq, name, x, _ in recs:
            for dd in by_player.get((sq, name), []):
                if abs((dt.date.fromisoformat(dd) - dt.date.fromisoformat(d)).days) <= 1:
                    ref = rows.get((dd, sq, name), {}).get("_src") or {}
                    if ref:
                        xs.append(x)
                        ys.append(sum(ref.values()) / len(ref))
                        ls.append(line(sq, name))
                    break
        if src in NATIVE:
            cal = {ln: DEFAULT[src] for ln in LINES}
        else:
            cal = _fit(pd.Series(xs, dtype=float), pd.Series(ys, dtype=float), pd.Series(ls, dtype=object), DEFAULT.get(src))
        if cal is None:
            print(f"  [{league}] {src}: 겹치는 경기 {len(xs)} — 척도를 못 맞춰 뺌")
            continue
        if len(xs) >= 10 and not quiet:                  # 원천 품질 — 기준(FotMob·앞 원천 평균)과의 상관(로그로 매일 보인다)
            r = pd.Series(xs, dtype=float).corr(pd.Series(ys, dtype=float))
            print(f"    [{league}] {src}: 겹친 선수-경기 {len(xs)} · 기준과 상관 {r:.2f}")
        for d, sq, name, x, r in recs:
            v = _apply(x, line(sq, name), cal)
            if v is None:
                continue
            k = key_for(d, sq, name)
            cc = str(r.get("comp_code") or "")        # Sofascore 는 컵·유럽 대회도(대회 코드가 있다), 365 는 리그 경기만
            row = rows.setdefault(k, {"match_id": f"{src}:{r.get('match_id') or ''}", "date": k[0],
                                      "comp_code": cc if cc and cc != "nan" else code,
                                      "squad": sq, "opponent": r.get("opponent"), "home_away": r.get("home_away"),
                                      "fotmob_id": fm_id.get((sq, name)), "player": name, "minutes": r.get("minutes"),
                                      "comp_name": r.get("comp_name"), "_src": {}})
            row["_src"][src] = v
            if pd.isna(pd.to_numeric(row.get("minutes"), errors="coerce")) and r.get("minutes") is not None:
                row["minutes"] = r.get("minutes")
            # 골·도움 — 원천에 있으면(Sofascore) FotMob 행이 없는 경기에 채운다(없으면 아래 ESPN 이벤트)
            g = pd.to_numeric(r.get("goals"), errors="coerce")
            if g == g and pd.isna(pd.to_numeric(row.get("goals"), errors="coerce")):
                a_ = pd.to_numeric(r.get("assists"), errors="coerce")
                row["goals"], row["assists"] = int(g), int(a_) if a_ == a_ else 0
    _merge_fingerprint(rows, known)
    twins = _merge_season_names(rows, known)
    if twins and not quiet:
        print(f"    [{league}] 이름이 다른 같은 선수 {len(twins)}쌍: " + ", ".join(f"{k}={d}" for _, k, d in twins[:8]))
    # 골·도움 — FotMob 행에만 있다. 나머지는 ESPN 경기 이벤트(같은 날 ±1 · 같은 팀 · 이름 규칙)로 채운다(LAST 5 공격포인트·활약 알림)
    ev = _read("match_events", league)
    gl: dict[tuple[str, str], dict[str, list[int]]] = {}
    if ev is not None and {"date", "squad", "player", "type"} <= set(ev.columns):
        for d, sq, pl, ty in zip(ev["date"].astype(str), ev["squad"].astype(str), ev["player"].astype(str), ev["type"].astype(str)):
            c = gl.setdefault((d[:10], sq), {}).setdefault(pl, [0, 0])
            c[0] += ty in ("goal", "pen")
            c[1] += ty == "assist"
    for (d, sq, name), row in rows.items():
        if not pd.isna(pd.to_numeric(row.get("goals"), errors="coerce")):
            continue
        g = a = 0
        for k in (-1, 0, 1):
            day = (dt.date.fromisoformat(d) + dt.timedelta(days=k)).isoformat()
            evs = gl.get((day, sq))
            if evs:
                hit = lr.match_in_squad(name, list(evs))
                if hit:
                    g, a = evs[hit]
                break
        row["goals"], row["assists"] = g, a
    out = []
    for row in rows.values():
        srcs = row.pop("_src", {})
        if not srcs:
            continue
        ss = sum(srcs.values()) / len(srcs)
        fm_r = min(10.0, max(3.0, float(ss_to_fm(ss))))     # FotMob 척도 3~10(아주 드문 경기에서 척도 변환이 10을 넘는다)
        out.append({**{c: row.get(c) for c in OUT_COLS}, "rating_ss": round(ss, 3), "rating": round(fm_r, 2),
                    "n_src": len(srcs), "srcs": "|".join(sorted(srcs))})
    if not out:
        return pd.DataFrame(columns=OUT_COLS)
    return _one_key_per_match(pd.DataFrame(out, columns=OUT_COLS)).sort_values(["date", "squad", "player"])


def _one_key_per_match(df: pd.DataFrame) -> pd.DataFrame:
    """한 팀 한 경기 = 날짜 하나·경기 번호 하나. 원천마다 자정 넘는 경기 날짜와 경기 번호가 달라, 한 원천에만 있는 교체 선수 줄이
    옆 날짜·다른 번호로 남으면 '팀 경기 수'(관심 선수 결장 세기 등)가 늘었다 — 이웃 날짜(±1)의 더 큰 묶음으로 옮기고 번호는 가장 많은 것."""
    df = df.copy()
    cnt = df.groupby(["squad", "date"]).size()
    move = {}
    for (sq, d), n in cnt.items():
        for k in (-1, 1):
            nb = (dt.date.fromisoformat(str(d)) + dt.timedelta(days=k)).isoformat()
            if cnt.get((sq, nb), 0) > n:
                move[(sq, d)] = nb
                break
    if move:
        df["date"] = [move.get((s, d), d) for s, d in zip(df["squad"], df["date"])]
    df["match_id"] = df["match_id"].astype(str)
    # 대회 코드도 경기 하나에 하나 — 365 는 리그 코드만 적어, 365 에만 있는 교체 선수 줄이 MLS 결승(플레이오프)에서 리그 경기로 셌다
    for col in [c for c in ("match_id", "comp_code") if c in df.columns]:
        mode = df.groupby(["squad", "date"])[col].agg(lambda s: s.astype(str).value_counts().index[0])
        df[col] = [mode[(s, d)] for s, d in zip(df["squad"], df["date"])]
    return df.sort_values("n_src", ascending=False).drop_duplicates(["date", "squad", "player"])


def main(argv=None) -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser()
    ap.add_argument("--league")
    a = ap.parse_args(argv)
    n = 0
    for lg in [a.league] if a.league else list(LEAGUES):
        df = build(lg)
        if df.empty:
            continue
        df.to_csv(data_path("match_ratings", lg), index=False, encoding="utf-8", lineterminator="\n")
        last = df["date"].astype(str).max()
        multi = int((df["n_src"] > 1).sum())
        print(f"  {lg:18} 경기별 평점 {len(df)}줄 · 원천 2곳+ {multi} · 마지막 {last} · 원천 {sorted(set('|'.join(df['srcs']).split('|')))}")
        n += 1
    return 0 if n else 1


if __name__ == "__main__":
    raise SystemExit(main())
