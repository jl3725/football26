import type { GoalRec } from "../goalScene";
import { surname } from "../names";
import { LINE } from "../xi";
import type { Chance, Ev, Half, Man, Rated, Side } from "./engine";
import type { Card } from "./types";
import { subOf } from "./bench";
import type { Move, Setup, Step, XY } from "./play";
import { KIND, match, type Line, type Order, type Play, type Shot, type Stat, type Swap, type Team, TUNE } from "./sim";

// 엔진 v3 의 기록(lib/arena/sim)을 화면이 쓰는 모양으로 옮긴다 — 여기서 새로 정하는 것은 없다. 골 · 패스 · 22명의 자리는 전부 기록 그대로.
/** 한 반의 기록 — log[i] 가 시작될 때 22명의 자리가 snap[i](경기장 X, 가운데가 0 인 Y). */
export type Tape = { log: Play[]; snap: Float32Array[]; shots: Shot[]; from: number; to: number; /** 분마다 22명의 지친 정도 */ cond: Float32Array[] };
export type Half3 = Half & { tape: Tape; stat: [Stat, Stat] };
export type Film = { halves: [Half3, Half3]; stat: [Stat, Stat]; rated: Rated[]; /** rated 와 같은 차례의 선수 기록 */ lines: Line[]; score: [number, number]; swaps: Swap[]; /** 그 초에 뛰고 있던 두 팀 */ cast: (sec: number) => [Side, Side] };

/** 경기에 나갈 팀 — 카드의 성향과 체력을 선수에게 붙이고 자리와 벤치를 함께 넘긴다(지금 쓰는 엔진의 Side 는 그대로). */
export const dress = (s: Side, xy: [number, number][] | undefined, byId: Map<string, Card>, bench?: (Card | null)[]): Team => ({ ...s, xy, ...(bench ? { bench: bench.flatMap((c) => (c ? [subOf(c)] : [])) } : null), xi: s.xi.map((m) => { const c = m.id ? byId.get(m.id) : undefined; return c?.dna || c?.st ? { ...m, ...(c.dna ? { dna: c.dna } : null), ...(c.st ? { st: c.st[0] } : null) } : m; }) });
/** 지친 정도 → 화면의 컨디션(%) — 보통 선수가 90분을 다 뛰면 60 안팎. */
export const condOf = (wear: number) => Math.round(Math.max(0, Math.min(1, 1 - wear * 1.6)) * 100);
/** 지쳐서 깎인 능력(OVR 점수) — 새로 들어온 선수와 견주는 값. 엔진은 여기서 그 시각의 보통 선수 몫을 똑같이 뺀다. */
export const wearOff = (wear: number, gk = false) => 10 * (wear + (gk ? 0 : TUNE.heavy * Math.max(0, wear - TUNE.worn)));
/** t 초에 들어온 선수가 남은 시간 동안 갖는 이득(OVR 점수) — 그 시각까지 뛴 보통 선수와 견준 새 다리의 값. */
export function restGain(t: number): number { const w = (s: number) => (TUNE.usual * s) / 5400, f = (s: number) => w(s) + TUNE.heavy * Math.max(0, w(s) - TUNE.worn); let n = 0; for (let i = 0; i < 9; i++) { const s = t + ((i + 0.5) * (5400 - t)) / 9; n += f(s) - f(s - t); } return (10 * n) / 9; }
/** 구단의 벤치 — 선발에 없는 그 구단 카드에서. */
export const squadOf = (cards: Card[], club: string, league: string) => cards.filter((c) => c.club === club && c.lg === league);
const nm = (s: Side, i: number) => surname(s.xi[i]?.name ?? ""), copy = (s: Stat): Stat => ({ ...s, route: { ...s.route }, rGoals: { ...s.rGoals } });
const less = (a: Stat, b: Stat): Stat => { const o = copy(a) as unknown as Record<string, unknown>, q = b as unknown as Record<string, unknown>; for (const k in o) if (typeof o[k] === "number") o[k] = (o[k] as number) - (q[k] as number); for (const k of ["route", "rGoals"]) { const x = o[k] as Record<string, number>, y = q[k] as Record<string, number>; for (const r in x) x[r] -= y[r]; } return o as unknown as Stat; };

