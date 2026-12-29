import type { GoalRec, GoalStart } from "../goalScene";
import { LINE, type Role } from "../xi";
import { poisson, rng, weighted, type Rng } from "./rng";
import { STYLE, type Style } from "./types";

// ARENA 경기 계산 — 브라우저 안에서 끝난다. 기대 득점은 사이트 예측 모델의 '리그가 다른 팀끼리' 식과 같다(src/predict_model.cross_lambdas):
//   λ = 1.45 × exp(0.6 × 전력 차 / 10). 전력 차는 한 덩어리가 아니라 내 공격 쪽 ↔ 상대 수비 쪽으로 나눠 잰다.
// 전술 상성·하프타임 지시·교체 효과·호흡은 데이터로 확인한 값이 아니라 게임 규칙이다(화면 ⓘ 에 그렇게 적는다).
export const MU = 1.45, B = 0.6, EDGE = 1.1, TIRED = 3, SUBS = 3;
export type Plan = "keep" | "attack" | "defend";
export const PLAN: Record<Plan, { en: string; ko: string; own: number; opp: number }> = {
  keep: { en: "HOLD", ko: "그대로", own: 1, opp: 1 }, attack: { en: "ATTACK", ko: "공격적으로", own: 1.25, opp: 1.22 }, defend: { en: "DEFEND", ko: "지키기", own: 0.75, opp: 0.74 } };
export type Man = { id?: string; name: string; role: Role; ovr: number; g: number; a: number; photo: string; club: string; league: string; sub?: boolean };
export type Side = { name: string; color: string; logo?: string; xi: Man[]; style: Style; bonus: number };
export type Result = "goal" | "save" | "post" | "wide" | "block";
export type Chance = { min: number; side: 0 | 1; xg: number; result: Result; rec: GoalRec; keeper: string; shooter: Man; helper: Man | null };
export type Half = { chances: Chance[]; poss: number; lambda: [number, number] };

const avg = (xs: number[], none: number) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : none);
/** 라인별 전력 — late = 후반(교체로 들어오지 않은 필드 선수는 지친다). */
export function units(s: Side, late = false): { att: number; mid: number; def: number; gk: number; all: number } {
  const v = (m: Man) => m.ovr + s.bonus - (late && !m.sub && m.role !== "GK" ? TIRED : 0), of = (l: string) => s.xi.filter((m) => LINE[m.role] === l).map(v), all = avg(s.xi.map(v), 60);
  return { att: avg(of("ATT"), all - 4), mid: avg(of("MID"), all - 4), def: avg(of("DEF"), all - 4), gk: avg(of("GK"), all - 20), all };
}
export const beats = (a: Style, b: Style) => STYLE[a].beats === b;
/** 90분 기대 득점 [나, 상대]. */
export function lambdas(a: Side, b: Side, plan: [Plan, Plan] = ["keep", "keep"], late = false): [number, number] {
  const x = units(a, late), y = units(b, late), go = (u: typeof x) => 0.5 * u.att + 0.35 * u.mid + 0.15 * u.def, stop = (u: typeof x) => 0.5 * u.def + 0.25 * u.mid + 0.25 * u.gk;
  const l = (p: number, q: number) => MU * Math.exp((B * (p - q)) / 10);
  return [l(go(x), stop(y)) * (beats(a.style, b.style) ? EDGE : 1) * PLAN[plan[0]].own * PLAN[plan[1]].opp, l(go(y), stop(x)) * (beats(b.style, a.style) ? EDGE : 1) * PLAN[plan[1]].own * PLAN[plan[0]].opp];
}
// 기회의 질 — 페널티 2% · 결정적 기회 14% · 보통 84%. 평균 약 0.11(실제 슛 하나의 기대 득점과 비슷)
const KIND = [{ w: 2, xg: 0.77 }, { w: 14, xg: 0.36 }, { w: 84, xg: 0.055 }], PER = KIND.reduce((n, k) => n + (k.w * k.xg) / 100, 0);
const SHOOT: Record<string, number> = { ATT: 1, MID: 0.75, DEF: 0.8, GK: 0 }, between = (a: number, b: number, r: Rng) => a + (b - a) * r();

