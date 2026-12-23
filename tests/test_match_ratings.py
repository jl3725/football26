"""경기별 평점 원천 평균(src/match_ratings.py) · 스위스 365Scores 대체(src/lite_league.build_365) · 최근 폼 빈 골 값."""
from __future__ import annotations

import random
import sys
from pathlib import Path
from types import SimpleNamespace

import pandas as pd

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "src")]

import lite_league as L  # noqa: E402
import match_ratings as M  # noqa: E402
import recent_form as rf  # noqa: E402


def _files(monkeypatch, tmp_path, tables: dict[str, pd.DataFrame]):
    paths = {}
    for stem, df in tables.items():
        p = tmp_path / f"{stem}.csv"
        df.to_csv(p, index=False)
        paths[stem] = p
    monkeypatch.setattr(M, "data_path", lambda stem, lg=None, **kw: paths.get(stem, tmp_path / f"missing_{stem}.csv"))
    return paths


def test_fotmob_and_365_are_averaged_and_december_365_fills_in(monkeypatch, tmp_path) -> None:
    rnd = random.Random(1)
    fm, s365 = [], []
    for i in range(70):                                   # 8~12월 초 겹치는 경기 70 — 척도 맞추기 표본
        d = (pd.Timestamp("2026-08-01") + pd.Timedelta(days=2 * i)).strftime("%Y-%m-%d")   # 이틀 간격, 12/17 까지
        x = 6.4 + rnd.random()
        fm.append({"match_id": str(i), "date": d, "comp_code": "eng.1", "squad": "Arsenal", "opponent": "X", "home_away": "home",
                   "fotmob_id": 7, "player": "Piero Hincapié", "minutes": 90, "rating": x, "goals": 0, "assists": 0, "xg": 0.1})
        s365.append({"match_id": f"g{i}", "date": d, "squad": "Arsenal", "opponent": "X", "home_away": "home", "athlete_id": "1",
                     "player": "Piero Hincapie", "minutes": 90, "rating": x - 0.3})
    s365.append({"match_id": "g99", "date": "2026-12-20", "squad": "Arsenal", "opponent": "Manchester Utd", "home_away": "home",
                 "athlete_id": "1", "player": "Piero Hincapie", "minutes": 90, "rating": 8.6})
    ev = pd.DataFrame([{"event_id": 1, "date": "2026-12-20", "comp_code": "eng.1", "squad": "Arsenal", "minute": 30, "type": "goal",
                        "player": "Piero Hincapié"}])
    pf = pd.DataFrame([{"squad": "Arsenal", "player": "Piero Hincapié", "pos": "DF", "tm_position": "Left-Back"}])
    _files(monkeypatch, tmp_path, {"fotmob_match_ratings": pd.DataFrame(fm), "s365_match_ratings": pd.DataFrame(s365),
                                   "match_events": ev, "players_full": pf})
    df = M.build("EPL")
    both = df[df["n_src"] == 2]
    assert len(both) == 70 and set(both["srcs"]) == {"fm|s365"}
    dec = df[df["date"] == "2026-12-20"].iloc[0]
    assert dec["srcs"] == "s365" and str(dec["fotmob_id"]).startswith("7")          # FotMob 번호를 이어받아 최근 폼이 묶인다
    assert dec["player"] == "Piero Hincapié" and dec["goals"] == 1                   # 이름은 FotMob 표기, 골은 ESPN 이벤트
    assert 3.0 <= dec["rating"] <= 10.0 and dec["rating"] > 8.0


def test_source_without_overlap_is_skipped(monkeypatch, tmp_path) -> None:
    fpl = pd.DataFrame([{"date": "2026-12-20", "squad": "Arsenal", "player": "A", "rating": 24}])
    _files(monkeypatch, tmp_path, {"fpl_match_bps": fpl})
    assert M.build("EPL").empty                                                         # 맞출 짝도 기본값도 없으면 뺀다


def test_one_key_per_team_match() -> None:
    df = pd.DataFrame([{"match_id": "sofa:1", "date": "2026-12-20", "squad": "Arsenal", "player": f"P{i}", "n_src": 2} for i in range(11)]
                      + [{"match_id": "s365:9", "date": "2026-12-21", "squad": "Arsenal", "player": "Late Sub", "n_src": 1},
                         {"match_id": "sofa:2", "date": "2026-12-14", "squad": "Arsenal", "player": "P1", "n_src": 2}])
    out = M._one_key_per_match(df)
    late = out[out["player"] == "Late Sub"].iloc[0]
    assert late["date"] == "2026-12-20" and late["match_id"] == "sofa:1"             # 자정 넘긴 원천의 교체 선수 줄이 같은 경기로
    assert out.groupby(["squad", "date"])["match_id"].nunique().max() == 1 and len(out) == 13


