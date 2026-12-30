"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { goals, scenes, type Chance, type Ev, type Side } from "@/lib/arena/engine";
import type { Ident } from "@/lib/arena/club";
import type { Kit } from "@/lib/arena/kit";
import type { Move } from "@/lib/arena/play";
import type { Foe } from "@/lib/arena/rivals";
import { play } from "@/lib/arena/sfx";
import { ROUTES } from "@/lib/arena/tactics";
import type { Tape } from "@/lib/arena/v3";
import type { Data } from "@/lib/arena/types";
import { keepSpeed, mark, SPEEDS, speedOf } from "@/lib/arena/view";
import { surname } from "@/lib/names";
import { inkOn } from "../player/format";
import { Face } from "../v2/kit";
import ClubBadge from "./Badge";
import Pitch, { type Ctl, type Say } from "./Pitch";
import { Crest, PCard, Versus } from "./ui";
import m from "./match.module.css";

/** 경기 화면이 함께 쓰는 재료 — 두 팀의 이름·색·유니폼·자리. */
export type Kits = { foe: Foe; club: Ident; lv: number; kits: [Kit, Kit]; colors: [string, string]; names: [string, string]; xy: [[number, number][], [number, number][]]; d: Data; /** 이쪽이 실제 구단일 때(ENGINE LAB) 구단 문장 대신 */ crest?: string };
export const line = (c: Chance) => { const way = c.rec.start === "pen" ? "페널티킥" : c.rec.how === "header" ? "헤더" : c.rec.start === "freekick" ? "프리킥" : "슛"; return c.result === "goal" ? `${way} 득점${c.helper ? ` · 도움 ${surname(c.helper.name)}` : ""}` : c.result === "save" ? `${way} · ${surname(c.keeper)} 선방` : c.result === "post" ? `${way} · 골대` : c.result === "wide" ? `${way} · 빗나감` : `${way} · 수비 차단`; };
const xgOf = (cs: Chance[], s: 0 | 1) => cs.filter((c) => c.side === s).reduce((n, c) => n + c.xg, 0), on = (cs: Chance[], s: 0 | 1) => cs.filter((c) => c.side === s && (c.result === "goal" || c.result === "save")).length, all = (cs: Chance[], s: 0 | 1) => cs.filter((c) => c.side === s).length;
const evN = (cs: Chance[], evs: Ev[], k: Ev["kind"], s: 0 | 1) => evs.filter((e) => e.kind === k && e.side === s).length + (k === "corner" ? cs.filter((c) => c.side === s && c.rec.start === "corner").length : 0);
export function Stats({ cs, poss, evs = [] }: { cs: Chance[]; poss: number; evs?: Ev[] }) {
  return <div className={m.stats}><Versus label="기대 득점" l={xgOf(cs, 0)} r={xgOf(cs, 1)} fix={2} /><Versus label="슛" l={all(cs, 0)} r={all(cs, 1)} /><Versus label="유효 슛" l={on(cs, 0)} r={on(cs, 1)} /><Versus label="점유율" l={poss} r={100 - poss} max={100} unit="%" />
    <Versus label="코너킥" l={evN(cs, evs, "corner", 0)} r={evN(cs, evs, "corner", 1)} /><Versus label="전방 탈취" l={evN(cs, evs, "regain", 0)} r={evN(cs, evs, "regain", 1)} /><Versus label="오프사이드" l={evN(cs, evs, "offside", 0)} r={evN(cs, evs, "offside", 1)} /><Versus label="파울" l={evN(cs, evs, "foul", 0)} r={evN(cs, evs, "foul", 1)} /></div>;
}
/** 슛이 아닌 사건 한 줄 — 높은 라인에 걸린 오프사이드, 전방 압박 탈취, 파울, 코너킥. */
const EV: Record<Ev["kind"], { tag: string; ko: (who: string) => string }> = { offside: { tag: "OFFSIDE", ko: (w) => `${w} 오프사이드 · 수비 라인에 걸림` }, regain: { tag: "PRESS WON", ko: (w) => `${w} 전방 압박으로 공 탈취` }, foul: { tag: "FOUL", ko: (w) => `${w} 파울 · 프리킥 허용` }, corner: { tag: "CORNER", ko: (w) => `코너킥 · 키커 ${w}` } };
const way = (c: Chance) => ROUTES.find((r) => r.k === c.route);