function chance(min: number, side: 0 | 1, me: Side, opp: Side, r: Rng, i: number): Chance {
  const k = weighted(KIND, (x) => x.w, r), pen = k.xg > 0.7, big = !pen && k.xg > 0.3, xg = pen ? k.xg : Math.max(0.02, k.xg * between(0.6, 1.4, r));
  const start: GoalStart = pen ? "pen" : weighted<[GoalStart, number]>([["open", 60], ["break", me.style === "counter" ? 26 : 10], ["corner", 16], ["setpiece", 7], ["freekick", big ? 0 : 5]], (x) => x[1], r)[0];
  const air = start === "corner" || start === "setpiece", head = !pen && start !== "freekick" && r() < (air ? 0.6 : 0.14);
  const field = me.xi.filter((m) => m.role !== "GK"), up = (m: Man) => (air && m.role === "CB" ? 3.2 : 1) * SHOOT[LINE[m.role]] * (0.015 + m.g) * Math.exp((m.ovr - 80) / 14);
  const shooter = weighted(field, up, r), helper = pen || start === "freekick" || r() < 0.24 ? null : weighted(field.filter((m) => m !== shooter), (m) => (0.02 + m.a) * Math.exp((m.ovr - 80) / 14), r);
  const left = shooter.role === "LW" || shooter.role === "LB", wide = left || shooter.role === "RW" || shooter.role === "RB", far = start === "freekick" ? between(19, 27, r) : head || big ? between(4.5, 10.5, r) : between(11, 25, r);
  const x = pen ? 0 : (wide ? (left ? -1 : 1) * between(1, far * 0.55, r) : between(-far * 0.38, far * 0.38, r)), good = r() < xg;
  const how: GoalRec["how"] = pen ? "right" : head ? "header" : r() < (left ? 0.62 : 0.3) ? "left" : "right", high = r() < 0.42;
  const result: Result = good ? "goal" : weighted<[Result, number]>([["save", big || pen ? 60 : 34], ["post", 5], ["wide", 36], ["block", big || pen ? 0 : 24]], (q) => q[1], r)[0];
  const gx = result === "post" ? (r() < 0.5 ? -3.66 : 3.66) : result === "wide" ? (r() < 0.5 ? -1 : 1) * between(4.4, 6.4, r) : result === "save" ? between(-2.4, 2.4, r) : (r() < 0.5 ? -1 : 1) * between(1.2, 3.35, r), gz = result === "wide" && r() < 0.4 ? between(2.8, 4.2, r) : high ? between(1.5, 2.2, r) : between(0.15, 0.6, r);
  const via: GoalRec["via"] = !helper ? "" : head || (wide && r() < 0.3) ? "cross" : start === "break" || r() < 0.35 ? "through" : "";
  const from: GoalRec["from"] = start === "corner" ? [r() < 0.5 ? -34 : 34, 0] : start === "setpiece" ? [between(-20, 20, r), between(22, 34, r)] : null;
  return { min, side, xg, result, shooter, helper, keeper: opp.xi.find((m) => m.role === "GK")?.name ?? "",
    rec: { id: `${side}-${min}-${i}`, minute: `${min}'`, side: side ? "away" : "home", scorer: shooter.name, assist: helper?.name ?? "", how, start, via, shot: pen ? [0, 11] : [x, far], end: [gx, gz], place: result === "goal" ? `${gx < 0 ? "왼쪽" : "오른쪽"} ${high ? "위" : "아래"}` : "", from, miss: result === "goal" ? undefined : result === "block" ? "save" : result } };
}
/** 전반(1)·후반(2). 씨앗과 지시가 같으면 늘 같은 경기. */
export function playHalf(n: 1 | 2, a: Side, b: Side, seed: number, plan: [Plan, Plan] = ["keep", "keep"]): Half {
  const r = rng(seed + n * 7919), l = lambdas(a, b, plan, n === 2), share = n === 1 ? 0.46 : 0.54, from = n === 1 ? 1 : 46, to = n === 1 ? 45 : 90, chances: Chance[] = [];
  // 킥오프하자마자 나오는 슛은 그림이 따라갈 수 없다 — 셋째 분부터
  ([0, 1] as const).forEach((s) => { const k = poisson((l[s] * share) / PER, r); for (let i = 0; i < k; i++) chances.push(chance(from + 2 + Math.floor(r() * (to - from - 1)), s, s ? b : a, s ? a : b, r, i)); });
  chances.sort((x, y) => x.min - y.min || x.side - y.side);
  chances.forEach((c, i) => { const p = chances[i - 1]; if (p && c.min <= p.min) { c.min = Math.min(to, p.min + 1); c.rec.minute = `${c.min}'`; } });                     // 같은 분에 두 장면이 겹치지 않게
  const x = units(a, n === 2), y = units(b, n === 2), hold = (s: Style) => (s === "possession" ? 7 : s === "counter" ? -6 : 0);
  return { chances, lambda: l, poss: Math.round(Math.max(28, Math.min(72, 50 + (x.mid - y.mid) * 1.3 + hold(a.style) - hold(b.style) + between(-4, 4, r)))) };
}
/** 상대 감독의 하프타임 지시 — 지고 있으면 나오고, 두 골 앞서면 내려선다. */
export const reply = (own: number, opp: number): Plan => (own < opp ? "attack" : own - opp >= 2 ? "defend" : "keep");
export const goals = (cs: Chance[], side: 0 | 1) => cs.filter((c) => c.side === side && c.result === "goal").length;
/** 그림으로 보여 줄 장면 — 골은 전부, 나머지는 기회가 좋았던 순으로 반마다 max 개까지. */
export function scenes(h: Half, max = 2): Chance[] {
  const near = h.chances.filter((c) => c.result !== "goal" && c.result !== "block").sort((a, b) => b.xg - a.xg).filter((c) => c.xg >= 0.2 || c.result === "post").slice(0, max);
  return h.chances.filter((c) => c.result === "goal" || near.includes(c));
}
export type Rated = Man & { side: 0 | 1; rating: number; goals: number; assists: number };
export function ratings(a: Side, b: Side, chances: Chance[], seed: number): Rated[] {
  const r = rng(seed + 31), gs = [goals(chances, 0), goals(chances, 1)];
  return ([a, b] as const).flatMap((s, k) => s.xi.map((m): Rated => {
    const side = k as 0 | 1, mine = chances.filter((c) => c.side === side), g = mine.filter((c) => c.result === "goal" && c.shooter.name === m.name).length, as = mine.filter((c) => c.result === "goal" && c.helper?.name === m.name).length;
    const miss = mine.filter((c) => c.result !== "goal" && c.xg > 0.3 && c.shooter.name === m.name).length, keep = m.role === "GK" ? chances.filter((c) => c.side !== side && c.result === "save").length * 0.22 : 0, let_ = gs[1 - side], back = m.role === "GK" || LINE[m.role] === "DEF";
    const v = 6.55 + (m.ovr - 80) * 0.02 + (gs[side] - let_) * 0.14 + g * 1.05 + as * 0.7 - miss * 0.2 + keep + (back ? (let_ === 0 ? 0.55 : -0.12 * let_) : 0) + between(-0.4, 0.4, r);
    return { ...m, side, goals: g, assists: as, rating: Math.round(Math.max(4.5, Math.min(10, v)) * 10) / 10 };
  }));
}