def test_recent_form_rows_without_fotmob_id_stay_per_player() -> None:
    rr = pd.DataFrame([{"date": "2026-12-20", "match_id": "1", "squad": "Luzern", "player": p, "fotmob_id": "nan", "rating": 7.0}
                       for p in ("Bung Hua Freimann", "Bung Meng Freimann")]
                      + [{"date": "2026-12-20", "match_id": "1", "squad": "Luzern", "player": "Kemal Ademi", "fotmob_id": "123",
                          "rating": 6.5}])
    bp = rf.by_player(rr)
    assert len(rf.lookup(bp, None, "Luzern", "Bung Meng Freimann")) == 1          # 번호 없는 두 선수가 한 묶음이 아니다
    assert rf.lookup(bp, 123, "Luzern", "Kemal Ademi")["player"].iloc[0] == "Kemal Ademi"
    assert ("id", "nan") not in bp


def test_recent_form_tolerates_missing_goals() -> None:
    g = pd.DataFrame([{"date": "2026-12-20", "comp_code": "eng.1", "opponent": "X", "home_away": "home", "minutes": 90,
                       "rating": 8.1, "goals": float("nan"), "assists": None}])
    assert rf.match_list(g)[0]["goals"] == 0


def test_swiss_schedule_and_standings_from_365(monkeypatch, tmp_path) -> None:
    teams = ["Basel", "Young Boys", "Servette", "Lugano"]
    monkeypatch.setitem(L.LEAGUES, "Fake", SimpleNamespace(espn="sui.1", teams=4, games_per_team=6, s365_id=95))
    paths = {k: tmp_path / f"{k}.csv" for k in ("schedule_full", "standings")}
    monkeypatch.setattr(L, "data_path", lambda kind, lg=None, **kw: paths[kind])
    monkeypatch.setattr(L, "season_window", lambda lg=None, y=None: ("2026-07-01", "2027-06-30"))
    pd.DataFrame([{"rank": i + 1, "squad": t, "played": 0, "won": 0, "drawn": 0, "lost": 0, "gf": 0, "ga": 0, "gd": 0, "points": 0}
                  for i, t in enumerate(teams)]).to_csv(paths["standings"], index=False)
    pd.DataFrame([{"squad": "Basel", "comp": "Cup", "comp_code": "sui.cup", "date": "2026-09-01", "kickoff": "", "home_away": "H",
                   "opponent": "X", "gf": 1, "ga": 0, "score": "1-0", "result": "W", "status": "completed", "event_id": "900",
                   "opponent_logo": ""}]).to_csv(paths["schedule_full"], index=False)
    g = lambda i, h, a, hs, as_, st=4, d="2026-12-20": {"id": i, "statusGroup": st, "startTime": f"{d}T15:30:00+00:00",  # noqa: E731
                                                        "homeCompetitor": {"name": h, "score": hs}, "awayCompetitor": {"name": a, "score": as_}}
    games = [g(1, "FC Basel 1893", "Young Boys", 2, 0), g(2, "Servette FC", "FC Lugano", 1, 1),
             g(3, "Young Boys", "Servette FC", -1, -1, st=2, d="2027-01-16"), g(4, "Basel", "Lugano", 0, 0, st=5)]
    import squads
    monkeypatch.setattr(squads, "to_ours", lambda n, lg, ours: {"FC Basel 1893": "Basel", "Servette FC": "Servette",
                                                                 "FC Lugano": "Lugano"}.get(n, n if n in ours else None))
    out = L.build_365("Fake", fetch=lambda cid, lo, hi: games)
    assert out and out["source"] == "s365"
    s = pd.read_csv(paths["schedule_full"], dtype={"event_id": str})
    assert set(s["event_id"]) == {"s365:1", "s365:2", "s365:3", "900"}               # 연기(5)는 빼고 컵 행은 유지
    st = pd.read_csv(paths["standings"]).set_index("squad")
    assert st.loc["Basel", "points"] == 3 and st.loc["Servette", "points"] == 1 and st.loc["Basel", "played"] == 1


