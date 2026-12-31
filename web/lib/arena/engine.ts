import type { GoalRec, GoalStart } from "../goalScene";
import { LINE, type Role } from "../xi";
import { poisson, rng, weighted, type Rng } from "./rng";
import { clash, hold, rates, tacOf, tiredOf, type Attack, type Route, type Tac } from "./tactics";
import type { Style } from "./types";

// ARENA 경기 계산 — 브라우저 안에서 끝난다. 기대 득점은 사이트 예측 모델의 '리그가 다른 팀끼리' 식과 같다(src/predict_model.cross_lambdas):
//   λ = MU × Σ 길의 몫 × exp(0.6 × 그 길의 차 / 10) ÷ 두 팀 배수의 평균. 길 = 중앙 전개 · 측면 · 전환 · 세트피스, 차 = 내 공격 능력 − 상대 수비 능력 + 전술 보정(tactics.ts).
//   전술이 맞물려도 경기 전체의 골 수는 늘지 않게 나눈다(tactics.rates) — 전술은 골을 더 만드는 게 아니라 누가 가져가는지를 정한다. MU 는 실제 구단 상대 경기당 2.8골 안팎에 맞춘 값.
// 전술 보정의 크기·하프타임 지시·교체 효과·호흡은 데이터로 확인한 값이 아니라 게임 규칙이다(화면 ⓘ 에 그렇게 적는다).
export const MU = 1.34, B = 0.6, SUBS = 5;
export type Plan = "keep" | "attack" | "defend";
export const PLAN: Record<Plan, { en: string; ko: string; own: number; opp: number }> = {
  keep: { en: "HOLD", ko: "그대로", own: 1, opp: 1 }, attack: { en: "ATTACK", ko: "공격적으로", own: 1.25, opp: 1.22 }, defend: { en: "DEFEND", ko: "지키기", own: 0.75, opp: 0.74 } };
export type Man = { id?: string; name: string; role: Role; ovr: number; g: number; a: number; photo: string; club: string; league: string; sub?: boolean; /** 능력 여섯 가지가 OVR 에서 벗어난 정도 */ ab?: number[]; /** 성향(dna.TRAIT · 골키퍼는 KEEPER 순서) — 없으면 같은 자리 평균 */ dna?: number[]; /** 체력 5~95 — 없으면 50(같은 자리 평균). 새 엔진만 */ st?: number };
export type Side = { name: string; color: string; logo?: string; xi: Man[]; style: Style; bonus: number; /** 다이얼 — 없으면 style 의 기본값(옛 저장본) */ tac?: Tac };
export type Result = "goal" | "save" | "post" | "wide" | "block";
export type Chance = { min: number; side: 0 | 1; xg: number; result: Result; rec: GoalRec; keeper: string; shooter: Man; helper: Man | null; route?: Route; /** 슛한 선수의 차례 — 새 엔진(교체로 사람이 바뀌어도 자리는 그대로) */ slot?: number };
/** 슛이 아닌 사건 — 국면 계산에서 나온다(높은 라인 → 오프사이드, 강한 압박 → 탈취·파울, 측면·내려선 상대 → 코너킥). */
export type Ev = { id: string; min: number; side: 0 | 1; kind: "offside" | "regain" | "foul" | "corner"; who: string; /** 경고를 받은 파울 */ card?: boolean };
export type Half = { chances: Chance[]; poss: number; lambda: [number, number]; events: Ev[] };

const avg = (xs: number[], none: number) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : none);
/** 라인별 전력 — late = 후반(교체로 들어오지 않은 필드 선수는 지친다). */
export function units(s: Side, late = false): { att: number; mid: number; def: number; gk: number; all: number } {
  const tired = late ? tiredOf(s) : 0, v = (m: Man) => m.ovr + s.bonus - (!m.sub && m.role !== "GK" ? tired : 0), of = (l: string) => s.xi.filter((m) => LINE[m.role] === l).map(v), all = avg(s.xi.map(v), 60);
  return { att: avg(of("ATT"), all - 4), mid: avg(of("MID"), all - 4), def: avg(of("DEF"), all - 4), gk: avg(of("GK"), all - 20), all };
}
/** 90분 기대 득점 [나, 상대] — 국면 계산(tactics.clash)을 득점으로. */
export function lambdas(a: Side, b: Side, plan: [Plan, Plan] = ["keep", "keep"], late = false): [number, number] {
  const p = rates(clash(a, b, late), B);
  return [MU * p[0] * PLAN[plan[0]].own * PLAN[plan[1]].opp, MU * p[1] * PLAN[plan[1]].own * PLAN[plan[0]].opp];
}
// 기회의 질 — 페널티 2% · 결정적 기회 14% · 보통 84%. 평균 약 0.11(실제 슛 하나의 기대 득점과 비슷)
const KIND = [{ w: 2, xg: 0.77 }, { w: 14, xg: 0.36 }, { w: 84, xg: 0.055 }], PER = KIND.reduce((n, k) => n + (k.w * k.xg) / 100, 0);
const SHOOT: Record<string, number> = { ATT: 1, MID: 0.75, DEF: 0.8, GK: 0 }, between = (a: number, b: number, r: Rng) => a + (b - a) * r();

