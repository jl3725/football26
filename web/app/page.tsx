"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useTracking } from "@/lib/tracking";
import { getTeams, getNextTeams, getOverview, getContext, getRecommend, getDiscover, getNews, getPlayers, getPlayerDetail, getHeatmaps, ahead, setActiveLeague, type Team, type NextSeason, type Overview, type Context } from "@/lib/api";
import { accent as toAccent } from "@/lib/ui";
import Sidebar from "@/components/Sidebar";
import StatusBar from "@/components/StatusBar";
import TabBar, { TABS, type TabKey } from "@/components/TabBar";
import GlobalSearch, { FIND_EVENT } from "@/components/GlobalSearch";
import ScoutDock from "@/components/ScoutDock";
import MobileNav from "@/components/MobileNav";
import { PeekProvider } from "@/components/PlayerPeek";
import { MatchPreviewProvider } from "@/components/MatchPreview";
import { LiveProvider } from "@/lib/live";
import { StandingsProvider } from "@/lib/standings";
import { SkelTab } from "@/components/Skeleton";
import { CrestFilter } from "@/components/v2/kit";
import { GoTabCtx, scrollToWhenReady } from "@/lib/goTab";
import { Blend, V2 } from "@/components/v2/Photo";
import { faceIn, morph, tappedCrest } from "@/lib/morph";
import { view } from "@/lib/view";
import { mountHolo, tapped } from "@/lib/holo";
import { DEFAULT_TEAM, LEAGUE_TABS, leagueLabel as leagueLabelOf, leagueName as leagueNameOf, leagueSeasonLabel } from "@/lib/leagues";

// 화면별 코드 나누기 — 홈·팀 탭은 열 때 받는다(첫 화면 JS 를 줄여 모바일에서 덜 무겁게, 2026-10-22).
// 첫 화면이 뜬 뒤 쉬는 시간에 나머지도 미리 받아 탭을 눌렀을 때 기다리지 않게 한다(prefetchViews — 같은 import 라 덩어리 하나).
const HomeDashboard = view(() => import("@/components/HomeDashboard"), SkelTab);
const OverviewTab = view(() => import("@/components/OverviewTab"), SkelTab);
const SignalsTab = view(() => import("@/components/SignalsTab"), SkelTab);
const AnalyticsTab = view(() => import("@/components/AnalyticsTab"), SkelTab);
const SquadTab = view(() => import("@/components/SquadTab"), SkelTab);
const Squad2 = view(() => import("@/components/blend/Squad2"), SkelTab);
const Recruit2 = view(() => import("@/components/blend/Recruit2"), SkelTab);
const Schedule2 = view(() => import("@/components/blend/Schedule2"), SkelTab);
const Analytics2 = view(() => import("@/components/blend/Analytics2"), SkelTab);
const Network2 = view(() => import("@/components/blend/Network2"), SkelTab);
const Inbox2 = view(() => import("@/components/blend/Inbox2"), SkelTab);
const News2 = view(() => import("@/components/blend/News2"), SkelTab);
const NetworkTab = view(() => import("@/components/NetworkTab"), SkelTab);
const ScheduleTab = view(() => import("@/components/ScheduleTab"), SkelTab);
const PlayerTab = view(() => import("@/components/PlayerTab"), SkelTab);
const TeamScreen = view(() => import("@/components/team/TeamScreen"), SkelTab);
const V2_TABS = new Set<string>(["overview", "player", "squad", "schedule", "news", "signals", "analytics", "network", "transfer"]);      // 새 모양으로 옮긴 탭
const PlayerScreen = view(() => import("@/components/player/PlayerScreen"), SkelTab);   // UI v2 시안
const SquadScreen = view(() => import("@/components/squad/SquadScreen"), SkelTab);
const ScheduleScreen = view(() => import("@/components/schedule/ScheduleScreen"), SkelTab);
const NewsScreen = view(() => import("@/components/news/NewsScreen"), SkelTab);
const InboxScreen = view(() => import("@/components/inbox/InboxScreen"), SkelTab);
const TransferTab = view(() => import("@/components/TransferTab"), SkelTab);
const NewsTab = view(() => import("@/components/NewsTab"), SkelTab);
// 첫 화면이 뜬 뒤 미리 받을 것 — 지금 쓰는 화면만(예전 목록은 옛 화면을 가리켜, 새 탭들은 눌러야 받기 시작했다)
const VIEWS = [OverviewTab, Inbox2, Analytics2, Squad2, Network2, Schedule2, PlayerTab, Recruit2, News2, HomeDashboard];

