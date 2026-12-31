"""
에이전트 레지스트리 — 수집 에이전트마다 소스·실행 위치·주기·산출물·검증을 이 파일 한 곳에 적는다(설계도 1단계).

전에는 이 정보가 워크플로 9개·로컬 작업 스케줄러·각 수집기 주석에 흩어져 있어, '이 데이터가 언제 갱신되나'를
알려면 여러 파일을 읽어야 했다. 이제 DATA STATUS 화면(/status)·watchdog 이 이 표와 실행 원장(run_ledger)을 맞춰
'에이전트별로 마지막 성공이 언제였고, 허용 지연(max_age_h)을 넘었는지'를 보여 준다.

- feed = 같은 주기로 도는 단계 묶음. steps 는 실행 원장 라벨의 첫 단어(scripts/ci_try.sh "schedule EPL" → schedule,
  build_season 단계 이름)와 같다. tests/test_agent_registry.py 가 워크플로·build_season 의 모든 단계가 여기 있는지 검사한다.
- max_age_h = 마지막 성공에서 이만큼 지나면 '지연'. GH 예약 실행은 실제로 3~7시간 밀리므로 하루 1회는 30~36시간.
"""
from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(frozen=True)
class Feed:
    key: str
    label: str                 # 화면 표기(한글)
    steps: tuple[str, ...]     # 실행 원장 단계 이름
    runners: tuple[str, ...]   # GH 워크플로 파일 이름 또는 local-* 작업
    cadence: str               # 사람이 읽는 주기
    max_age_h: float           # 마지막 성공 후 이 시간이 지나면 지연
    outputs: tuple[str, ...] = ()
    # 새로 넣은 피드는 추가한 날(YYYY-MM-DD)을 적는다 — 첫 실행 전 '성공 기록 없음' 유예를 원장 시작(10/20)이 아니라 이 날부터 센다.
    # 안 적으면 넣자마자 DATA 가 빨간불이 됐다(2026-10-23 적정 이적료·부상명 피드)
    added: str = ""
    # 원천이 막혔을 때(75) 그 자리를 채우는 것 — 있으면 DATA STATUS 가 '원천 중단' 대신 '대체 원천 사용 중'으로 보인다
    # (2026-11-05 사용자 '원천 중단 살릴 방법 없나요' — Understat 는 사이트 점검 중이고 FotMob 이 xG 를 대신 채운다)
    fallback: str = ""


@dataclass(frozen=True)
class Agent:
    key: str
    en: str
    ko: str
    does: str
    sources: tuple[str, ...]
    feeds: tuple[Feed, ...]
    checks: tuple[str, ...] = ()            # 저장 전 검증·감시(validate_data 계약, watchdog 점검 이름)
    extras: tuple[str, ...] = field(default=())   # 원장 밖에서 도는 것(라이브 스코어 등) — 화면 안내용


WEEK_H = 8 * 24   # 주 1회 작업 — 하루 여유

