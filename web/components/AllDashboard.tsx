"use client";
import { daysUntil, kstParts } from "@/lib/kst";
import dynamic from "next/dynamic";
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getHomeAll, getFixtures, getHubPulse, getLeagueLab, fmtEur, feeLabel, type HomeAll, type Fixture, type HubMover, type HubPulse, type LeagueLab, type Trend, type HubSnapshot } from "@/lib/api";
import { ResultsTicker, WatchGrid, OverUnder, InjuryImpact, OVER_UNDER_INFO, INJURY_IMPACT_INFO } from "./HubPulse";
import LeagueFocus from "./LeagueFocus";
import { MatchRecap } from "./MatchReview";
import PredictionLeague from "./PredictionLeague";
import { Skel, SkelCards } from "./Skeleton";
import { mgrName, outletName } from "@/lib/names";
import CountUp from "./CountUp";
import MatchCard, { MatchHero } from "./MatchCard";
import SectionHead from "./SectionHead";
import Info from "./Info";
import { TrendArrow } from "./Trend";
import { usePeek } from "./PlayerPeek";
import { usePins } from "@/lib/pins";
import { HomeTracking } from "./Tracking";
import WindowStrip from "./WindowStrip";
import { LEAGUES_ACTIVE } from "@/lib/leagues";
import { BIG, lgEn } from "@/lib/match";
import { seasonLongLabel, seasonStatusText } from "@/lib/season";
import SeasonOpener from "./SeasonOpener";
import { MeaningTag } from "./Meaning";
import { SS_NOTE, ovrMeaning, ssMeaning } from "@/lib/meaning";
import { ageText } from "@/lib/ui";
import Photo, { Blend, V2 } from "./v2/Photo";
import Home2 from "./blend/Home2";
import { keepTrying, retryOnce } from "@/lib/retry";
import { dLabel, windowInfo } from "@/lib/window";
import MatchCover from "./blend/MatchCover";
import Poster from "./team/Poster";

const DeadlineDay = dynamic(() => import("./deadline/DeadlineDay"), { ssr: false });   // 마감 며칠만 쓰는 화면 — 평소 홈 첫 화면에 싣지 않는다

// 전 리그 홈(디자인 v5) — '오늘 무엇을 봐야 하나' 순서로:
//   이번 주 최대 빅매치(크게) + 요약 숫자 → 빅매치 3 → 무엇이 바뀌었나 · 리그 순위 → 빅딜 · 주의 보드 → 이적 소식 · 감독 교체.
// 데이터: /api/home/all(배포 시 미리 계산) + /api/fixtures(매일 갱신 일정).

type Pick = (team: string, league?: string, tab?: string) => void;
type Row = {
  key: string; player: string; club: string; club_logo: string; league: string; photo: string;
  sub: string; why: ReactNode; ovr?: number; trend?: Trend; right?: ReactNode; bare?: boolean;
  keyWhy?: boolean;   // why 가 이 탭의 핵심(몸값 대비·시장가치 변화) — 폰에서도 이름 아래 한 줄로(폰은 오른쪽 why 칸을 숨긴다)
};

const TODAY_EN = () => { const d = kstParts(); return `${String(d.m).padStart(2, "0")}.${String(d.d).padStart(2, "0")} ${d.en}`; };

function PlayerRow({ r, rank, onPick }: { r: Row; rank?: number; onPick: Pick }) {
  const peek = usePeek();
  return (
    <div className="pr5">
      {rank != null && <span className="pr5-rk">{rank}</span>}
      <button className="pr5-ph peekable" onClick={(e) => peek(e, { name: r.player, club: r.club, league: r.league })} aria-label={`${r.player} 미리보기`}>
        {r.photo ? <Photo src={r.photo} alt="" /> : r.club_logo ? <img className="logo" src={r.club_logo} alt="" /> : <span />}
      </button>
      <button className="pr5-who" onClick={(e) => peek(e, { name: r.player, club: r.club, league: r.league })} title={`${r.player} 미리보기`}>
        <b>{r.player}</b>
        <span>{r.club_logo && <img src={r.club_logo} alt="" />}{r.sub}</span>
        {r.keyWhy && <span className="pr5-why-m">{r.why}</span>}
      </button>
      <span className="pr5-why">{r.why}</span>
      {r.right ?? (r.ovr != null && <OvrCell ovr={r.ovr} trend={r.trend} bare={r.bare} />)}
    </div>
  );
}

