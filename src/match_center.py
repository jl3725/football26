"""
매치 센터 — 일정(schedule_full)에서 '다음 경기'와 '이번 주 빅매치'를 골라낸다.

새 수집은 없다: 클라우드 daily_data 가 매일 ESPN 에서 8개 리그 + 유럽대회·국내컵 전 일정을 받고
(fetch_schedule.py, 킥오프 UTC 시각 포함), 여기서는 그 표를 경기 단위로 묶어 한국 시간·순위·폼·전력을
붙이고 빅매치 점수를 매긴다. 순수 계산만 — 데이터 읽기·로고는 API 가 넘겨준다.

빅매치 점수(높을수록 큰 경기) — API 는 35 이상을 빅매치로 쓴다(챔스 가산 30 만으로는 안 됨)
  대회   챔피언스리그 +30 · 유로파 +15 · 컨퍼런스 +6 · 국내컵 −10(강팀끼리가 아니면 묻히게)
  순위   같은 리그 둘 다 2위 안 +40('1위 경쟁') · 4위 안 +25 · 6위 안 +12('상위권 맞대결')
  전력   두 팀 평균 팀 OVR 이 78 을 넘는 만큼 ×2 (두 팀 모두 84+ 면 '강팀 대결')
"""
from __future__ import annotations

import math
import datetime as dt
import re

from leagues import LEAGUE_CODES

KST = dt.timezone(dt.timedelta(hours=9))
_WD = "월화수목금토일"
COMP_LABEL = {"uefa.champions": "챔피언스리그", "uefa.europa": "유로파리그", "uefa.europa.conf": "컨퍼런스리그"}


def kst_of(kickoff: str, date: str) -> dt.datetime | None:
    """UTC ISO('2026-10-18T14:00Z') → 한국 시각. 시각이 없으면(예전 데이터) 날짜만으로 정오 가정."""
    s = str(kickoff or "").strip()
    try:
        if s:
            return dt.datetime.fromisoformat(s.replace("Z", "+00:00")).astimezone(KST)
        return dt.datetime.fromisoformat(str(date)[:10]).replace(hour=12, tzinfo=KST)
    except ValueError:
        return None


def kst_label(t: dt.datetime | None, has_time: bool = True) -> str:
    if t is None:
        return ""
    base = f"{t.month}/{t.day}({_WD[t.weekday()]})"
    return f"{base} {t:%H:%M}" if has_time else base


_FORM_IDX: dict = {}      # id(rows) → (rows, {팀: [W/D/L …]}) — rows 를 붙잡아 두어 id 가 다른 표에 재사용되지 않게


def _form_index(rows) -> dict:
    """같은 경기 표의 팀별 리그 결과(날짜순) — 한 번 만들어 둔다. 일정 화면이 경기마다 recent_form 을 불러
    표 전체를 수백 번 거르던 것(리그 홈 일정 234번, 2026-10-22 성능 점검). 표는 읽기 전용으로 쓴다."""
    hit = _FORM_IDX.get(id(rows))
    if hit is not None and hit[0] is rows:
        return hit[1]
    t = rows[(rows["status"] == "completed") & rows["comp_code"].astype(str).isin(LEAGUE_CODES)]
    idx = {sq: [r for r in g["result"].astype(str).tolist() if r in ("W", "D", "L")]
           for sq, g in t.sort_values("date", kind="stable").groupby("squad", sort=False)}
    if len(_FORM_IDX) >= 32:
        _FORM_IDX.clear()
    _FORM_IDX[id(rows)] = (rows, idx)
    return idx


def recent_form(rows, team: str, n: int = 5) -> list[str]:
    """리그 경기 최근 n 결과(W/D/L, 오래된 → 최근)."""
    if rows is None or rows.empty:
        return []
    return _form_index(rows).get(team, [])[-n:]


DERBY_BONUS = 20   # 위키 라이벌·더비(같은 리그) — 등급 가중 밖. TIER 2 상위권 더비(갈라타사라이–페네르바체)가 빅매치에 남게


_RIVALS: dict = {"mtime": None, "data": {}}


def _rivals() -> dict[str, list[str]]:
    """data/club_rivals.json — 경기마다 부르므로 파일이 바뀔 때만 다시 읽는다."""
    try:
        import club_rivals  # noqa: PLC0415
        mt = club_rivals.OUT.stat().st_mtime if club_rivals.OUT.exists() else 0
        if _RIVALS["mtime"] != mt:
            _RIVALS.update(mtime=mt, data=club_rivals.load())
        return _RIVALS["data"]
    except Exception:  # noqa: BLE001
        return {}