/** 슛 → 화면의 기회 한 건. */
function chanceOf(s: Shot, n: number, sides: [Side, Side]): Chance {
  const me = sides[s.side], op = sides[1 - s.side], shooter = me.xi[s.who], helper = s.help >= 0 ? me.xi[s.help] : null, base = n === 1 ? 1 : 46, min = Math.min(base + 44, Math.max(base, Math.floor(s.t / 60) + 1)), left = shooter.role === "LW" || shooter.role === "LB", pen = s.from === "pen", bit = Math.floor(s.t * 7) % 10;
  const rec: GoalRec = { id: `${s.side}-${Math.round(s.t * 10)}`, minute: `${min}'`, side: s.side ? "away" : "home", scorer: shooter.name, assist: helper?.name ?? "", how: s.head ? "header" : pen ? "right" : (left ? bit < 6 : bit < 3) ? "left" : "right", start: s.from, via: s.via, shot: pen ? [0, 11] : [s.y, 105 - s.x], end: [s.ex, s.ez], place: s.result === "goal" ? `${s.ex < 0 ? "왼쪽" : "오른쪽"} ${s.ez > 1.3 ? "위" : "아래"}` : "", from: null, miss: s.result === "goal" ? undefined : s.result === "block" ? "save" : s.result };
  return { min, side: s.side, xg: s.xg, result: s.result, shooter, helper, slot: s.who, route: s.route, keeper: op.xi.find((m) => m.role === "GK")?.name ?? "", rec };
}
const WON = new Set<number>([KIND.tackle, KIND.cut]), evOf = (e: Play, n: number, sides: [Side, Side], i: number): Ev | null => {
  const base = n === 1 ? 1 : 46, min = Math.min(base + 44, Math.max(base, Math.floor(e.t / 60) + 1)), who = sides[e.side].xi[e.who]?.name ?? "", own = e.side ? 105 - e.x : e.x, id = `${n}${e.side}${i}`;
  return e.k === KIND.offside ? { id, min, side: e.side, kind: "offside", who } : e.k === KIND.foul ? { id, min, side: e.side, kind: "foul", who, ...(e.p ? { card: true } : null) } : e.k === KIND.corner ? { id, min, side: e.side, kind: "corner", who } : WON.has(e.k) && own > 70 ? { id, min, side: e.side, kind: "regain", who } : null; };

/** 평점 — 실제로 한 일에서(분포는 실제 경기 평점에 맞춤: 평균 7.1, 이긴 팀 7.5 · 진 팀 6.6). 수비 몫은 기록에 덜 남는 일의 값. 가운데 6.6, 골 +1.0 · 도움 +0.65, 나머지는 패스 · 돌파 · 뺏기 · 잃기 · 선방 · 실점. */
function rate(m: Man, x: Line, side: 0 | 1, score: [number, number], out = false): Rated {
  const back = m.role === "GK" || LINE[m.role] === "DEF", let_ = score[1 - side], diff = score[side] - let_;
  const v = 6.36 + x.goals * 1.0 + x.assists * 0.65 + (x.key - x.assists) * 0.09 + x.takeOk * 0.07 - (x.take - x.takeOk) * 0.04 + x.win * 0.045 - x.lost * 0.018 + (x.passOk - 0.8 * x.pass) * 0.03 + x.airWon * 0.02 + x.saves * 0.2 + (x.shots - x.goals) * 0.02 - Math.max(0, x.xg - x.goals) * 0.25 + (back ? (let_ === 0 ? 0.5 : -0.16 * let_) : 0) + (m.role === "CB" ? 0.32 : m.role === "LB" || m.role === "RB" ? 0.15 : 0) + cap(diff * 0.09, 0.27);
  return { ...m, side, goals: x.goals, assists: x.assists, rating: Math.round(cap(v - 7, 3) * 10 + 70) / 10, ...(out ? { out: true } : null) };
}
const cap = (v: number, k: number) => Math.max(-k, Math.min(k, v));