# ── 2026-12-21 Sofascore(전 리그)·FPL BPS·판타칼초 원천 ──

def test_name_rules_initials_translit_and_brothers() -> None:
    assert M._name_compat("H. Freimann", "Bung Hua Freimann")
    assert not M._name_compat("H. Freimann", "Bung Meng Freimann")                 # 형제 — 머리글이 다르다
    assert M._name_compat("Yegor Yarmolyuk", "Yehor Yarmoliuk")                    # 음역
    assert not M._name_compat("Gonçalo Nogueira", "João Nogueira")                 # 같은 성 다른 사람
    assert M._by_initial("Jo. Martinez", ["Lautaro Martínez", "Josep Martínez"]) == "Josep Martínez"
    assert M._by_initial("Martinez", ["Lautaro Martínez", "Josep Martínez"]) is None


def test_sofascore_is_native_and_fingerprint_joins_abbreviated_names(monkeypatch, tmp_path) -> None:
    base = {"date": "2026-12-19", "squad": "Luzern", "opponent": "Thun", "home_away": "home"}
    sofa = pd.DataFrame([{**base, "match_id": "1", "comp_code": "sui.1", "player": "Bung Hua Freimann", "minutes": 77, "rating": 7.2,
                          "goals": 1, "assists": 0},
                         {**base, "match_id": "1", "comp_code": "sui.1", "player": "Bung Meng Freimann", "minutes": 90, "rating": 6.6,
                          "goals": 0, "assists": 0},
                         {**base, "date": "2026-12-17", "match_id": "2", "comp_code": "uefa.europa.conf", "player": "Bung Meng Freimann",
                          "minutes": 90, "rating": 7.0, "goals": 0, "assists": 1}])
    s365 = pd.DataFrame([{**base, "match_id": "g1", "athlete_id": "1", "player": "H. Freimann", "minutes": 76, "rating": 7.0},
                         {**base, "match_id": "g1", "athlete_id": "2", "player": "Bung Meng Freimann", "minutes": 90, "rating": 6.4}])
    _files(monkeypatch, tmp_path, {"sofa_match_ratings": sofa, "s365_match_ratings": s365})
    df = M.build("SwissSuperLeague", quiet=True).set_index(["date", "player"])
    hua = df.loc[("2026-12-19", "Bung Hua Freimann")]
    assert hua["srcs"] == "s365|sofa" and hua["goals"] == 1                          # 약자 이름이 출전 시간으로 붙는다, 골은 Sofascore
    assert ("2026-12-19", "H. Freimann") not in df.index
    assert df.loc[("2026-12-19", "Bung Meng Freimann"), "srcs"] == "s365|sofa"
    euro = df.loc[("2026-12-17", "Bung Meng Freimann")]
    assert euro["comp_code"] == "uefa.europa.conf" and euro["srcs"] == "sofa"         # 유럽 대회 코드는 원천 그대로
    assert abs(euro["rating_ss"] - 7.0) < 1e-9                                        # Sofascore = 기준 척도, 그대로


def test_fantacalcio_needs_a_known_name(monkeypatch, tmp_path) -> None:
    rnd = random.Random(2)
    fm, fanta = [], []
    for i in range(70):
        d = (pd.Timestamp("2026-08-20") + pd.Timedelta(days=2 * i)).strftime("%Y-%m-%d")
        x = 6.2 + rnd.random()
        fm.append({"match_id": str(i), "date": d, "comp_code": "ita.1", "squad": "Inter", "opponent": "X", "home_away": "home",
                   "fotmob_id": 9, "player": "Josep Martínez", "minutes": 90, "rating": x, "goals": 0, "assists": 0})
        fanta.append({"match_id": f"{i}:Inter-X", "date": d, "squad": "Inter", "player": "Jo. Martinez", "rating": 5 + (x - 6.2)})
    fanta.append({"match_id": "x", "date": "2026-12-20", "squad": "Inter", "player": "Sconosciuto", "rating": 6.5})
    pf = pd.DataFrame([{"squad": "Inter", "player": n, "pos": "GK" if n.startswith("Josep") else "FW"}
                       for n in ("Josep Martínez", "Lautaro Martínez")])
    _files(monkeypatch, tmp_path, {"fotmob_match_ratings": pd.DataFrame(fm), "fanta_votes": pd.DataFrame(fanta), "players_full": pf})
    df = M.build("SerieA", quiet=True)
    assert set(df["player"]) == {"Josep Martínez"} and set(df["srcs"]) == {"fanta|fm"}   # 모르는 이름은 버린다(출전 시간 지문 없음)