def big_score(m: dict, rivals: dict[str, list[str]] | None = None) -> tuple[int, list[str]]:
    """빅매치 점수 — 대회 가산 + (순위 맞대결 + 두 팀 전력) × 리그 등급 가중 + 더비 가점.
    리그 등급 가중(league_level.hub_weight): 13개 리그로 늘리자 챔피언십 1·2위전이 EPL 경기보다 위로 올라왔다(2026-10-23)."""
    code = str(m.get("comp_code") or "")
    h, a = m["home"], m["away"]
    score, tags = 0, []
    league_part = 0.0
    if code == "uefa.champions":          # 대회명은 카드 머리에 있으므로 태그로 반복하지 않는다
        score += 30
    elif code == "uefa.europa":
        score += 15
    elif code == "uefa.europa.conf":
        score += 6
    elif code not in LEAGUE_CODES:
        score -= 10
    hr, ar = h.get("rank"), a.get("rank")
    same = bool(h.get("league")) and h.get("league") == a.get("league")
    if hr and ar and same:
        if hr <= 2 and ar <= 2:
            league_part += 40; tags.append("1위 경쟁")
        elif hr <= 4 and ar <= 4:
            league_part += 25; tags.append("상위권 맞대결")
        elif hr <= 6 and ar <= 6:
            league_part += 12; tags.append("상위권 맞대결")
    ho, ao = h.get("ovr"), a.get("ovr")
    if ho and ao:
        s = (ho + ao) / 2
        league_part += max(0.0, s - 78) * 2
        if min(ho, ao) >= 84:                # 평균이 아니라 둘 다 — 15위 대 2위가 '강팀 대결'로 뜨지 않게
            tags.append("강팀 대결")
    w = 1.0
    if code in LEAGUE_CODES and same:
        import league_level as ll  # noqa: PLC0415
        w = ll.hub_weight(h.get("league"))
    score += league_part * w
    if same:
        riv = rivals if rivals is not None else _rivals()
        if a.get("team") in (riv.get(h.get("team")) or []) or h.get("team") in (riv.get(a.get("team")) or []):
            score += DERBY_BONUS
            tags.insert(0, "라이벌전")   # 위키 라이벌·더비 — 같은 도시만이 아니라 PSG–리옹 같은 라이벌도 있어 라이벌전
    return int(round(score)), tags


def _fold_team(name) -> str:
    """경기 짝 맞추기용 팀 이름 — 라이트 리그 별칭(Rapid Vienna → Rapid Wien)을 우리 표기로, 악센트·기호 무시."""
    from unidecode import unidecode  # noqa: PLC0415
    n = str(name or "")
    try:
        import lite_league  # noqa: PLC0415
        n = lite_league.all_aliases().get(n, n)
    except Exception:  # noqa: BLE001
        pass
    return re.sub(r"[^a-z0-9]", "", unidecode(n).lower())


def _pair_key(t: dt.datetime, comp_code, home: dict, away: dict) -> str:
    """경기 id 와 무관한 두 번째 키 — 라이트 리그 일정은 FotMob 경기 id, 풀 리그는 ESPN id 라 같은 유럽·컵 경기
    (갈라타사라이–릴)가 두 리그 파일에 다른 id 로 있다(2026-10-22). 날짜·대회·두 팀으로 한 경기로 묶는다."""
    a, b = sorted((_fold_team(home.get("team")), _fold_team(away.get("team"))))
    return f"{t.date()}|{comp_code}|{a}|{b}"


def _merge_dup(seen: dict, pair: dict, key: str, pk: str, lg: str, eid: str, side: str, me: dict) -> bool:
    """이미 본 경기면 우리 쪽 행으로 그 편을 바꿔 끼우고 True. 풀 리그(ESPN id) 행을 만나면 경기 id 를 ESPN 것으로
    — 화면의 라이브 스코어가 ESPN id 로 붙는다."""
    from leagues import is_lite  # noqa: PLC0415
    hit = key if key in seen else pair.get(pk)
    if hit is None:
        return False
    seen[hit][side] = me
    if eid and not is_lite(lg) and seen[hit].get("_lite_id"):
        seen[hit]["event_id"], seen[hit]["_lite_id"] = eid, False
    return True


