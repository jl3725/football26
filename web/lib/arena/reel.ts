import { scenes, type Chance, type Ev } from "./engine";
import type { Flow } from "./flow";
import type { Act } from "./motion";
import { endOf, toField, type Move, type XY } from "./play";
import { KIND, type Kind } from "./sim";
import { LAST } from "./refs";
import type { Tape } from "./v3";

// 기록(v3 의 Tape)을 화면이 읽기 좋게 — 새로 정하는 것은 없다. 공이 언제 누구 발에 있고 언제 날아가나(beats), 그것이 화면의 몇 초인가(화면 시계), 그 순간 누가 무엇을 하나(actsAt), 한 반을 어떤 대목들로 보여 줄까(reel). 대목 안에서 22명이 어떻게 이어 움직이나는 flow.ts.
// 선수 번호는 두 팀을 이어서 0~21, Y 는 0~68.
export const RATE = 1.15;                                                                               // 기록의 1초를 화면에서 1/1.15초에 — 장면(v3.moveFrom)과 같은 빠르기
export type Beat = { a: number; b: number; i: number; k: Kind; side: 0 | 1; who: number; to: number; p: XY; q: XY; ok: boolean; /** 공이 떠나 있나 */ fly: boolean; lift: number; z0: number; z1: number; /** 머리로 · 던져서 */ by: "foot" | "head" | "hand"; /** 함께 뜨거나 막는 상대 */ foe: number; chance: Chance | null };
/** 발밑에 두고 고르는 시간 — 기록은 받아서 다음 동작까지 평균 3초(실제 축구의 패스 간격에 맞춘 값인데, 그동안 선수는 제자리다). 화면에서는 이만큼 줄여 실제의 한 번 잡는 시간(1~2.5초)으로. */
export const TOUCH = 0.62;
/** 띄운 공이 가장 빠를 때(초속 m) — 크로스와 바로 이어진 걷어내기는 한순간에 적혀 있어 그대로 나누면 초속 50m 가 넘는다. */
const AIR = 27;
const N = 11, HEAD = 1.95, FLY = new Set<number>([KIND.pass, KIND.through, KIND.cross, KIND.clear, KIND.offside, KIND.shot, KIND.pen]), OTHER = new Set<number>([KIND.tackle, KIND.cut, KIND.foul, KIND.take, KIND.claim, KIND.loose]), cl = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
/** gt·ga·gb = 같은 순간에 적힌 기록의 묶음(시각 · 첫 줄 · 끝 줄). sa·sb = 그 일이 시작하고 끝나는 화면의 초(반 전체를 이어 잰 값). */
export type Index = { gt: Float64Array; ga: Int32Array; gb: Int32Array; beats: Beat[]; sa: Float64Array; sb: Float64Array };
/** 걷어내기 몇 개(경기당 두 번쯤)는 기록에 팀이 거꾸로 적혀 있다 — 그 자리에 서 있던 쪽으로 바로잡는다. 그대로 두면 엉뚱한 선수가 수십 미터를 날아와 찬다. */
const mend = (t: Tape, i: number) => { const e = t.log[i]; if (e.k !== KIND.clear || e.who < 0) return e; const s = t.snap[i], far = (side: number) => Math.hypot(s[(side * N + e.who) * 2] - e.x, s[(side * N + e.who) * 2 + 1] - e.y); return far(1 - e.side) < far(e.side) - 1 ? { ...e, side: (1 - e.side) as 0 | 1 } : e; };
const kept = new WeakMap<Tape, Index & { n: number }>();