function prefetchViews() {
  const run = () => { for (const v of VIEWS) v.preload(); };
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(run, { timeout: 6000 });
  else setTimeout(run, 3000);
}

/** 뒤로 가기 — 화면이 다시 그려져 그 높이까지 자라면 보던 자리로. 사용자가 먼저 움직이면 그만둔다 */
let quit: (() => void) | null = null;
function returnTo(y?: number) {
  quit?.();                                                                              // 뒤로를 연달아 누르면 앞의 것을 끝낸다 — 두 자리를 오가며 화면이 튀었다
  if (!y || y < 40) return;
  const end = performance.now() + 7000, keys = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
  let stop = false, tall = 0, calm = 0;
  const halt = () => { stop = true; keys.forEach((k) => window.removeEventListener(k, halt)); };
  keys.forEach((k) => window.addEventListener(k, halt, { passive: true })); quit = halt;
  const step = () => {
    if (stop || performance.now() > end) return halt();
    const h = document.documentElement.scrollHeight;
    if (h - window.innerHeight >= y) { if (Math.abs(window.scrollY - y) > 1) window.scrollTo({ top: y, behavior: "instant" }); calm = h === tall ? calm + 1 : 0; if (calm > 8) return halt(); }
    tall = h; setTimeout(step, 100);
  };
  step();
}

// 리그 목록·기본 팀·이름은 lib/leagues.ts 한 곳

