"use client";
import type { CSSProperties, ReactNode } from "react";
import type { Overview, TeamSeason, ThisWeek } from "@/lib/api";
import { liftHex, splitKst } from "@/lib/match";
import { useMatchPreview } from "@/lib/matchPreview";
import { rankTone, type TeamStory } from "@/lib/story";
import { hexA, tier } from "@/lib/ui";
import { Crest } from "../MatchCard";
import { glyphs } from "../player/format";
import { Skel } from "../Skeleton";
import { SeasonKpis, useNow } from "../TeamSeason";
import { HeroSquad } from "./Cutouts";

/** 팀 표지 — 구단 이름 앞에 핵심 선수 다섯, 왼쪽에 전력·찬스·득점·수비 리그 순위, 아래 띠에 순위·승점·득실·xG·다음 경기. */
export default function Cover({ ov, season, story, week, form, live, pin }: {
  ov: Overview; season: TeamSeason | null | undefined; story: TeamStory | null; week: ThisWeek | null | undefined; form: string[]; live: ReactNode; pin: ReactNode;
}) {
  const t = tier(ov.ovr.overall), now = useNow(season, ov.team), next = week?.week[0], open = useMatchPreview(), info = ov.info ?? {};
  const opp = next && (next.home.team === ov.team ? next.away : next.home), k = next && splitKst(next.kst);
  return (
    <section className="cv" aria-labelledby="cv-h" style={{ "--c": ov.color, "--c2": liftHex(ov.color), "--n": Math.max(7, glyphs(ov.team)) } as CSSProperties}>
      {ov.logo && <img className="cv-mark" src={ov.logo} alt="" aria-hidden="true" />}
      <h1 id="cv-h">{ov.team}</h1>
      {ov.stars.length >= 3 && <HeroSquad team={ov.team} league={ov.league} stars={ov.stars} out={new Map((week?.absences ?? []).map((a) => [a.player, [a.injury, a.until].filter(Boolean).join(" · ")]))} />}
      <div className="cv-l">
        <p className="cv-eye">#{now?.s.rank ?? ov.standing.rank}{live} · {ov.league.replace(/([a-z])([A-Z])/g, "$1 $2").toUpperCase()}{info.nick ? ` · ${info.nick}` : ""}</p>
        {season === undefined && <span aria-busy="true"><Skel w={150} h={32} r={8} /><Skel w={190} h={32} r={8} style={{ marginTop: 8 }} /></span>}
        {story && <dl className="cv-fx" data-rank="1"><p>LEAGUE RANK<span>{story.n}팀 중</span></p>
          {story.stages.filter((s) => s.key !== "pts").map((s) => <div key={s.key} title={s.value}><dt>{s.en}</dt><dd>{s.ko}<b style={{ color: rankTone(s.mine, story.n) }}>{s.mine}위</b></dd></div>)}</dl>}
      </div>
      <div className="cv-r">
        <div className="ovr-badge" style={{ borderColor: hexA(t.light, 0.5) }}>
          <div className="teko ovr-n" style={{ color: t.light }}>{ov.ovr.overall}</div>
          <div className="ovr-cap" style={{ color: t.light }}>{t.name}</div>
          <div className="ovr-sub" title={`OVR 등급: ${t.ko}`}>OVERALL{ov.ovr.unit_rank?.overall && <em className="ovr-rank"> · 리그 {ov.ovr.unit_rank.overall.rank}위</em>}</div>
        </div>
        <div className="form-row">
          {form.length > 0 && <span className="hero-form-k" title="리그 최근 5경기(왼쪽 → 오른쪽 = 오래된 → 최근)">LEAGUE</span>}
          {form.map((f, i) => <div key={i} className={`dot ${f}`}>{f}</div>)}
        </div>
        {pin}
      </div>
      <div className="cv-bar">
        {season === undefined && <div className="cv-wait" aria-busy="true">{["POSITION", "POINTS", "GOALS", "xG / GAME"].map((x) => <div key={x}><span>{x}</span><Skel w={64} h={28} r={6} /></div>)}</div>}
        {season && now && <SeasonKpis d={season} now={now} />}
        {next && opp && k && (
          <button type="button" className="cv-next" onClick={() => open?.(next)} title="경기 프리뷰 열기">
            <em>NEXT · {next.d_day === 0 ? "TODAY" : `D-${next.d_day}`}</em>
            <b><Crest s={opp} size={26} />{opp.team}</b>
            <span>{k.date} {k.time} · {next.home.team === ov.team ? "홈" : "원정"}</span>
          </button>)}
      </div>
      <p className="cv-foot">{[ov.fullName, info.stadium, ov.capacity ? `${ov.capacity.toLocaleString()}석` : ""].filter(Boolean).join(" · ")}</p>
    </section>
  );
}