export function index(t: Tape, cs: Chance[]): Index {
  const had = kept.get(t); if (had && had.n >= cs.length) return had; const gt: number[] = [], ga: number[] = [], gb: number[] = [], beats: Beat[] = [], L = t.log;
  for (let i = 0; i < L.length; ) { let j = i; while (j + 1 < L.length && L[j + 1].t <= L[i].t + 1e-6) j++; gt.push(L[i].t); ga.push(i); gb.push(j); i = j + 1; }
  gt.forEach((t0, g) => {
    const room = Math.max(0.05, (gt[g + 1] ?? t0 + 3) - t0), mine: Beat[] = []; let at = 0;
    for (let i = ga[g]; i <= gb[g]; i++) {
      const e = mend(t, i); if (e.k === KIND.sub || e.who < 0) continue; const shot = e.k === KIND.shot || e.k === KIND.pen ? t.shots.find((x) => x.ev === i) : undefined, c = shot ? cs.find((x) => x.rec.id === `${e.side}-${Math.round(shot.t * 10)}`) ?? null : null, o = e.side * N, far = Math.hypot(e.x2 - e.x, e.y2 - e.y), p: XY = [e.x, e.y + 34], q: XY = c ? toField(e.side, ...endOf(c)) : [e.x2, e.y2 + 34], prev = L[i - 1];
      const by = shot?.head || (e.k === KIND.clear && prev?.k === KIND.cross) ? "head" : prev?.k === KIND.throw && e.k === KIND.pass ? "hand" : "foot", dur = shot ? Math.max(0.32, Math.hypot(q[0] - p[0], q[1] - p[1]) / (shot.head ? 21 : 27)) : FLY.has(e.k) || e.k === KIND.carry ? e.dt : e.k === KIND.take ? (e.ok ? e.dt : 0.45) : 0;
      const nb: Beat = { a: at, b: at + dur, i, k: e.k, side: e.side, who: o + e.who, to: e.to < 0 ? -1 : (OTHER.has(e.k) ? N - o : o) + e.to, p, q, ok: e.ok, fly: FLY.has(e.k), lift: e.k === KIND.cross ? 3.1 : e.k === KIND.clear ? 4.4 : shot ? (shot.ez > 1.4 ? 1.4 : 0.3) : by === "hand" ? 1 : far > 24 && e.k !== KIND.through ? far * 0.062 : 0, z0: by === "head" ? HEAD : by === "hand" ? 2.15 : 0, z1: shot ? (shot.result === "block" ? 0.4 : shot.ez) : 0, by, foe: -1, chance: c };
      const last = mine[mine.length - 1] ?? beats[beats.length - 1]; if (by === "head" && last?.fly) { last.z1 = HEAD; if (!shot && !last.chance) last.q = [...p] as XY; } if (e.k === KIND.claim && last?.fly && last.lift > 1) last.z1 = 2.1; if (by === "head" || shot?.result === "block") { const s = t.snap[i]; let d = 3.6; for (let k = N - o; k < N - o + N; k++) { const z = Math.hypot(s[k * 2] - e.x, s[k * 2 + 1] - e.y); if (z < d && k !== last?.to) { d = z; nb.foe = k; } } }
      mine.push(nb); at += dur;
    }
    const k = at > room ? room / at : 1; for (const b of mine) { b.a = t0 + b.a * k; b.b = t0 + b.b * k; beats.push(b); }                             // 같은 순간에 적힌 일(크로스 → 걷어내기)은 이어서, 다음 일 전까지
  });
  const sa = new Float64Array(beats.length), sb = new Float64Array(beats.length); let at = 0; beats.forEach((e, j) => { const n = beats[j + 1], g = n ? Math.max(0, n.a - e.b) : 0, h = holder(e); sa[j] = at; const far = Math.hypot(e.q[0] - e.p[0], e.q[1] - e.p[1]); sb[j] = at + Math.max((e.b - e.a) / RATE, e.k === KIND.carry || e.k === KIND.take ? far / 7.9 : e.fly && !e.chance ? far / AIR : 0); const back = e.chance && n && g < 3 ? Math.max(0.3, Math.hypot(n.p[0] - e.q[0], n.p[1] - e.q[1]) / 11) : 0;                       // 막힌 슛이 튀어 나가는 동안
    at = sb[j] + Math.max(back, g > 0.3 && g < 6.6 && h >= 0 && n && (n.who === h || n.to === h) ? Math.max(Math.min(0.75, g / RATE), Math.min(2.3, (g / RATE) * TOUCH)) : g / RATE); });
  const o = { gt: Float64Array.from(gt), ga: Int32Array.from(ga), gb: Int32Array.from(gb), beats, sa, sb, n: cs.length }; kept.set(t, o); return o;
}
/** 그 일이 끝난 뒤 공을 가진 선수(없으면 −1). */
export const holder = (e: Beat): number => (e.k === KIND.foul || e.chance ? -1 : e.fly ? (e.ok && e.k !== KIND.clear && e.k !== KIND.offside ? e.to : -1) : e.who);
/** 기록의 초 → 화면의 초, 화면의 초 → 기록의 초(둘 다 그 반 전체의 화면 시계). */
export function shown(x: Index, sec: number): number { const l = x.beats, j = beatAt(l, sec), e = l[j], n = l[j + 1]; return sec <= e.a ? x.sa[j] + (sec - e.a) / RATE : sec < e.b ? x.sa[j] + ((sec - e.a) / (e.b - e.a)) * (x.sb[j] - x.sa[j]) : n && n.a > e.b ? x.sb[j] + ((sec - e.b) / (n.a - e.b)) * (x.sa[j + 1] - x.sb[j]) : x.sb[j] + (sec - e.b) / RATE; }
export function logged(x: Index, at: number): number { const l = x.beats; let lo = 0, hi = l.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (x.sa[m] <= at) lo = m; else hi = m - 1; } const e = l[lo], n = l[lo + 1], a = x.sa[lo], b = x.sb[lo]; return at <= a ? e.a + (at - a) * RATE : at < b ? e.a + ((at - a) / (b - a)) * (e.b - e.a) : n && x.sa[lo + 1] > b ? e.b + ((at - b) / (x.sa[lo + 1] - b)) * (n.a - e.b) : e.b + (at - b) * RATE; }
export const beatsOf = (t: Tape, cs: Chance[]) => index(t, cs).beats;
/** 그 시각에 진행 중인 일. */
export function beatAt(l: Beat[], sec: number): number { let lo = 0, hi = l.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (l[m].a <= sec) lo = m; else hi = m - 1; } return lo; }