export default function Page() {
  const [teams, setTeams] = useState<Team[] | null>(null);  // null = 이 리그의 구단 목록을 받는 중
  const [nextS, setNextS] = useState<NextSeason | null>(null);
  const [sel, setSel] = useState<string>("Arsenal");
  const [tab, setTab] = useState<TabKey>("overview");
  const [home, setHome] = useState(true); // 첫 랜딩 = 리그 홈(전역)
  const [league, setLeagueSel] = useState("EPL");
  // 받은 개요는 어느 팀 것인지와 함께 둔다 — 팀을 옮긴 직후 이전 팀 개요로 새 팀 화면을 한 번 그려
  // '/api/lineup/Arsenal?league=LigaPortugal' 같은 헛요청(404)이 나가고 이전 팀 내용이 잠깐 보이던 것(2026-12-24)
  const [got, setOv] = useState<{ of: string; d: Overview } | null>(null);
  const ov = got && got.of === sel ? got.d : null;
  const [ctx, setCtx] = useState<Context | null>(null);
  const [loading, setLoading] = useState(false);
  // 팀 화면 실패 — 404 만 '데이터 없음', 나머지(서버가 깨는 중·5xx·시간 초과)는 '서버 응답 없음'. 예전엔 서버가 안 뜬 날
  // 모든 팀이 '이 구단의 데이터가 아직 없습니다'로 보였다(2026-10-26)
  const [ovErr, setOvErr] = useState<false | "nodata" | "down">(false);
  const [ovTry, setOvTry] = useState(0);
  const yAt = useRef(0);                                    // 누르기 직전 스크롤 — 뒤로 가면 보던 자리로(예전엔 늘 맨 위, 2026-12-29)
  useEffect(() => {
    const keep = () => { yAt.current = window.scrollY; };
    document.addEventListener("click", keep, true); return () => document.removeEventListener("click", keep, true);
  }, []);
  const autoPick = useRef("");                              // 화면이 스스로 고른 첫 선수 — 뒤로 가기 기록에 쌓지 않는다
  const [urlPlayer, setUrlPlayer] = useState("");           // Player 탭에서 고른 선수 — 주소에 남겨 공유·새로고침 유지
  const onPick = useCallback((p: string, auto: boolean) => { autoPick.current = auto ? p : ""; setUrlPlayer(p); }, []);
  const [homeView, setHomeView] = useState<"all" | "league" | "INTL">("all");   // 전체 홈 · 리그 홈 · 국가대표
  const [intlComp, setIntlComp] = useState<string | undefined>(undefined);       // ?wc=1(예전 링크) → 월드컵 기록
  const [navOpen, setNavOpen] = useState(false);
  // 화면은 2.0(ui=3) 하나 — '이전 화면 보기' 버튼은 2026-12-28 에 없앴다. 그 버튼으로 옛 화면을 골라 둔 브라우저도 새 화면으로 돌아오게
  // 저장해 둔 값은 지운다. ?ui=1 은 개발 비교용(그 주소로 연 동안만)
  const [ui, setUi] = useState("3");
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("ui");
    if (q) setUi(q);
    try { localStorage.removeItem("ui"); } catch { /* 저장소를 못 쓰는 브라우저 */ }
  }, []);
  const [urlReady, setUrlReady] = useState(false);
  useEffect(() => mountHolo(), []);                          // 선수 카드의 빛·기울기, 방금 누른 것 기억(화면 전환용)

  // 글꼴 프리셋(?font=sport|modern|classic) — 고르면 이 브라우저에 기억
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("font");
      const f = q || localStorage.getItem("font") || "sport";
      if (q) localStorage.setItem("font", q);
      document.documentElement.dataset.font = f;
    } catch { document.documentElement.dataset.font = "sport"; }
  }, []);

  // 화면 상태 ↔ 주소 — 새로고침·링크 공유·뒤로가기 유지. 서버 렌더와 어긋나지 않게 첫 렌더 뒤에 주소를 읽는다.
  //   /                       전체 홈            /?league=LaLiga        라리가 리그 홈        /?wc=1  월드컵
  //   /?league=LaLiga&team=Barcelona&tab=squad   팀 화면 · &tab=player&player=Lamine%20Yamal 선수
  // 예전엔 리그 홈이 주소에 없어 새로고침·뒤로 가기·사이드바 '리그 홈'이 모두 전체 홈으로 갔다(2026-10-20 점검).
  useEffect(() => {
    const apply = () => {
      const p = new URLSearchParams(window.location.search);
      const lg = p.get("league") ?? "";
      const l = LEAGUE_TABS.some((x) => x.key === lg) ? lg : "EPL";
      const t = p.get("team");
      const tb = p.get("tab");
      setActiveLeague(l); setLeagueSel(l);
      if (t) {
        setSel(t); setHome(false);
        setTab(TABS.some((x) => x.key === tb) ? (tb as TabKey) : "overview");
        const pl = p.get("player");                       // ?tab=player&player=Bukayo Saka — 선수 바로 열기(공유 링크·QA)
        setUrlPlayer(pl ?? "");
      } else {
        setSel(DEFAULT_TEAM[l] ?? ""); setHome(true);
        setHomeView(p.get("intl") || p.get("wc") ? "INTL" : p.has("league") ? "league" : "all");
        setIntlComp(p.get("wc") ? "fifa.world" : p.get("comp") ?? undefined);
      }
    };
    apply();
    setUrlReady(true);
    prefetchViews();
    const back = (e: PopStateEvent) => { apply(); returnTo((e.state as { y?: number } | null)?.y); };
    window.addEventListener("popstate", back);
    return () => window.removeEventListener("popstate", back);
  }, []);
  useEffect(() => {
    if (!urlReady) return;
    const p = new URLSearchParams();
    if (home) {
      if (homeView === "league") p.set("league", league);        // 리그 홈은 EPL 도 주소에 남긴다
      else if (homeView === "INTL") p.set("intl", "1");
    } else {
      if (league !== "EPL") p.set("league", league);
      if (sel) {
        p.set("team", sel);
        if (tab !== "overview") p.set("tab", tab);
        if (tab === "player" && urlPlayer) p.set("player", urlPlayer);
        // 스카우팅 리포트가 열려 있으면 공유 링크에 남긴다(PlayerTab 이 열고 닫을 때 report=1 을 넣고 뺀다)
        if (tab === "player" && new URLSearchParams(window.location.search).get("report") === "1") p.set("report", "1");
      }
    }
    const qs = p.toString() ? `?${p.toString()}` : "";
    if (window.location.search === qs) return;
    // 선수 탭이 스스로 고른 첫 선수는 새 기록이 아니다 — 쌓으면 뒤로 가기가 '선수 없는 주소 → 다시 첫 선수'를 맴돌아 탭을 못 벗어난다
    const now = new URLSearchParams(window.location.search);
    const auto = !home && tab === "player" && autoPick.current === urlPlayer && now.get("tab") === "player" && now.get("team") === sel;
    if (!auto) window.history.replaceState({ ...window.history.state, y: yAt.current }, "");
    window.history[auto ? "replaceState" : "pushState"](null, "", qs || window.location.pathname);
  }, [urlReady, league, home, homeView, sel, tab, urlPlayer]);

  useEffect(() => {
    if (!urlReady) return;
    let alive = true;                                       // 리그를 빨리 바꾸면 늦게 온 앞 리그의 답이 새 리그 이름 아래 구단 목록을 덮었다(2026-12-31)
    setActiveLeague(league); // 모든 fetcher 기본 리그 갱신
    setTeams(null); setNextS(null);
    getTeams().then((x) => alive && setTeams(x)).catch(() => alive && setTeams([]));
    getNextTeams().then((x) => alive && setNextS(x)).catch(() => {});
    getContext().then(setCtx).catch(() => {});
    return () => { alive = false; };
  }, [league, urlReady]);
  // Recruit 탭의 무거운 계산(추천·탐색)은 그 탭에 마우스를 올리거나 포커스·터치할 때 미리 요청 — 누르는 사이 서버가 계산.
  // 예전엔 팀 화면마다 2.5초 뒤 무조건 보내서, 배포 직후 빈 캐시에서 Overview 요청들과 0.1 CPU 를 다퉈
  // 개요가 17~28초 걸렸고(2026-10-22 측정), 탐색은 top=40 이라 탭이 쓰는 top=150 캐시도 못 데웠다.
  const warmed = useRef<Set<string>>(new Set());
  const onTabIntent = (k: TabKey) => {
    // 뉴스·선수 화면은 미리 만들어 두지 못한다(뉴스는 2시간마다, 선수는 7천 명) — 누르기 직전에 먼저 부른다(운영 0.9~3.2초)
    const once = `${k}|${league}|${sel}`;
    if (!sel || tab === k || warmed.current.has(once)) return;
    if (k === "news") { warmed.current.add(once); ahead(() => getNews(sel)); return; }
    if (k === "player") {
      warmed.current.add(once);
      ahead(() => getHeatmaps(sel));
      ahead(() => getPlayers(sel)).then((x) => { const p = urlPlayer || x?.players?.[0]?.player; if (p) ahead(() => getPlayerDetail(sel, p)); });
      return;
    }
    if (k !== "transfer") return;
    warmed.current.add(once);
    getRecommend(sel).catch(() => {});
    getDiscover(sel, { top: 150 }).catch(() => {});                // RecruitPool 첫 요청과 같은 주소
  };
  useEffect(() => {
    if (!urlReady || !sel || home) return;                    // 홈에서는 고른 팀이 없다 — 누르지 않은 기본 팀 개요를 받지 않는다
    let alive = true;
    setLoading(true); setOvErr(false);
    getOverview(sel)
      .then((d) => { if (alive) { setOv({ of: sel, d }); setLoading(false); } })
      .catch((e) => { if (alive) { setOv(null); setOvErr((e as { status?: number })?.status === 404 ? "nodata" : "down"); setLoading(false); } });
    return () => { alive = false; };
  }, [sel, urlReady, ovTry, home]);

  // 팀 색은 팀 화면에서만 — 전체·리그 홈은 브랜드 색(예전엔 홈도 마지막 팀(아스날) 빨강으로 물들었다)
  const teamColor = ov?.color ?? teams?.find((t) => t.name === sel)?.color ?? got?.d.color;      // 팀을 옮기는 동안 앞 팀 색·순위가 남지 않게
  const accent = !home && teamColor ? toAccent(teamColor) : "#ff4d5e";
  const tracking = useTracking(home ? "" : sel);   // Inbox 탭 숫자 = 읽지 않은 영입 후보 소식(Signals 맨 위 TRACKING 과 같은 응답)
  const meta = TABS.find((t) => t.key === tab)!;

  const isPromoted = !!nextS?.promoted?.includes(sel);
  // 누른 구단의 로고가 팀 화면 머리글로 이어진다 — 새 화면은 개요 응답을 기다리지 않고 누른 로고를 먼저 그린다(crest)
  const [crest, setCrest] = useState({ of: "", src: "" });
  const top = () => window.scrollTo({ top: 0, behavior: "instant" });
  const toTeam = (t: string, go: () => void) => {
    const c = tappedCrest();
    morph(() => { if (c) setCrest({ of: t, src: c.currentSrc || c.src }); go(); top(); }, c, ".tb-team > img", "hero-crest");
  };
  const pickTeam = (t: string) => toTeam(t, () => { setHome(false); setSel(t); setTab("overview"); setNavOpen(false); });
  // 리그를 함께 받아 필요 시 리그 전환 후 팀 선택 (월드컵 탭에서 타 리그 클럽 클릭용)
  const pickLeagueTeam = (t: string, lg?: string, tb?: string) => toTeam(t, () => {
    if (lg && lg !== league) { setActiveLeague(lg); setLeagueSel(lg); }
    setHome(false); setSel(t); setTab(TABS.some((x) => x.key === tb) ? (tb as TabKey) : "overview"); setNavOpen(false);
  });
  // 전역 검색: 선수 클릭 → 소속팀으로 이동 + Player 탭에 그 선수 카드 표시
  const pickPlayer = (club: string, lg: string, player: string) => {
    if (lg && lg !== league) { setActiveLeague(lg); setLeagueSel(lg); }
    setHome(false); setSel(club); setUrlPlayer(player); setTab("player"); setNavOpen(false); top();
  };
  const leagueName = leagueNameOf(league);
  const leagueLabel = leagueLabelOf(league);
  const switchLeague = (l: string) => {
    if (l === league) { setHome(true); setHomeView("league"); setNavOpen(false); return; }
    setActiveLeague(l);
    setLeagueSel(l);
    setSel(DEFAULT_TEAM[l] ?? "");
    setHome(true);
    setHomeView("league");                                 // 리그를 고르면 그 리그 홈으로(전체 홈이 아니라)
    setNavOpen(false);
  };

  const changeTab = (k: TabKey) => {
    // 탭 전환을 부드럽게 — View Transitions API(크롬·엣지·사파리 18+), 미지원·움직임 줄이기 설정이면 즉시
    type VT = { ready?: Promise<void>; finished?: Promise<void>; updateCallbackDone?: Promise<void> };
    const d = document as Document & { startViewTransition?: (cb: () => void) => VT };
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (d.startViewTransition && !reduce) {
      // 탭을 빠르게 연달아 누르면 앞 전환이 '건너뜀'으로 끝난다 — 정상 동작이라 조용히 넘긴다(콘솔 오류 방지)
      const vt = d.startViewTransition(() => flushSync(() => setTab(k)));
      for (const pr of [vt?.ready, vt?.finished, vt?.updateCallbackDone]) pr?.catch(() => {});
    } else setTab(k);
  };
  const goTab = useCallback((k: TabKey, anchor?: string) => { setTab(k); window.scrollTo({ top: 0 }); if (anchor) scrollToWhenReady(anchor); }, []);

  function renderTab() {
    if (!urlReady) return <SkelTab />;
    if (home) return <HomeDashboard accent={accent} onPickTeam={pickTeam} onPickLeagueTeam={pickLeagueTeam}
      leagueLabel={leagueLabel} league={league} leagues={LEAGUE_TABS} onLeague={switchLeague}
      view={homeView} onView={setHomeView} initialIntlComp={intlComp} />;
    if (ovErr === "down") return (
      <div className="nodata-card">
        <div className="nodata-emoji">📡</div>
        <h3>{sel}</h3>
        <p>서버 응답이 없어요 — 깨어나는 중일 수 있어요(무료 서버는 쉬면 잠들고, 깨는 데 1~2분)</p>
        <button className="loan-more" onClick={() => setOvTry((n) => n + 1)}>다시 시도</button>
      </div>
    );
    if (ovErr) return (
      <div className="nodata-card">
        <div className="nodata-emoji">{isPromoted ? "🆙" : "📭"}</div>
        <h3>{sel}</h3>
        <p>{isPromoted
          ? `${leagueName} 승격팀 · 개막 후 수집`
          : "이 구단의 데이터가 아직 없습니다."}</p>
      </div>
    );
    if (tab === "overview") return !ov ? <SkelTab /> : ui === "2" ? <TeamScreen key={`${league}|${sel}`} ov={ov} accent={accent} /> : <OverviewTab key={sel} ov={ov} accent={accent} />;
    const props = { team: sel, accent };
    switch (tab) {
      case "signals": return ui === "2" ? <InboxScreen key={`${league}|${sel}`} team={sel} logo={ov?.team === sel ? ov.logo : ""} accent={accent} league={league} /> : ui === "3" ? (ov?.team === sel ? <Inbox2 key={`${league}|${sel}`} ov={ov} accent={accent} /> : <SkelTab />) : <SignalsTab key={sel} {...props} />;
      case "analytics": return ui === "3" ? (ov?.team === sel ? <Analytics2 key={`${league}|${sel}`} ov={ov} accent={accent} /> : <SkelTab />) : <AnalyticsTab key={sel} {...props} />;
      case "squad": return ui === "2" ? <SquadScreen key={`${league}|${sel}`} team={sel} accent={accent} league={league} /> : ui === "3" ? (ov?.team === sel ? <Squad2 key={`${league}|${sel}`} ov={ov} accent={accent} /> : <SkelTab />) : <SquadTab key={sel} {...props} />;
      case "network": return ui === "3" ? (ov?.team === sel ? <Network2 key={`${league}|${sel}`} ov={ov} accent={accent} /> : <SkelTab />) : <NetworkTab key={sel} {...props} />;
      case "schedule": return ui === "2" ? <ScheduleScreen key={`${league}|${sel}`} team={sel} logo={ov?.team === sel ? ov.logo : ""} accent={accent} league={league} /> : ui === "3" ? (ov?.team === sel ? <Schedule2 key={`${league}|${sel}`} ov={ov} accent={accent} /> : <SkelTab />) : <ScheduleTab key={sel} {...props} />;
      case "player": return ui === "2" ? <PlayerScreen key={`${league}|${sel}`} team={sel} league={league} accent={accent} player={urlPlayer} onPlayer={setUrlPlayer} /> : <PlayerTab key={sel} team={sel} accent={accent} initialPlayer={urlPlayer} onPlayer={onPick} />;
      case "transfer": return ui === "3" ? (ov?.team === sel ? <Recruit2 key={`${league}|${sel}`} ov={ov} accent={accent} /> : <SkelTab />) : <TransferTab key={sel} {...props} />;
      case "news": return ui === "2" ? <NewsScreen key={`${league}|${sel}`} team={sel} league={league} /> : ui === "3" ? (ov?.team === sel ? <News2 key={`${league}|${sel}`} ov={ov} accent={accent} /> : <SkelTab />) : <NewsTab key={sel} {...props} />;
      default: return null;
    }
  }

  const seasonLabel = ctx ? leagueSeasonLabel(league, ctx.data_season) : "";   // MLS = '2026'
  const win = ctx?.windows?.[league] ?? ctx?.window;      // 이적시장 날짜는 리그마다 다르다
  const isV2 = ui === "2" && (home || V2_TABS.has(tab));

  return (
    <V2.Provider value={isV2}>
    <Blend.Provider value={ui === "3"}>
    <GoTabCtx.Provider value={goTab}>
    <PeekProvider onOpenPlayer={(club, lg, p) => pickPlayer(club, lg, p)} onOpenTeam={(club, lg) => pickLeagueTeam(club, lg)}>
    <LiveProvider>
    <StandingsProvider>
    <MatchPreviewProvider>
    <div className={`app${navOpen ? " nav-open" : ""}${home ? " at-home" : ""}`} data-ui={isV2 ? "2" : ui === "3" ? "3" : undefined} data-tab={home ? "home" : tab} style={{ ["--accent" as any]: accent }}>
      <CrestFilter />
      <div className="app-atmosphere" aria-hidden="true" />
      <button className="nav-scrim" aria-label="메뉴 닫기" onClick={() => setNavOpen(false)} />
      <Sidebar teams={teams ?? []} wait={!teams} sel={home ? "" : sel}
        onSelect={(t) => { const go = () => { setSel(t); if (t !== sel) setUrlPlayer(""); setNavOpen(false); if (home) { setHome(false); setTab("overview"); } }; if (t === sel && !home) go(); else toTeam(t, go); }}
        seasonLabel={seasonLabel} next={nextS} phase={ctx?.window?.phase} atHome={home && homeView === "league"} onHome={() => {
          setHome(true);
          setHomeView("league");                             // 사이드바 '리그 홈' = 지금 리그의 홈(전체 홈 아님)
          setNavOpen(false);
        }}
        league={league} onLeague={switchLeague} onPickTeam={pickLeagueTeam} />
      <main className="main">
        <div className="workspace-shell">
          <div className="workspace-rail">
            <button
              className="mobile-nav-toggle"
              aria-label="구단 및 리그 메뉴 열기"
              aria-controls="primary-navigation"
              aria-expanded={navOpen}
              onClick={() => setNavOpen(true)}
            >
              <span /><span /><span />
            </button>
            <StatusBar accent={accent} ctx={ctx} league={league} />
          </div>

          <header className={`workspace-header${home ? " is-home" : ""}`}>
            {/* 홈은 대시보드가 자기 제목을 갖는다('오늘의 축구'·리그 이름) — 여기선 검색만 */}
            {!home && <div className="workspace-context">
              <div className="workspace-kicker">
                <span className="context-pulse" />
                {ov?.standing?.rank ? `${leagueLabel} · #${ov.standing.rank} · ${ov.standing.points} PTS` : leagueLabel}
              </div>
              <div className="topbar">
                <div className="tb-team">
                  {!home && (crest.of === sel ? <img src={crest.src} alt="" /> : ov?.logo && <img src={ov.logo} alt="" />)}
                  <div>
                    <h1>{sel}</h1>
                    <div className="tb-path">
                      <span className="tb-tab">{meta.label}</span>
                      <span className="tb-sep">/</span>
                      <span>{meta.kr}</span>
                    </div>
                  </div>
                </div>
                <div className="tb-live">
                  <span className="livedot" />
                  {win?.is_open ? `${win.label} ${win.kr ?? ""} WINDOW` : `${seasonLabel} SEASON`}
                </div>
              </div>
            </div>}
            <div className="global-search-wrap">
              <GlobalSearch accent={accent} onPickPlayer={(c, l, p) => morph(() => pickPlayer(c, l, p), faceIn(tapped()), "[data-hero]")} onPickTeam={pickLeagueTeam} />
            </div>
          </header>

          {!home && <TabBar active={tab} accent={accent} onIntent={onTabIntent} badges={{ signals: tracking.nNew }} onChange={changeTab} />}

          <div className="content" key={home ? "home" : tab}>
            {renderTab()}
          </div>
        </div>
      </main>

      <MobileNav at={!home ? "team" : homeView === "all" ? "all" : "league"} team={sel} logo={ov?.team === sel ? ov.logo : undefined}
        onHome={() => { setHome(true); setHomeView("all"); setNavOpen(false); window.scrollTo({ top: 0 }); }}
        onLeague={() => { setHome(true); setHomeView("league"); setNavOpen(false); window.scrollTo({ top: 0 }); }}
        onTeam={() => { if (home) { setHome(false); setTab("overview"); } setNavOpen(false); window.scrollTo({ top: 0 }); }}
        onFind={() => window.dispatchEvent(new Event(FIND_EVENT))} />

      {/* 전역 AI 어시스턴트 — 어느 탭/팀에서도 우하단 버블(⌘K)로 열림, 컨텍스트=현재 팀 */}
      <ScoutDock team={home ? "" : sel} league={league} accent={accent} onNavigate={pickLeagueTeam} />
    </div>
    </MatchPreviewProvider>
    </StandingsProvider>
    </LiveProvider>
    </PeekProvider>
    </GoTabCtx.Provider>
    </Blend.Provider>
    </V2.Provider>
  );
}
