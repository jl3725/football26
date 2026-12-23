"""리그 누적(골·도움·분)을 FotMob 경기별 기록으로 — 더 최신일 때만, 리그 경기만."""
from __future__ import annotations

import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "src"))

import season_totals as st  # noqa: E402

MR = pd.DataFrame([
    # 홀란 — 리그 2경기 3골 + 챔스 2골(리그 합산에서 빠져야)
    {"date": "2026-10-11", "comp_code": "eng.1", "squad": "Manchester City", "fotmob_id": 737066, "player": "Erling Haaland", "minutes": 80, "goals": 1, "assists": 0},
    {"date": "2026-10-17", "comp_code": "eng.1", "squad": "Manchester City", "fotmob_id": 737066, "player": "Erling Haaland", "minutes": 90, "goals": 2, "assists": 1},
    {"date": "2026-10-14", "comp_code": "uefa.champions", "squad": "Manchester City", "fotmob_id": 737066, "player": "Erling Haaland", "minutes": 90, "goals": 2, "assists": 0},
    # FotMob 이 한 경기를 빠뜨린 선수 — 분이 FBref 보다 적으면 FBref 유지
    {"date": "2026-10-17", "comp_code": "eng.1", "squad": "Arsenal", "fotmob_id": 1, "player": "Bukayo Saka", "minutes": 90, "goals": 0, "assists": 1},
    # FotMob id 없는 선수는 (팀, 이름)으로
    {"date": "2026-10-18", "comp_code": "eng.1", "squad": "Fulham", "fotmob_id": None, "player": "Joshua King", "minutes": 70, "goals": 1, "assists": 0},
])
FRAME = pd.DataFrame([
    {"player": "Erling Haaland", "squad": "Manchester City", "fm_id": 737066, "goals": 1, "assists": 0, "minutes": 80},
    {"player": "Bukayo Saka", "squad": "Arsenal", "fm_id": 1, "goals": 3, "assists": 2, "minutes": 450},
    {"player": "Joshua King", "squad": "Fulham", "fm_id": None, "goals": 0, "assists": 0, "minutes": 0},
])


def test_live_totals_league_only_and_newer_only() -> None:
    out = st.apply_live_totals(FRAME, MR, "EPL").set_index("player")
    h = out.loc["Erling Haaland"]
    assert (h["goals"], h["assists"], h["minutes"], h["_stats_src"], h["_stats_asof"]) == (3, 1, 170, "matches", "2026-10-17")
    s = out.loc["Bukayo Saka"]
    assert (s["goals"], s["minutes"], s["_stats_src"]) == (3, 450, "fbref")
    assert out.loc["Joshua King", "goals"] == 1 and out.loc["Joshua King", "_stats_src"] == "matches"


def test_same_games_counted_few_minutes_apart_follow_fotmob() -> None:
    # Thijs Jansen — 같은 11경기를 FBref 990′ · FotMob 982′(한 경기 82′) → SEASON LOG 와 같은 982′
    mr = pd.DataFrame([{"date": "2026-10-31", "comp_code": "ned.1", "squad": "Cambuur", "fotmob_id": 7, "player": "Thijs Jansen",
                        "minutes": 82, "goals": 0, "assists": 0},
                       {"date": "2026-10-31", "comp_code": "ned.1", "squad": "Sevilla", "fotmob_id": 8, "player": "Auba",
                        "minutes": 82, "goals": 0, "assists": 0}])
    frame = pd.DataFrame([{"player": "Thijs Jansen", "squad": "Cambuur", "fm_id": 7, "goals": 0, "assists": 0, "minutes": 90},
                          {"player": "Auba", "squad": "Sevilla", "fm_id": 8, "goals": 1, "assists": 0, "minutes": 90}])
    out = st.apply_live_totals(frame, mr, "Eredivisie").set_index("player")
    assert out.loc["Thijs Jansen", "minutes"] == 82 and out.loc["Thijs Jansen", "_stats_src"] == "matches"
    assert out.loc["Auba", "minutes"] == 90 and out.loc["Auba", "_stats_src"] == "fbref"     # 골이 덜하면 경기를 빠뜨린 것