def test_sofascore_collector_helpers() -> None:
    import fetch_sofa_match_ratings as S
    assert S.season_years("EPL") == ["26/27"]
    assert S.season_years("MLS")[0] == "2026"                                         # 달력 연도 시즌
    sched = {("2026-12-10", "Arsenal"): "uefa.champions"}
    assert S.comp_of("2026-12-11", "Arsenal", sched, 7, 17, "eng.1") == "uefa.champions"   # 우리 일정(±1일)에서
    assert S.comp_of("2026-12-20", "Arsenal", sched, 17, 17, "eng.1") == "eng.1"
    assert S.comp_of("2026-12-20", "Arsenal", sched, 19, 17, "eng.1") == "sofa.19"
    lu = {"home": {"players": [{"player": {"name": "David Raya", "id": 1}, "position": "G",
                                "statistics": {"rating": 7.1, "minutesPlayed": 90, "goals": 0}},
                               {"player": {"name": "Unused Sub", "id": 2}, "substitute": True, "statistics": {}}]}}
    rows = S.side_rows(lu, "home", {"match_id": "9"})
    assert [r["player"] for r in rows] == ["David Raya"] and rows[0]["rating"] == 7.1 and rows[0]["assists"] == 0


def test_sofascore_friendlies_out_and_uefa_qualifiers() -> None:
    import datetime as dt
    import fetch_sofa_match_ratings as S
    ev = lambda name, cat, rnd="": {"tournament": {"name": name, "uniqueTournament": {"name": name, "category": {"name": cat}}},  # noqa: E731
                                    "roundInfo": {"name": rnd}}
    assert S.is_exhibition(ev("Club Friendly Games", "World")) and S.is_exhibition(ev("MLS Preseason", "USA"))
    assert S.is_exhibition(ev("Emirates Cup", "World")) and S.is_exhibition(ev("Telekom Cup", "World"))
    assert not S.is_exhibition(ev("FIFA Intercontinental Cup", "World")) and not S.is_exhibition(ev("UEFA Super Cup", "Europe"))
    assert not S.is_exhibition(ev("Belgian Cup", "Belgium")) and not S.is_exhibition(ev("Premier League", "England"))
    assert S.is_qualifier(ev("UEFA Champions League", "Europe"), dt.date(2026, 8, 4))
    assert not S.is_qualifier(ev("UEFA Champions League", "Europe"), dt.date(2026, 12, 9))
    assert S.comp_of("2026-08-04", "Club Brugge", {}, 7, 38, "bel.1", qual=True) == "uefa.champions_qual"
    assert S.comp_of("2027-02-18", "Young Boys", {}, 17015, 215, "sui.1") == "uefa.europa.conf"   # 일정에 없어도 본선


def test_sofascore_team_names_short_name_and_last_one_left() -> None:
    import fetch_sofa_match_ratings as S
    teams = {1: {"name": "Stade Rennais", "shortName": "Rennes"}, 2: {"name": "Stade Brestois", "shortName": "Brest"},
             3: {"name": "Paris Saint-Germain", "shortName": "PSG"}}
    assert S.match_teams("Ligue1", teams, ["Rennes", "Brest", "Paris Saint-Germain"]) == {
        1: "Rennes", 2: "Brest", 3: "Paris Saint-Germain"}
    pt = {1: {"name": "Vitória SC", "shortName": "Vitória"}, 2: {"name": "Sporting CP", "shortName": "Sporting"}}
    assert S.match_teams("LigaPortugal", pt, ["Vit. Guimarães", "Sporting CP"])[1] == "Vit. Guimarães"   # 양쪽에 하나씩 남음


def test_sofascore_blocked_is_source_down_even_with_old_files(monkeypatch, tmp_path) -> None:
    import fetch_sofa_match_ratings as S
    old = pd.DataFrame([{c: 1 for c in S.COLS}])
    monkeypatch.setattr(S, "collect", lambda leagues, mx: ({"EPL": old}, {}, []))   # 순위표 못 받음 = 어느 리그에도 못 닿음
    monkeypatch.setattr(S, "data_path", lambda stem, lg=None, **kw: tmp_path / f"{stem}_{lg}.csv")
    assert S.main(["--league", "EPL"]) == 75                                         # 옛 파일이 있어도 '성공' 아님
    monkeypatch.setattr(S, "collect", lambda leagues, mx: ({"EPL": old}, {}, ["EPL"]))
    assert S.main(["--league", "EPL"]) == 0