/** 경기가 멈추지 않고 이어지는 토막의 앞뒤 끝. */
export function span(t: Tape, sec: number, gap = 6.6): [number, number] { const l = kept.get(t)!.beats, a = beatAt(l, sec); let i = a, j = a; while (i > 0 && l[i].a - l[i - 1].b < gap) i--; while (j + 1 < l.length && l[j + 1].a - l[j].b < gap) j++; return [l[i].a, Math.min(l[j].b + 1.6, l[j + 1]?.a ?? t.to)]; }

/** 그 일(번호)이 속한 토막의 첫 시각 — 시각으로 찾으면 스로인과 패스처럼 같은 순간에 적힌 일에서 앞 토막을 집어, 멈춘 시간까지 한 대목에 들어간다. */
const headOf = (l: Beat[], j: number, gap = 6.6): number => { let i = j; while (i > 0 && l[i].a - l[i - 1].b < gap) i--; return l[i].a; };

/** 지금 몸으로 하고 있는 일 전부 — 앞 0.8초부터 뒤 3.6초까지. tv = 대목의 화면 시각, foot[k] = 왼발잡이인가, until = 여기까지만(슛 뒤의 일은 장면이 따로 그린다). */
export function actsAt(f: Flow, tv: number, foot: boolean[], out: Act[], until = f.j1): Act[] {
  const l = f.x.beats; out.length = 0; for (let j = until; j >= f.j0; j--) {
    const e = l[j], i_ = j - f.j0, t = tv - f.sa[i_], u = tv - f.sb[i_]; if (t < -0.8) continue; if (t > 3.6) break; const [ax, ay] = f.P[i_], [bx, by] = f.Q[i_], h = (e.i * 7919 + e.who * 131) % 97, far = Math.hypot(bx - ax, by - ay);
    if (e.fly) {
      const i = e.k === KIND.offside ? e.to : e.who; if (e.by === "head") { out.push({ i, k: "head", t, p: 1, x: bx, y: by }); if (e.foe >= 0) out.push({ i: e.foe, k: "jump", t: t + 0.05, p: 0.85, x: ax, y: ay }); } else if (e.by === "hand") out.push({ i, k: "throw", t, p: 1, x: bx, y: by }); else if (i >= 0) out.push({ i, k: "kick", t, p: e.chance || e.k === KIND.clear ? 1 : e.k === KIND.cross ? 0.75 : cl(far / 40, 0.12, 0.85), x: bx, y: by, left: e.chance ? e.chance.rec.how === "left" : foot[i] !== h < 12 });
      if (e.chance && e.foe >= 0 && e.by === "foot") out.push({ i: e.foe, k: "lunge", t: u, p: 1, x: ax, y: ay, left: h % 2 > 0 }); const r = e.k === KIND.offside ? e.who : e.to; if (r >= 0 && !e.chance && e.k !== KIND.clear && e.z1 < 1 && (e.ok || e.k === KIND.offside)) out.push({ i: r, k: "take", t: u, p: 1, x: ax, y: ay, left: h % 3 === 0 });
    } else if (e.k === KIND.take) { out.push({ i: e.who, k: "feint", t: t - 0.28, p: 1, x: bx, y: by, left: h % 2 > 0 }); if (e.ok && e.to >= 0) out.push({ i: e.to, k: "lunge", t: t - 0.42, p: 1, x: ax, y: ay, left: h % 2 < 1 }, { i: e.to, k: "stumble", t: t - 0.8, p: 0.9, x: bx, y: by, left: h % 2 < 1 }); }
    else if (e.k === KIND.tackle) { out.push({ i: e.who, k: h % 5 < 2 ? "slide" : "tackle", t, p: 1, x: ax, y: ay, left: h % 2 > 0 }); if (e.to >= 0) out.push({ i: e.to, k: "stumble", t, p: 1, x: ax, y: ay, left: h % 3 > 0 }); }
    else if (e.k === KIND.foul) { out.push({ i: e.who, k: h % 2 ? "slide" : "tackle", t, p: 1, x: ax, y: ay, left: h % 3 > 0 }); if (e.to >= 0) out.push({ i: e.to, k: "fall", t: t - 0.05, p: 1, x: ax, y: ay }); }
    else if (e.k === KIND.cut) out.push({ i: e.who, k: "lunge", t, p: 1, x: ax, y: ay, left: h % 2 > 0 }); else if (e.k === KIND.claim) out.push({ i: e.who, k: "catch", t, p: (l[j - 1]?.z1 ?? 0) > 1.5 ? 1 : 0.2, x: ax, y: ay }); else if (e.k === KIND.loose) out.push({ i: e.who, k: "take", t, p: 1, x: ax, y: ay });
  }
  return out;
}
/** 기록이 없는 전개(이전 엔진) — 토막에서 바로. o = 그 팀 첫 선수의 번호. */
export function stepActs(m: Move, t: number, o: number, foot: boolean[], out: Act[]): Act[] {
  out.length = 0; m.steps.forEach((s, j) => {
    const a = t - s.at, b = a - s.dur, to = toField(m.side, ...s.b), from = toField(m.side, ...s.a), i = o + s.who, head = m.chance.rec.how === "header"; if (a < -0.9 || b > 2) return;
    if (s.kind === "shot") out.push(head ? { i, k: "head", t: a, p: 1, x: to[0], y: to[1] } : { i, k: "kick", t: a, p: 1, x: to[0], y: to[1], left: m.chance.rec.how === "left" });
    else if (s.kind === "pass") { const far = Math.hypot(to[0] - from[0], to[1] - from[1]); out.push({ i, k: "kick", t: a, p: s.lift > 2.5 ? 0.8 : cl(far / 40, 0.12, 0.85), x: to[0], y: to[1], left: foot[i] }); if (s.to != null && !(head && j === m.steps.length - 2)) out.push({ i: o + s.to, k: "take", t: b, p: 1, x: from[0], y: from[1], left: j % 3 === 0 }); }
    else if (s.kind === "run" && s.tag === "DRIBBLE") out.push({ i, k: "feint", t: a - 0.35, p: 1, x: to[0], y: to[1], left: j % 2 > 0 });
  });
  return out;
}