// LEAGUE FOCUS 탭 — TIER 1·2 는 탭, 2부·TIER 3 는 '+N' 메뉴(리그 열셋을 한 줄에 놓으면 폰에서 세 줄, 2026-10-23)
function FocusTabs({ snaps, cur, onPick }: { snaps: HubSnapshot[]; cur: string; onPick: (lg: string) => void }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    box.current?.querySelector(".ft5-menu")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    const close = (e: MouseEvent | KeyboardEvent) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  const main = snaps.filter((x) => (x.rank_group ?? 0) < 2);
  const more = snaps.filter((x) => (x.rank_group ?? 0) >= 2);
  const inMore = more.some((x) => x.league === cur);
  return (
    <div className="seg5 seg5-head ft5">
      {main.map((x) => <button key={x.league} className={x.league === cur ? "on" : ""} onClick={() => onPick(x.league)}>{lgEn(x.league) || x.league_name}</button>)}
      {more.length > 0 && (
        <span className="ft5-more" ref={box}>
          <button className={inMore ? "on" : "ft5-more-btn"} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {inMore ? lgEn(cur) : `+${more.length}`} ▾
          </button>
          {open && (
            <span className="ft5-menu" role="menu">
              {more.map((x) => (
                <button key={x.league} role="menuitem" className={x.league === cur ? "on" : ""}
                  onClick={() => { onPick(x.league); setOpen(false); }}>{lgEn(x.league) || x.league_name}</button>
              ))}
            </span>
          )}
        </span>
      )}
    </div>
  );
}

// OVR 숫자 + 등급 단어(OVR GUIDE 와 같은 띠·색) — 숫자만으로는 82 가 어느 정도인지 안 읽혔다
// bare = 등급 단어 없이 숫자(색)만 — MOVERS 처럼 행마다 숫자가 이미 여럿인 목록
function OvrCell({ ovr, trend, bare = false }: { ovr: number; trend?: Trend; bare?: boolean }) {
  const mn = ovrMeaning(ovr);
  return (
    <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3, flexShrink: 0 }} title={`OVR ${ovr} · ${mn.label}`}>
      <span className="pr5-ovr" style={{ color: mn.c }}>{ovr}{trend && <TrendArrow t={trend} ovr={ovr} />}</span>
      {!bare && <span style={{ font: "600 var(--t1)/1 var(--font-ui)", color: mn.c, whiteSpace: "nowrap" }}>{mn.label}</span>}
    </span>
  );
}

// 평점 + 뜻(Sofascore 평균 6.8~6.9 기준)
const rt = (r: number) => <>평점 {r.toFixed(2)} <MeaningTag sm m={ssMeaning(r)} title={SS_NOTE} /></>;
// 평점 숫자만(뜻은 색·호버) — 한 행에 숫자가 둘 이상일 때
const rtn = (r: number) => <b style={{ color: ssMeaning(r).c }} title={`평점 ${r.toFixed(2)} · ${ssMeaning(r).label}`}>{r.toFixed(2)}</b>;

function Tabs<T extends string>({ items, cur, onChange }: { items: { k: T; label: string; n?: number }[]; cur: T; onChange: (k: T) => void }) {
  return (
    <div className="tabs5" role="tablist">
      {items.map((t) => (
        <button key={t.k} role="tab" aria-selected={cur === t.k} className={cur === t.k ? "on" : ""} onClick={() => onChange(t.k)}>
          {t.label}{t.n != null && <em>{t.n}</em>}
        </button>
      ))}
    </div>
  );
}

const sub = (club: string, pos?: string, extra?: string) => [club, pos, extra].filter(Boolean).join(" · ");
const POS_SHORT: Record<string, string> = {
  "Goalkeeper": "GK", "Centre-Back": "CB", "Left-Back": "LB", "Right-Back": "RB", "Defensive Midfield": "DM",
  "Central Midfield": "CM", "Attacking Midfield": "AM", "Left Midfield": "LM", "Right Midfield": "RM",
  "Left Winger": "LW", "Right Winger": "RW", "Second Striker": "SS", "Centre-Forward": "CF",
};
const posShort = (p: string) => POS_SHORT[p] ?? p;