# ── Sofascore 팀 경기 기록(경기별 xG — FotMob·Understat 가 멈춘 뒤, 2026-12-22) ──

def _lineup(home_xg: list, away_xg: list) -> dict:
    side = lambda xs: {"players": [{"statistics": ({"expectedGoals": x} if x is not None else {"rating": 7.0})} for x in xs]}  # noqa: E731
    return {"home": side(home_xg), "away": side(away_xg)}


def test_lineup_xg_sums_players_and_zero_when_no_shots() -> None:
    import fetch_sofa_match_ratings as S
    assert S.lineup_xg(_lineup([0.5, 0.87, None], [2.08])) == (1.37, 2.08)          # 팀 기록 1.37/2.08 과 같은 값(스위스 12/20)
    assert S.lineup_xg(_lineup([None, None], [0.4])) == (0.0, 0.4)                    # 슈팅 없는 쪽 = 0
    assert S.lineup_xg(_lineup([None], [None])) == (None, None)                       # xG 를 안 다루는 대회


def test_incident_minutes_by_score_change() -> None:
    """골 편은 점수 변화로(자책골 isHome 에 안 기댐), 같은 분 두 골, 전반 추가시간 '45+2', 퇴장."""
    import fetch_sofa_match_ratings as S
    inc = {"incidents": [   # Sofascore 는 최신 → 과거 순
        {"incidentType": "period", "time": 90, "addedTime": 999},
        {"incidentType": "card", "incidentClass": "red", "time": 80, "isHome": False},
        {"incidentType": "goal", "incidentClass": "ownGoal", "time": 70, "isHome": True, "homeScore": 2, "awayScore": 2},
        {"incidentType": "goal", "time": 45, "addedTime": 2, "isHome": False, "homeScore": 2, "awayScore": 1},
        {"incidentType": "goal", "time": 30, "isHome": True, "homeScore": 2, "awayScore": 0},
        {"incidentType": "goal", "time": 30, "isHome": True, "homeScore": 1, "awayScore": 0},
    ]}
    hm, am, hr, ar = S.incident_minutes(inc)
    assert hm == ["30", "30"] and am == ["45+2", "70"] and (hr, ar) == (0, 1)


def test_team_row_detail_only_with_stats() -> None:
    import fetch_sofa_match_ratings as S
    base = {"match_id": "1", "date": "2026-12-20", "squad": "Thun", "opponent": "Basel", "home_away": "away"}
    plain = S.team_row(base, "away", (1, 2), (1.37, 2.08), None, None)
    assert (plain["gf"], plain["ga"], plain["xg"], plain["xga"], plain["detail"]) == (2, 1, 2.08, 1.37, 0)
    stats = {"statistics": [{"period": "ALL", "groups": [{"statisticsItems": [
        {"key": "ballPossession", "homeValue": 56, "awayValue": 44}, {"key": "totalShotsOnGoal", "homeValue": 18, "awayValue": 8},
        {"key": "passes", "homeValue": 400, "awayValue": 300}, {"key": "accuratePasses", "homeValue": 320, "awayValue": 255}]}]}]}
    inc = {"incidents": [{"incidentType": "goal", "time": 65, "homeScore": 1, "awayScore": 2},
                         {"incidentType": "goal", "time": 47, "homeScore": 1, "awayScore": 1},
                         {"incidentType": "goal", "time": 38, "homeScore": 0, "awayScore": 1}]}
    full = S.team_row(base, "away", (1, 2), (1.37, 2.08), stats, inc)
    assert (full["poss"], full["opp_poss"], full["shots"], full["pass_pct"], full["opp_pass_pct"]) == (44, 56, 8, 85.0, 80.0)
    assert (full["goal_min_for"], full["goal_min_against"], full["detail"]) == ("38;65", "47", 1)