AGENTS: tuple[Agent, ...] = (
    Agent("match", "MATCH", "경기", "일정·결과, 리그·컵·유럽 라인업과 교체, 경기 기록·xG",
          ("ESPN", "Understat"), (
              Feed("schedule", "일정·결과", ("schedule",), ("match_refresh", "daily_data", "local-season-weekly"),
                   "매일 2회 · 08:15·13:30 KST", 30, ("schedule_full_*",)),
              Feed("lineups", "라인업·교체", ("lineups", "subs", "cup_lineups", "espn_lineups", "espn_subs"),
                   ("match_refresh", "daily_data", "local-season-weekly"), "매일 2회", 30,
                   ("espn_lineups_*", "espn_subs_*", "cup_lineups_*")),
              Feed("match_stats", "경기 기록·xG", ("match_stats", "sofa_team_stats"), ("match_refresh",), "매일 08:15 KST", 30,
                   ("match_stats_*",)),
          ), checks=("validate: schedule_full·espn_lineups 계약",),
          extras=("라이브 스코어 — Vercel 서버 라우트 /live-scores, ESPN 30초 캐시(원장 밖)",
                  "방금 경기 평점(JUST PLAYED·TOP RATED) — Vercel 서버 라우트 /live-ratings, FotMob 경기 평점 30초 캐시(원장 밖)",
                  "경기 종료 감시 — match_watch.yml: 경기일 5분 간격, 끝나고 20분 뒤 match_refresh 즉시 실행")),
    Agent("team", "TEAM", "팀·감독", "순위, 감독·교체 감지, 팀 정보·색, 팀 유닛 지표",
          ("ESPN", "Wikipedia", "UEFA", "StatBunker"), (
              Feed("standings", "순위", ("standings", "standings_history"), ("match_refresh", "daily_data"),
                   "매일 2회", 30, ("standings_*",)),
              Feed("managers", "감독·교체", ("laliga_managers", "serie_managers", "bundes_managers", "ligue_managers",
                                          "ligapt_managers", "erediv_managers", "belgian_managers", "mgr_changes", "manager_careers",
                                          "sync_manager_profiles", "enrich_manager"),
                   ("daily_data",), "매일 13:30 KST", 36, ("manager_profiles_*", "manager_changes_*")),
              Feed("team_info", "팀 정보·계수", ("enrich_team", "team_colors", "uefa_coefficients"), ("daily_data",),
                   "매일 13:30 KST", 36),
              Feed("units", "팀 유닛 지표", ("team_defense", "unit_metrics", "statbunker"),
                   ("local-season-weekly", "daily_data", "match_refresh"),
                   "매일 2회 · StatBunker 매일 11:40 KST(이 PC)", 30, ("team_unit_metrics_*", "team_defense_*"),
                   fallback="StatBunker 가 막히면 세트피스·PK 는 지난 값 유지(득실·유닛 지표는 계속 갱신)"),
              Feed("lite", "라이트 리그 순위·일정·명단·감독(FotMob)", ("lite_league", "lite_managers"), ("match_refresh", "daily_data"),
                   "매일 2회", 30, ("standings_*", "schedule_full_*", "lite_teams_*", "manager_profiles_*"),
                   fallback="FotMob 이 막히면 순위·결과·일정은 ESPN(스위스 제외 — ESPN 에 없음), 명단·감독은 지난 값"),
              Feed("manager_bio", "감독 소개 검증·교체 확인(Wikipedia 구단·감독 문서)", ("manager_bio",), ("daily_data",),
                   "매일 13:30 KST", 36, ("manager_bio.json",), added="2026-12-23",
                   fallback="위키가 막히면 지난번에 검증한 소개를 다시 씀"),
              Feed("manager_fill", "감독 부임일·전술 성향(FotMob·위키데이터·위키)", ("manager_fill",), ("daily_data",),
                   "매일 13:30 KST", 36, ("manager_fill_cache.json",), added="2026-10-23"),
          ), checks=("validate: standings 계약", "watchdog: coverage(감독 프로필)", "watchdog: managers(소개·소속 대조)")),
    Agent("stats", "STATS", "선수 스탯·평점", "선수 시즌 스탯·고급 지표·xG·히트맵, 경기별 평점·최근 폼",
          ("FBref", "Sofascore", "Understat", "FotMob", "365Scores", "FPL", "Fantacalcio"), (
              Feed("sofascore", "Sofascore 평점", ("sofascore", "merge_sofascore"),
                   ("local-sofascore-daily", "local-season-weekly"), "매일 11:40 KST(이 PC)", 48,
                   ("players_sofascore_stats_*",)),
              Feed("fotmob", "FotMob 평점·최근 폼·골·도움·경기별 세부 기록(전 대회)", ("fotmob_ratings", "fotmob_matches"), ("daily_data", "match_refresh"),
                   "매일 2회 · 경기 20분 뒤", 30, ("fotmob_*",)),
              Feed("s365", "365Scores 평점(세 번째 평점 원천)", ("s365_ratings",), ("match_refresh", "daily_data"),
                   "매일 2회 · 경기 뒤", 30, ("s365_*",), added="2026-11-05",
                   fallback="막히면 Sofascore·FotMob 두 원천 평균으로(평점은 계속 갱신)"),
              # 경기별 평점 합본(src/match_ratings.py — 원천 평균), 2026-12-21 FotMob 막힘 뒤 LAST 5·SEASON LOG·JUST PLAYED 원천
              Feed("match_ratings", "경기별 평점(원천 평균 — 365Scores·Sofascore·FotMob·FPL·판타칼초)", ("match_ratings",),
                   ("match_refresh", "daily_data"), "매일 2회 · 경기 뒤", 30, ("match_ratings_*",), added="2026-12-21"),
              # 경기별 평점 원천들(위 합본이 읽는다) — Sofascore 는 클라우드 IP 가 막혀 이 PC(일일 agent, 수요일은 주간 빌드)
              Feed("sofa_match", "Sofascore 경기별 평점·팀 xG(14개 리그 + 컵·유럽)", ("sofa_match_ratings",),
                   ("local-sofascore-daily", "local-season-weekly"), "매일 11:40 KST(이 PC)", 48,
                   ("sofa_match_ratings_*", "sofa_team_stats_*"),
                   added="2026-12-21", fallback="막히면 365Scores·FPL·판타칼초 평균으로(리그 경기)"),
              Feed("fpl_bps", "FPL BPS(EPL 경기별 경기력 점수)", ("fpl_bps",), ("match_refresh", "daily_data"),
                   "매일 2회 · 경기 뒤", 30, ("fpl_match_bps_*",), added="2026-12-21",
                   fallback="막히면 다른 원천 평균으로"),
              Feed("fanta_votes", "판타칼초 평점(세리에A 경기별)", ("fanta_votes",), ("match_refresh", "daily_data"),
                   "매일 2회 · 경기 뒤", 30, ("fanta_votes_*",), added="2026-12-21",
                   fallback="막히면 다른 원천 평균으로"),
              Feed("understat", "xG 계열(Understat)", ("understat_live",), ("match_refresh",), "매일 · 경기 20분 뒤", 36,
                   ("understat_players_*",),
                   fallback="경기별 팀 xG 는 Sofascore 팀 경기 기록(이 PC 수집)으로 채움 — FotMob 도 막힌 뒤(2026-12~). "
                            "선수 xG·xA·키패스는 Sofascore 시즌 합(빅리그 8개), 라이트 리그는 마지막 값에 멈춤. Understat 가 돌아오면 자동 복귀"),
              Feed("rating_history", "평점 일일 기록", ("rating_history",), ("daily_data",), "매일 13:30 KST", 36),
              Feed("lite_players", "라이트 리그 선수 표(FotMob 시즌 통계 + TM)", ("lite_players",), ("daily_data", "match_refresh"),
                   "매일 2회", 30, ("players_full_*", "league_strength.json")),
              Feed("roles", "역할 근거(대회별 선발·출전)", ("comp_usage_live",), ("match_refresh",), "매일 · 경기 뒤", 36,
                   ("player_comp_usage_*",)),
              Feed("season_build", "FBref·Understat·히트맵", ("fbref", "understat", "prev_season", "comp_usage",
                                                            "heatmaps"),
                   ("local-season-weekly",), "주 1회 · 수 12:30 KST(이 PC)", WEEK_H,
                   ("players_full_*", "player_heatmaps_*")),
          ), checks=("validate: players_full 계약 · 팀 xG 0", "watchdog: ratings·rating_history·xg")),
    Agent("transfer", "TRANSFER", "이적", "이적·루머, 뉴스 이적 소문",
          ("Transfermarkt", "뉴스 RSS"), (
              Feed("transfers", "이적·루머", ("transfers", "rumors"), ("tm_data", "transfer_watch"),
                   "매일 10:30·18:30 KST · 창 열리면 1~3시간", 24, ("transfers_*", "transfer_rumors_*")),
              Feed("buzz", "이적 소문(뉴스)", ("buzz",), ("daily_data",), "매일 13:30 KST", 36),
              Feed("exports", "빅5로 보낸 선수(리그 지도 TIER 3)", ("league_exports",), ("tm_data",), "매일 10:30·18:30 KST", 36,
                   ("league_exports.json",)),
              # 리그별 이적시장 여닫는 날 — 홈 TRANSFER WINDOW·DEADLINE DAY 와 이적시장 감시가 이 날짜로 켜지고 꺼진다
              Feed("windows", "이적시장 날짜(FIFA 등록 기간)", ("transfer_windows",), ("daily_data",), "매일 13:30 KST", 36,
                   ("transfer_windows.csv",), added="2026-12-28", fallback="FIFA 가 막히면 마지막으로 받은 날짜 유지"),
              # 적정 이적료 — 이적 기록에서 사는 리그·나이 배수와 범위를 매일 다시 배움(src/fee_comps.py)
              Feed("fair_price", "적정 이적료(배수·사례)", ("fee_comps",), ("daily_data",), "매일 13:30 KST", 36,
                   ("fee_model.json",), added="2026-10-23"),
          ), checks=("validate: transfers 계약", "watchdog: tm_agent"),
          extras=("이적시장 감시 — transfer_watch.yml: 창이 열려 있을 때 리그 이적 페이지로 새 이적 클럽만 다시 받기(마감 7일 전부터 60분, 이틀 전부터 30분)",)),
    Agent("value", "VALUE", "가치·계약", "시장가치 스냅샷, 계약 만료, TM 선수 정보(국적·포지션·사진)",
          ("Transfermarkt",), (
              Feed("contracts", "계약·시장가치", ("contracts", "market_value"), ("tm_data",), "매일 10:30·18:30 KST",
                   24, ("market_value_*",)),
              Feed("tm_profile", "TM 선수 정보", ("transfermarkt",), ("local-season-weekly",),
                   "주 1회 · 수 12:30 KST(이 PC)", WEEK_H),
              # TM 프로필 대표·그 밖의 포지션 — 포지션별 OVR 의 커리어 익숙함 하한(src/fetch_tm_positions.py → position_ovr)
              Feed("positions", "TM 포지션(대표·그 밖의)", ("positions",), ("tm_data",),
                   "매일 05:30 KST(따로 · 새 선수·60일 지난 선수만)", 36, ("tm_positions_*",), added="2026-11-02"),
          )),
    Agent("injury", "INJURY", "부상", "현재 부상자·결장 명단, 통산 부상 이력",
          ("Transfermarkt", "FotMob"), (
              Feed("current", "현재 부상·결장", ("injuries", "fotmob_injuries", "fotmob_squads"), ("tm_data", "match_refresh", "daily_data"),
                   "하루 3~4회", 24, ("transfermarkt_injuries_*", "fotmob_injuries*", "fotmob_squads*")),
              Feed("history", "통산 부상 이력", ("injury_history",), ("tm_data",), "주 1회 · 월 12:30 KST", WEEK_H,
                   ("tm_injury_history_*",)),
              # TM 부상명 한글 표기 — 새 이름만 옮김(파일은 새 이름이 나올 때만 바뀐다, src/injury_names.py)
              Feed("names", "부상명 한글 표기", ("injury_names",), ("tm_data",), "매일 10:30·18:30 KST", 36,
                   added="2026-10-23"),
          ), checks=("수집기 가드: 부상자 0명·이력 급감 저장 차단",)),
    Agent("news", "NEWS", "뉴스", "뉴스 수집·번역(팀 태그) · Google News 팀별 현지어·영어 이적 · 선수 태깅(news_tags) · "
          "분류(종류·이적 단계·기자, news_classify) · STORY 묶음(news_stories)",
          ("ESPN", "뉴스 RSS", "Google News", "Wikipedia", "Gemini"), (
              Feed("news", "뉴스 수집·분류·번역", ("news",), ("daily_news",), "2시간마다", 6,
                   ("news.db(data-news 브랜치)", "news_db.ref.json", "club_local_names.json", "news_journalists.csv",
                    "news_reliability.csv")),
          ), checks=("watchdog: news(수집 1일·번역률 50%)",),
          extras=("뉴스 이어 달리기 — news_relay.yml: 10분마다 보고 마지막 뉴스 수집이 110분 넘었으면 daily_news 직접 실행(예약 지연 대응, 2026-11-12)",)),
    Agent("intl", "INTERNATIONAL", "국가대표", "FIFA 랭킹, 대륙별 대회(자동 발견·상태), A매치 일정·기간, 소집 명단, 대표팀 경기 평점 → 국가대표 탭·팀 일정·예측·OVR",
          ("FIFA", "ESPN", "Wikipedia", "FotMob"), (
              Feed("fifa_ranking", "FIFA 랭킹", ("fifa_ranking",), ("daily_data",), "매일 13:30 KST", 36,
                   ("fifa_ranking.csv",)),
              Feed("callups", "A매치 기간·소집 명단", ("intl",), ("daily_data",), "매일 13:30 KST", 36,
                   ("intl_matches.csv", "intl_windows.json", "intl_callups.csv")),
              Feed("competitions", "대륙별 대회·상태(자동 발견)", ("intl_comps",), ("daily_data",), "매일 13:30 KST", 36,
                   ("intl_competitions.json", "intl_registry.json", "intl_nations_ko.json")),
              Feed("intl_ratings", "대표팀 경기 선수 평점(FotMob, OVR 경기력 표본)", ("intl_ratings",), ("daily_data",),
                   "매일 13:30 KST", 36, ("fotmob_intl_ratings_*.csv",), added="2026-10-27"),
          ), checks=("수집기: 국가대표 경기 0건·매칭 소집 0명이면 기존 파일 유지",)),
    Agent("identity", "IDENTITY", "기준 정보", "리그 소속팀(승격·강등), 클럽 표기 자동 별칭, 선수 이름 레지스트리, 위키 스쿼드",
          ("Transfermarkt", "ESPN", "Wikipedia"), (
              Feed("season_teams", "리그 소속팀", ("season_teams",), ("daily_data",), "매일 13:30 KST", 36),
              Feed("club_alias", "클럽 표기 자동 별칭 · 2군 자동 학습", ("identity",), ("daily_data",), "매일 13:30 KST", 36,
                   ("club_aliases_auto.csv", "club_reserves_auto.csv", "eval/identity_audit.json")),
              Feed("names", "선수 이름 레지스트리", ("player_registry",), ("match_refresh", "daily_data"), "매일 2회", 30,
                   ("player_registry_*",)),
              Feed("wiki_squads", "위키 스쿼드", ("wiki_squads",), ("daily_data",), "매일 13:30 KST", 36),
              Feed("club_rivals", "클럽 라이벌(위키 라이벌·더비, 같은 리그)", ("club_rivals",), ("daily_data",), "주 1회(7일 캐시)",
                   WEEK_H + 48, ("club_rivals.json",)),
              Feed("names_ko", "한글 이름·별칭·팬 애칭(Ask Scout·검색)", ("names_ko",), ("kg_reload",), "주 1회 · 화 12:00 KST", WEEK_H,
                   ("names_ko.csv",)),
          ), checks=("watchdog: names(기준 명단 밖 이름)", "watchdog: identity(애매한 클럽 표기 확인 필요)")),
    Agent("analyst", "ANALYST", "예측·해석", "경기 예측(모델·Elo 기준·팬 투표)과 성적표, AI 해석(경기 리포트·뉴스 요약·주간 서술)",
          ("자체 Elo(전 대회 결과)", "Sofascore 팬 투표", "Gemini 무료 등급"), (
              Feed("predictions", "예측·성적표", ("log_predictions",), ("match_refresh", "daily_data"),
                   "매일 2회", 30, ("predictions_log.csv",)),
              Feed("elo_draw", "Elo 기준 예측(무승부 곡선)", ("elo_draw",), ("daily_data",), "매일", 36, ("elo_draw.json",),
                   added="2026-10-26"),
              Feed("cross_cal", "리그 간 예측 보정(평균 득점·무승부 배수)", ("cross_calibration",), ("daily_data",), "매일", 36,
                   ("model_cross.json",)),
              Feed("wdl_cal", "예측 확률 보정(말한 확률 = 실제 적중)", ("wdl_calibration",), ("daily_data",), "매일", 36,
                   ("model_wdl.json",), added="2026-12-28"),
              Feed("fanvote", "팬 투표", ("fanvote",), ("local-fanvote",), "매일 10:30·18:30 KST(이 PC)", 24,
                   ("fan_votes.csv",)),
              Feed("ai_match", "AI 경기 리포트", ("ai_match",), ("match_refresh",), "경기 종료 후 · 매일", 30,
                   ("ai/match_reports.json",)),
              Feed("ai_news", "AI 팀 뉴스 요약", ("news_digest",), ("daily_news",), "2시간마다", 8,
                   ("ai/news_digest.json",)),
              Feed("news_verify", "이적 소식 검증(매체 2곳·AI 대조)", ("news_verify",), ("daily_news",), "2시간마다", 8,
                   ("ai/news_verify.json",), added="2026-12-29"),
              Feed("ai_digest", "AI 주간 서술", ("digest_text",), ("daily_data",), "매일 13:30 KST", 36,
                   ("ai/digest_text.json",)),
              Feed("scout_take", "선수 한줄평(SCOUT TAKE)", ("scout_take",), ("daily_data",), "매일 13:30 KST", 36,
                   ("ai/scout_takes.json",), added="2026-10-27"),
          ), checks=("숫자·영문 이름 원자료 대조(src/llm.py) — 안 맞으면 저장 안 함", "용도별 하루 호출 상한(data/ai/usage_*.json)"),
          extras=("경기 리뷰 — /api/review, ESPN 경기 상세로 규칙 기반 생성(요청 시)",)),
    Agent("watchdog", "WATCHDOG", "감시·검증", "OVR·평점 자체 검증, 운영 점검(문제 시 GitHub 이슈)",
          ("모든 에이전트 결과",), (
              Feed("audits", "OVR·평점·전문가 기대치·화면 일치 검증", ("ovr_consistency", "rating_audit", "expectations", "screen_audit"),
                   ("daily_data",), "매일 13:30 KST", 36,
                   ("eval/ovr_audit.json", "eval/rating_audit.json", "eval/expectations_audit.json", "eval/screen_audit.json")),
          ), extras=("운영 점검 — watchdog.yml 매일 17:00 KST, 결과는 data/ops/watchdog.json",)),
    Agent("serving", "SERVING", "서빙", "홈 스냅샷, 외부 저장소 깨우기, 그래프·벡터 주간 재적재",
          ("통합 DB",), (
              Feed("hub", "홈 스냅샷", ("precompute_hub",), ("match_refresh", "daily_data"), "매일 2회", 30,
                   ("home_all.json",)),
              Feed("infra", "벡터·그래프 핑", ("infra_ping",), ("daily_data",), "매일 13:30 KST", 36),
              # ARENA 특별 카드(src/arena_special.py) — 매일 돌지만 화~월 평점이 모인 날(주 1회)·달이 바뀐 날만 새 호를 쓴다. 발행이 멈추면 watchdog arena_special
              Feed("arena_special", "ARENA 특별 카드 발행(주간·월간)", ("arena_special",), ("match_refresh",), "매일 확인 · 발행은 주 1회", 36,
                   ("arena/special.json",), added="2026-12-29"),
              Feed("graph", "그래프·벡터 재적재", ("kg_reload", "kg_extras", "vectors_reload"), ("kg_reload",),
                   "주 1회 · 화 12:00 KST", WEEK_H),
              Feed("cutouts", "배경 없는 선수 사진 표", ("cutouts",), ("kg_reload",), "주 1회 · 화 12:00 KST", WEEK_H, added="2026-12-28"),
              # 뉴스 본문 검색(src/news_vectors.py — Gemini 무료 임베딩 → Qdrant 'news', Ask Scout search_news), 2026-11-06
              Feed("news_vectors", "뉴스 본문 검색(벡터)", ("news_vectors",), ("daily_news",), "하루 2번 · 뉴스 수집 뒤", 30,
                   added="2026-11-06"),
              # 그래프 매일 반영(빠른 관계·속성만, scripts/build_kg.py --fast) — Ask Scout 그래프 답이 최대 7일 늦던 것(2026-11-06)
              Feed("graph_daily", "그래프 매일 반영(이적설·기사·소집·선수 값)", ("kg_fast",), ("daily_data",), "매일", 36,
                   ("rumor_history.csv",), added="2026-11-06"),   # 이적설 이력 누적(식은 것 포함, 2026-11-09)
              # 이적 그래프 증분(scripts/kg_sync_transfers.py — 뉴스 수집마다 LINKED_TO 증거 단계·공식 기록·루머 주장), 2026-12-21
              Feed("graph_transfers", "이적 그래프 증분(이적설·확정 근거·루머 주장)", ("kg_transfers",), ("daily_news",),
                   "2시간마다 · 뉴스 수집 뒤", 12, added="2026-12-21",
                   fallback="그래프가 쉬면(무료 AuraDB) 화면은 그대로 — 이적설 지도·WINDOW 카드는 API 가 같은 규칙으로 계산"),
              # Ask Scout 답 평가 — 운영 /api/scout 30문항(그래프 질의 0행·결과에 없는 숫자·'데이터 없음' 답), 2026-11-06
              Feed("scout_answers", "Ask Scout 답 평가", ("scout_answers",), ("kg_reload",), "주 1회 · 화 12:00 KST", WEEK_H,
                   ("scout_answers.json",), added="2026-11-06"),
              # 데이터 배포본(서버 DB·캐시 → data-live, 운영 서버가 바뀐 파일만 받음) — 데이터 커밋 재배포 대신(2026-10-26)
              # arena_live = 그 안의 ARENA 카드·상대 구단(scripts/precompute_team_units.py) — 못 만들면 지난 배포본의 것이 실린다. 날짜·이유는 watchdog arena_data
              Feed("publish_data", "운영 데이터 배포본(data-live)", ("build_db_live", "team_units_live", "arena_live", "publish_data", "publish_request"),
                   ("publish_data", "match_refresh"), "데이터 수집이 끝날 때마다", 30, added="2026-10-26"),
              # 백엔드 배포 — 자동 배포 대신 하루 한 번·수동, 코드가 바뀐 날만 실제 배포(scripts/deploy_backend.py, 2026-10-29)
              Feed("deploy", "백엔드 배포(Render · 코드 바뀐 날만)", ("deploy_backend",), ("deploy_backend",),
                   "매일 02:30 KST · 수동", 36, added="2026-10-29"),
          ), checks=("watchdog: hub(스냅샷 36시간)",)),
)


def step_index() -> dict[str, tuple[Agent, Feed]]:
    """단계 이름 → (에이전트, feed)."""
    out: dict[str, tuple[Agent, Feed]] = {}
    for a in AGENTS:
        for f in a.feeds:
            for s in f.steps:
                out[s] = (a, f)
    return out