export default function AllDashboard({ onPick, switcher, leagueMap }: {
  accent?: string; onPick: Pick; switcher?: ReactNode; leagueMap?: ReactNode;
}) {
  const [d, setD] = useState<HomeAll | null>(null);
  const [fx, setFx] = useState<Fixture[] | null>(null);
  const [fxToday, setFxToday] = useState<Fixture[]>([]);   // 오늘 경기 — 방금 끝난(FT) 경기를 MATCH RECAP 에 바로 올린다
  const [pulse, setPulse] = useState<HubPulse | null>(null);
  const [lab, setLab] = useState<LeagueLab | null>(null);
  const [mv, setMv] = useState<string>("up");
  const [mvMore, setMvMore] = useState(false);
  const [lg, setLg] = useState<string>("");
  const [watch, setWatch] = useState<"all" | "inj" | "con">("all");
  const [dealsMore, setDealsMore] = useState(false), [wireMore, setWireMore] = useState(false);
  const [xferOpen, setXferOpen] = useState(false);   // 이적시장 마감 중엔 이적·감독 섹션을 접어 둔다(홈이 13,000px 이던 것)
  const { pins } = usePins(), v2 = useContext(V2), blend = useContext(Blend);
  const [opener, setOpener] = useState(false);
  const t0 = useRef(Date.now());
  const [slow, setSlow] = useState(false), [again, setAgain] = useState(0);
  useEffect(() => { let a = true; keepTrying(getHomeAll, () => a, () => a && setSlow(true)).then((x) => a && setD(x)).catch(() => {}); return () => { a = false; }; }, [again]);
  // 시즌 오프닝 — 브라우저 세션당 한 번. 데이터가 2.5초 넘게 늦으면(콜드스타트) 이미 기다린 사람에게 또 보여 주지 않는다.
  useEffect(() => {
    if (!d) return;
    try {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (!reduce && !sessionStorage.getItem("opener-seen") && Date.now() - t0.current < 2500) setOpener(true);
      sessionStorage.setItem("opener-seen", "1");
    } catch { /* 저장소 없음 — 오프닝 생략 */ }
  }, [d]);
  const closeOpener = useCallback(() => setOpener(false), []);
  // 리그 분석 랩 — 고른 리그만 불러온다(서버 6시간 캐시)
  const focusLg = lg || d?.snapshots.find((x) => x.table.length > 0)?.league || "";
  useEffect(() => {
    if (!focusLg) return;
    let a = true; setLab(null);
    keepTrying(() => getLeagueLab(focusLg), () => a).then((x) => a && setLab(x)).catch(() => {});
    return () => { a = false; };
  }, [focusLg]);
  // 빅매치 — 실패를 '빅매치 없음'으로 보이지 않게 따로 표시(서버가 깨어나는 중이면 시간 초과가 난다)
  const [fxErr, setFxErr] = useState(false);
  const [fxTry, setFxTry] = useState(0);
  useEffect(() => {
    let a = true; setFxErr(false);
    retryOnce(() => getFixtures(7))
      .then((x) => { if (a) { setFx(x.big); setFxToday([...x.big, ...x.today]); } })
      .catch(() => { if (a) { setFx([]); setFxErr(true); } });
    return () => { a = false; };
  }, [fxTry]);
  useEffect(() => { let a = true; keepTrying(getHubPulse, () => a).then((x) => a && setPulse(x)).catch(() => {}); return () => { a = false; }; }, []);

  const pinned = useMemo(() => new Set(pins.map((p) => p.team)), [pins]);

  if (!d) return (
    <div className="h5 skel-wrap">
      {slow && <div className="nodata-card"><h3>GLOBAL DASHBOARD</h3><p>서버 응답 없음 — 무료 서버가 깨어나는 데 1~2분 · 자동으로 다시 시도 중</p>
        <button className="loan-more" onClick={() => setAgain((n) => n + 1)}>다시 시도</button></div>}
      <Skel h={60} w={320} r={12} style={{ marginBottom: 20 }} />
      <Skel h={300} r={18} style={{ marginBottom: 24 }} />
      <SkelCards n={6} cols="repeat(auto-fill, minmax(320px, 1fr))" />
    </div>
  );

  // ── 무엇이 바뀌었나(OVR 변화 + 기존 스포트라이트 묶음) ──
  // 행마다 그 탭의 숫자 하나만 — 예전 RISERS 는 '지난 시즌 65 → 73 · 평점 7.42 좋음 · 73 ▲8 · 로테이션'으로 같은 변화를 두 번 썼다(2026-10-23)
  const basisTxt = d.movers_basis === "2w" ? "2주 전" : "지난 시즌";
  const moverRow = (p: HubMover): Row => ({
    key: p.player + p.club, player: p.player, club: p.club, club_logo: p.club_logo, league: p.league, photo: p.photo,
    sub: sub(p.club, p.pos), why: "", bare: true,
    ovr: p.ovr, trend: p.basis === "2w" ? { ovr_d: p.delta, form_d: null, ovr_prev: null } : { ovr_d: null, form_d: null, ovr_prev: p.ovr_prev },
  });
  const MV: { k: string; label: string; rows: Row[] }[] = [
    { k: "up", label: "RISERS", rows: (d.movers_up ?? []).map(moverRow) },
    { k: "down", label: "FALLERS", rows: (d.movers_down ?? []).map(moverRow) },
    { k: "form", label: "HOT FORM", rows: d.hot_form.map((p) => ({ key: p.player + p.club, player: p.player, club: p.club, club_logo: p.club_logo, league: p.league, photo: p.photo, sub: sub(p.club, p.pos), why: rt(p.rating), ovr: p.ovr, bare: true })) },
    { k: "prospect", label: "PROSPECTS", rows: d.prospects.map((p) => ({ key: p.player + p.club, player: p.player, club: p.club, club_logo: p.club_logo, league: p.league, photo: p.photo, sub: sub(p.club, p.pos), why: <>{ageText(p.age)} · {rtn(p.rating)}</>, ovr: p.ovr, bare: true })) },
    // 가성비 — 숫자에 뜻을 붙인다('€75.0M +5'가 몸값·OVR 변화처럼 읽혔다, 2026-10-30 사용자). 기대 OVR 은 마우스를 올리면
    { k: "value", label: "VALUE PICKS", rows: d.value_picks.map((p) => ({ key: p.player + p.club, player: p.player, club: p.club, club_logo: p.club_logo, league: p.league, photo: p.photo, sub: sub(p.club, p.pos),
      why: <span title={p.ovr_expected != null ? `같은 나이·포지션·몸값 선수들의 평균 OVR ${p.ovr_expected} → 실제 ${p.ovr} (${p.ovr_gap && p.ovr_gap > 0 ? "+" : ""}${p.ovr_gap})` : undefined}>{fmtEur(p.value_eur)}{p.ovr_gap ? <> · 몸값 대비 <b style={{ color: "var(--positive)" }}>+{p.ovr_gap}</b></> : null}</span>, ovr: p.ovr, bare: true, keyWhy: true })) },
    // 시장가치 상승 — 가장 최근 TM 갱신(직전 값 → 갱신 값 · 갱신일). TM 은 리그마다 시즌에 몇 번 몰아서 갱신
    { k: "riser", label: "MARKET ▲", rows: d.risers.map((p) => ({ key: p.player + p.club, player: p.player, club: p.club, club_logo: p.club_logo, league: p.league, photo: p.photo,
      sub: sub(p.club, undefined, p.date ? `${p.date.slice(5).replace("-", "/")} 갱신` : undefined),
      why: p.prev_eur ? `${fmtEur(p.prev_eur)} → ${fmtEur(p.value_eur)}` : fmtEur(p.value_eur), right: <span className="td up">▲{p.pct}%</span>, keyWhy: true })) },
  ].filter((t) => t.rows.length > 0);
  const curMv = MV.find((t) => t.k === mv) ?? MV[0];
  const MV_INFO: Record<string, ReactNode> = {
    form: <><p><b>최근 5경기</b> — 전 대회 경기별 평점의 평균(출전 시간 가중). 리그 수준만큼 보정한 순서.</p>
      <p className="muted">최근 5경기 중 4경기 이상 평점이 있고 3주 안에 뛴 선수 · 리그당 3명.</p></>,
    prospect: <><p><b>21세 이하</b> — 시즌 평점을 리그 수준만큼 보정한 순서. 표시된 평점은 보정 전 값.</p></>,
    value: <><p><b>몸값 대비</b> — 같은 나이·포지션·몸값 선수들의 평균 OVR(기대 OVR)보다 실제 OVR 이 얼마나 높은가.</p>
      <p className="muted">28세 이하 · OVR 70+ · 리그당 3명 · 포지션(GK·DEF·MID·ATT)당 2명, 차이가 같으면 몸값 낮은 순.</p></>,
    riser: <><p><b>TM 최근 갱신</b> — Transfermarkt 는 리그마다 시즌에 몇 번 몰아서 시장가치를 갱신합니다. 선수마다 가장 최근 갱신에서 오른 폭(직전 값 → 갱신 값).</p>
      <p className="muted">가장 최근 갱신일 45일 안 · 직전 값 €2M 이상. 갱신이 없는 리그는 비어 있다가 TM 이 갱신하면 들어옵니다.</p></>,
  };

  // ── 리그 순위 ──
  const snaps = d.snapshots.filter((s) => s.table.length > 0);
  const snap = snaps.find((s) => s.league === lg) ?? snaps[0];
  const top = snap?.table[0]?.points || 1;


  // ── 주의 보드: 부상·복귀 + 계약 만료, 내 팀 먼저 ──
  type W = { key: string; player: string; club: string; club_logo: string; league: string; photo: string; sub: string; badge: string; tone: string; kind: "inj" | "con" };
  const W_ALL: W[] = [
    ...d.injuries.map((p): W => ({ key: "i" + p.player + p.date, player: p.player, club: p.club, club_logo: p.club_logo, league: p.league, photo: p.photo,
      sub: sub(p.club, p.injury), badge: p.event === "return" ? "복귀" : "부상", tone: p.event === "return" ? "up" : "warn", kind: "inj" })),
    ...d.contracts.map((p): W => ({ key: "c" + p.player, player: p.player, club: p.club, club_logo: p.club_logo, league: p.league, photo: p.photo,
      sub: sub(p.club, `OVR ${p.ovr}`, p.until ? `${p.until.slice(0, 7).replace("-", ".")} 만료` : ""), badge: p.until ? `D-${daysUntil(p.until)}` : "만료 임박", tone: "neutral", kind: "con" })),
  ];
  // ALL = 부상과 계약을 번갈아 — 부상만 열두 명이라 계약은 한 줄도 안 보이고 INJURIES 와 똑같았다(2026-12-29)
  const inj = W_ALL.filter((w) => w.kind === "inj"), con = W_ALL.filter((w) => w.kind === "con");
  const mix = Array.from({ length: Math.max(inj.length, con.length) }, (_, i) => [inj[i], con[i]]).flat().filter(Boolean);
  const wList = (watch === "all" ? mix : W_ALL.filter((w) => w.kind === watch))
    .sort((a, b) => Number(pinned.has(b.club)) - Number(pinned.has(a.club)));

  // 같은 경기를 여러 섹션에 반복하지 않는다 — BIG MATCHES 의 PSG–Lyon·바르사–레알이 바로 아래 MATCHES TO WATCH 에
  // 또 나왔다(2026-10-20 점검). 빅매치에 오른 경기는 WATCH 에서 빼고, WATCH 의 이유(순위 승부처)는 빅매치 카드 태그로 합친다
  const watchById = new Map((pulse?.watch ?? []).filter((w) => w.event_id).map((w) => [w.event_id as string, w]));
  const withWhy = (m: Fixture): Fixture => {
    const w = m.event_id ? watchById.get(m.event_id) : undefined;
    return w ? { ...m, tags: Array.from(new Set([...(m.tags ?? []), ...w.why])) } : m;
  };
  // 2.0 표지 — 오늘 열리는 빅매치가 있으면 그 경기를 먼저, 빅매치가 없는 주에는 '볼 경기' 1순위를 올린다(v1 은 점수 순 그대로)
  const now2 = (m: Fixture) => Number(blend && m.d_day === 0 && m.big >= BIG), order = fx ? [...fx].sort((a, b) => now2(b) - now2(a)) : null;
  const pickOne = blend && order && !order.length ? pulse?.watch[0] : undefined;
  const hero = order && order.length ? withWhy(order[0]) : pickOne ?? null;
  const rest = order ? order.slice(1, 4).map(withWhy) : [];
  const shownIds = new Set([hero, ...rest].map((m) => m?.event_id).filter(Boolean) as string[]);
  const watchRest = (pulse?.watch ?? []).filter((w) => !w.event_id || !shownIds.has(w.event_id));
  const s = d.summary;
  // 이적 칸 이름 — 지금(또는 마지막) 창: 겨울 창이면 WINTER·겨울(예전엔 'SUMMER SPEND · 여름 빅딜' 고정)
  const winEn = d.window?.window === "winter" ? "WINTER" : "SUMMER";
  const winKr = d.window?.window === "winter" ? "겨울" : "여름";
  const mvRows = curMv ? curMv.rows.slice(0, mvMore ? 12 : 6) : [];

  const kpis = !s ? [] : ([
              ...(!d.window?.is_open && pulse && pulse.results.length > 0 ? [
                // 시즌 중엔 여름 이적 숫자 대신 이번 주 경기 — 최근 3일 결과 수·골/경기, 이변 수(2026-10-20 점검)
                ["RESULTS · 3D", pulse.results.length, undefined,
                  `최근 3일 경기 · 경기당 ${(pulse.results.reduce((a, r) => a + r.home.goals + r.away.goals, 0) / pulse.results.length).toFixed(2)}골`],
                ["SHOCKS", pulse.results.filter((r) => r.upset).length, undefined, "이변 · 최근 3일",
                  <p key="u">경기 전 이길 확률이 25% 아래였던 팀이 이긴 경기 수(최근 3일). 확률은 경기 전에 기록한 자체 모델 값(없으면 Elo 기준).</p>],
              ] : [
                [`${winEn} SPEND`, s.spend_eur, (v: number) => (v < 1e6 ? "€0" : fmtEur(v)), `${winKr} 이적료 · ${d.leagues.length}개 리그`],
                ["SIGNINGS", s.signings, undefined, "영입 · 임대 제외"],
              ]),
              ["MANAGER CHANGES", s.manager_changes, undefined, `이번 시즌 감독 교체 · 시즌 중 ${s.manager_changes_inseason ?? 0}`],
              ["INJURED", s.injured, undefined, `현재 부상 결장 · ${d.leagues.length}개 리그${s.suspended ? ` · 출장 정지 ${s.suspended}명 별도` : ""}`],
            ] as [string, number, ((v: number) => string) | undefined, string, ReactNode?][]);
  const openerEl = <>
      {opener && (
        <SeasonOpener season={d.window?.label || seasonLongLabel(d.window?.data_season_id)} seasonLong={seasonLongLabel(d.window?.data_season_id)}
          crests={d.snapshots.filter((x) => x.table[0]?.logo).map((x) => ({ logo: x.table[0].logo, team: x.table[0].team, league: x.league }))}
          stats={s} match={hero} onDone={closeOpener} spendLabel={`${winEn} SPEND`} />
      )}
  </>;
  const headEl = <>
      <header className="h5-head">
        <div>
          <div className="h5-eyebrow">ALL LEAGUES · {seasonLongLabel(d.window?.data_season_id)} SEASON</div>
          <div className="h5-title-row">
            <h1 className="h5-title">GLOBAL DASHBOARD</h1>
            <button className="h5-replay" onClick={() => setOpener(true)} title="시즌 오프닝 다시 보기">▶ SEASON OPENER</button>
          </div>
          <p className="h5-sub">{TODAY_EN()} · {seasonStatusText(d.window, d.window?.label ?? "", d.window?.label ?? "")}{d.window?.is_open ? "" : (() => { const w = windowInfo(d.window); return w?.phase === "soon" ? ` · ${w.kr} 이적시장 ${dLabel(w.days)}` : " · 이적시장 마감"; })()}</p>
        </div>
        {switcher}
      </header>
  </>;
  const board = LEAGUES_ACTIVE.some((l) => !l.lite && !!d.windows?.[l.key]?.closing);
  const windowEl = <>
      {/* 이적시장 기간 — 맨 위 TRANSFER WINDOW 띠(열리기 2주 전엔 한 줄 예고) */}
      <WindowStrip w={d.window} windows={d.windows} board={board} spend={s?.spend_eur ?? 0} signings={s?.signings ?? 0} wire={d.buzz}
        onDeals={() => document.getElementById("top-transfers")?.scrollIntoView({ behavior: "smooth", block: "start" })} />
      {/* 마감 이틀 전 ~ 다음 날 — 라이트 리그만 마감인 날(덴마크·스위스)은 그 리그 홈에서만 */}
      {board && <DeadlineDay onPick={onPick} />}
  </>;
  const mapEl = <>
      {leagueMap}
  </>;
  const tickerEl = <>
      {pulse && <ResultsTicker results={pulse.results} onPick={onPick} />}
  </>;
  const heroEl = <>
      <div className="h5-hero-row">
        {hero && v2 ? <Poster m={hero} onTeam={(t, l) => onPick(t, l)} /> : hero ? <MatchHero m={hero} onPick={(t, l) => l && onPick(t, l)} />
          : fx === null ? <Skel h={300} r={18} />
          : fxErr ? (
            <div className="card h5-hero-empty">
              <span>경기 정보를 못 불러왔어요
                <Info label="불러오기 실패 이유"><p>서버가 깨어나는 중일 수 있어요.</p><p className="muted">무료 서버는 15분 쉬면 잠들고, 깨는 데 1~2분 걸립니다. 잠시 뒤 다시 시도해 주세요.</p></Info>
              </span>
              <button className="loan-more" style={{ marginLeft: 10 }} onClick={() => { setFx(null); setFxTry((n) => n + 1); }}>다시 시도</button>
            </div>
          )
          : <div className="card h5-hero-empty"><span>이번 주 빅매치 없음
              <Info label="빅매치 기준"><p>빅매치 지수 35 이상인 경기가 7일 안에 없습니다.</p><p className="muted">지수 = 대회 비중(챔스 등)·순위 맞대결·양 팀 전력을 합친 점수.</p></Info>
            </span></div>}
        {s && (
          <div className="h5-kpis">
            {kpis.map(([l, v, f, m, info]) => (
              <div className="kpi5" key={l}><span className="kpi5-l">{l}</span><b className="kpi5-v"><CountUp value={v} format={f} /></b>
                <span className="kpi5-m">{m}{info ? <Info label={`${l} 기준`}>{info}</Info> : null}</span></div>
            ))}
          </div>
        )}
      </div>
  </>;
  const trackEl = <>
      {/* ★ 내 팀 영입 후보 소식 — 후보를 둔 내 팀이 없으면 아무것도 안 그린다 */}
      <HomeTracking pins={pins} onOpen={(t, l) => onPick(t, l, "signals")} />
  </>;
  const bigEl = <>
      {rest.length > 0 && (
        <section className="h5-sec">
          <SectionHead title="BIG MATCHES" kr="이번 주 빅매치" meta={`7일 이내 · ${fx!.length}경기`} />
          <div className="h5-grid3">{rest.map((m, i) => <MatchCard key={m.event_id ?? i} m={m} onPick={(t, l) => l && onPick(t, l)} />)}</div>
        </section>
      )}
  </>;
  const recapEl = <>
      {pulse && pulse.results.length + fxToday.length > 0 && (
        <MatchRecapSec results={pulse.results} extra={fxToday} />
      )}
  </>;
  const predictEl = <>
      {/* 팬 투표 vs 우리 모델 — 누가 더 잘 맞히나 */}
      <PredictionLeague />
  </>;
  const watchEl = blend ? <>
      {rest.length + watchRest.length > 0 && (
        <section className="h5-sec">
          <SectionHead title="MATCHES TO WATCH" kr="볼 만한 경기" meta={`7일 이내${rest.length ? ` · 빅매치 ${rest.length}` : ""}`}
            info={<><p>큰 카드 = 빅매치(대회 비중·순위 맞대결·전력).</p><p>나머지 = 리그별 순위 승부처 — 순위표에서 맞붙는 의미가 큰 경기입니다.</p></>} />
          <WatchGrid items={watchRest} big={rest} onPick={onPick} />
        </section>
      )}
  </> : <>
      {watchRest.length > 0 && (
        <section className="h5-sec">
          <SectionHead title="MATCHES TO WATCH" kr="주목할 매치" meta="7일 이내"
            info={<><p>리그별 순위 승부처 — 순위표에서 맞붙는 의미가 큰 경기입니다.</p><p className="muted">위 BIG MATCHES 에 오른 경기는 빼고, 그 이유는 빅매치 카드 태그로 합칩니다.</p></>} />
          <WatchGrid items={watchRest} onPick={onPick} />
        </section>
      )}
  </>;
  const focusEl = <>
      {snap && (
        <section className="h5-sec">
          <SectionHead title="LEAGUE FOCUS" kr="리그 집중"
            right={<FocusTabs snaps={snaps} cur={snap.league} onPick={setLg} />} />
          <LeagueFocus league={snap.league} lab={lab} onPick={onPick} />
        </section>
      )}
  </>;
  const moversEl = <>
      <div className="h5-row">
        {curMv && (
          <section className="card h5-card">
            <SectionHead title="MOVERS" kr="선수 동향"
              meta={curMv.k === "up" || curMv.k === "down" ? `OVR · ${basisTxt} 대비` : curMv.k === "value" ? "몸값 대비 OVR" : curMv.k === "riser" ? "TM 최근 갱신 기준" : `${d.leagues.length}개 리그`}
              info={MV_INFO[curMv.k]} />
            <Tabs items={MV.map((t) => ({ k: t.k, label: t.label }))} cur={curMv.k} onChange={(k) => { setMv(k); setMvMore(false); }} />
            <div className="pr5-list">{mvRows.map((r, i) => <PlayerRow key={r.key} r={r} rank={i + 1} onPick={onPick} />)}</div>
            {curMv.rows.length > 6 && <button className="more5" onClick={() => setMvMore((v) => !v)}>{mvMore ? "SHOW LESS" : `SHOW ${curMv.rows.length - 6} MORE`}</button>}
          </section>
        )}
        <section className="card h5-card h5-side">
          <SectionHead title="OVER / UNDER" kr="전력 대비 성적" info={OVER_UNDER_INFO} />
          {pulse ? <OverUnder over={pulse.over} under={pulse.under} onPick={onPick} /> : <Skel h={260} r={12} />}
        </section>
      </div>
  </>;
  const injuryEl = <>
      <div className="h5-row">
        <section className="card h5-card">
          <SectionHead title="INJURY IMPACT" kr="부상 타격" meta="팀 OVR 손실" info={INJURY_IMPACT_INFO} />
          <InjuryImpact rows={d.injury_impact ?? []} onPick={onPick} />
        </section>
        <section className="card h5-card h5-side">
          <SectionHead title="WATCHLIST" kr="주의 보드" meta={pins.length ? "내 팀 먼저" : "팀 화면 ☆ 로 내 팀 고정"} />
          <Tabs items={[{ k: "all" as const, label: "ALL" }, { k: "inj" as const, label: "INJURIES" }, { k: "con" as const, label: "CONTRACTS" }]} cur={watch} onChange={setWatch} />
          <div className="pr5-list">
            {wList.slice(0, 7).map((w) => (
              <PlayerRow key={w.key} onPick={onPick}
                r={{ key: w.key, player: w.player, club: w.club, club_logo: w.club_logo, league: w.league, photo: w.photo, sub: w.sub, why: "",
                  right: <span className={`bdg ${w.tone}`}>{pinned.has(w.club) ? "★ " : ""}{w.badge}</span> }} />
            ))}
            {wList.length === 0 && <p className="empty5">표시할 항목이 없습니다.</p>}
          </div>
        </section>
      </div>
  </>;
  const foldEl = <>
      {!d.window?.is_open && !xferOpen && (
        <button className="h5-fold" onClick={() => setXferOpen(true)} title="이적시장 마감 중이라 접어 둠">
          <b>TRANSFERS &amp; MANAGERS</b><span>빅딜·감독·이적 소식 펼치기 ▾</span>
        </button>
      )}
  </>;
  const marketEl = <>
      {(d.window?.is_open || xferOpen || blend) && <>
      <div className="h5-row">
        <section className="card h5-card" id="top-transfers">
          <SectionHead title="TOP TRANSFERS" kr={`${winKr} 빅딜`} meta="이적료 순" />
          <div className="dl5-list">
            {d.top_deals.slice(0, dealsMore ? 12 : 6).map((x, i) => (
              <button className="dl5" key={x.player + i} onClick={() => onPick(x.to, x.league)}>
                <span className="pr5-rk">{i + 1}</span>
                {x.photo ? <Photo className="dl5-ph" src={x.photo} alt="" /> : <span className="dl5-ph" />}
                <span className="dl5-who"><b>{x.player}</b>
                  <span className="dl5-route">{x.from || "—"}<svg width="14" height="14" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    <span className="dl5-to">{x.to_logo && <img src={x.to_logo} alt="" />}<em>{x.to}</em></span></span>
                </span>
                <span className="dl5-pos" title={x.pos}>{posShort(x.pos)}</span>
                <b className="dl5-fee">{feeLabel(x.fee_eur, x.fee_text)}</b>
              </button>
            ))}
            {d.top_deals.length === 0 && <p className="empty5">{d.window?.is_open ? `${winKr} 창 — 아직 확정된 영구 이적 없음` : "이번 창 영구 이적 없음"}</p>}
          </div>
          {d.top_deals.length > 6 && <button className="more5" onClick={() => setDealsMore((v) => !v)}>{dealsMore ? "SHOW LESS" : `SHOW ${d.top_deals.length - 6} MORE`}</button>}
        </section>
        <section className="card h5-card h5-side">
          <SectionHead title="MANAGER MOVES" kr="감독 교체" meta={`시즌 중 ${s?.manager_changes_inseason ?? d.manager_changes.filter((c) => c.in_season).length}건 · 최근 순`} />
          <div className="pr5-list">
            {d.manager_changes.slice(0, 7).map((c, i) => (
              <button className="mg5" key={i} onClick={() => onPick(c.team, c.league)}>
                {c.photo ? <Photo className="mg5-ph" src={c.photo} alt="" /> : c.logo ? <img className="mg5-ph logo" src={c.logo} alt="" /> : <span className="mg5-ph" />}
                <span className="mg5-who"><b>{mgrName(c.current)}</b><span>{c.logo && <img src={c.logo} alt="" />}{c.team} · {mgrName(c.previous) === "공석" ? "공석 뒤 부임" : `${c.previous} 후임`}</span></span>
                <span className="mg5-date">{c.changed_at ? c.changed_at.slice(5).replace("-", ".") : (c.when_label ?? "")}</span>
              </button>
            ))}
            {d.manager_changes.length === 0 && <p className="empty5">감독 교체 없음</p>}
          </div>
        </section>
      </div>

      <section className="card h5-card">
        <SectionHead title="TRANSFER WIRE" kr="이적 소식" meta="최신순" info={<><p>최근 2주 안에 서로 다른 매체 2곳 이상이 전했거나, 공식 이적 기록이 있는 소식만.</p><p className="muted">AGREED·DONE 은 기사 한 건의 표현이 아니라 여러 보도를 대조한 단계. 이미 그 팀 소속인 선수의 지난 이적 기사는 제외.</p></>} />
        <div className="bz5-list" data-cut={wireMore ? undefined : ""}>
          {d.buzz.slice(0, 10).map((b, i) => (
            <a className="bz5" key={i} href={b.link || undefined} target="_blank" rel="noopener noreferrer">
              <span className={`bdg ${b.tier === "agreed" || b.tier === "done" ? "up" : "neutral"}`}>{{ done: "DONE", agreed: "AGREED", terms: "TERMS", talks: "TALKS" }[b.tier as string] ?? "RUMOUR"}</span>
              <span className="bz5-t">{b.title}</span>
              <span className="bz5-src">{lgEn(b.league) || b.league_name} · {outletName(b.source)}</span>
            </a>
          ))}
          {d.buzz.length === 0 && <p className="empty5">새 이적 소식 없음</p>}
        </div>
        {d.buzz.length > 6 && <button className="more5 more5-p" onClick={() => setWireMore((v) => !v)}>{wireMore ? "SHOW LESS" : `SHOW ${Math.min(10, d.buzz.length) - 6} MORE`}</button>}
      </section>
      </>}
  </>;
  if (blend) {
    const bar = kpis.length > 0 && <div className="mc-kpi ts5-kpis">{kpis.map(([l, v, f, m, info]) => <div key={l}><em>{l}</em><b><CountUp value={v} format={f} /></b><span>{m}{info ? <Info label={`${l} 기준`}>{info}</Info> : null}</span></div>)}</div>;
    const cover = hero ? <MatchCover m={hero} onPick={(t, l) => l && onPick(t, l)} foot={bar} pick={!!pickOne} /> : <>{heroEl}</>;
    return <Home2 has={{ watch: rest.length + watchRest.length > 0, recap: !!pulse && pulse.results.length + fxToday.length > 0, map: !!leagueMap, focus: !!snap }}
      p={{ opener: openerEl, head: headEl, window: windowEl, map: mapEl, ticker: tickerEl, cover, tracking: trackEl, big: null, recap: recapEl, predict: predictEl, watch: watchEl, focus: focusEl, movers: moversEl, injury: injuryEl, market: marketEl }} />;
  }
  return (
    <div className="h5 fade">
      {openerEl}{headEl}{windowEl}{mapEl}{tickerEl}{heroEl}{trackEl}{bigEl}{recapEl}{predictEl}{watchEl}{focusEl}{moversEl}{injuryEl}{foldEl}{marketEl}
    </div>
  );
}

// MATCH RECAP — 최근 주요 결과의 자동 리뷰 카드(결과가 하나도 없으면 섹션째 숨김)
function MatchRecapSec({ results, extra }: { results: HubPulse["results"]; extra: Fixture[] }) {
  return (
    <section className="h5-sec rc5-sec">
      <SectionHead title="MATCH RECAP" kr="경기 리뷰" meta="최근 주요 결과"
        info={<><p>ESPN 경기 기록(득점·카드·팀 기록)으로 자동으로 만든 리포트입니다.</p><p className="muted">카드를 누르면 경기 리뷰 전체를 봅니다.</p></>} />
      <MatchRecap results={results} extra={extra} />
    </section>
  );
}