/** 경기 흐름 — 5분마다 만든 기회의 크기. 위가 이쪽, 아래가 상대. */
export function Flow({ cs, evs, now, colors, name }: { cs: Chance[]; evs: Ev[]; now: number; colors: [string, string]; name: string }) {
  const bins = Array.from({ length: 18 }, (_, i) => ([0, 1] as const).map((s) => cs.filter((c) => c.side === s && Math.min(17, Math.floor((c.min - 1) / 5)) === i).reduce((n, c) => n + 0.1 + c.xg, 0) + evs.filter((e) => (e.kind === "regain" || e.kind === "corner") && e.side === s && Math.min(17, Math.floor((e.min - 1) / 5)) === i).length * 0.05)), top = Math.max(0.55, ...bins.flat());
  return (
    <figure className={m.flow}><figcaption>MOMENTUM <span>5분마다 만든 기회</span></figcaption>
      <div role="img" aria-label={`경기 흐름. 이쪽 ${xgOf(cs, 0).toFixed(2)}, ${name} ${xgOf(cs, 1).toFixed(2)} 기대 득점`} style={{ "--now": Math.min(1, now / 90) } as CSSProperties}>
        {bins.map(([p, q], i) => <i key={i} data-ht={i === 9 ? "1" : undefined}><b style={{ height: `${(p / top) * 50}%`, background: colors[0] }} /><b style={{ height: `${(q / top) * 50}%`, background: colors[1] }} /></i>)}
        {cs.filter((c) => c.result === "goal").map((c) => <em key={c.rec.id} data-side={c.side} style={{ left: `${(c.min / 90) * 100}%`, "--c": colors[c.side] } as CSSProperties} title={`${c.min}′ ${surname(c.shooter.name)}`} />)}
      </div><p aria-hidden="true"><span>0′</span><span>45′</span><span>90′</span></p></figure>
  );
}
/** 중계 — 늦은 일이 위로. 골에는 그때 점수, 기회에는 어느 길로 만들었는지. */
export function Feed({ cs, evs = [], names, colors, full, note }: { cs: Chance[]; evs?: Ev[]; names: [string, string]; colors: [string, string]; full?: boolean; note?: { min: number; tag: string; ko: string }[] }) {
  const gs = cs.filter((c) => c.result === "goal"), at = (c: Chance) => { const k = gs.slice(0, gs.indexOf(c) + 1); return `${goals(k, 0)}–${goals(k, 1)}`; };
  type Row = { min: number; k: string; el: ReactNode; side?: 0 | 1; r: string }; const rows: Row[] = [
    ...(full ? gs : cs).map((c): Row => ({ min: c.min, k: c.rec.id, side: c.side, r: c.result, el: <>{c.result === "goal" && <Face club={c.shooter.club} league={c.shooter.league} name={c.shooter.name} color={colors[c.side]} size={38} />}<p><b>{surname(c.shooter.name)}</b><span>{line(c)}</span>{c.route && c.rec.start !== "pen" && <small>{way(c)?.ko}</small>}</p>{c.result === "goal" && <em>{at(c)}</em>}</> })),
    ...(full ? [] : evs.filter((e) => e.kind !== "foul")).map((e): Row => ({ min: e.min, k: e.id, side: e.side, r: "ev", el: <p><b>{EV[e.kind].tag}</b><span>{EV[e.kind].ko(surname(e.who))}</span></p> })),
    ...(note ?? []).map((n): Row => ({ min: n.min, k: `n${n.tag}`, r: "note", el: <p><b>{n.tag}</b><span>{n.ko}</span></p> }))].sort((p, q) => (full ? p.min - q.min : q.min - p.min));
  return <ol className={m.feed} data-full={full ? "1" : undefined} aria-live="polite" aria-label="경기 기록">{rows.length ? rows.map((x) => <li key={x.k} data-r={x.r} data-side={x.side} style={x.side == null ? undefined : ({ "--c": colors[x.side] } as CSSProperties)}><time>{Math.ceil(x.min)}′</time>{x.el}</li>) : <li data-r="none"><p><span>{full ? "득점 없음" : `${names[1]} 상대 경기 시작`}</span></p></li>}</ol>;
}
/** 득점 카드 — 골 넣은 선수의 카드가 뜬다. */
function Goal({ c, k, score }: { c: Chance; k: Kits; score: string }) {
  const card = c.shooter.id ? k.d.byId.get(c.shooter.id) : undefined;
  return <div className={m.goal} data-side={c.side} style={{ "--c": k.colors[c.side], "--mix": inkOn(k.colors[c.side]) === "#ffffff" ? "72%" : "24%" } as CSSProperties}>{card ? <span className={m.gcard}><PCard c={card} quiet g={null} /></span> : <span className={m.gface}><Face club={c.shooter.club} league={c.shooter.league} name={c.shooter.name} color={k.colors[c.side]} size={92} /></span>}
    <div><strong>GOAL</strong><b>{surname(c.shooter.name)} <em>{c.min}′</em></b><span>{c.helper ? `도움 ${surname(c.helper.name)}` : c.rec.start === "pen" ? "페널티킥" : "단독 득점"} · {k.names[c.side]} {score}</span></div></div>;
}