def test_sofa_team_stats_fills_empty_xg_and_builds_lite_rows() -> None:
    import sofa_team_stats as T
    st = pd.DataFrame([
        {"match_id": "9", "date": "2026-12-20", "squad": "Arsenal", "home_away": "home", "xg": 1.8, "xga": 0.6, "detail": 0},
        {"match_id": "8", "date": "2026-11-20", "squad": "Arsenal", "home_away": "away", "xg": 0.9, "xga": 1.1, "detail": 0},
    ])
    ms = pd.DataFrame([
        {"event_id": "401", "date": "2026-12-21", "squad": "Arsenal", "home_away": "H", "xg": None, "xga": None},   # 하루 차이
        {"event_id": "400", "date": "2026-11-20", "squad": "Arsenal", "home_away": "A", "xg": 1.2, "xga": 1.0, "xg_src": "understat"},
    ])
    out, filled, made = T.attach(ms, st)
    assert (filled, made) == (1, 0)
    assert out.loc[0, "xg"] == 1.8 and out.loc[0, "xg_src"] == "sofascore"
    assert out.loc[1, "xg"] == 1.2 and out.loc[1, "xg_src"] == "understat"                                       # 있는 값은 그대로
    # 라이트 리그: 일정에 끝난 경기인데 match_stats 에 없음 → 세부 기록(detail=1) 있는 Sofascore 줄로 만든다
    st = pd.DataFrame([
        {"match_id": "17", "date": "2026-12-20", "squad": "Thun", "home_away": "away", "gf": 2, "ga": 1, "xg": 2.08, "xga": 1.37,
         "poss": 44, "opp_poss": 56, "goal_min_for": "38;65", "goal_min_against": "47", "red_for": 0, "red_against": 0, "detail": 1},
        {"match_id": "16", "date": "2026-12-13", "squad": "Thun", "home_away": "home", "gf": 0, "ga": 0, "xg": 0.5, "xga": 0.7, "detail": 0},
        {"match_id": "15", "date": "2026-11-29", "squad": "Thun", "home_away": "home", "gf": 1, "ga": 0, "xg": 1.0, "xga": 0.2, "detail": 1},
    ])
    sch = pd.DataFrame([
        {"event_id": "s365:4738664", "date": "2026-12-20", "kickoff": "2026-12-20T15:00Z", "comp_code": "sui.1", "squad": "Thun",
         "opponent": "Basel", "home_away": "A", "status": "completed"},
        {"event_id": "s365:4738600", "date": "2026-12-13", "kickoff": "", "comp_code": "sui.1", "squad": "Thun",
         "opponent": "Lugano", "home_away": "H", "status": "completed"},                              # 세부 기록 없음 → 안 만듦
        {"event_id": "4512345", "date": "2026-11-29", "kickoff": "", "comp_code": "sui.1", "squad": "Thun",
         "opponent": "Servette", "home_away": "H", "status": "completed"},                            # FotMob 줄이 이미 있음
    ])
    ms = pd.DataFrame([{"event_id": "fm1", "date": "2026-11-29", "squad": "Thun", "home_away": "H", "xg": 1.1, "xga": 0.3}])
    out, filled, made = T.attach(ms, st, sch, lite=True)
    assert (filled, made) == (0, 1)
    new = out[out["event_id"] == "s365:4738664"].iloc[0]
    assert (new["comp_code"], new["opponent"], new["gf"], new["ga"], new["result"]) == ("sui.1", "Basel", 2, 1, "W")
    assert (new["xg"], new["poss"], new["goal_min_for"], new["xg_src"]) == (2.08, 44, "38;65", "sofascore")


def test_fill_comp_names_for_unknown_cups() -> None:
    import fetch_sofa_match_ratings as S
    df = pd.DataFrame([{"comp_code": "sofa.326", "comp_name": None}, {"comp_code": "uefa.champions", "comp_name": None},
                       {"comp_code": "sofa.23674", "comp_name": "FIFA Intercontinental Cup"}])
    out = S.fill_comp_names(df, {326: "Croky Cup", 23674: "다른 이름"})
    assert list(out["comp_name"].fillna("")) == ["Croky Cup", "", "FIFA Intercontinental Cup"]       # 있는 이름은 그대로


def test_recent_form_carries_comp_name() -> None:
    g = pd.DataFrame([{"date": "2026-12-05", "comp_code": "sofa.326", "comp_name": "Croky Cup", "opponent": "Genk",
                       "home_away": "home", "minutes": 90, "rating": 7.1, "goals": 1, "assists": 0},
                      {"date": "2026-12-01", "comp_code": "bel.1", "comp_name": float("nan"), "opponent": "Gent",
                       "home_away": "away", "minutes": 90, "rating": 6.8, "goals": 0, "assists": 0}])
    ms = rf.match_list(g)
    assert ms[0]["comp_name"] == "Croky Cup" and ms[1]["comp_name"] == ""


