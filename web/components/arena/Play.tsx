"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { goals, type Chance, type Ev, type Side } from "@/lib/arena/engine";
import type { Ident } from "@/lib/arena/club";
import type { Kit } from "@/lib/arena/kit";
import type { Sub } from "@/lib/arena/bench";
import type { Move } from "@/lib/arena/play";
import type { Foe } from "@/lib/arena/rivals";
import { picks as bests, spell } from "@/lib/arena/reel";
import { play } from "@/lib/arena/sfx";
import { ROUTES } from "@/lib/arena/tactics";
import type { Swap } from "@/lib/arena/sim";
import type { Tape } from "@/lib/arena/v3";
import type { Data } from "@/lib/arena/types";
import { keepSpeed, mark, SPEEDS, speedOf } from "@/lib/arena/view";
import { still } from "@/lib/motion";
import { surname } from "@/lib/names";
import { inkOn } from "../player/format";
import { Face } from "../v2/kit";
import ClubBadge from "./Badge";
import { Condition, Dugout, type Wear } from "./Dugout";
import Pitch, { type Ctl, type Say } from "./Pitch";
import { Crest, PCard, Versus } from "./ui";
import a from "./arena.module.css";
import g from "./dugout.module.css";
import m from "./match.module.css";

/** 경기 화면이 함께 쓰는 재료 — 두 팀의 이름·색·유니폼·자리. */
export type Kits = { foe: Foe; club: Ident; lv: number; kits: [Kit, Kit]; colors: [string, string]; names: [string, string]; xy: [[number, number][], [number, number][]]; d: Data; /** 이쪽이 실제 구단일 때(ENGINE LAB) 구단 문장 대신 */ crest?: string };
export const line = (c: Chance) => { const way = c.rec.start === "pen" ? "페널티킥" : c.rec.how === "header" ? "헤더" : c.rec.start === "freekick" ? "프리킥" : "슛"; return c.result === "goal" ? `${way} 득점${c.helper ? ` · 도움 ${surname(c.helper.name)}` : ""}` : c.result === "save" ? `${way} · ${surname(c.keeper)} 선방` : c.result === "post" ? `${way} · 골대` : c.result === "wide" ? `${way} · 빗나감` : `${way} · 수비 차단`; };
const xgOf = (cs: Chance[], s: 0 | 1) => cs.filter((c) => c.side === s).reduce((n, c) => n + c.xg, 0), on = (cs: Chance[], s: 0 | 1) => cs.filter((c) => c.side === s && (c.result === "goal" || c.result === "save")).length, all = (cs: Chance[], s: 0 | 1) => cs.filter((c) => c.side === s).length;
const evN = (cs: Chance[], evs: Ev[], k: Ev["kind"], s: 0 | 1) => evs.filter((e) => e.kind === k && e.side === s).length + (k === "corner" ? cs.filter((c) => c.side === s && c.rec.start === "corner").length : 0);
export function Stats({ cs, poss, evs = [] }: { cs: Chance[]; poss: number; evs?: Ev[] }) {
  return <div className={m.stats}><Versus label="기대 득점" l={xgOf(cs, 0)} r={xgOf(cs, 1)} fix={2} /><Versus label="슛" l={all(cs, 0)} r={all(cs, 1)} /><Versus label="유효 슛" l={on(cs, 0)} r={on(cs, 1)} /><Versus label="점유율" l={poss} r={100 - poss} max={100} unit="%" />
    <Versus label="코너킥" l={evN(cs, evs, "corner", 0)} r={evN(cs, evs, "corner", 1)} /><Versus label="전방 탈취" l={evN(cs, evs, "regain", 0)} r={evN(cs, evs, "regain", 1)} /><Versus label="오프사이드" l={evN(cs, evs, "offside", 0)} r={evN(cs, evs, "offside", 1)} /><Versus label="파울" l={evN(cs, evs, "foul", 0)} r={evN(cs, evs, "foul", 1)} />{evs.some((e) => e.card) && <Versus label="경고" l={evs.filter((e) => e.card && e.side === 0).length} r={evs.filter((e) => e.card && e.side === 1).length} />}</div>;
}
/** 슛이 아닌 사건 한 줄 — 높은 라인에 걸린 오프사이드, 전방 압박 탈취, 파울, 코너킥. */
const EV: Record<Ev["kind"], { tag: string; ko: (who: string) => string }> = { offside: { tag: "OFFSIDE", ko: (w) => `${w} 오프사이드 · 수비 라인에 걸림` }, regain: { tag: "PRESS WON", ko: (w) => `${w} 전방 압박으로 공 탈취` }, foul: { tag: "FOUL", ko: (w) => `${w} 파울 · 프리킥 허용` }, corner: { tag: "CORNER", ko: (w) => `코너킥 · 키커 ${w}` } }, evTag = (e: Ev) => (e.card ? "YELLOW CARD" : EV[e.kind].tag), evKo = (e: Ev) => (e.card ? `${surname(e.who)} 경고` : EV[e.kind].ko(surname(e.who)));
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
/** 새 엔진 경기의 벤치 — 그 초에 뛰고 있던 두 팀, 교체 기록, 몸 상태. onSub 가 있으면 경기 중에 바꿀 수 있다. */
export type Squad = { cast: (sec: number) => [Side, Side]; swaps: Swap[]; wear: (min: number) => Wear; bench: Sub[]; left: number; /** t = 이 초부터(공이 멈추는 대로) */ onSub?: (t: number, picks: [number, string][]) => void | Promise<void> };
/** 중계 — 늦은 일이 위로. 골에는 그때 점수, 기회에는 어느 길로 만들었는지. */
export function Feed({ cs, evs = [], names, colors, full, note, swaps }: { cs: Chance[]; evs?: Ev[]; names: [string, string]; colors: [string, string]; full?: boolean; note?: { min: number; tag: string; ko: string }[]; swaps?: Swap[] }) {
  const gs = cs.filter((c) => c.result === "goal"), at = (c: Chance) => { const k = gs.slice(0, gs.indexOf(c) + 1); return `${goals(k, 0)}–${goals(k, 1)}`; };
  type Row = { min: number; k: string; el: ReactNode; side?: 0 | 1; r: string }; const rows: Row[] = [
    ...(full ? gs : cs).map((c): Row => ({ min: c.min, k: c.rec.id, side: c.side, r: c.result, el: <>{c.result === "goal" && <Face club={c.shooter.club} league={c.shooter.league} name={c.shooter.name} color={colors[c.side]} size={38} />}<p><b>{surname(c.shooter.name)}</b><span>{line(c)}</span>{c.route && c.rec.start !== "pen" && <small>{way(c)?.ko}</small>}</p>{c.result === "goal" && <em>{at(c)}</em>}</> })),
    ...(full ? [] : evs.filter((e) => e.kind !== "foul" || e.card)).map((e): Row => ({ min: e.min, k: e.id, side: e.side, r: "ev", el: <p><b data-card={e.card ? "1" : undefined}>{evTag(e)}</b><span>{evKo(e)}</span></p> })),
    ...(swaps ?? []).map((w): Row => ({ min: w.t / 60, k: `w${w.side}${w.slot}${w.t}`, side: w.side, r: "sub", el: <><Face club={w.in.club} league={w.in.league} name={w.in.name} color={colors[w.side]} size={30} /><p><b>{surname(w.in.name)}</b><span>{surname(w.out.name)} 대신 투입</span></p></> })),
    ...(note ?? []).map((n): Row => ({ min: n.min, k: `n${n.tag}`, r: "note", el: <p><b>{n.tag}</b><span>{n.ko}</span></p> }))].sort((p, q) => (full ? p.min - q.min : q.min - p.min));
  return <ol className={m.feed} data-full={full ? "1" : undefined} aria-live="polite" aria-label="경기 기록">{rows.length ? rows.map((x) => <li key={x.k} data-r={x.r} data-side={x.side} style={x.side == null ? undefined : ({ "--c": colors[x.side] } as CSSProperties)}><time>{Math.ceil(x.min)}′</time>{x.el}</li>) : <li data-r="none"><p><span>{full ? "득점 없음" : `${names[1]} 상대 경기 시작`}</span></p></li>}</ol>;
}
/** 득점 카드 — 골 넣은 선수의 카드가 뜬다. */
function Goal({ c, k, score }: { c: Chance; k: Kits; score: string }) {
  const card = c.shooter.id ? k.d.byId.get(c.shooter.id) : undefined;
  return <div className={m.goal} data-side={c.side} style={{ "--c": k.colors[c.side], "--mix": inkOn(k.colors[c.side]) === "#ffffff" ? "72%" : "24%" } as CSSProperties}>{card ? <span className={m.gcard}><PCard c={card} quiet g={null} /></span> : <span className={m.gface}><Face club={c.shooter.club} league={c.shooter.league} name={c.shooter.name} color={k.colors[c.side]} size={92} /></span>}
    <div><strong>GOAL</strong><b>{surname(c.shooter.name)} <em>{c.min}′</em></b><span>{c.helper ? `도움 ${surname(c.helper.name)}` : c.rec.start === "pen" ? "페널티킥" : "단독 득점"} · {k.names[c.side]} {score}</span></div></div>;
}

