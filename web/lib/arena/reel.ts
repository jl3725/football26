import type { Chance, Ev } from "./engine";
import type { Act } from "./motion";
import { endOf, toField, type Move, type XY } from "./play";
import { KIND, type Kind } from "./sim";
import { LAST } from "./refs";
import type { Tape } from "./v3";

// 기록(v3 의 Tape)을 화면이 읽기 좋게 — 새로 정하는 것은 없다. 공이 언제 누구 발에 있고 언제 날아가나(beats), 그 순간 누가 무엇을 하나(actsAt), 장면과 장면 사이에 실제 속도로 보여 줄 대목(reel).
// 선수 번호는 두 팀을 이어서 0~21, Y 는 0~68.
export const RATE = 1.15;                                                                               // 기록의 1초를 화면에서 1/1.15초에 — 장면(v3.moveFrom)과 같은 빠르기
export type Beat = { a: number; b: number; i: number; k: Kind; side: 0 | 1; who: number; to: number; p: XY; q: XY; ok: boolean; /** 공이 떠나 있나 */ fly: boolean; lift: number; z0: number; z1: number; /** 머리로 · 던져서 */ by: "foot" | "head" | "hand"; /** 함께 뜨거나 막는 상대 */ foe: number; chance: Chance | null };
const N = 11, HEAD = 1.95, FLY = new Set<number>([KIND.pass, KIND.through, KIND.cross, KIND.clear, KIND.offside, KIND.shot, KIND.pen]), OTHER = new Set<number>([KIND.tackle, KIND.cut, KIND.foul, KIND.take, KIND.claim, KIND.loose]), cl = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
type Index = { gt: Float64Array; ga: Int32Array; gb: Int32Array; beats: Beat[] };
const kept = new WeakMap<Tape, Index>();

function index(t: Tape, cs: Chance[]): Index {
  const had = kept.get(t); if (had) return had; const gt: number[] = [], ga: number[] = [], gb: number[] = [], beats: Beat[] = [], L = t.log;
  for (let i = 0; i < L.length; ) { let j = i; while (j + 1 < L.length && L[j + 1].t <= L[i].t + 1e-6) j++; gt.push(L[i].t); ga.push(i); gb.push(j); i = j + 1; }
  gt.forEach((t0, g) => {
    const room = Math.max(0.05, (gt[g + 1] ?? t0 + 3) - t0), mine: Beat[] = []; let at = 0;
    for (let i = ga[g]; i <= gb[g]; i++) {
      const e = L[i]; if (e.k === KIND.sub || e.who < 0) continue; const shot = e.k === KIND.shot || e.k === KIND.pen ? t.shots.find((x) => x.ev === i) : undefined, c = shot ? cs.find((x) => x.rec.id === `${e.side}-${Math.round(shot.t * 10)}`) ?? null : null, o = e.side * N, far = Math.hypot(e.x2 - e.x, e.y2 - e.y), p: XY = [e.x, e.y + 34], q: XY = c ? toField(e.side, ...endOf(c)) : [e.x2, e.y2 + 34], prev = L[i - 1];
      const by = shot?.head || (e.k === KIND.clear && prev?.k === KIND.cross) ? "head" : prev?.k === KIND.throw && e.k === KIND.pass ? "hand" : "foot", dur = shot ? Math.max(0.32, Math.hypot(q[0] - p[0], q[1] - p[1]) / (shot.head ? 21 : 27)) : FLY.has(e.k) || e.k === KIND.carry ? e.dt : e.k === KIND.take ? (e.ok ? e.dt : 0.45) : 0;
      const nb: Beat = { a: at, b: at + dur, i, k: e.k, side: e.side, who: o + e.who, to: e.to < 0 ? -1 : (OTHER.has(e.k) ? N - o : o) + e.to, p, q, ok: e.ok, fly: FLY.has(e.k), lift: e.k === KIND.cross ? 3.1 : e.k === KIND.clear ? 4.4 : shot ? (shot.ez > 1.4 ? 1.4 : 0.3) : by === "hand" ? 1 : far > 24 && e.k !== KIND.through ? far * 0.062 : 0, z0: by === "head" ? HEAD : by === "hand" ? 2.15 : 0, z1: shot ? (shot.result === "block" ? 0.4 : shot.ez) : 0, by, foe: -1, chance: c };
      const last = mine[mine.length - 1] ?? beats[beats.length - 1]; if (by === "head" && last?.fly) last.z1 = HEAD; if (e.k === KIND.claim && last?.fly && last.lift > 1) last.z1 = 2.1; if (by === "head" || shot?.result === "block") { const s = t.snap[i]; let d = 3.6; for (let k = N - o; k < N - o + N; k++) { const z = Math.hypot(s[k * 2] - e.x, s[k * 2 + 1] - e.y); if (z < d && k !== last?.to) { d = z; nb.foe = k; } } }
      mine.push(nb); at += dur;
    }
    const k = at > room ? room / at : 1; for (const b of mine) { b.a = t0 + b.a * k; b.b = t0 + b.b * k; beats.push(b); }                             // 같은 순간에 적힌 일(크로스 → 걷어내기)은 이어서, 다음 일 전까지
  });
  const o = { gt: Float64Array.from(gt), ga: Int32Array.from(ga), gb: Int32Array.from(gb), beats }; kept.set(t, o); return o;
}
export const beatsOf = (t: Tape, cs: Chance[]) => index(t, cs).beats;
/** 그 시각에 진행 중인 일. */
export function beatAt(l: Beat[], sec: number): number { let lo = 0, hi = l.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (l[m].a <= sec) lo = m; else hi = m - 1; } return lo; }