/** 중계 한 반 — 시계가 흐르고, 기회가 나면 전개부터 슛까지 이어 보여 준다. only = 골 장면만 잇달아. */
export default function Play({ k, sides, cs, prev, evs, old, from, to, start, poss, seed, note, only, tape, free, onDone }: { k: Kits; sides: [Side, Side]; cs: Chance[]; prev: Chance[]; evs: Ev[]; old: Ev[]; from: number; to: number; start: number; poss: number; seed: number; note?: { min: number; tag: string; ko: string }[]; only?: boolean; /** 새 엔진의 기록 — 있으면 경기장이 이것만 읽는다 */ tape?: Tape; /** 이어 보기 기록을 남기지 않는 경기 */ free?: boolean; onDone: () => void }) {
  const [min, setMin] = useState(Math.max(from - 1, start)), [n, setN] = useState(0), [act, setAct] = useState<Move | null>(null), [hit, setHit] = useState(false), [say, setSay] = useState<Say | null>(null), [rep, setRep] = useState<Chance | null>(null), [speed, setSpeed] = useState(1), show = useMemo(() => new Set(only ? cs : scenes({ chances: cs, poss, lambda: [0, 0], events: [] })), [cs, poss, only]), ctl = useRef<Ctl>({ skip: false }), bar = useRef<HTMLElement | null>(null), done = useRef(false), now = useRef<Move | null>(null), last = useRef(0);
  useEffect(() => { setSpeed(speedOf()); play("whistle"); }, []);
  const save = (v: number) => { if (!only && !free) mark(seed, v); }, over = () => { if (done.current) return; done.current = true; if (!only) play(to === 90 ? "full" : "whistle"); save(to); setN(cs.length); setAct(null); onDone(); };
  const goal = act && hit && act.chance.result === "goal" ? act.chance : null, seen = [...prev, ...cs.slice(0, n), ...(act && hit && !cs.slice(0, n).includes(act.chance) ? [act.chance] : [])], sc = [goals(seen, 0), goals(seen, 1)], past = n >= cs.length && done.current ? evs : evs.filter((e) => e.min <= min), hot = !act && past.length && past[past.length - 1].min >= min - 2 ? past[past.length - 1] : null, side = rep ? rep.side : hot ? hot.side : say?.side ?? 0, C = k.colors[side];
  const min1 = Math.max(from === 1 ? 0 : 45, min);
  return (
    <div className={m.live} data-only={only ? "1" : undefined}>
      <div className={m.box}>
        <div className={m.stage} data-goal={goal && !rep ? goal.side : undefined} data-rep={rep ? "1" : undefined}>
          <Pitch sides={sides} xy={k.xy} kits={k.kits} colors={k.colors} names={k.names} chances={cs} evs={evs} show={show} poss={poss} from={from} to={to} start={start} seed={seed} speed={speed} only={only} tape={tape} ctl={ctl} bar={bar}
            on={{ onMin: (v) => { setMin(v); last.current = v; save(v); }, onAct: (x) => { now.current = x; setAct(x); setHit(false); if (x) { setMin(x.chance.min); last.current = x.chance.min; } else save(Math.min(to, last.current + 1)); }, onSay: setSay, onHit: () => { setHit(true); const r = now.current?.chance.result; if (r) play(r === "goal" ? "goal" : "miss"); }, onReplay: setRep, onSeen: setN, onDone: over }} />
          <div className={m.bug} data-hot={goal ? goal.side : undefined}>
            <span><i className={m.mini} aria-hidden="true">{k.crest ? <Crest src={k.crest} name={k.names[0]} size={26} /> : <ClubBadge b={k.club.badge} name={k.club.name} lv={k.lv} />}</i><b>{k.names[0]}</b></span><strong style={{ "--h": k.colors[0], "--a": k.colors[1] } as CSSProperties}><i>{sc[0]}</i><i>{sc[1]}</i></strong><span><b>{k.names[1]}</b><Crest src={k.foe.crest} name={k.foe.name} color={k.foe.color} size={26} /></span><em>{only ? `${rep?.min ?? act?.chance.min ?? min1}′` : `${min1}′`}</em></div>
          {goal && !rep && <Goal key={goal.rec.id} c={goal} k={k} score={`${sc[0]}–${sc[1]}`} />}
          {rep && <p className={m.rep}><b>REPLAY</b><span>{surname(rep.shooter.name)} · {rep.min}′</span></p>}
        </div>
        <div className={m.caption} data-goal={goal ? "1" : undefined} style={{ "--c": C, "--gc": inkOn(C) } as CSSProperties}>
          <p><b>{rep ? "REPLAY" : hot ? EV[hot.kind].tag : say?.tag ?? "KICK OFF"}</b><span>{rep ? line(rep) : hot ? `${hot.min}′ ${EV[hot.kind].ko(surname(hot.who))}` : say?.ko ?? (from === 1 ? "전반 시작" : "후반 시작")}</span></p>
          <div className={m.speed}><span role="group" aria-label="재생 속도">{SPEEDS.map((v) => <button key={v} type="button" aria-pressed={speed === v} onClick={() => { setSpeed(v); keepSpeed(v); }}>{v}×</button>)}</span><button type="button" disabled={!act} onClick={() => { ctl.current.skip = true; }}>장면 넘기기</button><button type="button" onClick={over}>{only ? "닫기" : to === 45 ? "전반 종료로" : "경기 종료로"}</button></div>
          <div className={m.prog} data-on={act && !rep ? "1" : undefined} ref={(e) => { bar.current = e; }} aria-hidden="true">{act?.steps.map((x, i) => <i key={i} data-on={(say?.step ?? -1) >= i ? "1" : undefined} style={{ left: `${((x.at / act.hit) * 100).toFixed(1)}%` }} />)}</div>
        </div>
        {!only && <Flow cs={seen} evs={[...old, ...past]} now={min1} colors={k.colors} name={k.names[1]} />}
      </div>
      {!only && <aside className={m.side}><h3>MATCH FEED <span>경기 기록</span></h3><Feed cs={seen} evs={[...old, ...past]} names={k.names} colors={k.colors} note={note} /></aside>}
      {!only && <section className={m.under}><Stats cs={seen} poss={poss} evs={[...old, ...past]} /></section>}
    </div>
  );
}
