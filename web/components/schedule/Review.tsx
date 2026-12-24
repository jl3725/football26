"use client";
import { seen } from "@/lib/motion";
import type { MatchReview, ReviewSide } from "@/lib/api";
import { surname } from "@/lib/names";
import Clamp from "../Clamp";
import Info from "../Info";
import { usePeek } from "../PlayerPeek";
import p from "../player/player.module.css";
import { Face } from "../v2/kit";
import s from "./schedule.module.css";

// 경기 리뷰(v2) — 한 줄 결론 · 수훈 선수 · 90분 흐름 · 기록 비교. 자료는 예전 리뷰와 같은 /api/review.
export type Ev = { m: number; minute: string; side: ReviewSide; kind: string; who: string; sub: string };
export const events = (rv: MatchReview): Ev[] => [
  ...rv.goals.map((g) => ({ m: g.m, minute: g.minute, side: g.side, kind: "goal", who: g.scorer, sub: g.kind === "pen" ? "페널티킥" : g.kind === "og" ? "자책골" : g.assist ? `도움 ${surname(g.assist)}` : g.kind === "header" ? "헤더" : "" })),
  ...rv.cards.filter((c) => c.color === "red").map((c) => ({ m: c.m, minute: c.minute, side: c.side, kind: "red", who: c.player, sub: "퇴장" })),
  ...rv.pens.map((x) => ({ m: x.m, minute: x.minute, side: x.side, kind: "miss", who: x.player, sub: x.result === "saved" ? "페널티킥 막힘" : "페널티킥 실축" })),
].sort((a, b) => a.m - b.m);
const minute = (t: string) => t.replace(/'\+(\d+)'/, "+$1′").replace(/'/g, "′");

/** 득점·퇴장 — 가운데 분을 두고 홈은 왼쪽, 원정은 오른쪽. */
export function Timeline({ rv, onJump }: { rv: MatchReview; onJump?: (minute: string) => void }) {
  const xs = events(rv), peek = usePeek(), half = rv.ht ? xs.findIndex((e) => e.m > 45 && !e.minute.startsWith("45'")) : -1;
  if (!xs.length) return <p className={p.note}>득점 없는 경기</p>;
  const club = { home: rv.home.team, away: rv.away.team };
  return (
    <ol className={s.line}>
      {xs.map((e, i) => (
        <li key={i} data-side={e.side} data-kind={e.kind} data-ht={i === half ? `전반 ${rv.ht!.home}–${rv.ht!.away}` : undefined}>
          <button type="button" onClick={(ev) => peek(ev, { name: e.who, club: club[e.side] })}><b>{surname(e.who)}</b><small>{e.sub}</small></button>
          {onJump ? <time><button type="button" onClick={() => onJump(e.minute)} aria-label={`${minute(e.minute)} 장면으로`}>{minute(e.minute)}</button></time> : <time>{minute(e.minute)}</time>}</li>))}
    </ol>
  );
}

const LOW = new Set(["foulsCommitted", "offsides", "yellowCards", "redCards"]);
/** 기록 — 가운데에서 양쪽으로. 앞선 쪽만 밝게. */
export function Stats({ rv }: { rv: MatchReview }) {
  const f = (v: number, k: string) => (k === "int" ? String(Math.round(v)) : `${Math.round(v)}%`);
  return (
    <ul className={s.stats} ref={seen}>
      {rv.stats.map((x) => {
        const top = x.fmt === "int" ? Math.max(x.h, x.a, 1) : 100, win = x.h === x.a ? "" : (x.h > x.a) !== LOW.has(x.key) ? "h" : "a";
        return <li key={x.key} data-win={win}><b>{f(x.h, x.fmt)}</b><p><i style={{ width: `${(x.h / top) * 100}%` }} /></p><span>{x.label}</span><p><i style={{ width: `${(x.a / top) * 100}%` }} /></p><b>{f(x.a, x.fmt)}</b></li>;
      })}
    </ul>
  );
}

export default function Story({ rv }: { rv: MatchReview }) {
  const peek = usePeek(), star = rv.star, side = star && rv[star.side];
  return (
    <div className={s.story}>
      <h4>{rv.headline}</h4>
      {rv.ai ? <Clamp text={rv.ai.text} lines={4} className={s.text} /> : <ul className={s.text}>{rv.lines.slice(1, 4).map((l) => <li key={l}>{l}</li>)}</ul>}
      {rv.ai && <small className={s.by}>AI 경기 리포트 <Info label="AI 리포트 기준"><p>숫자·이름을 경기 기록과 대조해 통과한 문장만 표시</p></Info></small>}
      {star && side && <button type="button" className={s.star} onClick={(e) => peek(e, { name: star.player, club: side.team })}>
        <Face club={side.team} league={side.league} name={star.player} color={side.color} size={52} />
        <span><small>경기 수훈</small><b>{star.player}</b><small>{[star.goals ? `${star.goals}골` : "", star.assists ? `${star.assists}도움` : ""].filter(Boolean).join(" ") || side.team}</small></span></button>}
      {rv.predictions.length > 0 && <p className={s.hit}><span>경기 전 예측</span>{rv.predictions.map((x) => <span key={x.source} data-hit={x.hit ? "1" : "0"}>{x.source} <b>{x.hit ? "적중" : "빗나감"}</b></span>)}</p>}
    </div>
  );
}
