import { LINE } from "../xi";
import { AIR, BITE, BOX, CLAIM, CROSS, FEET, HIGH, KEY, KLONG, LONG, PRESS, RANGE, RUN, SHOOT, SWEEP, TAKE, TOUCH, WIDE } from "./dna";
import { RETHINK, type Plan, type Side } from "./engine";
import { FIT } from "./fit";
import { hash, rng } from "./rng";
import { seatsOf, TUNE, type Team } from "./sim";
import { DIALS, manage as scan, ROUTES, tacOf, type Point, type Read, type Route, type Tac } from "./tactics";

// 경기 전 예상 — 새 엔진(sim.ts)을 미리 수만 경기 돌려 맞춘 식. 화면마다 수백 경기를 돌리지 않고도 같은 답을 바로 낸다(폰에서 버벅이지 않게).
//   log(기대 득점) = 두 팀의 줄별 전력 · 능력 · 대형 · 벤치 + 다이얼 여덟 개와 그 맞물림. 숫자(fit.ts)는 전부 scripts/arena-fit.cjs 가 만든다 — 손으로 고치지 않는다.
//   엔진의 상수(TUNE)를 바꾸면 다시 맞춰야 한다. scripts/arena-check.cjs 가 어긋남을 잡는다.
const mean = (xs: number[], none = 0) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : none), AXES = [0, 1, 2, 3] as const;
/** 성향 가운데 경기 결과를 조금이라도 바꾸는 것 — [줄, dna 차례] */
const HABIT: [string, number][] = [["ATT", RUN], ["ATT", SHOOT], ["ATT", RANGE], ["ATT", TAKE], ["ATT", BOX], ["ATT", TOUCH], ["ATT", PRESS], ["ATT", AIR], ["WING", CROSS], ["WING", WIDE], ["MID", SHOOT], ["MID", RANGE], ["MID", KEY], ["MID", BOX], ["MID", HIGH], ["MID", PRESS], ["MID", BITE], ["MID", LONG], ["FULL", CROSS], ["DEF", LONG], ["FULL", HIGH], ["DEF", TOUCH], ["DEF", BITE], ["CB", AIR], ["GK", CLAIM], ["GK", SWEEP], ["GK", KLONG], ["GK", FEET]];
/** 줄보다 좁은 자리 — 윙 · 풀백 · 센터백. 둘을 기준으로 센다(윙이 없는 대형이면 0) */
const ZONE: Record<string, readonly string[]> = { WING: ["LW", "RW"], FULL: ["LB", "RB"], CB: ["CB"] };
/** 성향이 어떤 전술에서 살고 죽나 — [줄, dna 차례, 자기 다이얼(압박 0 · 라인 1 · 템포 2 · 방향 3), 상대 다이얼]. 엔진에서 잰 것 가운데 뚜렷한 짝만 */
const SUITS: [string, number, number[], number[]][] = [["ATT", RUN, [0, 1, 2, 3], [1, 2, 3]], ["ATT", TAKE, [3], [0]], ["ATT", PRESS, [0], [2]], ["ATT", AIR, [0, 3], [0]], ["WING", CROSS, [3], [1, 3]], ["ATT", BOX, [2, 3], [1]], ["MID", KEY, [1, 2, 3], [1, 2, 3]], ["MID", PRESS, [0, 2], [2]], ["MID", BITE, [0], [2]], ["MID", LONG, [2], [1]],
  ["DEF", LONG, [2], [1, 3]], ["FULL", CROSS, [3], [1]], ["CB", AIR, [0], [2]], ["FULL", HIGH, [3], [1]], ["GK", SWEEP, [0, 1], [1, 2, 3]], ["GK", CLAIM, [], [2, 3]], ["GK", KLONG, [2], [1]], ["GK", FEET, [2], []]];