def test_no_match_table_keeps_fbref() -> None:
    out = st.apply_live_totals(FRAME, None, "EPL")
    assert list(out["goals"]) == [1, 3, 0] and set(out["_stats_src"]) == {"fbref"}


def _mls(rows):
    return pd.DataFrame([{"squad": "Columbus Crew", "fotmob_id": 7, "player": "Patrick Schulte", "assists": 0, **r}
                         for r in rows])


def test_mls_header_excludes_playoffs_counted_in_season_table() -> None:
    # 시즌 표(FotMob 시즌 합)는 플레이오프 2경기를 섞어 3240′ — 리그(usa.1) 34경기 3060′ + 플레이오프 180′(2026-11-29)
    mr = _mls([{"date": f"2026-{3 + i // 5:02d}-{1 + i % 5 * 5:02d}", "comp_code": "usa.1", "minutes": 90, "goals": 0}
               for i in range(34)]
              + [{"date": "2026-11-21", "comp_code": "usa.1.playoffs", "minutes": 90, "goals": 1},
                 {"date": "2026-11-28", "comp_code": "usa.1.playoffs", "minutes": 90, "goals": 0}])
    frame = pd.DataFrame([{"player": "Patrick Schulte", "squad": "Columbus Crew", "fm_id": 7, "goals": 1, "assists": 0,
                           "minutes": 3240}])
    r = st.apply_live_totals(frame, mr, "MLS").iloc[0]
    assert (r["minutes"], r["goals"], r["_stats_src"], r["_apps_live"]) == (3060, 0, "matches", 34)


def test_playoff_rows_do_not_hide_missing_league_games() -> None:
    # 시즌 표 3000′(플레이오프 없음)인데 FotMob 리그 합이 2700′ — 플레이오프 180′ 을 더해도 안 맞으면 FotMob 이 빠뜨린 것
    mr = _mls([{"date": f"2026-0{3 + i // 10}-{1 + i % 10 * 2:02d}", "comp_code": "usa.1", "minutes": 90, "goals": 0}
               for i in range(30)]
              + [{"date": "2026-11-21", "comp_code": "usa.1.playoffs", "minutes": 90, "goals": 0},
                 {"date": "2026-11-28", "comp_code": "usa.1.playoffs", "minutes": 90, "goals": 0}])
    frame = pd.DataFrame([{"player": "Patrick Schulte", "squad": "Columbus Crew", "fm_id": 7, "goals": 0, "assists": 0,
                           "minutes": 3150}])
    r = st.apply_live_totals(frame, mr, "MLS").iloc[0]
    assert (r["minutes"], r["_stats_src"]) == (3150, "fbref")


def test_sofascore_xg_only_when_a_game_fresher_and_rescaled() -> None:
    """Understat(11/1)·FotMob(11/29) 이 멈춘 뒤 — 덮은 분이 한 경기 넘게 많을 때만, 기존 척도에 맞춰(2026-12-23 홀란드 xG 0.866 고정)."""
    base = [{"player": f"P{i}", "squad": "A", "minutes": 1300.0, "_xg_src": "weekly", "_xg_cov": 900.0, "xg_p90": 0.50, "npxg_p90": 0.50,
             "xa_p90": 0.20, "kp_p90": 1.0, "shots_p90": 2.0, "ss_minutes": 1300, "ss_xg_p90": 0.40, "ss_npxg_p90": 0.40,
             "ss_xa_p90": 0.20, "key_passes_per90": 1.0, "ss_shots_p90": 2.0} for i in range(40)]
    base[0] |= {"ss_xg_p90": 0.80, "ss_npxg_p90": None}          # 달라진 선수 · 페널티 기록이 없는 옛 파일
    base[1] |= {"_xg_cov": 1250.0, "xg_p90": 0.33}               # 이미 최신 — 그대로
    out = st.apply_sofa_xg(pd.DataFrame(base))
    k = out.loc[2, "xg_p90"] / 0.40
    assert 1.1 < k < 1.3 and abs(out.loc[0, "xg_p90"] - 0.80 * k) < 0.01
    assert out.loc[0, "npxg_p90"] == 0.50 and out.loc[0, "_xg_src"] == "sofascore" and out.loc[0, "_xg_cov"] == 1300
    assert out.loc[1, "xg_p90"] == 0.33 and out.loc[1, "_xg_src"] == "weekly"
    assert "ss_xg_p90" not in st.apply_sofa_xg(pd.DataFrame([{"minutes": 1.0}])).columns       # 열이 없는 옛 표는 그대로