/** 한 선수의 자리 — 기록된 두 순간 사이를 잇되, 앞뒤로 조금씩 섞어 꺾이는 곳을 둥글린다(w = 앞뒤 몇 초). lo·hi 밖은 보지 않는다(경기가 멈춘 사이로 자리가 건너뛴다). */
export function placeAt(t: Tape, sec: number, k: number, w: number, lo: number, hi: number, out: XY) {
  const { gt, ga, gb } = kept.get(t)!, n = gt.length; let x = 0, y = 0;
  for (let j = -1; j < 2; j++) {
    const at = cl(sec + j * w, lo, hi); let a = 0, b = n - 1; while (a < b) { const m = (a + b + 1) >> 1; if (gt[m] <= at) a = m; else b = m - 1; }
    const p = t.snap[gb[a]], q = t.snap[a + 1 < n ? ga[a + 1] : gb[a]], d = a + 1 < n ? gt[a + 1] - gt[a] : 0, u = d > 0.01 && d < 14 ? cl((at - gt[a]) / d, 0, 1) : 0, z = j ? 0.25 : 0.5; x += (p[k * 2] + (q[k * 2] - p[k * 2]) * u) * z; y += (p[k * 2 + 1] + (q[k * 2 + 1] - p[k * 2 + 1]) * u) * z;
  }
  out[0] = x; out[1] = y + 34;
}
/** 공을 잡고 있는 동안 — 기록에는 받은 자리와 다음 플레이만 있다. 그 사이를 서서 기다리지 않게, 가까운 상대의 반대쪽으로 공을 끌고 나갔다가 다음 플레이 자리로 온다. [선수, x, y] 를 out 에. */
export function drift(t: Tape, l: Beat[], sec: number, out: [number, number, number]) {
  out[0] = -1; const j = beatAt(l, sec), e = l[j], n = l[j + 1]; if (!n || e.k === KIND.claim || e.k === KIND.foul || e.chance || n.by === "hand" || (e.fly && (!e.ok || e.k === KIND.clear || e.k === KIND.offside)) || e.k === KIND.carry || (e.k === KIND.take && e.ok) || e.k === KIND.corner || e.k === KIND.free || e.k === KIND.throw || e.k === KIND.goalkick || e.k === KIND.kick || e.k === KIND.pen) return;
  const who = e.fly ? e.to : e.who, a = e.b, T = n.a - a; if (sec < a || T < 0.7 || T > 6 || n.who !== who || who < 0 || who % N === 0) return; const s = t.snap[e.i], x = e.q[0], y = e.q[1] - 34, o = e.side ? 0 : N; let d = 1e9, fx = 1, fy = 0; for (let k = o; k < o + N; k++) { const z = Math.hypot(s[k * 2] - x, s[k * 2 + 1] - y); if (z < d) { d = z; fx = (x - s[k * 2]) / (z || 1); fy = (y - s[k * 2 + 1]) / (z || 1); } }
  const g = e.side ? -1 : 1, side = (fy || 0.1) > 0 ? 1 : -1; let ux = fx * 0.35 + g * 0.3, uy = fy * 0.35 + side * 0.8; const m = Math.hypot(ux, uy) || 1, w = (Math.min(1.9, T * 0.62) * (1 - Math.cos(((sec - a) / T) * 6.2832))) / 2; ux /= m; uy /= m; out[0] = who; out[1] = ux * w; out[2] = uy * w;
}
/** 경기가 멈추지 않고 이어지는 토막의 앞뒤 끝. */
export function span(t: Tape, sec: number, gap = 7): [number, number] { const { gt } = kept.get(t)!, n = gt.length; let a = 0, b = n - 1; while (a < b) { const m = (a + b + 1) >> 1; if (gt[m] <= sec) a = m; else b = m - 1; } let l = a, h = a; while (l > 0 && gt[l] - gt[l - 1] < gap) l--; while (h + 1 < n && gt[h + 1] - gt[h] < gap) h++; return [gt[l], Math.min(gt[h] + 1.6, gt[h + 1] ?? t.to)]; }