const AT = SUITS.map(([l, k]) => HABIT.findIndex((h) => h[0] === l && h[1] === k));
/** 한 팀의 재료 — L = 두 팀 평균 OVR. 순서는 맞춤 식과 짝이라 바꾸면 다시 맞춘다. */
function team(s: Team, L: number): number[] {
  const of = (l: string) => s.xi.filter((m) => LINE[m.role] === l), ov = (ms: Side["xi"]) => mean(ms.map((m) => (m.ovr + s.bonus - L) / 10)), ab = (ms: Side["xi"], k: number) => mean(ms.map((m) => (m.ab?.[k] ?? 0) / 10));
  const D = of("DEF"), M = of("MID"), A = of("ATT"), G = of("GK"), all = ov(s.xi), xy = seatsOf(s).filter((_, i) => s.xi[i].role !== "GK"), bench = (s.bench ?? []).map((b) => (b.m.ovr + s.bonus - L) / 10).sort((p, q) => q - p).slice(0, 5);
  return [ov(G), D.length ? ov(D) : all, M.length ? ov(M) : all, A.length ? ov(A) : all, ab(D, 0), ab(D, 3), ab(D, 4), ab(M, 0), ab(M, 1), ab(M, 2), ab(M, 3), ab(A, 1), ab(A, 2), ab(A, 4), ab(A, 5), ab(G, 0),
    (D.length - 4) / 2, (A.length - 3) / 2, mean(xy.map((p) => (50 - p[1]) / 30)), mean(xy.map((p) => Math.abs(p[0] - 50) / 25)) - 1, mean(s.xi.map((m) => ((m.st ?? 50) - 50) / 50)), ...HABIT.map(([l, k]) => { const ms = ZONE[l] ? s.xi.filter((m) => ZONE[l].includes(m.role)) : of(l), n = ms.reduce((t, m) => t + (m.dna?.[k] ?? 0) / 10, 0); return n / (ZONE[l] ? 2 : ms.length || 1); }), A.filter((m) => m.role === "ST").length - 1, M.filter((m) => m.role === "DM").length - 1, M.filter((m) => m.role === "AM").length - 0.5, bench.length ? mean(bench) - all : -0.6];
}
/** 성향이 시작하는 칸 — team() 의 줄 전력 4 · 능력 12 · 대형 4 · 체력 1 다음 */
const H0 = 21;
/** 맞출 때의 엔진 상수 표식 — 상수가 바뀌면 값이 달라진다. */
export const keyOf = () => hash(JSON.stringify(TUNE)).toString(36);
const hot = (v: number) => [v === 0 ? 1 : 0, v === 2 ? 1 : 0], cross = (p: number[], q: number[]) => p.flatMap((x) => q.map((y) => x * y));
/** 공격하는 a, 막는 b — 맞춤 식의 재료 한 줄. */
export function row(a: Team, b: Team): number[] {
  const avg = (s: Side) => mean(s.xi.map((m) => m.ovr)) + s.bonus, L = (avg(a) + avg(b)) / 2, x = team(a, L), y = team(b, L), t = tacOf(a), u = tacOf(b), p = AXES.map((i) => hot(t[i])), q = AXES.map((i) => hot(u[i])), out = [1, ...x, ...y, ...p.flat(), ...q.flat()];
  for (const i of AXES) for (const j of AXES) { if (j > i) out.push(...cross(p[i], p[j]), ...cross(q[i], q[j])); out.push(...cross(p[i], q[j])); }
  // 세 겹 — 내려서거나 압박을 풀고 빠르게 치는 역습은 상대가 올라와 있을 때만 산다. 둘씩만 보면 역습 쪽 승률을 실제보다 5~8%p 낮게 본다(12/31 실제 구단 대진으로 확인)
  for (const [own, foe] of [[p, q], [q, p]]) for (const i of [0, 1]) for (const j of [0, 1]) out.push(...cross(cross(own[i], own[2]), foe[j]));
  // 다이얼과 선수의 맞물림 — 빠른 앞줄, 배급 좋은 뒷줄, 막는 쪽 뒷줄의 수비
  const suit = (z: number[], own: number[][], foe: number[][]) => SUITS.forEach(([, , a, b], n) => { const v = z[H0 + AT[n]]; for (const i of a) out.push(v * own[i][0], v * own[i][1]); for (const i of b) out.push(v * foe[i][0], v * foe[i][1]); });
  suit(x, p, q); suit(y, q, p);
  const mix = [x[3] - x[1], x[4], x[12], y[1] - y[3], y[5], y[4]]; for (const i of AXES) for (const v of [t[i] - 1, u[i] - 1]) for (const m of mix) out.push(v * m);
  // 전력 차 · 대형과 다이얼의 맞물림 — 같은 전술도 강한 팀이 쓸 때와 약한 팀이 쓸 때, 백3이 쓸 때와 백5가 쓸 때 값이 다르다(빠뜨리면 전력이 벌어진 경기의 예상이 어긋난다)
  const gap = (x[1] + x[2] + x[3] - y[1] - y[2] - y[3]) / 6, P = p.flat(); out.push(gap * gap, ...P.map((v) => v * gap), ...q.flat().map((v) => v * gap)); for (const s of [x[16], x[17], x[18], y[16]]) out.push(...P.map((v) => v * s)); return out;
}
/** 재료의 갈래와 칸 수 — row() 의 순서 그대로. 맞출 때 갈래마다 얼마나 줄여 믿을지를 따로 정한다(arena-fit.cjs). */
export const PARTS: [string, number][] = (() => { const n = 2 * SUITS.reduce((t, [, , a, b]) => t + a.length + b.length, 0), h = HABIT.length + 4; return [["", 1], ["힘", H0], ["성향", h], ["힘", H0], ["성향", h], ["다이얼", 16], ["두 겹", 112], ["세 겹", 64], ["성향×다이얼", 2 * n], ["선수×다이얼", 48], ["전력 차", 17], ["대형", 32]]; })();
const dot = (w: readonly number[], x: number[]) => { let n = 0; for (let i = 0; i < x.length; i++) n += w[i] * x[i]; return n; };
/** 예상 — goals = 90분 기대 득점, ways = 공격 길마다의 기대 득점(중앙 · 측면 · 전환 · 세트피스). */
export type Cast = { goals: [number, number]; ways: [Record<Route, number>, Record<Route, number>] };
export function forecast(a: Team, b: Team): Cast {
  const xs = [row(a, b), row(b, a)], g = xs.map((x) => Math.exp(dot(FIT.goals, x))), w = xs.map((x) => Object.fromEntries(ROUTES.map((r) => [r.k, Math.exp(dot(FIT.ways[r.k], x))])) as Record<Route, number>);
  return { goals: g as [number, number], ways: w as [Record<Route, number>, Record<Route, number>] };
}
/** 기대 득점 둘 → 승 · 무 · 패(0~1). */
export function wdl([p, q]: readonly [number, number]): [number, number, number] {
  const line = (l: number) => { const o = [Math.exp(-l)]; for (let i = 1; i < 13; i++) o.push((o[i - 1] * l) / i); return o; }, x = line(p), y = line(q); let w = 0, d = 0, l = 0; x.forEach((u, i) => y.forEach((v, j) => { if (i > j) w += u * v; else if (i === j) d += u * v; else l += u * v; })); const n = w + d + l; return [w / n, d / n, l / n];
}
/** 공격 길 하나의 비중과 우위 — diff = 전력과 전술이 같은 두 팀일 때와 견준 차(OVR 점수로). */
export type Lane = { share: Record<Route, number>; diff: Record<Route, number> };
export function lanes(c: Cast, i: 0 | 1): Lane { const w = c.ways[i], n = ROUTES.reduce((s, r) => s + w[r.k], 0); return { share: Object.fromEntries(ROUTES.map((r) => [r.k, w[r.k] / n])) as Record<Route, number>, diff: Object.fromEntries(ROUTES.map((r) => [r.k, Math.log(w[r.k] / FIT.even[r.k]) / FIT.slope])) as Record<Route, number> }; }