/** 경기 하나를 끝까지 돌려 화면 재료로 — orders 로 하프타임(또는 아무 때나) 지시와 교체를 넣는다. coach = 벤치를 규칙대로 쓰는 쪽. 어느 시각의 지시든 그 앞의 경기는 바뀌지 않는다. */
export function film(a: Team, b: Team, seed: number, orders: Order[] = [], coach?: readonly [boolean, boolean]): Film {
  const g = match(a, b, seed, true, coach), casts: [Side, Side][] = [[a, b]]; for (const o of orders) g.order(o);
  const cast = (sec: number): [Side, Side] => { let n = 0; while (n < g.swaps.length && g.swaps[n].t <= sec) n++; while (casts.length <= n) { const w = g.swaps[casts.length - 1], was = casts[casts.length - 1]; casts.push(was.map((s, k) => (k === w.side ? { ...s, xi: s.xi.map((m, i) => (i === w.slot ? w.in : m)) } : s)) as [Side, Side]); } return casts[n]; };
  const part = (n: 1 | 2, was: [Stat, Stat] | null): Half3 => {
    const l0 = g.log.length, s0 = g.shots.length; g.start(n); g.run(n * 2700); const log = g.log.slice(l0), shots = g.shots.slice(s0).map((x) => ({ ...x, ev: x.ev - l0 })), stat = ([0, 1] as const).map((k) => (was ? less(g.stat[k], was[k]) : copy(g.stat[k]))) as [Stat, Stat];
    return { chances: shots.map((x) => chanceOf(x, n, cast(x.t))), lambda: [stat[0].xg, stat[1].xg], poss: Math.round((100 * stat[0].ball) / Math.max(1, stat[0].ball + stat[1].ball)), events: log.flatMap((e, i) => { const v = evOf(e, n, cast(e.t), i); return v ? [v] : []; }), tape: { log, snap: g.snap.slice(l0), shots, from: (n - 1) * 2700, to: n * 2700, cond: g.cond }, stat };
  };
  const h1 = part(1, null), h2 = part(2, h1.stat), score = [...g.score] as [number, number];
  // 평점은 뛴 동안의 점수로 — 교체로 들어온 선수는 그 뒤의 골과 실점, 나간 선수는 그 앞의 것만
  const during = (from: number, to: number) => ([0, 1] as const).map((k) => g.shots.filter((s) => s.side === k && s.result === "goal" && s.t >= from && s.t < to).length) as [number, number], came = (i: number) => g.swaps.filter((w) => w.side * 11 + w.slot === i).pop()?.t ?? 0;
  const off = g.swaps.map((w, j) => ({ w, from: g.swaps.slice(0, j).filter((x) => x.side === w.side && x.slot === w.slot).pop()?.t ?? 0 }));
  return { halves: [h1, h2], stat: [copy(g.stat[0]), copy(g.stat[1])], score, swaps: g.swaps, cast, lines: [...g.lines, ...off.map((x) => x.w.line)], rated: [...g.men.map((m, i) => rate(m, g.lines[i], i < 11 ? 0 : 1, during(came(i), 1e9))), ...off.map(({ w, from }) => rate(w.out, w.line, w.side, during(from, w.t), true))] };
}

