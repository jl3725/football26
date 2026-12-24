"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getThisWeek, type Overview, type TeamSeason, type ThisWeek } from "@/lib/api";
import type { LiveTableRow } from "@/lib/liveTable";
import { teamStory } from "@/lib/story";
import SectionHead from "../SectionHead";
import { Skel } from "../Skeleton";
import { SeasonSnapshot } from "../TeamSeason";
import Briefing from "./Briefing";
import Cover from "./Cover";
import Matchday from "./Matchday";
import Why from "./Why";

// 팀 Overview 2.0 — v1 의 색·카드·정보는 그대로 두고 순서를 팬의 질문으로 바꾼다.
//   지금 어떤가(표지) → 무슨 일이 있나(브리핑) → 왜 이 순위인가 → 다음 경기 → 누가 뛰나 → 기록 → 구단
export type Parts = Record<"ticker" | "strength" | "profile" | "scoring" | "manager" | "club" | "stars" | "extra" | "lineup" | "captain", ReactNode>;
const JUMP: [string, string, string][] = [["ov-now", "NOW", "지금"], ["ov-why", "WHY", "이유"], ["ov-next", "NEXT", "다음 경기"], ["ov-squad", "SQUAD", "선수단"], ["ov-data", "DATA", "기록"], ["ov-club", "CLUB", "구단"]];

export default function Overview2({ ov, season, accent, form, liveRow, pin, parts }: {
  ov: Overview; season: TeamSeason | null | undefined; accent: string; form: string[]; liveRow: LiveTableRow | undefined; pin: ReactNode; parts: Parts;
}) {
  const [week, setWeek] = useState<ThisWeek | null | undefined>(undefined), story = useMemo(() => teamStory(ov, season), [ov, season]);
  useEffect(() => { let on = true; setWeek(undefined); getThisWeek(ov.team).then((x) => on && setWeek(x)).catch(() => on && setWeek(null)); return () => { on = false; }; }, [ov.team]);
  const live = liveRow?.live ? <span className="hero-live" title="공식 순위(매일 아침 갱신) 전 — 라이브 스코어를 더한 잠정 순위">{liveRow.live.state === "in" && <i className="live-dot" />}{liveRow.live.label} · 잠정</span> : null;
  const hasWeek = !!week && (week.week.length > 0 || week.xi.placements.length > 0);
  return (
    <div className="fade ov2">
      {parts.ticker}
      <div id="ov-now"><Cover ov={ov} season={season} story={story} week={week} form={form} live={live} pin={pin} /></div>
      <Jump skip={[...(story || season === undefined ? [] : ["ov-why"]), ...(week === null || (week && !hasWeek) ? ["ov-next"] : [])]} />
      <Briefing team={ov.team} league={ov.league} week={week} />
      {season === undefined ? <Wait id="ov-why" title="WHY" kr="전력에서 순위까지"><div className="why-g"><Skel h={380} r={12} /><div className="ov2-w"><Skel h={118} r={12} /><Skel h={118} r={12} /><Skel h={118} r={12} /></div></div></Wait> : season && story && <div id="ov-why"><Why ov={ov} season={season} story={story} next={week?.opponent?.team} /></div>}
      {week === undefined ? <Wait id="ov-next" title="MATCHDAY" kr="다음 경기"><Skel h="auto" r={14} style={{ aspectRatio: "1000 / 530" }} /></Wait> : hasWeek && <Matchday team={ov.team} league={ov.league} d={week!} accent={accent} />}
      <SeasonSnapshot d={season} team={ov.team} league={ov.league} color={ov.color} bare />
      <div id="ov-squad" className="ov2-g">{parts.lineup}{parts.stars}<div className="ov2-lead">{parts.captain}{parts.manager}</div></div>
      <div id="ov-data" className="grid">{parts.strength}{parts.profile}{parts.scoring}{parts.club}</div>
      <div id="ov-club"><Near>{parts.extra}</Near></div>
    </div>
  );
}

/** 불러오는 동안에도 완성된 화면과 같은 뼈대 — 제목은 먼저 보인다. */
const Wait = ({ id, title, kr, children }: { id: string; title: string; kr: string; children: ReactNode }) => <section className="card ov2-wait" id={id} aria-busy="true"><SectionHead title={title} kr={kr} />{children}</section>;

/** 접지 않는 대신 — 화면이 가까워지면 만든다(서버 요청이 한꺼번에 몰리지 않게). */
function Near({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null), [on, setOn] = useState(false);
  useEffect(() => {
    const e = ref.current; if (!e || on) return;
    if (!("IntersectionObserver" in window)) { setOn(true); return; }
    const o = new IntersectionObserver(([x]) => { if (x.isIntersecting) { setOn(true); o.disconnect(); } }, { rootMargin: "700px 0px" });
    o.observe(e); return () => o.disconnect();
  }, [on]);
  return <div ref={ref} className="ov2-g" style={on ? undefined : { minHeight: "100vh" }}>{on ? children : <Skel h={260} r={14} />}</div>;
}

/** 길잡이 — 긴 화면을 접지 않고 한 번에 건너뛴다. 지금 보는 구획에 불이 들어온다. */
function Jump({ skip }: { skip: string[] }) {
  const [at, setAt] = useState("ov-now"), items = JUMP.filter(([id]) => !skip.includes(id));
  useEffect(() => {
    let raf = 0;
    const f = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { let c = "ov-now"; for (const [id] of JUMP) { const e = document.getElementById(id); if (e && e.getBoundingClientRect().top < window.innerHeight * 0.38) c = id; } setAt(c); }); };
    f(); window.addEventListener("scroll", f, { passive: true }); return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", f); };
  }, []);
  return (
    <nav className="ov2-j" aria-label="이 화면 안에서 이동">
      {items.map(([id, en, ko]) => <a key={id} href={`#${id}`} aria-current={at === id ? "true" : undefined} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}><b>{en}</b><span>{ko}</span></a>)}
    </nav>
  );
}