/** 전개부터 이어 보여 줄 장면 — 골과 큰 기회(engine.scenes), 그리고 직접 프리킥이 하나도 없으면 가장 좋았던 것 하나. */
export function picks(cs: Chance[], poss: number, log: boolean): Set<Chance> { const v = new Set(scenes({ chances: cs, poss, lambda: [0, 0], events: [] })), k = log && ![...v].some((c) => c.rec.start === "freekick") ? cs.filter((c) => c.rec.start === "freekick").sort((p, q) => q.xg - p.xg)[0] : undefined; if (k) v.add(k); return v; }

/** 대목 하나 — 기록의 a~b 초를 끊지 않고. lead = 멈춘 공 앞에서 자리를 잡는 화면 시간, rest = 끝난 뒤 더 보여 주는 화면 시간(심판 · 슛 뒤 · 다시 보기), len = 화면에서 걸리는 시간 전부. ch = 이 대목이 끝나는 장면(골 · 큰 기회). */
export type Cut = { a: number; b: number; lead: number; rest: number; len: number; end: End; ch: Chance | null; v: number };
export type End = "scene" | "shot" | "foul" | "offside" | "out" | "corner" | "claim" | "won" | "back";
/** 대목과 대목 사이 — 시계만 흐르는 화면 전환. 공이 나간 자리에서 바로 이어지는 짧은 사이(NEXT 초 안)는 전환 없이 넘긴다. */
export const SHIFT = 1, DIP = 0.3, NEXT = 66, /** 끝을 알리는 휘슬 */ WHISTLE = 2.3, /** 시계가 한 번에 건너뛸 수 있는 가장 긴 시간(초) */ LEAP = 345;
const LEAD: Partial<Record<number, number>> = { [KIND.kick]: 1.5, [KIND.corner]: 1.7, [KIND.free]: 1.7, [KIND.goalkick]: 1.5, [KIND.throw]: 1.4, [KIND.pen]: 1.9 }, WIN = new Set<number>([KIND.tackle, KIND.cut, KIND.loose, KIND.claim]);
const AFTER = { goal: 2.9, save: 1.35, post: 1.35, wide: 1.25, block: 1.1 } as const;
/** 장면이 끝난 뒤 걸리는 화면 시간 — 슛 순간의 느린 화면, 결과, 골이면 다시 보기까지. */
export const afterOf = (c: Chance, fly: number): number => AFTER[c.result] + 0.29 + (c.result === "goal" ? 1.82 + (0.22 + fly) / 0.26 + 1.3 : 0);
type Mark = { j: number; t: number; lead: number; v: number };
type Stop = { j: number; t: number; rest: number; end: End; v: number; ch: Chance | null };