/** 하프타임 지시의 크기 [이쪽 득점, 상대 득점] — 후반만 지시를 바꿔 돌린 새 엔진의 값. */
export const planOf = (p: Plan): readonly [number, number] => FIT.plan[p];
/** 후반 기대 득점 [나, 상대] — 지금 선수와 전술, 두 벤치의 지시로. */
export function second(a: Team, b: Team, plan: [Plan, Plan]): [number, number] { const g = forecast(a, b).goals, p = planOf(plan[0]), q = planOf(plan[1]); return [g[0] * FIT.late * p[0] * q[1], g[1] * FIT.late * q[0] * p[1]]; }

const gain = (me: Team, foe: Team) => { const g = forecast(me, foe).goals; return g[0] - g[1]; }, turned = (t: Tac, i: number, v: number) => t.map((x, j) => (j === i ? v : x)) as Tac;
/** 경기 전 상대 감독 — 읽는 법(tactics.manage)은 그대로 두고, 새 엔진에서 실제로 이득인 수만 둔다. 내 다이얼은 모르므로 '보통' 으로 놓고 잰다. */
export function manage(foe: Team, me: Team, level: number, seed: number): { side: Team; reads: Read[] } { const blind = { ...me, tac: [1, 1, 1, 1] as Tac }; return scan(foe, me, level, seed, (t) => gain({ ...foe, tac: t }, blind)) as { side: Team; reads: Read[] }; }
/** 내 다이얼을 본 상대가 다이얼 하나를 한 칸 옮긴다면 — 가장 이득인 수(없으면 그대로). */
function counter(opp: Team, me: Team): Tac {
  const t0 = tacOf(opp); let best = t0, top = gain(opp, me) + 0.05;
  for (const i of AXES) for (const k of [-1, 1]) { const v = t0[i] + k; if (v < 0 || v > 2) continue; const t = turned(t0, i, v), g = gain({ ...opp, tac: t }, me); if (g > top) { top = g; best = t; } } return best;
}
/** 상대 감독의 하프타임 대응 — 난이도만큼만(EASY 는 그대로). */
export const rethink = (opp: Team, me: Team, level: number, seed: number): Tac => { const p = RETHINK[level] ?? 0; return !p || rng(seed ^ 0x4a1f)() >= p ? tacOf(opp) : counter(opp, me); };
/** 경기 전 예상 득점 [나, 상대] — 상대가 하프타임에 난이도만큼 대응하는 것까지. */
export function outlook(me: Team, opp: Team, level: number): [number, number] { const g = forecast(me, opp).goals, p = RETHINK[level] ?? 0, t = p ? counter(opp, me) : tacOf(opp); if (t === tacOf(opp) || !p) return g; const h = forecast(me, { ...opp, tac: t }).goals, k = FIT.late * p; return [g[0] * (1 - k) + h[0] * k, g[1] * (1 - k) + h[1] * k]; }