/** 지금 몸으로 하고 있는 일 전부 — 앞 0.8초부터 뒤 2초까지. foot[k] = 왼발잡이인가. */
export function actsAt(l: Beat[], sec: number, foot: boolean[], out: Act[], until = 1e9): Act[] {
  out.length = 0; for (let j = beatAt(l, sec + 0.9); j >= 0; j--) {
    const e = l[j]; if (e.a > until) continue; const t = (sec - e.a) / RATE, u = (sec - e.b) / RATE; if (t > 3.6) break; const [ax, ay] = e.p, [bx, by] = e.q, h = (e.i * 7919 + e.who * 131) % 97, far = Math.hypot(bx - ax, by - ay);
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

export type Cut = { a: number; b: number; i: number; /** 경기가 멈춘 뒤 심판을 더 보여 주는 화면 시간(초) */ rest?: number };
/** 장면 사이에 보여 줄 대목 — 빨리 감지 않고 실제 속도로 몇 번. 7분 남짓마다 가장 볼 만한 순간(막힌 슛 · 전방 탈취 · 침투 · 돌파)을 앞뒤로 잘라 온다. 공이 많이 움직인 대목일수록 먼저. 장면이 있는 때와는 겹치지 않는다. 휘슬이 울린 대목(파울 · 오프사이드)은 반마다 하나씩 꼭 넣는다 — 경고가 나온 파울, 상대 골문에 가까운 파울 먼저. */
export function reel(t: Tape, cs: Chance[], show: Set<Chance>, evs: Ev[], from: number): Cut[] {
  const l = beatsOf(t, cs), half = from === 1 ? 1 : 2, high = new Set(evs.filter((e) => e.kind === "regain").map((e) => e.id)), busy = l.filter((e) => e.chance && show.has(e.chance)).map((e) => [e.a - 17, e.b + 5] as const), out: Cut[] = [], SEG = 6, wide = (t.to - t.from) / SEG, first = l[0];
  const kick = Math.min(t.from + 4.2, span(t, t.from + 0.1)[1]); if (first && kick > t.from + 2.8 && !busy.some(([a]) => a < kick)) out.push({ a: t.from, b: kick, i: first.i });
  const called = evs.filter((e) => e.kind === "foul" || e.kind === "offside"), byId = new Map(called.map((e) => [e.id, e])), free = (a: number, b: number) => !busy.some(([p, q]) => a < q && b > p) && !out.some((c) => a < c.b + 8 && b > c.a - 8);
  for (const kind of ["foul", "offside"] as const) {
    let best = -1, pick: Cut | null = null; for (const e of l) {
      const v = byId.get(`${half}${e.side}${e.i}`); if (!v || v.kind !== kind) continue; const [x, y] = span(t, e.a), a = Math.max(x, e.a - (kind === "foul" ? 2.8 : 2.4)), b = Math.min(y, e.b + 1.4); if (e.a - a < 1 || b - a < 2.2 || !free(a, b)) continue;
      const up = kind === "foul" ? (e.side ? e.p[0] : 105 - e.p[0]) / 105 : 0, w = (v.card ? 3 : 0) + up * 1.4 + Math.min(1, (e.a - a) / 2.4) + ((e.i * 7919) % 100) / 160; if (w <= best) continue; best = w; pick = { a, b, i: e.i, rest: (v.card ? LAST.card : LAST[kind]) - (b - e.a) / RATE + 0.2 };
    }
    if (pick) out.push(pick);
  }
  for (let s = 0; s < SEG; s++) {
    const lo = t.from + s * wide + (s ? 0 : 200), hi = t.from + (s + 1) * wide, shown = busy.filter(([, b]) => b - 5 >= lo && b - 5 < hi).length; if (out.some((c) => c.rest && c.a >= lo && c.a < hi) || (shown && out.length >= 3 + s / 3)) continue; let best = 0, pick: Cut | null = null;
    for (const e of l) {
      if (e.a < lo || e.a >= hi || (e.chance && show.has(e.chance))) continue; const far = Math.hypot(e.q[0] - e.p[0], e.q[1] - e.p[1]), v = e.chance ? 3 : (e.k === KIND.tackle || e.k === KIND.cut) && high.has(`${half}${e.side}${e.i}`) ? 2.2 : e.k === KIND.take && e.ok ? 2 : e.k === KIND.through ? 1.9 : e.k === KIND.cross ? 1.7 : e.k === KIND.pass && far > 30 ? 1 : 0; if (!v) continue;
      const [x, y] = span(t, e.a), a = Math.max(x, e.a - (e.chance ? 3 : 2.2)), b = Math.min(y, e.b + (e.chance ? 1.5 : 1.9)); if (b - a < 3 || busy.some(([p, q]) => a < q && b > p) || out.some((c) => Math.abs(c.a - a) < 70)) continue; let run = 0; for (const z of l) if (z.a >= a && z.b <= b && !z.chance) run += Math.hypot(z.q[0] - z.p[0], z.q[1] - z.p[1]); const w = v + Math.min(2.4, run / 22) + ((e.i * 7919) % 100) / 140; if (w <= best) continue; best = w; pick = { a, b: Math.min(b, a + 5.6), i: e.i };
    }
    if (pick) out.push(pick);
  }
  return out.sort((p, q) => p.a - q.a);
}
