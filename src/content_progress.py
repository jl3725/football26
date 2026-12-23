"""
수집 결과의 '내용' 신선도 — 표가 담은 시즌 진행(팀당 경기 수)을 일정(schedule_full 의 끝난 리그 경기)과 대조한다.

2026-11-03 점검: 실행 원장은 'ok' 인데 내용이 낡은 수집이 여럿이었다 — FBref 주간 단계가 10/13 캐시만 다시 읽어 3주째
팀당 5~8경기(실제 8~11), StatBunker 1~4경기 늦음, Understat 'Paris Saint Germain,Rennes' 표기로 렌 선수 31명이 PSG 로 가
렌 팀 출전이 1.8경기분. 원장(종료 코드)만 보던 watchdog 은 못 잡았다 → 표마다 팀당 경기 수를 직접 세어 비교한다.

  stale   리그 가운데 값으로 LAG_GAMES 경기 이상 늦음(원천·캐시가 멈춤)
  team    리그는 맞는데 한 팀만 절반 이하(팀 이름 매칭 어긋남 — 다른 팀으로 들어감) 또는 표에 없음
"""
from __future__ import annotations

import pandas as pd

LAG_GAMES = 2.0
TEAM_MIN_GP = 4          # 팀 단위 검사는 4경기 이상 치른 뒤부터(시즌 초 잡음)
# (표, 경기 수 계산, 이름, 허용 지연) — 'min:열' = 선수 출전 분 합 ÷ 990(11명 × 90분), 'col:열' = 팀 경기 수 열.
# StatBunker 는 원천 자체가 경기 뒤 1~2경기 늦게 올라와 3경기부터
SPECS = [
    ("players", "min:minutes", "FBref 선수 표(주간)", LAG_GAMES),
    ("understat_players", "min:minutes", "Understat xG", LAG_GAMES),
    ("players_sofascore_stats", "min:minutesPlayed", "Sofascore 시즌 통계", LAG_GAMES),
    ("statbunker_team_stats", "col:matches_statbunker", "StatBunker 팀 통계", 3.0),
    ("team_defense", "col:games_played", "팀 득실 강도", LAG_GAMES),
    # 'lg:열' = 리그 경기 줄 수, 'lgnn:열' = 그 열 값이 있는 리그 경기 줄 수. 2026-12-21: 경기별 xG 가 FotMob·Understat 와 함께
    # 3주 멈췄는데(라이트 리그는 경기 기록 줄 자체가 멈춤) xG 점검은 'xG 0 팀'만 봐서 정상으로 넘겼다
    ("match_stats", "lg:event_id", "경기 기록(분석 탭)", LAG_GAMES),
    ("match_stats", "lgnn:xg", "경기별 xG", LAG_GAMES),
]


def league_games(league: str, read) -> pd.Series:
    """팀당 끝난 리그 경기 수(일정)."""
    from season_totals import league_code  # noqa: PLC0415
    sch = read("schedule_full", league)
    if sch is None or sch.empty or "comp_code" not in sch.columns:
        return pd.Series(dtype=float)
    code = league_code(league)
    done = sch[(sch["comp_code"].astype(str) == code) & (sch.get("status", "completed").astype(str) == "completed")]
    return done.groupby("squad").size().astype(float)


def table_games(df: pd.DataFrame, how: str, code: str = "") -> pd.Series | None:
    kind, col = how.split(":", 1)
    if df is None or df.empty or "squad" not in df.columns or col not in df.columns:
        return None
    if kind in ("lg", "lgnn"):
        if "comp_code" not in df.columns or not code:
            return None
        d = df[df["comp_code"].astype(str) == code]
        if kind == "lgnn":
            d = d[pd.to_numeric(d[col], errors="coerce").notna()]
        return d.groupby("squad").size().astype(float).reindex(df["squad"].unique(), fill_value=0.0)
    v = pd.to_numeric(df[col], errors="coerce")
    if kind == "min":
        return (v.groupby(df["squad"]).sum() / 990.0).round(1)
    return v.groupby(df["squad"]).max()