// 다이얼 하나가 한 일 — [보통보다 득점이 늘 때, 줄 때]. own = 공격하는 쪽의 다이얼, foe = 막는 쪽의 다이얼
type Say = readonly [string, string]; const OWN: Say[][] = [
  [["살아 있는 역습 출구", "늦어진 볼 회수"], ["전방 탈취 뒤 짧은 역습", "강한 압박의 체력 부담"]], [["넓어진 역습 공간", "골문까지 먼 공격"], ["골문과 가까운 공격", "좁아진 전진 공간"]],
  [["짧은 전개로 지키는 공", "느린 전진"], ["빠른 전진", "잦은 공 손실"]], [["문전에 모인 공격", "중앙에 몰린 공격"], ["벌어진 수비 사이 공간", "문전에 부족한 숫자"]]];
const FOE: Say[][] = [[["여유 있는 빌드업", "좁아진 공격 공간"], ["압박 뒤 공간 공략", "압박에 끊기는 빌드업"]], [["박스 앞 여유", "사라진 뒷공간"], ["높은 라인 뒤 공간", "막힌 중원 전개"]],
  [["높은 위치의 볼 회수", "줄어든 공격 시간"], ["늘어난 볼 회수", "짧아진 공격 준비"]], [["비어 있는 측면", "막힌 중앙"], ["비어 있는 중앙", "막힌 측면"]]];
const WAY: Record<Route, string> = { central: "중앙 전개", wide: "측면 공격", break: "전환·뒷공간", set: "세트피스" };
/** 이 경기에서 통하는 점 · 위험한 점 — 다이얼은 '보통'으로 돌렸을 때와, 선수는 전력이 고른 팀일 때와 견준 기대 득점의 차. 큰 순서로. */
export function explain(me: Team, opp: Team, top = 3): { works: Point[]; risks: Point[] } {
  const now = forecast(me, opp), T = [me, opp], pts: Point[] = [], pct = (a: number, b: number) => Math.round((a / b - 1) * 100), who = (i: number) => (i ? "상대" : "이쪽"), put = (p: Point) => { if (Math.abs(p.pct) >= 3) pts.push(p); };
  for (const side of [0, 1] as const) for (const i of AXES) { const v = tacOf(T[side])[i]; if (v === 1) continue; const was = T.map((s, k) => (k === side ? { ...s, tac: turned(tacOf(s), i, 1) } : s)), g = forecast(was[0], was[1]).goals;
    for (const k of [0, 1] as const) { const p = pct(now.goals[k], g[k]); put({ key: `${side}${i}${k}`, mine: !k, pct: p, title: `${who(k)} ${(k === side ? OWN : FOE)[i][v ? 1 : 0][p > 0 ? 0 : 1]}`, note: `${who(side)} ${DIALS[i].ko} ${DIALS[i].steps[v]}`, src: "rule" }); } }
  // 능력 — 같은 전력 차인데 선수 구성이 고른 두 팀과 견줘
  const flat = T.map((s): Team => { const o = mean(s.xi.map((m) => m.ovr)); return { ...s, xi: s.xi.map((m) => ({ ...m, ovr: o, ab: undefined })) }; }), base = forecast(flat[0], flat[1]);
  for (const k of [0, 1] as const) { const n = ROUTES.reduce((s, r) => s + now.ways[k][r.k], 0); for (const r of ROUTES) { const p = Math.round((100 * (now.ways[k][r.k] - base.ways[k][r.k])) / n); put({ key: `w${k}${r.k}`, mine: !k, pct: p, title: `${who(k)} ${WAY[r.k]} ${p > 0 ? "우위" : "열세"}`, note: `${who(k)} 공격진과 ${who(1 - k)} 수비진의 능력 차`, src: "data" }); } }
  const by = (good: boolean) => { const used = new Set<string>(); return pts.filter((p) => p.mine === p.pct > 0 === good).sort((p, q) => Math.abs(q.pct) - Math.abs(p.pct)).filter((p) => { const k = p.src === "data" ? p.key : p.key.slice(0, 2); if (used.has(k)) return false; used.add(k); return true; }).slice(0, top); }; return { works: by(true), risks: by(false) };
}