/** 대목이 시작할 수 있는 곳 — 멈춘 공, 공을 뺏은 순간(그 앞 1.3초부터), 골키퍼에게 돌아온 공. */
function starts(x: Index): Mark[] {
  const l = x.beats, out: Mark[] = []; let had: 0 | 1 = l[0]?.side ?? 0; l.forEach((e, j) => {
    const p = l[j - 1]; if (LEAD[e.k] != null && !(e.k === KIND.pen && p?.k !== KIND.foul && j > 0 && e.a - p.b < 7)) out.push({ j, t: e.a, lead: LEAD[e.k]!, v: e.k === KIND.corner || e.k === KIND.free ? 0.35 : 0.1 });
    else if (WIN.has(e.k) && p && e.side !== had && e.a - p.b < 6.6) out.push({ j, t: Math.max(p.a, logged(x, x.sa[j] - 1.3)), lead: 0, v: e.k === KIND.claim ? 0.1 : 0.3 + ((e.side ? 105 - e.p[0] : e.p[0]) > 62 ? 0.9 : 0) });
    else if (e.k === KIND.pass && e.ok && e.to % N === 0 && e.who % N) out.push({ j, t: logged(x, x.sa[j] - 0.6), lead: 0, v: 0 });
    if (e.k !== KIND.foul) had = e.side; }); return out;
}
/** 대목이 끝날 수 있는 곳 — 슛, 휘슬, 나간 공, 골키퍼가 잡은 공, 뺏긴 공, 안전한 백패스. 패스나 드리블 도중에는 끝나지 않는다. v = 끝난 모양의 값: 슛이 으뜸이고, 상대 진영까지 가 보지도 못하고 뺏기거나 뒤로 돌린 것은 다른 대목이 없을 때만(공만 돌리다 끝나 보인다). */
function stops(x: Index, show: Set<Chance>, evs: Map<string, Ev>, half: number): Stop[] {
  const l = x.beats, out: Stop[] = [], till = (j: number, sec: number) => { const n = l[j + 1]; return Math.min(logged(x, x.sb[j] + sec), n ? n.a - 0.02 : 1e9); }; l.forEach((e, j) => {
    const n = l[j + 1], far = n ? n.a - e.b > 6.6 : true, x0 = e.side ? 105 - e.q[0] : e.q[0];
    if (e.chance) { const big = show.has(e.chance); out.push({ j, t: big ? e.b : e.b - 0.01, rest: big ? afterOf(e.chance, (e.b - e.a) / RATE) : 1.5, end: big ? "scene" : "shot", v: big ? 1000 : 3 + 5 * Math.min(0.3, e.chance.xg) + (e.chance.result === "save" || e.chance.result === "post" ? 0.7 : 0), ch: big ? e.chance : null }); return; }
    if (e.k === KIND.foul || e.k === KIND.offside) { const v = evs.get(`${half}${e.side}${e.i}`), kind = e.k === KIND.foul ? "foul" : "offside"; if (v) out.push({ j, t: e.b + 0.05, rest: (v.card ? LAST.card : LAST[kind]) - (x.sb[j] - x.sa[j]), end: kind, v: v.card ? 1.6 : n?.k === KIND.pen || n?.chance?.rec.start === "pen" ? 5 : kind === "offside" ? 0.9 : 0.35, ch: null }); return; }
    if (!n) return; const lost = !e.ok || e.k === KIND.clear || e.k === KIND.tackle;
    if (far) { if (lost && n.k === KIND.throw) out.push({ j, t: e.b + 0.05, rest: 1.15, end: "out", v: 0.15, ch: null }); else if (n.k === KIND.corner) out.push({ j, t: e.b + 0.05, rest: 1.25, end: "corner", v: 0.7, ch: null }); return; }
    if (n.k === KIND.claim && n.side !== e.side) { out.push({ j: j + 1, t: till(j + 1, 1.25), rest: 0, end: "claim", v: 0.7, ch: null }); return; }
    if (WIN.has(n.k) && n.side !== e.side && l[j + 2] && l[j + 2].a - n.b > 0.8 && l[j + 2].side === n.side) { out.push({ j: j + 1, t: till(j + 1, 1.05), rest: 0, end: "won", v: x0 > 68 ? 0.2 : -1.2, ch: null }); return; }
    if (e.k === KIND.pass && e.ok && n.who === e.to && n.a - e.b > 1.8 && (e.side ? e.p[0] - e.q[0] : e.q[0] - e.p[0]) < -9 && x0 < 60) out.push({ j, t: till(j, 1.1), rest: 0, end: "back", v: -2.4, ch: null }); }); return out;
}
/** 그 사이에 볼 만한 일이 얼마나 있었나 — 침투 · 크로스 · 돌파 · 역습 · 전방 탈취, 상대 진영으로 들어간 거리. 뒤에서 돌리기만 한 대목은 낮다. */
function worth(x: Index, i: number, j: number): number {
  const l = x.beats, e0 = l[i]; let v = 0, top = 0, n = 0, turns = 0, side = e0.side, x1 = e0.side ? 105 - e0.p[0] : e0.p[0]; for (let k = i; k <= j; k++) {
    const e = l[k], up = e.side ? 105 - e.q[0] : e.q[0]; if (e.side !== side && !e.fly) { turns++; side = e.side; x1 = up; } if (e.fly && e.ok) n++; v += e.k === KIND.through ? (e.ok ? 1 : 0.5) : e.k === KIND.cross ? 0.6 : e.k === KIND.take && e.ok ? 0.6 : e.k === KIND.carry ? 0.3 : e.chance ? 0.9 : e.k === KIND.pass && e.ok && Math.hypot(e.q[0] - e.p[0], e.q[1] - e.p[1]) > 30 ? 0.35 : 0; top = Math.max(top, up - x1); if (up > 74) v += 0.12;
  }
  return Math.min(3.6, v) + top / 45 + Math.min(0.5, n * 0.1) - Math.max(0, turns - 2) * 0.25;
}
/** 한 반을 어떤 대목으로 보여 줄까. 골과 큰 기회(show)는 전부 들어가고, 나머지는 킥오프부터 휘슬까지 시계가 LEAP 넘게 비지 않도록 골고루 — 볼 만한 대목 먼저, 지고 있는 팀이 몰아붙이는 때와 흐름을 탄 팀의 공격을 조금 더. 화면 시간의 합이 정한 만큼이 되게 고른다. score = 이 반이 시작할 때의 점수. */
export function reel(t: Tape, cs: Chance[], show: Set<Chance>, evs: Ev[], from: number, score: readonly [number, number] = [0, 0]): Cut[] {
  const x = index(t, cs), l = x.beats, half = from === 1 ? 1 : 2, by = new Map(evs.map((e) => [e.id, e])), S = starts(x), E = stops(x, show, by, half), all: (Cut & { must: number })[] = [], big = l.flatMap((e, j) => (e.chance && show.has(e.chance) ? [{ j, e }] : [])); if (!l.length) return [];
  const goals = l.filter((e) => e.chance?.result === "goal"), at = (sec: number) => goals.reduce((s, e) => { if (e.a < sec) s[e.side]++; return s; }, [...score] as [number, number]), heat = (sec: number, side: 0 | 1) => l.reduce((n, e) => n + (e.chance && Math.abs(e.a - sec) < 330 ? (e.side === side ? 1 : -1) * (0.1 + e.chance.xg) : 0), 0);
  const feel = (e: Beat): number => { const s = at(e.a), d = s[e.side] - s[1 - e.side], late = cl((e.a - 2700) / 2700, 0, 1); return (1 + 0.25 * cl(heat(e.a, e.side), -1, 1)) * (d < 0 ? 1 + 0.35 * late * (d > -3 ? 1 : 0.4) : 1); };
  const put = (i: number, a: number, lead: number, v0: number, e: Stop, loose = false) => { const len = lead + shown(x, e.t) - shown(x, a) + e.rest, inside_ = big.filter((q) => q.e.a >= a - 0.01 && q.j < e.j); if (inside_.some((q) => q.e.chance!.result === "goal") || (!loose && !e.ch && (len < (e.end === "foul" && e.v >= 5 ? 4.5 : 8) || len - e.rest > 25)) || (e.ch && len - e.rest > 25)) return; const play_ = len - e.rest; all.push({ a, b: e.t, lead, rest: e.rest, len, end: e.end, ch: e.ch, must: inside_.length + (e.ch ? 1 : 0), v: ((e.ch ? 1.5 : e.v) + v0 + worth(x, i, e.j)) * feel(l[e.j]) - (play_ < 15 && !e.ch ? (15 - play_) * 0.4 : 0) - (e.ch && play_ < 10 && !lead ? (10 - play_) * 0.25 : 0) - (e.ch ? 0 : 2.4) - (loose ? 1 : 0) }); };
  let p = 0; for (const e of E) {
    while (p < S.length && x.sa[S[p].j] < x.sa[e.j] - 28) p++; const lo = headOf(l, e.j), n0 = all.length; for (let q = p; q < S.length && S[q].j <= e.j; q++) { const s = S[q]; if (s.t < lo - 0.01 || s.t >= e.t || (s.j === e.j && !e.ch) || (s.j === 0 && s.t > t.from + 1)) continue; put(s.j, s.t, s.lead, s.v, e); }
    if ((e.ch || (e.end === "foul" && e.v >= 5)) && !all.slice(n0).some((c) => c.ch === e.ch)) { const a = Math.max(lo, logged(x, x.sa[e.j] - 9)), i = beatAt(l, a); put(i, a <= lo + 0.01 && LEAD[l[i].k] != null ? lo : a, a <= lo + 0.01 ? LEAD[l[i].k] ?? 0 : 0, 0, e, true); }                       // 스물다섯 초 안에 시작할 만한 곳이 없던 장면 — 슛 9초 앞부터
  }
  if (!all.length) return []; for (const k of ["foul", "offside"] as const) { let m: (typeof all)[number] | null = null; for (const c of all) if (c.end === k && (!m || c.v > m.v)) m = c; if (m) { const b_ = m.b; for (const c of all) if (c.end === k && c.b === b_) c.v += 2.4; } }                       // 휘슬이 울린 대목은 반마다 가장 볼 만한 것 하나씩
  all.sort((q, r) => q.a - r.a || q.b - r.b); const n = all.length, best = new Float64Array(n), back = new Int32Array(n), T = GOAL_T(goals.length, big.length - goals.length), kick0 = Math.min(...all.map((c) => c.a));
  const gap = (g: number, c: Cut): number => (g < NEXT ? (c.lead ? (c.ch ? (c.ch.rec.start === "pen" ? -14 : -3) : -0.5) : 1.6) : g < 110 ? 0.6 : 0) + Math.max(0, g - 325) / 40 + Math.max(0, g - LEAP) * 1.5;
  const solve = (w: number): Cut[] => { let top = -1e18, z = -1; for (let i = 0; i < n; i++) { const c = all[i], own_ = c.v + c.must * 1000 - w * (c.len + DIP); let m = c.a <= kick0 + 0.5 ? 0 : -1e4 - c.a, b = -1; for (let k = 0; k < i; k++) { const g = c.a - all[k].b; if (g < 0.5) continue; const v = best[k] - gap(g, c) - (g >= NEXT ? w * (SHIFT - DIP) : 0); if (v > m) { m = v; b = k; } } best[i] = own_ + m; back[i] = b; const f = best[i] - ((t.to - c.b) / 45) ** 2 * 0.6; if (f > top) { top = f; z = i; } } const out: Cut[] = []; for (; z >= 0; z = back[z]) out.unshift(all[z]); return out; };
  let lo = -0.4, hi = 1.2, got = solve(0), near = 1e9; for (let i = 0; i < 11; i++) { const w = (lo + hi) / 2, r = solve(w), d = lengthOf(r) - T; if (Math.abs(d) < near) { near = Math.abs(d); got = r; } if (d > 0) lo = w; else hi = w; } return got;
}
/** 골 장면만 잇달아 볼 때 — 장면마다 하나씩, 시작할 만한 곳부터(없으면 슛 9초 앞부터). 기록에서 찾지 못한 장면은 빠진다. */
export function solo(t: Tape, cs: Chance[]): Cut[] {
  const x = index(t, cs), l = x.beats, S = starts(x); return l.flatMap((e, j): Cut[] => { if (!e.chance || !cs.includes(e.chance)) return []; const lo = headOf(l, j), s = S.filter((q) => q.j <= j && q.t >= lo - 0.01 && q.t < e.b && x.sa[j] - x.sa[q.j] < 15 && (q.lead > 0 || x.sa[j] - x.sa[q.j] > 3)).shift(), a = s ? s.t : Math.max(lo, logged(x, x.sa[j] - 9)), lead = s?.lead ?? 0, rest = afterOf(e.chance, (e.b - e.a) / RATE); return [{ a, b: e.b, lead, rest, len: lead + shown(x, e.b) - shown(x, a) + rest, end: "scene", ch: e.chance, v: 0 }]; });
}
/** 시계가 건너뛴 동안 있었던 일 — 이쪽 점유율, 두 팀의 슛과 코너킥. */
export function spell(t: Tape, a: number, b: number): { poss: number; shots: [number, number]; corners: [number, number] } {
  const l = t.log, had = [0, 0], shots: [number, number] = [0, 0], corners: [number, number] = [0, 0]; l.forEach((e, i) => { if (e.t < a || e.t >= b || e.k === KIND.sub) return; had[e.k === KIND.foul ? 1 - e.side : e.side] += Math.min(7, (l[i + 1]?.t ?? e.t) - e.t); if (e.k === KIND.shot || e.k === KIND.pen) shots[e.side]++; if (e.k === KIND.corner) corners[e.side]++; }); return { poss: Math.round((100 * had[0]) / Math.max(1, had[0] + had[1])), shots, corners };
}
/** 한 반의 화면 시간 목표(초) — 골이 많으면 조금 길다. */
const GOAL_T = (goals: number, near: number) => 144 + goals * 5.5 + Math.max(0, near - 2) * 2;
/** 대목들을 이어 틀 때 걸리는 시간 — 전환과 끝 휘슬까지. */
export const lengthOf = (cs: Cut[]): number => cs.reduce((n, c, i) => n + c.len + (i ? (c.a - cs[i - 1].b < NEXT ? DIP : SHIFT) : 0), WHISTLE);
