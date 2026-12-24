"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { foldName, type MatchDetail, type MatchReview, type ReviewSide } from "@/lib/api";
import { surname } from "@/lib/names";
import Info from "../Info";
import { usePeek } from "../PlayerPeek";
import { clubBg, luminance } from "../player/format";
import p from "../player/player.module.css";
import { FieldGround, MIDTV, TALLTV, TV } from "../v2/field";
import { Badge, Face, useWidth } from "../v2/kit";
import r from "./replay.module.css";

// 경기 다시보기 — 선발 22명을 세워 두고 시간을 돌리면 득점·교체·경고·퇴장이 실제 분에 일어난다.
// 자리는 포메이션 기준(실제 위치 추적·슛 좌표는 수집하지 않음)이라 공의 궤적은 그리지 않는다.
type Kind = "goal" | "red" | "yellow" | "sub" | "miss";
type Step = { at: number; minute: string; side: ReviewSide; kind: Kind; who: string; note: string; out?: string };
const HOLD: Record<Kind, number> = { goal: 2100, red: 1500, miss: 1400, sub: 420, yellow: 160 };
const RATE = 6;                                                                    // 1초에 6분 — 90분 ≈ 15초 + 멈춤
/** "45'+4'" → 45.4(전반 추가시간은 46분 전에 끝난다), "90'+3'" → 93 */
export const clockOf = (m: string) => { const [b, x = "0"] = m.replace(/[′']/g, "").split("+"), n = Number(b) || 0, e = Number(x) || 0; return n === 90 || n === 120 ? n + e : n + Math.min(0.9, e / 10); };
const pretty = (m: string) => `${m.replace(/[′']/g, "")}′`;
const same = (a: string, b: string) => { const x = foldName(a), y = foldName(b); return x === y || (foldName(surname(a)) === foldName(surname(b)) && x[0] === y[0]); };

function stepsOf(rv: MatchReview, d: Record<ReviewSide, MatchDetail>): Step[] {
  const subs = (side: ReviewSide): Step[] => d[side].subs.map((x) => ({ at: clockOf(x.minute), minute: x.minute, side, kind: "sub", who: x.player_in, out: x.player_out, note: `${surname(x.player_out)} 대신` }));
  const xs: Step[] = [
    ...rv.goals.map((g): Step => ({ at: clockOf(g.minute), minute: g.minute, side: g.side, kind: "goal", who: g.scorer, note: g.kind === "pen" ? "페널티킥" : g.kind === "og" ? "자책골" : g.assist ? `도움 ${surname(g.assist)}` : g.kind === "header" ? "헤더" : "득점" })),
    ...rv.cards.map((c): Step => ({ at: clockOf(c.minute), minute: c.minute, side: c.side, kind: c.color === "red" ? "red" : "yellow", who: c.player, note: c.color === "red" ? "퇴장" : "경고" })),
    ...rv.pens.map((x): Step => ({ at: clockOf(x.minute), minute: x.minute, side: x.side, kind: "miss", who: x.player, note: x.result === "saved" ? "페널티킥 막힘" : "페널티킥 실축" })),
    ...subs("home"), ...subs("away")];
  const rank: Record<Kind, number> = { goal: 0, miss: 1, yellow: 2, red: 3, sub: 4 };
  return xs.sort((a, b) => a.at - b.at || rank[a.kind] - rank[b.kind]);
}

/** 큰 굵은 글자 전용 — 흰색 대비 3 이상이면 흰색. */
const ink = (h: string) => (1.05 / (luminance(h) + 0.05) >= 3 ? "#ffffff" : "#0d0f0d");
const Ball = () => <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7.4" fill="#fff" /><path fill="#101411" d="m8 4.600 3 2.200-1.150 3.500h-3.700L5 6.800z" /></svg>;
/** 비슷한 색끼리 붙으면(빨강 대 빨강) 원정은 흰 유니폼. */
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) || 0);
const kits = (h: string, a: string) => { const x = rgb(h), y = rgb(a); return Math.hypot(...x.map((v, i) => v - y[i])) < 120 ? [h, "#d9ddd6"] : [h, a]; };

export default function Replay({ rv, home, away, jump }: { rv: MatchReview; home: MatchDetail; away: MatchDetail; jump: { at: number } | null }) {
  const [box, w] = useWidth<HTMLDivElement>(960), f = w < 460 ? TALLTV : w < 620 ? MIDTV : TV, peek = usePeek();
  const steps = useMemo(() => stepsOf(rv, { home, away }), [rv, home, away]), end = Math.max(90, Math.ceil(steps[steps.length - 1]?.at ?? 0));
  const [k, setK] = useState(0), [cap, setCap] = useState(-1), [run, setRun] = useState(false), [over, setOver] = useState(false);
  const time = useRef(0), kk = useRef(0), hold = useRef(0), clock = useRef<HTMLElement>(null), bar = useRef<HTMLInputElement>(null), line = useRef<HTMLDivElement>(null);
  const colors = kits(clubBg(rv.home.color), clubBg(rv.away.color)), side = (s: ReviewSide) => (s === "home" ? 0 : 1);

  const paint = useCallback(() => {
    const t = time.current, n = Math.floor(t);
    if (clock.current) clock.current.textContent = t >= end ? "종료" : n >= 90 ? (n > 90 ? `90+${n - 90}′` : "90′") : `${n}′`;
    if (bar.current) { bar.current.value = String(t); bar.current.setAttribute("aria-valuetext", `${n}분`); }
    line.current?.style.setProperty("--t", String(t / end));
  }, [end]);
  const seek = useCallback((v: number) => {
    time.current = Math.max(0, Math.min(end, v)); hold.current = 0;
    const n = steps.filter((x) => x.at <= time.current + 1e-6).length; kk.current = n; setK(n); setOver(time.current >= end);
    setCap(n && time.current - steps[n - 1].at < 0.6 ? n - 1 : -1); paint();
  }, [steps, end, paint]);
  useEffect(() => { seek(0); setRun(false); }, [seek]);
  useEffect(() => { if (jump) { setRun(false); seek(jump.at); box.current?.scrollIntoView({ block: "center", behavior: "smooth" }); } }, [jump, seek, box]);
  useEffect(() => {
    if (!run) return;
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(80, now - last); last = now;
      if (hold.current > 0) hold.current -= dt;
      else {
        time.current = Math.min(end, time.current + (dt / 1000) * RATE);
        const nx = steps[kk.current];
        if (nx && nx.at <= time.current) { time.current = Math.max(nx.at, time.current - 1); kk.current += 1; hold.current = HOLD[nx.kind]; setK(kk.current); if (nx.kind !== "yellow") setCap(kk.current - 1); }
        else if (!nx || nx.at - time.current > 2) setCap((c) => (c >= 0 && steps[c].at < time.current - 1.6 ? -1 : c));
        paint();
        if (time.current >= end && !steps[kk.current]) { setRun(false); setOver(true); setCap(-1); return; }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, steps, end, paint]);

  const past = steps.slice(0, k), score = { home: 0, away: 0 };
  past.forEach((x) => { if (x.kind === "goal") score[x.side] += 1; });
  const men = (["home", "away"] as const).flatMap((s) => {
    const d = s === "home" ? home : away;
    return d.placements.filter((a) => a.player && a.player !== "—").map((a, i) => {
      let who = a.player, off = false, came = false;
      past.forEach((x) => { if (x.side !== s) return; if (x.kind === "sub" && same(x.out!, who)) { who = x.who; came = true; } if (x.kind === "red" && same(x.who, who)) off = true; });
      const goals = past.filter((x) => x.kind === "goal" && x.note !== "자책골" && x.side === s && same(x.who, who)).length;
      const own = 0.035 + (Math.max(0, 87 - a.y) / 70) * 0.425, l = s === "home" ? own : 1 - own, across = 0.5 + (a.x / 100 - 0.5) * 0.98, t = f.tall === (s === "home") ? across : f.tall ? 1 - across : s === "home" ? across : 1 - across;
      return { key: `${s}${i}`, s, who, off, came, goals, yellow: past.some((x) => x.kind === "yellow" && x.side === s && same(x.who, who)), photo: came ? undefined : a.photo, l, t };
    });
  });
  const now = cap >= 0 ? steps[cap] : null, big = now && now.kind !== "yellow", nowClub = now && rv[now.side], hot = now?.kind === "goal" ? now.side : undefined;
  const play = () => { if (run) { setRun(false); return; } if (time.current >= end) seek(0); setOver(false); setRun(true); };
  const goals = steps.filter((x) => x.kind === "goal").length;
  return (
    <section className={r.replay} aria-labelledby="rp-h" style={{ "--h": colors[0], "--a": colors[1], "--ho": ink(colors[0]), "--ao": ink(colors[1]) } as CSSProperties}>
      <div className={p.head}><h3 id="rp-h">REPLAY <span>90분 다시보기 · 득점 {goals} · 교체 {steps.filter((x) => x.kind === "sub").length}</span></h3>
        <Info label="다시보기 기준"><p>선발·교체·득점·카드의 실제 시각 기준. 선수 자리는 포메이션 위치이며 실제 움직임이 아님</p><p>← → 키로 1분씩, 아래 흐름의 분을 눌러 그 장면으로 이동</p></Info></div>
      <div className={r.stage} ref={box} data-tall={f.tall ? "1" : undefined} data-hot={hot} data-run={run ? "1" : undefined}>
        <FieldGround f={f} />
        {!f.tall && <div className={r.led} aria-hidden="true"><b>{rv.home.team}</b><b>{hot ? "GOAL" : "VS"}</b><b>{rv.away.team}</b></div>}
        {hot && <strong key={`g${cap}`} className={r.shout} data-side={hot} aria-hidden="true">GOAL</strong>}
        {men.map((m) => {
          const [x, y] = f.at(m.l, m.t), z = f.sc(m.l, m.t), lit = now && now.side === m.s && (same(now.who, m.who) || (now.kind === "goal" && now.note === `도움 ${surname(m.who)}`));
          return (
            <button key={m.key + m.who} type="button" className={r.man} data-off={m.off ? "1" : undefined} data-came={m.came ? "1" : undefined} data-lit={lit ? (same(now.who, m.who) ? "1" : "2") : undefined} data-dim={hot && !lit ? "1" : undefined}
              style={{ left: `${(x / f.W) * 100}%`, top: `${(y / f.H) * 100}%`, zIndex: Math.round(y / 2) + 2 }} tabIndex={-1} title={m.who} onClick={(e) => peek(e, { name: m.who, club: rv[m.s].team, hint: { photo: m.photo } })}>
              <Face club={rv[m.s].team} league={rv[m.s].league} name={m.who} color={colors[side(m.s)]} size={Math.round(f.tall ? 33 : 22 + 24 * z)} />
              <span>{surname(m.who)}</span>
              {(m.goals > 0 || m.yellow || m.off) && <i>{Array.from({ length: m.goals }, (_, g) => <Ball key={g} />)}{(m.yellow || m.off) && <u data-red={m.off ? "1" : undefined} />}</i>}
            </button>);
        })}
        <div className={r.bug} role="status" aria-live="off"><Badge src={rv.home.logo} size={22} /><b data-up={hot === "home" ? "1" : undefined}>{score.home}</b><i>–</i><b data-up={hot === "away" ? "1" : undefined}>{score.away}</b><Badge src={rv.away.logo} size={22} /><em ref={clock}>0′</em></div>
        {big && nowClub && <div key={`c${cap}`} className={r.cap} data-side={now.side} data-kind={now.kind}>
          <Face club={nowClub.team} league={nowClub.league} name={now.who} color={colors[side(now.side)]} size={f.tall ? 58 : 84} />
          <p><small>{pretty(now.minute)} {now.kind === "goal" ? "GOAL" : now.kind === "sub" ? "SUB" : now.kind === "red" ? "RED CARD" : "PENALTY"}</small><b>{surname(now.who)}</b><span>{now.note}</span></p></div>}
        {!run && !now && <button type="button" className={r.big} onClick={play} aria-label={over ? "처음부터 다시 재생" : "다시보기 재생"}><svg viewBox="0 0 24 24" aria-hidden="true"><path d={over ? "M12 5a7 7 0 1 1-6.700 5l1.900.600A5 5 0 1 0 12 7v3L7.500 6 12 2z" : "M8 5.200v13.600L19 12z"} fill="currentColor" /></svg></button>}
      </div>
      <div className={r.ctl}>
        <button type="button" className={r.go} onClick={play} aria-pressed={run}><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d={run ? "M7 5h4v14H7zM13 5h4v14h-4z" : "M8 5.200v13.600L19 12z"} /></svg>{run ? "PAUSE" : over ? "REPLAY" : "PLAY"}</button>
        <div className={r.track} ref={line}>
          <u style={{ left: `${(45 / end) * 100}%` }} aria-hidden="true">HT</u>
          {steps.map((x, i) => <i key={i} data-side={x.side} data-kind={x.kind} data-past={i < k ? "1" : undefined} style={{ left: `${(x.at / end) * 100}%` }} aria-hidden="true">{x.kind === "goal" && <Ball />}</i>)}
          <input ref={bar} type="range" min={0} max={end} step={1} defaultValue={0} aria-label="경기 시간" onChange={(e) => { setRun(false); seek(Number(e.target.value)); }} />
        </div>
      </div>
    </section>
  );
}