const WAYS: Route[] = ["central", "wide", "break", "set"], FLANK: Record<string, number> = { LW: 3, RW: 3, LB: 2.4, RB: 2.4 }, fin = (m: Man) => m.ovr + (m.ab?.[5] ?? 0), cre = (m: Man) => m.ovr + (m.ab?.[1] ?? 0);
function chance(min: number, side: 0 | 1, me: Side, opp: Side, r: Rng, i: number, at: Attack): Chance {
  const k = weighted(KIND, (x) => x.w, r), pen = k.xg > 0.7, big = !pen && k.xg > 0.3, xg = pen ? k.xg : Math.max(0.02, k.xg * between(0.6, 1.4, r));
  const route = weighted(WAYS, (q) => at.share[q] * Math.exp((B * at.diff[q]) / 10), r);                                       // 어느 길에서 난 기회인가 — 길마다의 기대 득점 비중대로
  const start: GoalStart = pen ? "pen" : route === "break" ? "break" : route === "set" ? weighted<[GoalStart, number]>([["corner", 56], ["setpiece", 27], ["freekick", big ? 0 : 17]], (x) => x[1], r)[0] : "open";
  const air = start === "corner" || start === "setpiece", head = !pen && start !== "freekick" && r() < (air ? 0.6 : route === "wide" ? 0.3 : 0.07);
  const field = me.xi.filter((m) => m.role !== "GK"), up = (m: Man) => (air && m.role === "CB" ? 3.2 : 1) * (air ? Math.exp((m.ab?.[4] ?? 0) / 9) : 1) * SHOOT[LINE[m.role]] * (0.015 + m.g) * Math.exp((fin(m) - 80) / 14);
  const shooter = weighted(field, up, r), helper = pen || start === "freekick" || r() < 0.24 ? null : weighted(field.filter((m) => m !== shooter), (m) => (route === "wide" ? FLANK[m.role] ?? 0.6 : 1) * (0.02 + m.a) * Math.exp((cre(m) - 80) / 14), r);
  const left = shooter.role === "LW" || shooter.role === "LB", wide = left || shooter.role === "RW" || shooter.role === "RB", far = start === "freekick" ? between(19, 27, r) : head || big ? between(4.5, 10.5, r) : between(11, 25, r);
  const x = pen ? 0 : (wide ? (left ? -1 : 1) * between(1, far * 0.55, r) : between(-far * 0.38, far * 0.38, r)), good = r() < xg;
  const how: GoalRec["how"] = pen ? "right" : head ? "header" : r() < (left ? 0.62 : 0.3) ? "left" : "right", high = r() < 0.42;
  const result: Result = good ? "goal" : weighted<[Result, number]>([["save", big || pen ? 60 : 34], ["post", 5], ["wide", 36], ["block", big || pen ? 0 : 24]], (q) => q[1], r)[0];
  const gx = result === "post" ? (r() < 0.5 ? -3.66 : 3.66) : result === "wide" ? (r() < 0.5 ? -1 : 1) * between(4.4, 6.4, r) : result === "save" ? between(-2.4, 2.4, r) : (r() < 0.5 ? -1 : 1) * between(1.2, 3.35, r), gz = result === "wide" && r() < 0.4 ? between(2.8, 4.2, r) : high ? between(1.5, 2.2, r) : between(0.15, 0.6, r);
  const via: GoalRec["via"] = !helper ? "" : head || (start === "open" && (route === "wide" ? r() < 0.55 : wide && r() < 0.2)) ? "cross" : start === "break" || r() < 0.35 ? "through" : "";
  const from: GoalRec["from"] = start === "corner" ? [r() < 0.5 ? -34 : 34, 0] : start === "setpiece" ? [between(-20, 20, r), between(22, 34, r)] : null;
  return { min, side, xg, result, shooter, helper, route, keeper: opp.xi.find((m) => m.role === "GK")?.name ?? "",
    rec: { id: `${side}-${min}-${i}`, minute: `${min}'`, side: side ? "away" : "home", scorer: shooter.name, assist: helper?.name ?? "", how, start, via, shot: pen ? [0, 11] : [x, far], end: [gx, gz], place: result === "goal" ? `${gx < 0 ? "왼쪽" : "오른쪽"} ${high ? "위" : "아래"}` : "", from, miss: result === "goal" ? undefined : result === "block" ? "save" : result } };
}
/** 전반(1)·후반(2). 씨앗과 지시가 같으면 늘 같은 경기. */
export function playHalf(n: 1 | 2, a: Side, b: Side, seed: number, plan: [Plan, Plan] = ["keep", "keep"]): Half {
  const r = rng(seed + n * 7919), c = clash(a, b, n === 2), at = [c.mine, c.theirs], p = rates(c, B), l: [number, number] = [MU * p[0] * PLAN[plan[0]].own * PLAN[plan[1]].opp, MU * p[1] * PLAN[plan[1]].own * PLAN[plan[0]].opp], share = n === 1 ? 0.46 : 0.54, from = n === 1 ? 1 : 46, to = n === 1 ? 45 : 90, chances: Chance[] = [];
  // 킥오프하자마자 나오는 슛은 그림이 따라갈 수 없다 — 셋째 분부터
  ([0, 1] as const).forEach((s) => { const k = poisson((l[s] * share) / PER, r); for (let i = 0; i < k; i++) chances.push(chance(from + 2 + Math.floor(r() * (to - from - 1)), s, s ? b : a, s ? a : b, r, i, at[s])); });
  chances.sort((x, y) => x.min - y.min || x.side - y.side);
  chances.forEach((c, i) => { const p = chances[i - 1]; if (p && c.min <= p.min) { c.min = Math.min(to, p.min + 1); c.rec.minute = `${c.min}'`; } });                     // 같은 분에 두 장면이 겹치지 않게
  const poss = Math.round(Math.max(28, Math.min(72, 50 + (c.x.ctrl - c.y.ctrl) * 1.3 + hold(tacOf(a)) - hold(tacOf(b)) + between(-4, 4, r))));
  return { chances, lambda: l, poss, events: events(n, [a, b], at, r) };
}
// 슛이 아닌 사건의 반마다 기대 횟수 — 상대 라인 높이별 오프사이드, 내 압박별 전방 탈취·파울, 코너킥(게임 규칙)
const OFF = [0.45, 1, 1.9], REGAIN = [0.3, 0.9, 1.7], FOUL = [4.4, 5.3, 6.6], CORNER = 1.4;
function events(n: 1 | 2, sides: [Side, Side], at: Attack[], r: Rng): Ev[] {
  const from = n === 1 ? 1 : 46, out: Ev[] = [], min = () => from + 1 + Math.floor(r() * 43);
  ([0, 1] as const).forEach((s) => {
    const me = sides[s], t = tacOf(me), o = tacOf(sides[1 - s]), field = me.xi.filter((m) => m.role !== "GK"), who = (w: (m: Man) => number) => weighted(field, w, r).name, put = (kind: Ev["kind"], k: number, w: (m: Man) => number) => { for (let i = 0; i < k; i++) out.push({ id: `${n}${s}${kind}${i}`, min: min(), side: s, kind, who: who(w) }); };
    put("offside", poisson(OFF[o[1]] * (0.75 + 0.25 * t[2]), r), (m) => (LINE[m.role] === "ATT" ? 4 : m.role === "AM" ? 1 : 0.1));
    put("regain", poisson(REGAIN[t[0]] * (1 - 0.6 * at[1 - s].q), r), (m) => (LINE[m.role] === "DEF" ? 0.3 : 1) * Math.exp((m.ab?.[3] ?? 0) / 6));
    put("foul", poisson(FOUL[t[0]], r), (m) => (LINE[m.role] === "ATT" ? 0.5 : 1));
    put("corner", poisson(CORNER * (at[s].share.wide + at[s].share.set) / 0.5, r), (m) => (0.02 + m.a) * Math.exp((m.ab?.[1] ?? 0) / 6));
  });
  return out.sort((x, y) => x.min - y.min || x.side - y.side);
}
/** 상대 감독의 하프타임 대응 — 전반에 본 내 다이얼을 상대로, 다이얼 하나를 한 칸 옮겼을 때 후반 기대 득점 차가 가장 좋아지는 수. 난이도만큼만(EASY 는 그대로). */
export const RETHINK = [0, 0.55, 0.9, 0.9];
export function rethink(opp: Side, me: Side, level: number, seed: number): Side {
  const p = RETHINK[Math.max(0, Math.min(2, level))] ?? 0; if (!p || rng(seed ^ 0x4a1f)() >= p) return opp;
  const t0 = tacOf(opp), gap = (t: Tac) => { const [x, y] = lambdas(me, { ...opp, tac: t }, ["keep", "keep"], true); return y - x; }; let best = t0, top = gap(t0) + 0.04;
  for (let d = 0; d < 4; d++) for (const k of [-1, 1]) { const v = t0[d] + k; if (v < 0 || v > 2) continue; const t = [...t0] as Tac; t[d] = v; const g = gap(t); if (g > top) { top = g; best = t; } }
  return best === t0 ? opp : { ...opp, tac: best };
}
/** 상대 감독의 하프타임 지시 — 지고 있으면 나오고, 두 골 앞서면 내려선다. */
export const reply = (own: number, opp: number): Plan => (own < opp ? "attack" : own - opp >= 2 ? "defend" : "keep");
export const goals = (cs: Chance[], side: 0 | 1) => cs.filter((c) => c.side === side && c.result === "goal").length;
/** 그림으로 보여 줄 장면 — 골은 전부, 나머지는 기회가 좋았던 순으로 반마다 max 개까지. */
export function scenes(h: Half, max = 2): Chance[] {
  const near = h.chances.filter((c) => c.result !== "goal" && c.result !== "block").sort((a, b) => b.xg - a.xg).filter((c) => c.xg >= 0.2 || c.result === "post").slice(0, max);
  return h.chances.filter((c) => c.result === "goal" || near.includes(c));
}
export type Rated = Man & { side: 0 | 1; rating: number; goals: number; assists: number; /** 하프타임에 나간 선수 */ out?: boolean };
/** 평점 — off = 하프타임에 나간 내 선수. 전반만 뛰었으니 전반의 골과 실점으로만 매긴다. */
export function ratings(a: Side, b: Side, chances: Chance[], seed: number, off: Man[] = []): Rated[] {
  const one = (m: Man, side: 0 | 1, chances: Chance[], r: Rng): Rated => {
    const gs = [goals(chances, 0), goals(chances, 1)], mine = chances.filter((c) => c.side === side), g = mine.filter((c) => c.result === "goal" && c.shooter.name === m.name).length, as = mine.filter((c) => c.result === "goal" && c.helper?.name === m.name).length;
    const miss = mine.filter((c) => c.result !== "goal" && c.xg > 0.3 && c.shooter.name === m.name).length, keep = m.role === "GK" ? chances.filter((c) => c.side !== side && c.result === "save").length * 0.22 : 0, let_ = gs[1 - side], back = m.role === "GK" || LINE[m.role] === "DEF";
    const v = 6.55 + (m.ovr - 80) * 0.02 + (gs[side] - let_) * 0.14 + g * 1.05 + as * 0.7 - miss * 0.2 + keep + (back ? (let_ === 0 ? 0.55 : -0.12 * let_) : 0) + between(-0.4, 0.4, r);
    return { ...m, side, goals: g, assists: as, rating: Math.round(Math.max(4.5, Math.min(10, v)) * 10) / 10 };
  }, r = rng(seed + 31), q = rng(seed + 977), h1 = chances.filter((c) => c.min <= 45);
  return [...([a, b] as const).flatMap((s, k) => s.xi.map((m) => one(m, k as 0 | 1, chances, r))), ...off.map((m) => ({ ...one(m, 0, h1, q), out: true }))];
}
/** 횟수 → 백분율 정수. 반올림해도 합이 늘 100 — 버린 나머지가 큰 쪽부터 1씩 더한다. */
export function shares(xs: number[]): number[] {
  const n = xs.reduce((s, x) => s + x, 0); if (!n) return xs.map(() => 0); const raw = xs.map((x) => (x / n) * 100), out = raw.map(Math.floor), left = 100 - out.reduce((s, x) => s + x, 0);
  raw.map((x, i) => [x - out[i], i]).sort((p, q) => q[0] - p[0] || p[1] - q[1]).slice(0, left).forEach(([, i]) => { out[i]++; }); return out;
}