def test_understat_goals_do_not_freeze_season_totals() -> None:
    import fetch_understat as fu
    m = pd.DataFrame([
        {"player": "Fresh", "minutes": 900, "us_minutes": 895, "goals": 7, "assists": 2, "npg_per90": 0.6, "ast_per90": 0.2},
        {"player": "Haaland", "minutes": 1339, "us_minutes": 800, "goals": 9, "assists": 0, "npg_per90": 0.944, "ast_per90": 0.0},
        {"player": "NoUs", "minutes": 900, "us_minutes": None, "goals": None, "assists": None, "npg_per90": 0.3, "ast_per90": 0.1}])
    out = fu.season_counts(m)
    assert list(out["goals"]) == [7, 14, 3] and list(out["assists"]) == [2, 0, 1] and "us_minutes" not in out.columns
    out = fu.season_counts(m.assign(fb_goals=[8, 15, 5], fb_assists=[2, 1, 1]))
    assert list(out["goals"]) == [7, 15, 5] and list(out["assists"]) == [2, 1, 1] and "fb_goals" not in out.columns


def test_same_player_under_two_names_found_by_minutes() -> None:
    """포르투갈 — FBref 이름과 경기별 기록 이름이 달라 같은 선수가 두 줄이던 것(2026-12-23)."""
    import live_roster as lr
    porto = [("Samu Omorodion", 432.0), ("Deniz Gül", 120.0)]
    assert lr.same_by_minutes("Samuel Aghehowa", 432, porto) == "Samu Omorodion"
    assert lr.same_by_minutes("JP", 126, [("João Pedro", 126.0)]) == "João Pedro"
    assert lr.same_by_minutes("Peixinho", 229, [("Andre Neves", 225.0)]) == "Andre Neves"        # 이름이 전혀 달라도 180′+ 에서 하나뿐
    assert lr.same_by_minutes("Salvador Blopa", 90, [("Rodrigo Dias", 90.0)]) is None             # 한 경기짜리는 우연일 수 있다
    assert lr.same_by_minutes("Pedro Lima", 500, [("Pedro Santos", 495.0), ("Pedro Reis", 505.0)]) is None    # 후보 둘
    frame = pd.DataFrame([{"player": "Samu Omorodion", "squad": "Porto", "pos": "FW", "minutes": 342.0, "goals": 3, "assists": 0},
                          {"player": "Diogo Costa", "squad": "Porto", "pos": "GK", "minutes": 990.0, "goals": 0, "assists": 0}])
    mr = pd.DataFrame([{"date": "2026-12-20", "comp_code": "por.1", "squad": "Porto", "fotmob_id": 1414859, "player": "Samuel Aghehowa",
                        "minutes": 432, "goals": 4, "assists": 0},
                       {"date": "2026-12-20", "comp_code": "por.1", "squad": "Porto", "fotmob_id": 5, "player": "Diogo Costa",
                        "minutes": 990, "goals": 0, "assists": 0}])
    out = lr.add_debuts(frame, mr, "LigaPortugal")
    assert len(out) == 2 and out.loc[0, "_fm_hint"] == "1414859"


def test_mls_partial_playoffs_in_season_table() -> None:
    """시즌 표가 플레이오프 중간(11/29)에서 멈춘 경우도 리그 합으로."""
    mr = _mls([{"date": f"2026-0{3 + i // 5}-{1 + i % 28:02d}", "comp_code": "usa.1", "minutes": 90, "goals": 0} for i in range(30)]
              + [{"date": d, "comp_code": "usa.1.playoffs", "minutes": 90, "goals": 1} for d in ("2026-11-21", "2026-11-28", "2026-12-12")])
    frame = pd.DataFrame([{"player": "Patrick Schulte", "squad": "Columbus Crew", "fm_id": 7, "goals": 2, "assists": 0, "minutes": 2880}])
    r = st.apply_live_totals(frame, mr, "MLS").iloc[0]
    assert (r["minutes"], r["goals"]) == (2700, 0)
