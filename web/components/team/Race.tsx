"use client";
import { useState, type KeyboardEvent, type PointerEvent } from "react";
import type { PointsPath, ResultMatch, TeamSeason } from "@/lib/api";
import { compLabel } from "@/lib/match";
import { useMatchPreview } from "@/lib/matchPreview";
import { along, useRun } from "@/lib/motion";
import { clubShort } from "@/lib/names";
import Info from "../Info";
import { lineInk } from "../player/format";
import p from "../player/player.module.css";
import { Badge, useWidth } from "../v2/kit";
import s from "./team.module.css";

// 승점 경쟁 — 이 팀만 구단 색, 1위·4위는 회색. 벌어진 폭이 곧 시즌 이야기라 표보다 먼저 온다.
const T = 14, B = 24, RES = { W: "승", D: "무", L: "패" } as const;

export default function Race({ d, team, color }: { d: TeamSeason; team: string; color: string }) {
  const [box, W] = useWidth<HTMLDivElement>();
  const [pin, setAt] = useState<number | null>(null);
  const me = { ...d.path, me: true }, refs = d.refs.filter((r) => r.path.length > 1 && r.team !== me.team);
  const all: (PointsPath & { me?: boolean })[] = [me, ...refs], n = Math.max(...all.map((x) => x.path.length));
  const { ref, v: run, play, stop } = useRun<HTMLElement>(n - 1), at = run ?? pin, now = (q: PointsPath) => along(q.path, Math.min(at ?? 999, q.path.length - 1));
  const last = (x: PointsPath) => x.path[x.path.length - 1] ?? 0, max = Math.max(3, ...all.map(last));
  const small = W < 420, H = small ? 250 : 322, L = 24, R = small ? 96 : 60 + 7.4 * Math.max(6, ...refs.map((q) => clubShort(q.team, [], 11).length + (q.label ?? "").length + 1)), ink = lineInk(color);
  const x = (i: number) => L + (n < 2 ? 0 : (i / (n - 1)) * (W - L - R)), y = (v: number) => T + (1 - v / max) * (H - T - B);
  const path = (v: number[]) => v.map((q, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(q).toFixed(1)}`).join("");
  const step = max > 60 ? 30 : max > 30 ? 15 : max > 12 ? 10 : 5, ticks = Array.from({ length: Math.floor(max / step) + 1 }, (_, i) => i * step);
  const ends = all.map((q) => ({ q, y: y(run == null ? last(q) : now(q)) })).sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 26) ends[i].y = ends[i - 1].y + 26;
  const over = Math.max(0, ends[ends.length - 1].y - (H - 10)); if (over) ends.forEach((e) => { e.y -= over; });
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (run != null) stop();
    const r = e.currentTarget.getBoundingClientRect(), i = Math.round(((e.clientX - r.left - L) / (W - L - R)) * (n - 1));
    setAt(i >= 0 && i < n ? i : null);
  };
  const key = (e: KeyboardEvent) => {
    const k = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!k) return;
    e.preventDefault(); if (run != null) stop(); setAt((v) => Math.max(0, Math.min(n - 1, (v ?? n - 1) + k)));
  };
  const ctx = all.map((q) => q.team), st = d.standing;
  const gap = (label: string) => { const r = refs.find((q) => q.label === label), v = r && st ? last(r) - st.points : 0; return v > 0 ? <span key={label}>{label}와 <b>{v}</b>점 차</span> : null; };
  return (
    <section aria-labelledby="tm-race" ref={ref}>
      <div className={p.head}><h3 id="tm-race">RACE <span>승점 경쟁</span></h3>
        <Info label="승점 그래프 기준"><p>리그 라운드별 누적 승점. 굵은 선 = {team}, 회색 = 비교 팀</p></Info>
        <p className={p.form}>{gap("1위")}{gap("4위")}{n > 3 && <button type="button" className={s.play} onClick={() => (run == null ? play() : stop())} aria-label="1라운드부터 되돌려 보기"><svg viewBox="0 0 12 12" aria-hidden="true"><path fill="currentColor" d={run == null ? "M2 1v10l9-5z" : "M2 1h3v10H2zM7 1h3v10H7z"} /></svg>{run == null ? "PLAY" : "PAUSE"}</button>}</p></div>
      <div className={s.race} ref={box}>
        <svg width={W} height={H} role="img" tabIndex={0} onPointerMove={move} onPointerLeave={() => setAt(null)} onKeyDown={key} onBlur={() => setAt(null)}
          aria-label={`${n}라운드 누적 승점 — ${all.map((q) => `${q.team} ${last(q)}점`).join(", ")}`}>
          {ticks.map((t) => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} className={s.grid} /><text x={L - 7} y={y(t) + 4} textAnchor="end">{t}</text></g>)}
          <text x={L} y={H - 4}>1R</text><text x={W - R} y={H - 4} textAnchor="end">{n}R</text>
          <defs><linearGradient id="rz" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={ink} stopOpacity=".34" /><stop offset="1" stopColor={ink} stopOpacity="0" /></linearGradient><clipPath id="rzc"><rect x="0" y="0" width={run == null ? W : x(run)} height={H} /></clipPath></defs>
          <g clipPath="url(#rzc)">
          <path d={`${path(me.path)}L${x(me.path.length - 1)},${y(0)}L${x(0)},${y(0)}Z`} fill="url(#rz)" />
          {refs.map((q) => <path key={q.team} d={path(q.path)} className={s.ref} />)}
          <path d={path(me.path)} className={s.mine} stroke={ink} /></g>
          {pin != null && at != null && <line x1={x(at)} x2={x(at)} y1={T} y2={H - B} className={s.cross} />}
          {all.map((q) => { const i = Math.min(at ?? q.path.length - 1, q.path.length - 1); return <circle key={q.team} cx={x(i)} cy={y(along(q.path, i))} r={q.me ? 5 : 3.5} fill={q.me ? ink : "var(--ink3)"} className={s.dot} />; })}
        </svg>
        <ul aria-hidden="true">{ends.map(({ q, y: v }) => (
          <li key={q.team} data-me={q.me ? "1" : undefined} style={{ top: v, left: (run == null ? W - R : x(run)) + 14 }}><Badge src={q.logo} size={20} /><b>{Math.floor(now(q))}</b><span>{q.me ? "점" : small ? q.label : `${q.label ?? ""} ${clubShort(q.team, ctx, 11)}`}</span></li>))}</ul>
        {at != null && <em style={{ left: x(at) }}>{Math.floor(at) + 1}R</em>}
      </div>
    </section>
  );
}

/** 최근 5경기 — 색 칸 하나가 한 경기, 오른쪽이 가장 최근. 누르면 경기 리뷰. */
export function Five({ xs, team }: { xs: ResultMatch[]; team: string }) {
  const open = useMatchPreview();
  if (!xs.length) return null;
  return (
    <ol className={s.five} aria-label="최근 5경기">{[...xs].reverse().map((m) => {
      const h = m.home.team === team, a = h ? m.home : m.away, o = h ? m.away : m.home, r = a.goals > o.goals ? "W" : a.goals < o.goals ? "L" : "D";
      return (
        <li key={m.event_id ?? m.kickoff}><button type="button" disabled={!open || !m.event_id} onClick={() => open?.(m)} title={`${h ? "vs" : "@"} ${o.team} ${a.goals}–${o.goals} ${RES[r]} · 경기 리뷰`}>
          <Badge src={o.logo} size={30} />
          <b>{a.goals}–{o.goals}</b><u data-r={r} aria-label={RES[r]} /><em>{clubShort(o.team, [], 14)}</em><small>{h ? "홈" : "원정"} · {compLabel(m)}</small></button></li>
      );
    })}</ol>
  );
}