def check_league(league: str, read, skip=()) -> list[dict]:
    """[{table, label, kind('stale'|'team'), detail}] — read(표, 리그) → DataFrame | None.
    skip — 지금 대체 원천이 채우는 표(원천 중단, ops_status 'fallback')는 늦어도 알리지 않는다."""
    from season_totals import league_code  # noqa: PLC0415
    gp = league_games(league, read)
    if gp.empty or gp.median() < 2:
        return []
    code = league_code(league)
    out = []
    from squads import canonical_squad  # noqa: PLC0415 — 앱이 읽을 때와 같은 표준 이름(자동 별칭 포함)으로 대조
    gp = gp.groupby([canonical_squad(t, league) for t in gp.index]).max()
    for table, how, label, max_lag in SPECS:
        if table in skip:
            continue
        df = read(table, league)
        if df is not None and not df.empty and "squad" in df.columns:
            df = df.assign(squad=[canonical_squad(t, league) for t in df["squad"]])
        est = table_games(df, how, code)
        if est is None or est.empty:
            continue
        j = pd.concat([gp.rename("gp"), est.rename("est")], axis=1)
        j = j[j["gp"].notna()]
        lag = (j["gp"] - j["est"]).median()
        if lag >= max_lag:
            out.append({"table": table, "label": label, "kind": "stale",
                        "detail": f"팀당 {j['est'].median():.0f}경기분 · 일정 {j['gp'].median():.0f}경기(가운데 값 {lag:.0f}경기 늦음)"})
            continue
        bad = j[(j["gp"] >= TEAM_MIN_GP) & (j["est"].isna() | (j["est"] < 0.5 * j["gp"]))]
        if not bad.empty:
            names = ", ".join(f"{t}({0 if pd.isna(r.est) else r.est:g}/{r.gp:g})" for t, r in bad.head(4).iterrows())
            out.append({"table": table, "label": label, "kind": "team",
                        "detail": f"팀 {len(bad)}곳 경기분이 절반 이하·없음 — {names} (팀 이름 매칭 확인)"})
    return out


GOAL_SHARE = 0.85      # 선수 표 골 합 ÷ 팀 득점 — 정상은 0.94~0.98(자책골·시즌 중 떠난 선수), 2026-12 멈췄을 때 0.55~0.80


def goal_share(goals: pd.DataFrame, scored: pd.Series) -> dict | None:
    """리그 선수 표의 골 합이 팀 득점을 얼마나 설명하나 — 출전 분은 최신인데 골만 7주 멈춘 것(2026-12-23)은 분·경기 수로 안 보였다.
    goals = [squad, goals](화면이 쓰는 최종 표), scored = 팀 → 리그 득점. {share, short(모자란 팀 이름)} 또는 비교할 게 없으면 None."""
    g = goals.assign(goals=pd.to_numeric(goals["goals"], errors="coerce").fillna(0)).groupby("squad")["goals"].sum()
    s = pd.to_numeric(scored, errors="coerce").dropna()
    s = s[s > 0]
    j = pd.concat([g.rename("g"), s.rename("s")], axis=1).dropna()
    if j.empty or j["s"].sum() < 30:
        return None
    r = j["g"] / j["s"]
    return {"share": round(float(j["g"].sum() / j["s"].sum()), 3), "short": [str(t) for t in r[r < GOAL_SHARE - 0.1].sort_values().index]}


def check_all(read, leagues=None, skip=()) -> list[str]:
    from leagues import LEAGUES  # noqa: PLC0415
    msgs = []
    for lg in leagues or LEAGUES:
        for x in check_league(lg, read, skip):
            msgs.append(f"{lg} {x['label']}({x['table']}) {'늦음' if x['kind'] == 'stale' else '팀 누락'}: {x['detail']}")
    return msgs
