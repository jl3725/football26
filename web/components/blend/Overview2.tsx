"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { getThisWeek, type Overview, type TeamSeason, type ThisWeek } from "@/lib/api";
import type { LiveTableRow } from "@/lib/liveTable";
import { teamStory } from "@/lib/story";
import SectionHead from "../SectionHead";
import { Skel } from "../Skeleton";
import { SeasonSnapshot } from "../TeamSeason";
import Briefing from "./Briefing";
import Cover from "./Cover";
import Matchday from "./Matchday";
import Portal from "./Portal";
import Why from "./Why";

// 팀 Overview 2.0 — v1 의 색·카드·정보는 그대로 두고 순서를 팬의 질문으로 바꾼다.
//   지금 어떤가(표지) → 무슨 일이 있나(브리핑) → 왜 이 순위인가 → 다음 경기 → 시즌 흐름 → 핵심 선수 → 이끄는 사람 → 탭별 상세(입구)
// 기능 하나에 집은 탭 하나(12/24 사용자: 안쪽 탭이 위쪽 탭과 겹침) — 포메이션·나이·부상은 Squad, 시즌 지표·득점 유형은 Analytics, 이적·예산은 Recruit 에서만 그린다.
export type Parts = Record<"ticker" | "manager" | "club" | "stars" | "captain", ReactNode>;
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
      <Briefing team={ov.team} league={ov.league} week={week} />
      {season === undefined ? <Wait id="ov-why" title="LEAGUE POSITION" kr="순위 분석"><div className="why-g"><Skel h={380} r={12} /><div className="ov2-w"><Skel h={118} r={12} /><Skel h={118} r={12} /><Skel h={118} r={12} /></div></div></Wait> : season && story && <div id="ov-why"><Why ov={ov} season={season} story={story} next={week?.opponent?.team} /></div>}
      {week === undefined ? <Wait id="ov-next" title="MATCHDAY" kr="다음 경기"><Skel h="auto" r={14} style={{ aspectRatio: "1000 / 530" }} /></Wait> : hasWeek && <Matchday team={ov.team} league={ov.league} d={week!} accent={accent} />}
      <SeasonSnapshot d={season} team={ov.team} league={ov.league} color={ov.color} bare />
      <div className="ov2-g">{parts.stars}<div className="ov2-lead">{parts.captain}{parts.manager}</div>{parts.club}</div>
      <Portal ov={ov} season={season} week={week} />
    </div>
  );
}

/** 불러오는 동안에도 완성된 화면과 같은 뼈대 — 제목은 먼저 보인다. */
const Wait = ({ id, title, kr, children }: { id: string; title: string; kr: string; children: ReactNode }) => <section className="card ov2-wait" id={id} aria-busy="true"><SectionHead title={title} kr={kr} />{children}</section>;