/** 그 시각 22명의 자리 [X 0~105, Y 0~68] — 기록된 두 순간 사이를 잇는다. */
export function placesAt(t: Tape, sec: number, out: XY[]): number {
  let lo = 0, hi = t.log.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (t.log[m].t <= sec) lo = m; else hi = m - 1; }
  let b = lo + 1; while (b < t.log.length && t.log[b].t <= t.log[lo].t + 1e-6) b++; const p = t.snap[lo], q = t.snap[Math.min(b, t.log.length - 1)], d = (t.log[b]?.t ?? t.log[lo].t) - t.log[lo].t, u = d > 0.01 && d < 14 ? Math.max(0, Math.min(1, (sec - t.log[lo].t) / d)) : 0;
  for (let i = 0; i < 22; i++) { const o = (out[i] ??= [0, 0]); o[0] = p[i * 2] + (q[i * 2] - p[i * 2]) * u; o[1] = p[i * 2 + 1] + (q[i * 2 + 1] - p[i * 2 + 1]) * u + 34; }
  return lo;
}
const RATE = 1.15, AFTER = { goal: 2.9, save: 1.35, post: 1.35, wide: 1.25, block: 1.1 } as const, FOOT = { header: "헤더", left: "왼발 슛", right: "오른발 슛", "": "슛" } as const;
/** 슛 하나까지의 실제 전개 — 공을 얻은 순간(또는 12초 전)부터. t0 = 기록의 몇 초부터 보여 주나. */
export function moveFrom(t: Tape, c: Chance, k: number, sides: [Side, Side], end: Move["end"], stop: XY): Move & { t0: number; rate: number } {
  const s = t.shots[k], log = t.log, me = sides[s.side], op = sides[1 - s.side], to = (x: number, y: number): XY => (s.side ? [-y, x] : [y, 105 - x]), last = log[s.ev]; let i = s.ev;
  while (i > 0) { const e = log[i - 1]; if (last.t - e.t > 13 || s.ev - i >= 7 || e.k === KIND.foul || e.k === KIND.offside || (e.side !== s.side && e.k !== KIND.clear)) break; i--; if ([KIND.corner, KIND.free, KIND.kick, KIND.throw, KIND.goalkick, KIND.tackle, KIND.cut, KIND.loose, KIND.claim].includes(e.k as never) && e.side === s.side) break; }
  const t0 = log[i].t, steps: Step[] = [], add = (kind: Step["kind"], tag: string, ko: string, e: Play, dur: number, lift = 0, b?: XY) => steps.push({ kind, tag, ko, at: (e.t - t0) / RATE, dur: Math.max(0.28, dur / RATE), who: e.who, to: kind === "pass" ? e.to : null, a: to(e.x, e.y), b: b ?? to(e.x2, e.y2), lift }); let set: Setup = s.from === "pen" ? "pen" : s.from === "freekick" ? "freekick" : null;
  for (let j = i; j < s.ev; j++) {
    const e = log[j]; if (e.side !== s.side || e.who < 0) continue; const w = nm(me, e.who), r = e.to >= 0 ? nm(me, e.to) : "", d = Math.hypot(e.x2 - e.x, e.y2 - e.y), own = s.side ? 105 - e.x : e.x;
    if (e.k === KIND.pass) add("pass", d > 31 ? (Math.abs(e.y2 - e.y) > 26 ? "SWITCH" : "LONG BALL") : "PASS", `${w} → ${r}`, e, e.dt, d > 31 ? 2.8 : 0); else if (e.k === KIND.through) add("pass", "THROUGH BALL", `${w} 침투 패스 · 수비 뒤 ${r}`, e, e.dt); else if (e.k === KIND.cross) add("pass", "CROSS", `${w} 크로스 · 문전의 ${r}`, e, e.dt, 3.1);
    else if (e.k === KIND.carry) add("run", d > 14 ? "RUN IN BEHIND" : "CARRY", d > 14 ? `${w} 뒷공간 질주` : `${w} 전진`, e, e.dt); else if (e.k === KIND.take) add("run", "DRIBBLE", `${w}, ${nm(op, e.to)} 돌파`, e, e.dt);
    else if (e.k === KIND.corner) { set = "corner"; add("start", "CORNER", `${w} 코너킥`, e, 1); } else if (e.k === KIND.free) { set ??= "cross"; add("start", "FREE KICK", `${w} 프리킥`, e, 1); } else if (e.k === KIND.tackle || e.k === KIND.cut) add("start", own < 50 ? "COUNTER" : "PRESS WON", `${w} ${own < 50 ? "차단, 역습 시작" : "전방 탈취"}`, e, 0.3); else if (e.k === KIND.loose || e.k === KIND.claim || e.k === KIND.throw || e.k === KIND.goalkick || e.k === KIND.kick) add("start", e.k === KIND.throw ? "THROW-IN" : e.k === KIND.loose ? "SECOND BALL" : "BUILD UP", `${w}부터 전개`, e, 0.3);
  }
  // 멈춘 공은 잠깐 자리를 잡고 시작한다 · 첫 토막은 늘 '공을 잡고 있는 선수'
  const shot: XY = to(last.x, last.y), m = Math.max(1, Math.round(Math.hypot(shot[0], shot[1]))), lead = set ? 1.05 : 0.45, f = steps[0]; if (!f || f.kind !== "start") steps.unshift({ kind: "start", tag: set === "pen" ? "PENALTY" : set === "freekick" ? "FREE KICK" : "BUILD UP", ko: f ? `${nm(me, f.who)} 소유` : `${nm(me, s.who)} ${set === "pen" ? "페널티킥" : set === "freekick" ? `직접 프리킥 · ${m}m` : "앞의 공"}`, at: 0, dur: lead, who: f?.who ?? s.who, to: null, a: f?.a ?? shot, b: f?.a ?? shot, lift: 0 }); else f.dur = lead;
  steps.forEach((x, j) => { if (j) x.at += lead; }); const fly = Math.max(0.3, Math.hypot(stop[0] - shot[0], stop[1] - shot[1]) / (s.head ? 21 : 27)); steps.push({ kind: "shot", tag: s.head ? "HEADER" : "SHOT", ko: `${nm(me, s.who)} ${FOOT[c.rec.how]} · ${m}m`, at: Math.max(lead, (last.t - t0) / RATE + lead), dur: fly, who: s.who, to: null, a: shot, b: stop, lift: s.ez > 1.4 ? 0.9 : 0.2 });
  const z = steps[steps.length - 1], hit = z.at + z.dur; return { side: s.side, chance: c, steps, set, contact: z.at, hit, total: hit + AFTER[c.result], shooter: s.who, helper: s.help, end, t0: t0 - lead * RATE, rate: RATE };
}