/** 사건이 기록된 초 — id 는 '반 · 팀 · 기록의 몇 번째 줄'. 화면에서 일어난 뒤에만 적기 위해. */
const timeOf = (t: Tape, e: Ev) => t.log[+e.id.slice(2)]?.t ?? (e.min - 1) * 60;
/** 대목 사이 — 시계가 흐르는 동안의 화면. 그 반의 어디까지 왔나와, 건너뛴 동안 있었던 일 한 줄(교체 · 경고가 먼저, 없으면 점유율과 슛). */
function Shift({ t, gap, now, from, to, k, evs, swaps, v, hold }: { /** 배속 · 일시정지 */ v: number; hold: boolean; t: Tape; gap: { a: number; b: number }; now: number; from: number; to: number; k: Kits; evs: Ev[]; swaps: Swap[] }) {
  const s = useMemo(() => spell(t, gap.a, gap.b), [t, gap]), top = s.poss >= 50 ? 0 : 1, at = (x: number) => `${(Math.max(0, Math.min(1, (x / 60 - from + 1) / 45)) * 100).toFixed(1)}%`, card = evs.filter((e) => e.card && timeOf(t, e) >= gap.a && timeOf(t, e) < gap.b).pop(), ins = swaps.filter((w) => w.t >= gap.a && w.t < gap.b);
  return <div className={m.shift} data-hold={hold ? "1" : undefined} style={{ "--v": v, "--p": at(gap.a), "--q": at(gap.b), "--c": k.colors[top] } as CSSProperties}><p><b>{now}′</b><span>{to === 90 ? "SECOND HALF" : "FIRST HALF"}<small>{to === 90 ? "후반" : "전반"} {Math.floor(gap.a / 60) + 1}–{Math.floor(gap.b / 60) + 1}분 기록</small></span></p><i aria-hidden="true"><b /></i>
    <ul>{ins.length > 0 && <li><small>교체 투입</small>{ins.slice(0, 2).map((w) => surname(w.in.name)).join(" · ")}{ins.length > 2 ? ` 외 ${ins.length - 2}명` : ""}</li>}{card && ins.length < 1 && <li><small>경고</small>{surname(card.who)}</li>}<li><small>점유</small>{k.names[top]} {top ? 100 - s.poss : s.poss}%</li><li><small>슛</small>{s.shots[0]}–{s.shots[1]}</li></ul></div>;
}