def test_fpl_bps_rows(monkeypatch) -> None:
    import fetch_fpl_bps as F
    import squads
    monkeypatch.setattr(squads, "to_ours", lambda n, lg, ours: n)
    boot = {"teams": [{"id": 1, "name": "Arsenal"}, {"id": 2, "name": "Chelsea"}],
            "elements": [{"id": 10, "first_name": "David", "second_name": "Raya Martín", "web_name": "Raya", "team": 1, "element_type": 1},
                         {"id": 11, "first_name": "Cole", "second_name": "Palmer", "web_name": "Palmer", "team": 2, "element_type": 3},
                         {"id": 12, "first_name": "Sub", "second_name": "Player", "web_name": "Player", "team": 2, "element_type": 4}]}
    fx = [{"id": 5, "event": 16, "finished": False, "finished_provisional": True, "kickoff_time": "2026-12-20T16:30:00Z",
           "team_h": 1, "team_a": 2,
           "stats": [{"identifier": "bps", "h": [{"element": 10, "value": 30}],
                      "a": [{"element": 11, "value": 25}, {"element": 12, "value": 3}]},
                     {"identifier": "goals_scored", "h": [], "a": [{"element": 11, "value": 1}]},
                     {"identifier": "assists", "h": [], "a": []}]}]
    live = {"elements": [{"id": i, "explain": [{"fixture": 5, "stats": [{"identifier": "minutes", "value": m}]}]}
                         for i, m in ((10, 90), (11, 90), (12, 12))]}
    df = F.build(lambda p: {"bootstrap-static/": boot, "fixtures/": fx}.get(p) or live)
    assert list(df["player"]) == ["David Raya", "Cole Palmer"]                       # 45분 미만 교체는 뺀다
    assert df.set_index("player").loc["Cole Palmer", "goals"] == 1 and set(df["home_away"]) == {"home", "away"}


def _fanta_row(role: str, name: str, grades: list[str], goals: int = 0) -> str:
    return (f'<tr><td><span class="role" data-value="{role}"></span><a class="player-name player-link" href="x">'
            f'<span>{name}</span></a></td>'
            + "".join(f'<span class="player-grade " data-value="{v}"></span>' for v in grades)
            + f'<span class="player-bonus cell bonus" data-value="{goals}" title="Gol segnati"></span>'
            + '<span class="player-bonus cell bonus" data-value="0" title="Assist"></span></tr>')


def _fanta_head(cur_home: bool) -> str:
    a, b = ("current", "") if cur_home else ("", "current")
    return (f'<header><div class="match-score"><span class="{a}">Inter</span><span class="{a}">2</span><span>-</span>'
            f'<span class="{b}">1</span><span class="{b}">Torino</span></div>'
            '<div class="match-date ml-auto">13/12/2026 - 20:45</div></header>')


def test_fantacalcio_parse() -> None:
    import fetch_fanta_votes as V
    page = (_fanta_head(True) + '<table class="grades-table"><tbody>'
            + _fanta_row("a", "Martinez L.", ["7,5", "7", "8"], 2) + _fanta_row("c", "Barella", ["55", "55", "55"])
            + "</tbody></table>" + _fanta_head(False) + '<table class="grades-table"><tbody>'
            + _fanta_row("p", "Milinkovic-Savic V.", ["6", "6", "6,5"]) + "</tbody></table>")
    rows = V.parse(page, 15)
    assert [(r["player"], r["home_away"], r["_team"], r["_opp"]) for r in rows] == [
        ("L. Martinez", "home", "Inter", "Torino"), ("V. Milinkovic-Savic", "away", "Torino", "Inter")]   # s.v.(55) 빠짐
    assert rows[0]["rating"] == 7.5 and rows[0]["goals"] == 2 and rows[0]["date"] == "2026-12-13"