def _team_only(rows_by_league: dict, team: str | None, ids: dict[str, tuple[str, str]]):
    """(리그, 표) → 그 팀 경기에 필요한 행만 고르는 함수(team 이 없으면 그대로) — 자기 행 · 같은 event_id · 상대로 적힌 행(이름이나
    로고의 ESPN 팀 번호) · 같은 날 상대 팀의 행. 다른 리그 파일에만 있는 경기(엑셀시오르의 네덜란드 컵)와 경기 번호·표기가
    다른 라이트 리그 쪽 행('FC Thun' = 우리 표기 Thun)까지 있어야 전체를 읽고 합친 것과 같다(tests/test_match_center)."""
    if not team:
        return lambda df: df
    eids: set = set()
    foes: set[str] = set()
    days: set = set()
    logos = _ids_logos(rows_by_league)[1].get(team) or set()
    for df in rows_by_league.values():
        if df is None or df.empty:
            continue
        own = df[df["squad"] == team]
        if "event_id" in own.columns:
            eids |= set(own["event_id"].dropna())
        for r in own.itertuples(index=False):
            foes.add(our_opponent(r.opponent, _opp_logo(r), ids)[0])
            days.add(r.date)

    def pick(df):                                         # 글자로 바꾸지 않고 값 그대로 비교 — 팀마다 전 리그 표를 훑어서
        hit = (df["squad"] == team) | (df["opponent"] == team) | (df["squad"].isin(foes) & df["date"].isin(days))
        if eids and "event_id" in df.columns:
            hit = hit | df["event_id"].isin(eids)
        if logos and "opponent_logo" in df.columns:
            hit = hit | df["opponent_logo"].isin(logos)
        return df[hit]
    return pick


def _of_team(ms: list[dict], team: str | None) -> list[dict]:
    return [m for m in ms if team in (m["home"]["team"], m["away"]["team"])] if team else ms


def matches_from(rows_by_league: dict, today: dt.date, days: int, team: str | None = None) -> list[dict]:
    """예정 경기 → 경기 단위(중복 제거: 리그 경기는 양 팀 행, 유럽대회는 두 리그 파일에 같은 경기)."""
    end = today + dt.timedelta(days=days)
    seen: dict[str, dict] = {}
    pair: dict[str, str] = {}
    from leagues import is_lite  # noqa: PLC0415
    # 팀 지정이면 그 팀 경기(event_id)를 모든 리그 파일에서 — 상대가 다른 리그면 그쪽 파일 행이 우리 표기·리그로
    # 바꿔 끼운다(바르사 일정의 'Paris Saint-Germain' → PSG·리그1: 순위·OVR·모델 예측이 살아남, 2026-10-20 점검)
    ids = espn_id_names(rows_by_league)
    only = _team_only(rows_by_league, team, ids)
    for lg, df in rows_by_league.items():
        if df is None or df.empty:
            continue
        sub = df[df["status"] != "completed"]
        for r in only(sub).itertuples(index=False):
            eid = str(getattr(r, "event_id", "") or "")
            kickoff = getattr(r, "kickoff", "") if hasattr(r, "kickoff") else ""
            kickoff = "" if kickoff != kickoff else kickoff          # NaN
            t = kst_of(kickoff, r.date)
            if t is None or not (today <= t.date() <= end):
                continue
            me = {"team": r.squad, "league": lg}
            on, ol = our_opponent(r.opponent, _opp_logo(r), ids)
            opp = {"team": on, "league": ol, "logo_alt": _opp_logo(r)}
            home, away = (me, opp) if r.home_away == "H" else (opp, me)
            key = eid or f"{t.date()}|{home['team']}|{away['team']}"
            pk = _pair_key(t, r.comp_code, home, away)
            # 같은 경기를 상대 쪽 리그 파일에서 또 만나면 그쪽을 우리 표기·리그로 바꿔 끼운다
            # (EPL 파일의 상대는 ESPN 이름 'Paris Saint-Germain', 리그1 파일에선 우리 표기 'PSG')
            if _merge_dup(seen, pair, key, pk, lg, eid, "home" if r.home_away == "H" else "away",
                          {"team": r.squad, "league": lg}):
                continue
            seen[key] = {"event_id": eid or None, "comp_code": r.comp_code,
                         "comp": COMP_LABEL.get(r.comp_code, r.comp), "kickoff": kickoff,
                         "kst": kst_label(t, bool(kickoff)), "date": t.date().isoformat(),
                         "d_day": (t.date() - today).days, "_t": t, "home": home, "away": away, "_lite_id": is_lite(lg)}
            pair[pk] = key
    out = sorted(seen.values(), key=lambda m: m["_t"])
    for m in out:
        m.pop("_t", None)
        m.pop("_lite_id", None)
    return _of_team(out, team)