/** 중계 한 반 — 시계가 흐르고, 기회가 나면 전개부터 슛까지 이어 보여 준다. only = 골 장면만 잇달아. */
export default function Play({ k, sides, cs, prev, evs, old, from, to, start, poss, seed, note, only, tape, free, squad, onDone }: { k: Kits; sides: [Side, Side]; cs: Chance[]; prev: Chance[]; evs: Ev[]; old: Ev[]; from: number; to: number; start: number; poss: number; seed: number; note?: { min: number; tag: string; ko: string }[]; only?: boolean; /** 새 엔진의 기록 — 있으면 경기장이 이것만 읽는다 */ tape?: Tape; /** 이어 보기 기록을 남기지 않는 경기 */ free?: boolean; squad?: Squad; onDone: () => void }) {
  const [min, setMin] = useState(Math.max(from - 1, start)), [n, setN] = useState(0), [act, setAct] = useState<Move | null>(null), [hit, setHit] = useState(false), [say, setSay] = useState<Say | null>(null), [rep, setRep] = useState<Chance | null>(null), [speed, setSpeed] = useState(1), show = useMemo(() => (only ? new Set(cs) : bests(cs, poss, !!tape)), [cs, poss, only, tape]), [call, setCall] = useState<Ev | null>(null), ctl = useRef<Ctl>({ skip: false }), bar = useRef<HTMLElement | null>(null), done = useRef(false), now = useRef<Move | null>(null), last = useRef(0), blown = useRef(false), [sec0, setSec0] = useState(0), [gap, setGap] = useState<{ a: number; b: number } | null>(null), [ended, setEnded] = useState(false), sc0 = useMemo<[number, number]>(() => [goals(prev, 0), goals(prev, 1)], [prev]);
  useEffect(() => { setSpeed(speedOf()); play("whistle"); }, []);
  const save = (v: number) => { if (!only && !free) mark(seed, v); }, over = () => { if (done.current) return; done.current = true; if (!only && !blown.current) play(to === 90 ? "full" : "whistle"); save(to); setN(cs.length); setAct(null); onDone(); };
  const goal = act && hit && act.chance.result === "goal" ? act.chance : null, seen = [...prev, ...cs.slice(0, n), ...(act && hit && !cs.slice(0, n).some((c) => c.rec.id === act.chance.rec.id) ? [act.chance] : [])], sc = [goals(seen, 0), goals(seen, 1)], past = n >= cs.length && done.current ? evs : evs.filter((e) => (tape ? timeOf(tape, e) <= sec0 : e.min <= min)), late = past[past.length - 1], hot = !act && late && (tape ? !gap && sec0 - timeOf(tape, late) < (late.kind === "corner" || late.kind === "regain" ? 3 : 9) : late.min >= min - 2) ? late : null, side = rep ? rep.side : hot ? hot.side : say?.side ?? 0, C = k.colors[side];
  const min1 = Math.max(from === 1 ? 0 : 45, min);
  // 멈춤 · 교체 — 시계를 세우고 고르면, 다음 분부터 공이 멈추는 대로 들어온다(그 앞의 경기는 그대로)
  const [stop, setStop] = useState(false), [desk, setDesk] = useState(false), [picks, setPicks] = useState<[number, string][]>([]), sec = tape && !only ? Math.min(sec0 + 1, to * 60 - 1) : Math.min(min1 * 60, to * 60 - 1), cast = useMemo(() => squad?.cast(sec), [squad, sec]), came = squad?.swaps.filter((w) => w.t <= sec) ?? [], wait = squad?.swaps.filter((w) => w.t > sec && w.side === 0 && squad.onSub) ?? [], [ins, setIns] = useState<{ at: number; ws: Swap[] } | null>(null), sub0 = useRef(-1), fresh = !tape ? came.filter((w) => w.t > sec - 100 && w.t > 0) : ins && sec0 < ins.at + 4 ? ins.ws : [], can = !!squad?.onSub && min1 < to - 1;
  // 교체 자막은 들어온 뒤 화면 몇 초만 — 시계가 건너뛰는 동안 들어왔으면 다음 대목이 열리고 나서부터 센다
  const got = came.length, begun = sec0 > 0, end0 = gap?.b ?? 0; useEffect(() => { if (!tape || !begun) return; const ws = came.filter((w) => w.t > (sub0.current < 0 ? Math.max(0, sec - 100) : sub0.current)); if (ws.length) setIns({ at: Math.max(sec0, end0), ws }); sub0.current = sec; }, [got, begun]); // eslint-disable-line react-hooks/exhaustive-deps
  const put = (ws: Swap[]) => (ws.length > 1 ? `투입 ${ws.map((w) => surname(w.in.name)).join(" · ")}` : `${surname(ws[0].out.name)} 대신 ${surname(ws[0].in.name)} 투입`);
  // 휴대폰에서는 교체 창이 경기장 아래로 길게 열린다 — 닫으면 경기장이 화면 밖에 남은 채 경기가 다시 돌던 것을, 경기장이 보이는 데까지 되올린다
  const view = useRef<HTMLDivElement>(null), back = () => { if (desk) setTimeout(() => { const e = view.current; if (e && e.getBoundingClientRect().top < 0) e.scrollIntoView({ block: "start", behavior: still() ? "auto" : "smooth" }); }, 30); setDesk(false); setPicks([]); setStop(false); }, shut = useRef(back), change = async () => { if (picks.length) await squad?.onSub?.((min1 + 1) * 60, picks); back(); }, news = !rep && !act && fresh.length > 0, side1 = news ? fresh[fresh.length - 1].side : side, C1 = k.colors[side1]; shut.current = back;
  // 교체 창이 열려 있으면 Esc 는 그 창만 닫는다
  useEffect(() => { if (!desk) return; const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); shut.current(); } }; window.addEventListener("keydown", esc, true); return () => window.removeEventListener("keydown", esc, true); }, [desk]);
  return (
    <div className={m.live} data-only={only ? "1" : undefined}>
      <div className={m.box} ref={view}>
        <div className={m.stage} data-goal={goal && !rep ? goal.side : undefined} data-rep={rep ? "1" : undefined}>
          <Pitch sides={sides} cast={cast} xy={k.xy} kits={k.kits} colors={k.colors} names={k.names} chances={cs} evs={evs} show={show} poss={poss} score={sc0} from={from} to={to} start={start} seed={seed} speed={stop ? 0 : speed} only={only} tape={tape} ctl={ctl} bar={bar}
            on={{ onMin: (v, q) => { setMin(v); setSec0(q); last.current = v; if (!now.current) save(v); }, onGap: setGap, onEnd: () => { blown.current = true; play(to === 90 ? "full" : "whistle"); setEnded(true); }, onAct: (x) => { now.current = x; setAct(x); setHit(false); if (x) { if (!tape) setMin(x.chance.min); last.current = x.chance.min; } else save(Math.min(to, last.current + 1)); }, onSay: setSay, onHit: () => { setHit(true); const r = now.current?.chance.result; if (r) play(r === "goal" ? "goal" : "miss"); }, onReplay: setRep, onSeen: setN, onCall: setCall, onDone: over }} />
          <div className={m.bug} data-hot={goal ? goal.side : undefined}>
            <span><i className={m.mini} aria-hidden="true">{k.crest ? <Crest src={k.crest} name={k.names[0]} size={26} /> : <ClubBadge b={k.club.badge} name={k.club.name} lv={k.lv} />}</i><b>{k.names[0]}</b></span><strong style={{ "--h": k.colors[0], "--a": k.colors[1] } as CSSProperties}><i>{sc[0]}</i><i>{sc[1]}</i></strong><span><b>{k.names[1]}</b><Crest src={k.foe.crest} name={k.foe.name} color={k.foe.color} size={26} /></span><em>{only ? `${rep?.min ?? act?.chance.min ?? Math.max(min1, last.current)}′` : `${min1}′`}</em></div>
          {goal && !rep && <Goal key={goal.rec.id} c={goal} k={k} score={`${sc[0]}–${sc[1]}`} />}
          {call && !rep && <p className={m.call} key={call.id} data-card={call.card ? "1" : undefined} style={{ "--c": k.colors[call.side] } as CSSProperties}><b>{call.kind === "offside" ? "OFFSIDE" : "FOUL"}</b><span>{surname(call.who)}<small>{k.names[call.side]}</small></span>{call.card && <i role="img" aria-label="경고" />}</p>}
          {gap && tape && !rep && <Shift t={tape} gap={gap} now={min1} from={from} to={to} k={k} evs={evs} swaps={squad?.swaps ?? []} v={speed} hold={stop} />}
          {ended && <p className={m.end}><b>{to === 90 ? "FULL TIME" : "HALF TIME"}</b><span>{to === 90 ? "경기 종료" : "전반 종료"}</span></p>}
          {rep && <p className={m.rep}><b>REPLAY</b><span>{surname(rep.shooter.name)} · {rep.min}′</span></p>}
        </div>
        <div className={m.caption} data-goal={goal ? "1" : undefined} style={{ "--c": C1, "--gc": inkOn(C1) } as CSSProperties}>
          <p><b>{rep ? "REPLAY" : stop ? "PAUSED" : news ? "SUBSTITUTION" : hot ? evTag(hot) : gap ? "CLOCK" : say?.tag ?? "KICK OFF"}</b><span>{rep ? line(rep) : stop ? (desk ? "교체할 선수 선택" : "일시정지") : news ? put(fresh.filter((w) => w.side === side1)) : wait.length ? `교체 준비 · ${wait.map((w) => surname(w.in.name)).join(" · ")} · 공이 멈추면 투입` : hot ? `${hot.min}′ ${evKo(hot)}` : gap ? "시간 경과" : say?.ko ?? (from === 1 ? "전반 시작" : "후반 시작")}</span></p>
          <div className={m.speed} data-more={squad?.onSub && !only ? "1" : undefined}><span role="group" aria-label="재생 속도">{SPEEDS.map((v) => <button key={v} type="button" aria-pressed={speed === v} onClick={() => { setSpeed(v); keepSpeed(v); }}>{v}×</button>)}</span><button type="button" disabled={tape && !only ? !!gap || ended : !act} onClick={() => { ctl.current.skip = true; }}>장면 넘기기</button>{squad && !only && <button type="button" aria-pressed={stop} onClick={() => (stop ? back() : setStop(true))}>{stop ? "계속" : "일시정지"}</button>}{squad?.onSub && !only && <button type="button" data-sub="1" aria-expanded={desk} disabled={!can || squad.left <= 0} onClick={() => { setStop(true); setDesk(true); }}>교체 <b>{5 - squad.left}/5</b></button>}<button type="button" onClick={over}>{only ? "닫기" : to === 45 ? "전반 종료로" : "경기 종료로"}</button></div>
          <div className={m.prog} data-on={act && !rep ? "1" : undefined} ref={(e) => { bar.current = e; }} aria-hidden="true">{act?.steps.map((x, i) => <i key={i} data-on={(say?.step ?? -1) >= i ? "1" : undefined} style={{ left: `${((x.at / act.hit) * 100).toFixed(1)}%` }} />)}</div>
        </div>
        {desk && squad && cast && <section className={g.panel} style={{ "--c": k.colors[0] } as CSSProperties} aria-label="교체"><h3>SUBSTITUTIONS <span>교체 · {min1}′ · 다음 분부터 공이 멈출 때 투입</span></h3>
          <Dugout xi={squad.cast(1e9)[0].xi} wear={squad.wear(min1)} bench={squad.bench} left={squad.left} picks={picks} onPicks={setPicks} color={k.colors[0]} wait={new Set(wait.map((w) => w.slot))} />
          <footer><button type="button" className={a.sub} onClick={back}>취소</button><button type="button" className={a.cta} disabled={!picks.length} onClick={() => void change()}>{picks.length ? `${picks.length}명 교체 후 계속` : "교체 후 계속"}</button></footer></section>}
        {!only && <Flow cs={seen} evs={[...old, ...past]} now={min1} colors={k.colors} name={k.names[1]} />}
      </div>
      {!only && <aside className={m.side} data-cond={squad ? "1" : undefined}><h3>MATCH FEED <span>경기 기록</span></h3><Feed cs={seen} evs={[...old, ...past]} names={k.names} colors={k.colors} note={note} swaps={came} />{squad && cast && <Condition sides={cast} wear={squad.wear(min1)} names={k.names} colors={k.colors} />}</aside>}
      {!only && <section className={m.under}><Stats cs={seen} poss={poss} evs={[...old, ...past]} /></section>}
    </div>
  );
}
