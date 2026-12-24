"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { MatchReview, ReviewSide } from "@/lib/api";
import { chain, getGoalScenes, metres, type GoalRec } from "@/lib/goalScene";
import { surname } from "@/lib/names";
import Info from "../Info";
import { clubBg, kits } from "../player/format";
import p from "../player/player.module.css";
import { Badge } from "../v2/kit";
import GoalScene, { GoalStill, type Club } from "./GoalScene";
import g from "./goalScene.module.css";

const mark = (m: string) => `${m.replace(/[′']/g, "")}′`;
/** 골 카드 줄 — 멈춘 장면 + 분·득점자·방식. 누르면 그 장면. */
export function GoalCards({ xs, sel, rv, colors, wing, onPick }: { xs: { i: number; rec: GoalRec }[]; sel?: number; rv: MatchReview; colors: readonly string[]; wing: (s: ReviewSide, name: string) => number; onPick: (i: number) => void }) {
  return <ul className={g.goals} aria-label="골 장면">{xs.map(({ i, rec }) => { const c = colors[rec.side === "home" ? 0 : 1]; return (
    <li key={rec.id}><button type="button" aria-pressed={sel === i} style={{ "--c": c } as CSSProperties} onClick={() => onPick(i)}>
      <GoalStill rec={rec} wing={wing(rec.side, rec.assist)} color={c} /><time>{mark(rec.minute)}</time><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.2v13.6L19 12z" /></svg>
      <p><Badge src={rv[rec.side].logo} size={26} /><span><b>{surname(rec.scorer)}</b><small>{chain(rec).join(" · ")} · {metres(rec)}m</small></span></p></button></li>); })}</ul>;
}
export const SCENE_NOTE = <p><b>골 장면</b> — 슛 위치·골문 지점·슛 방식·도움 선수·코너킥 방향은 경기 기록(ESPN), 점선 구간과 도움 준 자리·골키퍼 움직임은 추정</p>;

/** 두 팀 선발이 다 없어 90분 다시보기를 못 여는 경기 — 골 장면만. */
export default function GoalReel({ rv }: { rv: MatchReview }) {
  const [xs, setXs] = useState<GoalRec[]>([]), [on, setOn] = useState<{ i: number; n: number } | null>(null), stage = useRef<HTMLDivElement>(null);
  useEffect(() => { let a = true; setXs([]); setOn(null); if (rv.event_id && rv.goals.length) getGoalScenes(rv.event_id).then((x) => a && setXs(x)); return () => { a = false; }; }, [rv.event_id, rv.goals.length]);
  if (!xs.length) return null;
  const colors = kits(clubBg(rv.home.color), clubBg(rv.away.color)), club = (s: ReviewSide): Club => ({ team: rv[s].team, league: rv[s].league, color: colors[s === "home" ? 0 : 1] }), rec = on && xs[on.i];
  return (
    <section className={g.reel} aria-labelledby="rp-h">
      <div className={p.head}><h3 id="rp-h">GOAL SCENES <span>골 장면 · {xs.length}골</span></h3><Info label="골 장면 기준">{SCENE_NOTE}</Info></div>
      {rec && <div className={g.stage} ref={stage}><GoalScene key={on.n} rec={rec} wing={0} att={club(rec.side)} def={club(rec.side === "home" ? "away" : "home")} keeper="" paused={false} onGoal={() => {}} onEnd={() => {}} /></div>}
      <GoalCards xs={xs.map((x, i) => ({ i, rec: x }))} sel={on?.i} rv={rv} colors={colors} wing={() => 0} onPick={(i) => { setOn((q) => ({ i, n: (q?.n ?? 0) + 1 })); requestAnimationFrame(() => stage.current?.scrollIntoView({ block: "center", behavior: "smooth" })); }} />
    </section>
  );
}