def _int(v) -> int | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if f != f else int(f)


def _opp_logo(r) -> str:
    """일정 행의 ESPN 상대 로고(우리 로고 사전에 없는 팀용 대체). 예전 파일엔 컬럼이 없다."""
    v = getattr(r, "opponent_logo", "") if hasattr(r, "opponent_logo") else ""
    return v if isinstance(v, str) and v.startswith("http") else ""


_ESPN_ID = re.compile(r"/(\d+)\.png")


# 마지막으로 만든 표 하나 — 일정 표 묶음이 같은 것이면 다시 안 만든다(팀 화면 하나가 일곱 번 만들었다, 2026-12-28).
# {'key','body'} 꼴이라 DB 가 바뀌면 live_sync.reset_caches 가 비운다
_IDS_CACHE: dict = {"key": None, "body": None}


def espn_id_names(rows_by_league: dict) -> dict[str, tuple[str, str]]:
    return _ids_logos(rows_by_league)[0]


def _ids_logos(rows_by_league: dict) -> tuple[dict[str, tuple[str, str]], dict[str, set[str]]]:
    """(ESPN 팀 id → 우리 표기·리그, 우리 표기 → 그 팀 로고 주소들)."""
    key = tuple(rows_by_league.items())                   # 표를 붙들고 있어 다른 표가 같은 번호를 받을 일이 없다
    old = _IDS_CACHE["key"]
    if old is None or len(old) != len(key) or any(a != c or b is not d for (a, b), (c, d) in zip(old, key)):
        ids = _espn_id_names(rows_by_league)
        logos: dict[str, set[str]] = {}
        for df in rows_by_league.values():
            if df is not None and not df.empty and "opponent_logo" in df.columns:
                for u in df["opponent_logo"].dropna().unique():
                    m = _ESPN_ID.search(str(u))
                    if m and m.group(1) in ids:
                        logos.setdefault(ids[m.group(1)][0], set()).add(u)
        body = (ids, logos)
        _IDS_CACHE.update(key=key, body=body)
        return body
    return _IDS_CACHE["body"]


def _espn_id_names(rows_by_league: dict) -> dict[str, tuple[str, str]]:
    """ESPN 팀 id → (우리 표기, 리그). 리그 경기 행의 상대는 우리 표기이고 로고 URL 에 ESPN id 가 있다 —
    컵·유럽 경기의 ESPN 이름('Paris Saint-Germain'·'Internazionale'·'KAA Gent')을 손 별칭 없이 우리 클럽에 잇는다."""
    out: dict[str, tuple[str, str]] = {}
    for lg, df in rows_by_league.items():
        if df is None or df.empty or "opponent_logo" not in df.columns:
            continue
        lgr = df[df["comp_code"].astype(str).isin(LEAGUE_CODES)]
        squads = set(df["squad"].astype(str))
        for opp, logo in zip(lgr["opponent"].astype(str), lgr["opponent_logo"].astype(str)):
            m = _ESPN_ID.search(logo)
            if m and opp in squads:
                out.setdefault(m.group(1), (opp, lg))
    return out


def our_opponent(name: str, logo: str, ids: dict[str, tuple[str, str]]) -> tuple[str, str | None]:
    """일정 행 상대 → (우리 표기 또는 원래 이름, 우리 리그 또는 None)."""
    m = _ESPN_ID.search(str(logo or ""))
    hit = ids.get(m.group(1)) if m else None
    return hit if hit else (name, None)