def test_sofascore_score_excludes_shootout() -> None:
    """Sofascore current 는 승부차기 골까지 더한다 — 2-2 가 5-7 로 저장됐다(MLS 플레이오프 2026-11-29)."""
    import fetch_sofa_match_ratings as S
    e = {"homeScore": {"current": 5, "display": 2, "normaltime": 2, "penalties": 3},
         "awayScore": {"current": 7, "display": 2, "normaltime": 2, "penalties": 5}}
    assert S.final_score(e) == (2, 2)
    assert S.final_score({"homeScore": {"current": 5, "penalties": 3}, "awayScore": {"current": 7, "penalties": 5}}) == (2, 2)
    assert S.final_score({"homeScore": {"current": 3}, "awayScore": {"current": 0}}) == (3, 0)


def test_lite_rows_use_schedule_score_and_give_way_to_returning_source() -> None:
    """만든 줄의 점수는 일정 것 · 같은 경기가 다른 번호로 다시 들어오면(FotMob 복귀) 우리 줄을 지워 두 번 세지 않는다."""
    import sofa_team_stats as T
    st = pd.DataFrame([{"match_id": "1", "date": "2026-12-10", "squad": "Thun", "home_away": "home", "gf": 5, "ga": 7,
                        "xg": None, "xga": None, "detail": 1}])
    sch = pd.DataFrame([{"event_id": "77", "date": "2026-12-10", "kickoff": "", "comp_code": "sui.cup", "squad": "Thun",
                         "opponent": "Basel", "home_away": "H", "gf": 2, "ga": 2, "status": "completed"}])
    out, _, made = T.attach(pd.DataFrame(), st, sch, lite=True)
    assert made == 1 and (out.loc[0, "gf"], out.loc[0, "ga"], out.loc[0, "result"], out.loc[0, "xg_src"]) == (2, 2, "D", "sofascore")
    back = pd.concat([out, pd.DataFrame([{"event_id": "fm9", "date": "2026-12-11", "squad": "Thun", "home_away": "H", "xg": 1.1}])],
                     ignore_index=True)
    again, _, made = T.attach(back, st, sch, lite=True)
    assert made == 0 and list(again["event_id"]) == ["fm9"]


def test_one_competition_code_per_match() -> None:
    """365 에만 있는 교체 선수 줄은 리그 코드로 온다 — MLS 결승(플레이오프)이 리그 경기로 세지 않게."""
    import match_ratings as M
    rows = [{"match_id": "1", "date": "2026-12-19", "comp_code": "usa.1.playoffs", "squad": "Inter Miami", "player": p, "n_src": 2} for p in "ab"]
    rows.append({"match_id": "s365:9", "date": "2026-12-19", "comp_code": "usa.1", "squad": "Inter Miami", "player": "c", "n_src": 1})
    out = M._one_key_per_match(pd.DataFrame(rows))
    assert set(out["comp_code"]) == {"usa.1.playoffs"} and len(out) == 3


def test_season_long_twins_become_one_player() -> None:
    """원천마다 이름이 아예 다른 한 사람 — 시즌 내내 출전 시간이 같고 원천이 안 겹치면 합친다(Rodri ↔ Rodrigo Alonso)."""
    import match_ratings as M

    def table(spec):
        rows = {}
        for name, src, mins, fid in spec:
            for i, m in enumerate(mins):
                if m is not None:
                    rows[(f"2026-10-{i + 1:02d}", "Moreirense", name)] = {"player": name, "minutes": m, "fotmob_id": fid, "goals": 0, "_src": {src: 7.0}}
        return rows
    rows = table([("Rodri", "fm", [90, 61, 90, 24, None], "139"), ("Rodrigo Alonso", "sofa", [90, 62, 90, 24, 88], None),
                  ("Full A", "fm", [90, 90, 90, 90, 90], "1"), ("Other B", "sofa", [90, 90, 90, 90, 90], None)])
    done = M._merge_season_names(rows, {"Rodri"})
    assert done == [("Moreirense", "Rodri", "Rodrigo Alonso")]
    mine = {k: v for k, v in rows.items() if k[2] == "Rodri"}
    assert len(mine) == 5 and all(v["fotmob_id"] == "139" for v in mine.values())
    assert set(mine[("2026-10-01", "Moreirense", "Rodri")]["_src"]) == {"fm", "sofa"}
    assert {"Full A", "Other B"} <= {k[2] for k in rows}                 # 풀타임만 뛴 두 사람은 이름이 안 이어지면 그대로
    same_src = table([("Pedro A", "sofa", [90, 61, 30], None), ("Pedro B", "sofa", [90, 61, 30], None)])
    assert M._merge_season_names(same_src, set()) == []                  # 같은 원천이 둘 다 적었으면 다른 사람