def results_from(rows_by_league: dict, today: dt.date, days: int = 3, team: str | None = None) -> list[dict]:
    """최근 끝난 경기(스코어 포함, 최신순) — matches_from 과 같은 방식으로 경기 단위 중복 제거. team = 그 팀 경기만
    (전 리그 7천 행을 다 읽고 거르던 것을 행부터 거른다)."""
    start = today - dt.timedelta(days=days)
    seen: dict[str, dict] = {}
    pair: dict[str, str] = {}
    from leagues import is_lite  # noqa: PLC0415
    ids = espn_id_names(rows_by_league)
    only = _team_only(rows_by_league, team, ids)
    for lg, df in rows_by_league.items():
        if df is None or df.empty:
            continue
        sub = df[df["status"] == "completed"]
        for r in only(sub).itertuples(index=False):
            kickoff = getattr(r, "kickoff", "") if hasattr(r, "kickoff") else ""
            kickoff = "" if kickoff != kickoff else kickoff
            t = kst_of(kickoff, r.date)
            if t is None or not (start <= t.date() <= today):
                continue
            gf, ga = _int(getattr(r, "gf", None)), _int(getattr(r, "ga", None))
            if gf is None or ga is None:
                continue
            eid = str(getattr(r, "event_id", "") or "")
            me = {"team": r.squad, "league": lg, "goals": gf}
            on, ol = our_opponent(r.opponent, _opp_logo(r), ids)
            opp = {"team": on, "league": ol, "goals": ga, "logo_alt": _opp_logo(r)}
            home, away = (me, opp) if r.home_away == "H" else (opp, me)
            key = eid or f"{t.date()}|{home['team']}|{away['team']}"
            pk = _pair_key(t, r.comp_code, home, away)
            if _merge_dup(seen, pair, key, pk, lg, eid, "home" if r.home_away == "H" else "away", me):
                continue
            seen[key] = {"event_id": eid or None, "comp_code": r.comp_code,
                         "comp": COMP_LABEL.get(r.comp_code, r.comp), "kickoff": kickoff,
                         "kst": kst_label(t, bool(kickoff)), "date": t.date().isoformat(),
                         "d_day": (t.date() - today).days, "_t": t, "home": home, "away": away, "_lite_id": is_lite(lg)}
            pair[pk] = key
    out = sorted(seen.values(), key=lambda m: m["_t"], reverse=True)
    for m in out:
        m.pop("_t", None)
        m.pop("_lite_id", None)
    return _of_team(out, team)


SHOCK_P = 0.25   # 이긴 쪽의 경기 전 이길 확률이 이보다 낮으면 이변(SHOCK)


def pct3(p: dict | None) -> dict:
    """승·무·패 확률 → 합이 늘 100 인 정수 — 화면(web/lib/match.ts pct3)과 같은 셈. 칸마다 따로 반올림하면 넷 중 하나가 99·101 이었고
    (44·28·29), 파이썬과 화면의 반올림이 달라 같은 경기가 46%·47% 로 갈렸다(2026-12-29). 모자란 만큼은 나머지가 큰 칸부터(같으면 큰 확률)."""
    v = {k: math.floor(float((p or {}).get(k) or 0) * 1000 + 0.5) for k in ("h", "d", "a")}      # Math.round 와 같게(파이썬 round 는 .5 를 짝수로)
    out = {k: x // 10 for k, x in v.items()}
    for k in sorted(v, key=lambda k: (-(v[k] % 10), -v[k]))[:max(0, 100 - sum(out.values()))] if sum(v.values()) else ():
        out[k] += 1
    return out


def upset_note(m: dict, pre: dict | None = None) -> str:
    """이변이면 한 줄 설명(아니면 빈 문자열). pre = 경기 전 기록한 예측(data/predictions_log.csv — {model|elo: {h, d, a}}):
    이긴 쪽의 경기 전 이길 확률(우리 모델, 없으면 Elo 기준)이 SHOCK_P 미만이면 이변. 2026-11-09 사용자 — 순위·전력 차이 규칙은
    홈 이점·폼·결장을 못 보고 시즌 초 순위에 흔들렸다. 예측 기록이 없는 경기(리그 밖 팀 등)만 예전 규칙(순위 8계단·OVR 5)."""
    h, a = m["home"], m["away"]
    if h.get("goals") is None or a.get("goals") is None or h["goals"] == a["goals"]:
        return ""
    side = "h" if h["goals"] > a["goals"] else "a"
    w, l = (h, a) if h["goals"] > a["goals"] else (a, h)
    for key, label in (("model", "모델"), ("elo", "Elo 기준")):
        p = ((pre or {}).get(key) or {}).get(side)
        if p is not None and p == p:
            return f"경기 전 이길 확률 {pct3(pre[key])[side]}%({label}) · {w.get('team', '')} 승" if float(p) < SHOCK_P else ""
    if w.get("rank") and l.get("rank") and w.get("league") and w.get("league") == l.get("league") and w["rank"] - l["rank"] >= 8:
        return f"{w['rank']}위가 {l['rank']}위를 꺾음"
    if w.get("ovr") and l.get("ovr") and l["ovr"] - w["ovr"] >= 5:
        return f"전력 {w['ovr']} 팀이 {l['ovr']} 팀을 꺾음"
    return ""


def watch_score(m: dict, n_teams: int) -> tuple[float, list[str]]:
    """같은 리그 경기 중 '주목할 매치' 점수와 이유 — 순위가 붙어 있을수록·걸린 게 클수록 높다.
    (빅매치는 챔스·강팀 위주라 에버튼 5위 대 첼시 6위 같은 리그 안의 승부처가 빠졌다)"""
    h, a = m["home"], m["away"]
    hr, ar = h.get("rank"), a.get("rank")
    if not hr or not ar or h.get("league") != a.get("league"):
        return 0.0, []
    tags: list[str] = []
    s = 0.0
    top, bottom, gap = min(hr, ar), max(hr, ar), abs(hr - ar)
    hp, ap = h.get("points"), a.get("points")
    pts = abs((hp or 0) - (ap or 0)) if hp is not None and ap is not None else None
    if bottom <= 2:
        s += 50; tags.append("1위 경쟁")
    elif bottom <= 4:
        s += 38; tags.append("상위권 맞대결")
    elif bottom <= 7 and gap <= 3:
        s += 30; tags.append("유럽 진출권 경쟁")
    elif n_teams and top >= n_teams - 4:
        s += 26; tags.append("강등권 맞대결")
    elif gap <= 2:
        s += 10; tags.append("중위권 맞대결")
    s += max(0, 3 - gap) * 3
    if pts is not None and pts <= 3:
        s += (3 - pts) * 4
        tags.append("승점 동률" if pts == 0 else f"승점 차 {pts}")
        if 0 < pts < 3:
            tags.append("이기면 순위 역전")
    hw, aw = streak_of(h.get("form") or [], "W"), streak_of(a.get("form") or [], "W")
    if hw >= 2 and aw >= 2:
        s += 6; tags.append("상승세 맞대결")
    elif max(hw, aw) >= 3:
        s += 3; tags.append(f"{h['team'] if hw >= aw else a['team']} {max(hw, aw)}연승")
    if h.get("ovr") and a.get("ovr"):
        s += max(0.0, (h["ovr"] + a["ovr"]) / 2 - 78)
    return s, tags


def streak_of(form: list[str], r: str) -> int:
    n = 0
    for x in reversed(form):
        if x != r:
            break
        n += 1
    return n


def points_path(rows, team: str) -> list[int]:
    """리그 경기 누적 승점(경기 순) — 우승 경쟁 그래프."""
    if rows is None or rows.empty:
        return []
    t = rows[(rows["squad"] == team) & (rows["status"] == "completed")
             & rows["comp_code"].astype(str).isin(LEAGUE_CODES)].sort_values("date")
    out, acc = [], 0
    for r in t["result"].astype(str):
        acc += 3 if r == "W" else 1 if r == "D" else 0
        out.append(acc)
    return out


def _pois(lam: float, k: int) -> float:
    import math
    return math.exp(-lam) * lam ** k / math.factorial(k)


def win_prob(h_ovr, a_ovr, h_gdpg: float = 0.0, a_gdpg: float = 0.0) -> dict | None:
    """승·무·패 확률과 예상 득점 — 팀 OVR 차이 + 이번 시즌 경기당 골득실(±2로 자름)로 양 팀 득점 기대값을 잡고
    포아송 분포로 스코어 확률을 더한다. 홈 이점은 기본 득점(홈 1.40 · 원정 1.10)에 들어 있다.
    베팅 시장 배당이 아니라 우리 데이터로 만든 모델 값이다."""
    if not h_ovr or not a_ovr:
        return None
    import math
    clip = lambda v: max(-2.0, min(2.0, float(v or 0.0)))  # noqa: E731
    sgap = 0.05 * (float(h_ovr) - float(a_ovr)) + 0.10 * (clip(h_gdpg) - clip(a_gdpg))
    lh, la = 1.40 * math.exp(sgap / 2), 1.10 * math.exp(-sgap / 2)
    ph = pd_ = pa = 0.0
    for i in range(11):
        for j in range(11):
            q = _pois(lh, i) * _pois(la, j)
            if i > j:
                ph += q
            elif i == j:
                pd_ += q
            else:
                pa += q
    t = ph + pd_ + pa
    return {"h": round(ph / t, 3), "d": round(pd_ / t, 3), "a": round(pa / t, 3), "xg_h": round(lh, 2), "xg_a": round(la, 2)}

