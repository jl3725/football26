import { LINE, type Role } from "../xi";
import { AIR, BASE, BITE, BOX, CLAIM, CROSS, FEET, HIGH, KEY, KLONG, LONG, PRESS, RANGE, RUN, SHOOT, SWEEP, TAKE, TOUCH, WIDE } from "./dna";
import { into, type Sub } from "./bench";
import { SUBS, type Man, type Plan, type Side } from "./engine";
import { tacOf, type Route, type Tac } from "./tactics";
import { pidOf } from "./types";

// ARENA 경기 엔진 v3 — 공 하나하나가 사건이다. 골 수를 먼저 정하지 않는다.
//   한 바퀴: 공 가진 선수가 고른다(패스 · 침투 패스 · 크로스 · 1대1 · 몰고 가기 · 슛 · 걷어내기) → 성공을 가린다 → 그 시간만큼 22명이 움직인다 → 기록한다.
//   위치가 원인이다: 패스 길에 상대가 있나, 받는 선수가 비었나, 공 가진 선수를 누가 누르나, 수비 줄 뒤에 공간이 얼마나 있나 — 전부 그 순간 22명의 실제 좌표에서 잰다.
//     공을 뺏기면 올라가 있던 선수는 아직 그 자리에 있다. 역습·빈 측면·끌려 나온 센터백은 규칙으로 더한 것이 아니라 여기서 나온다.
//   전술 다이얼은 확률에 점수를 더하지 않는다. 어디 서고(라인·폭) 언제 누르고(압박) 얼마나 빨리 앞으로 보내는지(템포)만 바꾼다. '두 다이얼이 맞으면 +몇 점' 같은 규칙은 없고, 물고 물리는 관계는 전부 위치와 선택에서 나온다:
//     압박 ↔ 템포 — 강한 압박은 자기 진영에서 풀어 나올 여유를 없애 짧게 푸는 팀을 무너뜨린다. 멀리 보내는 팀에게는 올라간 만큼 뒤를 내준다. 낮은 압박은 그 반대.
//     라인 ↔ 템포 — 높은 라인은 공 둘레를 좁혀 짧은 패스를 막지만 뒤가 넓어 침투 패스에 뚫린다. 내려선 라인은 뒤가 없는 대신 상대가 편하게 돌린다.
//     라인 ↔ 방향 — 내려선 라인은 가운데로 좁게 서서 중앙 공격을 막고 측면(크로스)을 내준다. 높은 라인은 좌우로 벌어져 측면은 막고 센터백 사이를 내준다.
//     방향 ↔ 템포 — 측면을 파는 팀은 풀백이 올라가고 수비 때도 넓게 서서, 뺏긴 뒤 가운데로 곧장 오는 공에 약하다. 중앙을 파는 팀은 좁게 서서 역습에 강하고, 공을 돌려 벌리는 팀에 약하다.
//     같은 침투 패스를 자주 넣으면 수비가 읽는다(read) — 한 길만 파는 팀이 끝없이 이득을 보지 않는다.
//     네 기본 전술은 돌고 돈다: 전방 압박 > 점유 > 역습 > 전방 압박, 균형은 크게 이기지도 지지도 않는다. scripts/arena-check.cjs 가 지킨다.
//   OVR·능력은 겨루는 두 사람 사이에서 한 번만 쓴다: 패스 = 배급 ↔ 끊는 선수의 수비, 1대1 = 운반 ↔ 수비, 공중 = 경합 ↔ 경합, 슛 = 결정력 ↔ 골키퍼.
//   성향(dna)은 무엇을 고르고 어디 서는지를 바꾸고, 그 일이 통하는 상황에서는 이득 · 안 통하는 상황에서는 손해가 된다(d… · n… 상수). 모든 전술을 통틀면 거의 비긴다 — 기본 실력은 OVR 과 능력이다.
//   체력: 뛴 거리만큼 지치고(누르러 달리면 더), 지친 만큼 능력과 속도가 떨어진다. 체력값(st)은 지치는 빠르기만 바꾼다(50 = 같은 자리 평균).
//     한 시간쯤부터는 '그 시각의 보통 선수보다 얼마나 더 지쳤나'가 크게 갈린다(heavy) — 견준 값이라 두 팀이 똑같이 지치면 경기는 그대로고, 새로 들어온 다리와 지친 다리가 만날 때만 차이가 난다.
//   교체: 다음에 공이 멈출 때. 한 팀 다섯 명까지, 나간 선수는 못 돌아온다. 새로 들어온 선수는 지치지 않은 몸.
// 같은 두 팀·같은 씨앗·같은 지시면 늘 같은 경기. 화면은 이 기록(log)과 좌표(snap)를 그대로 그린다.
// 상수는 실제 경기 통계(8개 리그 2,384팀 경기)와 맞춘 값이다 — scripts/arena-sim.cjs 가 견준다.

export const LX = 105, HY = 34;
export const KIND = { kick: 0, pass: 1, carry: 2, take: 3, through: 4, cross: 5, shot: 6, tackle: 7, cut: 8, clear: 9, foul: 10, offside: 11, corner: 12, free: 13, throw: 14, goalkick: 15, pen: 16, loose: 17, claim: 18, sub: 19 } as const;
export type Kind = (typeof KIND)[keyof typeof KIND];
/** 사건 하나 — 좌표는 경기장(X 0 = side 0 의 골문, 105 = side 1 의 골문 · Y 는 side 0 이 볼 때 오른쪽이 +). who·to 는 그 팀 11명의 차례(없으면 −1). */
export type Play = { t: number; dt: number; k: Kind; side: 0 | 1; who: number; to: number; x: number; y: number; x2: number; y2: number; ok: boolean; /** 슛의 기대 득점 · 패스의 성공 확률 */ p: number };
export type Shot = { t: number; side: 0 | 1; who: number; help: number; xg: number; /** 슈터와 골키퍼를 넣은 실제 확률 */ p: number; result: "goal" | "save" | "post" | "wide" | "block"; head: boolean; from: "open" | "break" | "corner" | "setpiece" | "freekick" | "pen"; via: "" | "cross" | "through"; route: Route; x: number; y: number; ex: number; ez: number; ev: number };
const STATS = ["pass", "passOk", "f3", "long", "longOk", "cross", "crossOk", "take", "takeOk", "through", "throughOk", "shots", "sot", "goals", "blocked", "saves", "tackle", "cut", "foul", "offside", "corner", "clear", "air", "airWon", "high", "press", "pressWon", "yellow", "carry", "lost"] as const;
export type Stat = Record<(typeof STATS)[number], number> & { xg: number; ball: number; line: number; lineN: number; gap: number; route: Record<Route, number>; rGoals: Record<Route, number>; dist: number };
/** 선수 한 명의 기록 — 평점과 리포트의 재료. */
export type Line = { pass: number; passOk: number; key: number; take: number; takeOk: number; shots: number; goals: number; assists: number; xg: number; win: number; lost: number; air: number; airWon: number; saves: number; dist: number; touch: number };
export type Order = { /** 초 — 이때부터(교체는 그 뒤 처음 공이 멈출 때) */ t: number; side: 0 | 1; tac?: Tac; plan?: Plan; sub?: [number, Man] };
export type Team = Side & { xy?: [number, number][]; bench?: Sub[] };
/** 한 번의 교체 — line = 나간 선수의 그때까지 기록. */
export type Swap = { t: number; side: 0 | 1; slot: number; out: Man; in: Man; line: Line };
/** 벤치를 맡은 쪽(coach)이 교체를 보는 때 — 하프타임, 58분, 68분, 78분. 한 번에 두 명까지. */
export const WINDOWS = [2700, 3480, 4080, 4680] as const;

const cl = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v), sg = (z: number) => 1 / (1 + Math.exp(-z)), LP = Float64Array.from({ length: 1601 }, (_, i) => -Math.log(1 + Math.exp(8 - i / 100))), lp = (z: number) => LP[z < -8 ? 0 : z > 8 ? 1600 : ((z + 8) * 100) | 0];
/** 포메이션 자리를 모르면 역할로 — x 왼→오 0~100, y 92 골키퍼 → 16 최전방(xi.FORMATIONS 와 같은 눈금). */
const SEAT: Record<Role, [number, number]> = { GK: [50, 92], LB: [14, 72], CB: [50, 77], RB: [86, 72], DM: [50, 57], CM: [50, 50], AM: [50, 34], LW: [18, 26], RW: [82, 26], ST: [50, 16] };
export function seatsOf(t: Team): [number, number][] {
  if (t.xy && t.xy.length === t.xi.length) return t.xy; const n: Partial<Record<Role, number>> = {}, k: Partial<Record<Role, number>> = {}; for (const m of t.xi) n[m.role] = (n[m.role] ?? 0) + 1;
  return t.xi.map((m) => { const [x, y] = SEAT[m.role], c = n[m.role]!, i = (k[m.role] = (k[m.role] ?? 0) + 1) - 1; return [c > 1 && x === 50 ? 50 + (i - (c - 1) / 2) * (m.role === "CB" ? 24 : 30) : x, y]; });
}

/** 공이 그 자리에 있을 때의 값(로그) — 거기서 이어진 공격이 골이 될 만한 정도. 2m 격자. */
const VW = 54, VH = 36, LV = (() => { const a = new Float64Array(VW * VH); for (let i = 0; i < VW; i++) for (let j = 0; j < VH; j++) { const x = i * 2, y = j * 2 - 35, q = x / LX, d = Math.sqrt((LX - x) ** 2 + (y * 0.92) ** 2); a[i * VH + j] = Math.log(0.0055 + 0.011 * q + 0.021 * q ** 4 + 0.3 * Math.exp(-d / 8.2)); } return a; })();
const lv = (x: number, y: number) => LV[(cl(x, 0, 106) >> 1) * VH + (cl(y + 35, 0, 70) >> 1)];
/** 조정한 값 — 전부 여기. scripts/arena-sim.cjs 가 실제 통계와 견주고, 시험할 때는 이 표만 바꿔 넣는다. */
export const TUNE = {
  skill: 0.7,                                                    // 두 선수의 OVR 차 10 이 승산(로그)에 주는 크기
  fin: 0.2, gk: 0.3,                                              // 슛: 결정력 10 · 골키퍼 10 의 크기
  pass0: 2.39, passD: 0.0664, passP: 0.661, lane: 1.96, tight: 0.66, // 패스 성공: 바탕 · 거리(m) · 눌림 · 길목 · 받는 선수의 마크
  safe: 1.53, gain: 4.23,                                          // 고르기: 안전을 따지는 정도 · 앞으로 가려는 정도
  take: 0.0161, carry: 0.345, shot: 0.135, shotG: 1.51, cross: 8.59, through: 0.00352, clear: 0.577, long: 3.63,   // 고르기의 바탕 무게
  hold: 4.18,                                                      // 받아서 다음 동작까지(초)
  mark: 0.727, room0: -0.199, room: 0.181, roomW: 0.214, duel: 0.0642, foul: 0.5, play: 0.68,
  lineK: 0.501, line0: 4.55, len: 46.4, reach: 59.6,                    // 수비 줄(공까지 거리의 몫) · 첫 줄까지 길이 · 누르기 시작하는 곳(m)
  out: 2.11, brk: 0.0397, brkRun: 5.5, own: 1.77, third: 0.00993, xg0: -0.307, xgD: 0.142, airL: 0.29, sprint: 5.29, tire: 0.0228, lazy: 5.33, outlet: 37.6, race: 35.5, crs: 0.0496, sot: 0.553, beat: 5, airC: 0.588, airH: 0.0963, back: 1.61, fwd: -0.586, front: 0.396, loft: 3.91, late: 0.712, midbox: 0.363, stq: 0.565, pen: 0.075, reb: 0.358, home: 1.13, calm: 1.62, rear: 14.9,
  nTake: 0.5, nCross: 0.1, nLong: 0.6, nBox: 0.04,                // 성향의 득실 맞추기: 자주 하는 일은 상대도 알아차린다 — 성향은 길을 바꿀 뿐 그 자체로 이득이 되지 않게
  // 자리마다 다른 기본 습관(로그) — 공을 받는 빈도 · 슛 · 1대1. 8개 리그 포지션별 90분 기록에 맞췄고, 선수의 성향(dna)은 여기서 벗어난 정도다
  touch: { GK: 2.8, LB: 0.95, CB: 1.44, RB: 1.01, DM: 0.34, CM: -0.1, AM: -1.06, LW: -1.13, RW: -1.18, ST: -3.08 } as Record<Role, number>, shoot: { GK: 0, LB: 3, CB: 3, RB: 3, DM: 3, CM: 1.84, AM: 0.93, LW: 0.39, RW: 0.96, ST: -1.58 } as Record<Role, number>, dare: { GK: 0, LB: 2.49, CB: 2.05, RB: 2.15, DM: 1.55, CM: 0.77, AM: 0.46, LW: 1.15, RW: 1.17, ST: -1.46 } as Record<Role, number>,
  // 벤치 지시 — 공격적으로(a): 빨리 풀고 뒷줄까지 올라가고 늦게 돌아온다 · 지키기(d): 공을 오래 돌리고 촘촘히 서고 서둘러 돌아온다. 얻는 만큼 내주게 맞춘 값(scripts/arena-fit.cjs 가 잰다)
  aBack: 9, aWing: 0.35, aUp: 0, aLine: -1, aLen: 9.6, aSlow: 0.8, aRisk: -0.011, aHold: 0.832, dBack: 2, dWing: 0.1, dUp: 0.1, dLine: 0, dLen: 16.4, dFast: 1.4, dRisk: 0, dHold: 1.24, dBox: 44,
  // 전술 다이얼 — 배열은 [0단계, 1단계, 2단계]. 단계마다 얻는 것과 잃는 것이 비기게 맞췄다 — 실제 구단과 카드로 꾸린 팀, 여섯 포메이션, 벤치 교체까지 넣고 전술 81 × 81(똑같은 4-3-3 두 팀으로만 맞추면 실제 선수로는 한 전술이 늘 이긴다)
  // 압박: 누르기 시작하는 곳이 낮게 −reachL · 강하게 +reachU(m). 공보다 앞에 남은 선수는 한 칸마다 pLazy 만큼 늦게 돌아오고, 누르는 달리기는 pRun 만큼 더 지친다. pLen = 앞뒤 길이(강한 압박은 다 함께 올라가 짧다)
  reachL: 14.2, reachU: 15.6, pLazy: 1.04, pRun: 1.13, pLen: -3.4, pTop: -6, pOwn: 0.892,      // pOwn = 눌리면 사라지는 '자기 진영의 여유'(own·home)의 몫
  // 라인: 올리면 +lineU · 내려서면 −lineL(m), lineF = 자기 박스 앞에서 버티는 선. 내려서면 좁게 · 올리면 넓게 선다(lDef). stand = 측면의 공에서 떨어져 서는 거리(내려선 팀은 박스를 비우지 않는다)
  lineU: 3.26, lineL: 2.91, lineF: 5.38, lLen: -4.84, lDef: 0.215, stand: [3.12, 0, 0],
  // 템포: 안전과 전진 가운데 무엇을 보나(tSafe·tGain), 긴 패스 · 침투 패스를 고르는 무게, 눌렸을 때 뺏길 위험(짧게 = 쥐고 있다 걸린다 · 보통 = 길고 짧은 길이 다 있어 가장 덜 걸린다)
  tSafe: 0.124, tGain: 0.07, tLong: [0.199, 1, 2.01], tThru: [0.323, 1, 1.54], tDuel: [1.43, 0.608, 0.773], tClear: [0.6, 1, 1.4],
  // 공격 방향: 측면 · 중앙으로 보내는 패스와 크로스 · 침투 패스를 고르는 무게, 풀백이 올라가는 정도(wBack), 공격 때(wOut)와 수비 때(wDef) 좌우로 벌리는 정도
  wWing: [0.854, 1, 2.38], wMid: [1.58, 1, 1.12], wCross: [0.603, 1, 0.984], wThru: [1.07, 1, 0.929], wBack: 0.219, wOut: 0.04, wDef: 0.202,
  gap: 0.286, gap0: 4.8, read: 0.0866, read0: 1.42,                      // 침투 패스: 뛰는 선수와 가장 가까운 수비의 틈(m) · 최근에 자주 넣은 만큼 읽힌다
  // 성향(+10 = 1)의 득과 실 — 알맞은 경기에서는 이득, 안 맞는 경기에서는 손해가 되게 짝지었다. d… = 상황에 따라 갈리는 몫, n… = 늘 치르는 값(평균을 0 쪽으로 맞춘다)
  dRun: 0.46, nRun: 2.5, dKey: 0.5, nKey: 0.47, dTake: 0.35, dCross: 2, dLong: 1.1, dPress: [0, 0, 0.45, 1.3], dSpent: 0.9, dBite: 0.7, dFoul: 0.25, nBite: 0.12, dLunge: [0.15, 1], dAir: 0.58, nAir: 1.9, dTurn: 0.1, dSweep: 0.68, dFar: 1.8, nSweep: 0.5, dFeet: 0.35, dHigh: 0.06, dWide: 0.06, nWide: 0.2, nTouch: 0.06,
  legs: 0.008, heavy: 4, worn: 0.11, usual: 0.239,                 // 체력 1점이 지치는 빠르기에 주는 크기 · 늦은 시간의 차이 · 그 차이가 시작되는 지친 정도 · 보통 선수가 90분에 지치는 정도
  body: 0.469, crowd: 0.212, blk: 0.361, cov: 0.301, cov0: 7.5 };
/** 슛 하나의 기대 득점(보통 슈터 · 보통 골키퍼) — 거리, 각도, 눌린 정도, 머리로 맞혔나, 골문까지 사이에 선 수비수 수. */
export function xgOf(x: number, y: number, press: number, head: boolean, body = 1.6): number { const g = LX - x, d = Math.sqrt(g * g + y * y), a = Math.abs(y) / (g + 1.5); return sg(TUNE.xg0 + 0.55 - TUNE.body * (body - 1.6) - 0.544 - TUNE.xgD * d - 0.62 * Math.max(0, a - 0.45) - 0.95 * press - (head ? 0.75 : 0)); }


/** 경기 하나 — run(초)까지 돌린다. 중간에 order() 로 전술·지시·교체를 넣고 이어서 돌릴 수 있다. trace = 화면용 기록과 좌표까지. coach = 그 팀 벤치를 규칙대로 쓴다(지친 선수와 점수를 보고). */
export function match(a: Team, b: Team, seed: number, trace = false, coach: readonly [boolean, boolean] = [false, false]) {
  const T = { ...TUNE };
  let rs = seed >>> 0;
  const r = () => { rs = (rs + 0x6d2b79f5) >>> 0; let t = rs; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const N = 11, side = [a, b], X = new Float64Array(22), Y = new Float64Array(22), SX = new Float64Array(22), SY = new Float64Array(22), OUT = new Float64Array(22), DIST = new Float64Array(22), F = new Float64Array(22), WEAR = new Float64Array(22), LEG = new Float64Array(22), Q = Array.from({ length: 6 }, () => new Float64Array(22)), D = Array.from({ length: 14 }, () => new Float64Array(22)), G = new Uint8Array(22), TCH = new Float64Array(22), SHT = new Float64Array(22), TKE = new Float64Array(22), men: Man[] = [...a.xi, ...b.xi];
  const TAC: Tac[] = [tacOf(a), tacOf(b)], PLN = [0, 0], mean = (s: Side) => s.xi.reduce((n, m) => n + m.ovr, 0) / Math.max(1, s.xi.length) + s.bonus, L = (mean(a) + mean(b)) / 2;
  const st: [Stat, Stat] = [0, 1].map(() => ({ ...Object.fromEntries(STATS.map((k) => [k, 0])), xg: 0, ball: 0, line: 0, lineN: 0, gap: 0, dist: 0, route: { central: 0, wide: 0, break: 0, set: 0 }, rGoals: { central: 0, wide: 0, break: 0, set: 0 } })) as unknown as [Stat, Stat], blank = (): Line => ({ pass: 0, passOk: 0, key: 0, take: 0, takeOk: 0, shots: 0, goals: 0, assists: 0, xg: 0, win: 0, lost: 0, air: 0, airWon: 0, saves: 0, dist: 0, touch: 0 }), lines: Line[] = men.map(blank);
  const log: Play[] = [], snap: Float32Array[] = [], shots: Shot[] = [], queue: Order[] = [], swaps: Swap[] = [], cond: Float32Array[] = [], pid = (m: Man) => (m.id ? pidOf(m.id) : m.name), been = [new Set(a.xi.map(pid)), new Set(b.xi.map(pid))], made = [0, 0], seenAt = [0, 0]; let dead = false, beat = 0, t = 0;
  // 한 선수를 자리에 앉힌다 — 능력은 두 팀 평균에서 벗어난 정도(÷10)
  const usual = () => Math.max(0, (T.usual * t) / 5400 - T.worn), sit = (i: number, m: Man, bonus: number) => { men[i] = m; const d = BASE[m.role], z = m.dna; for (let k = 0; k < 6; k++) Q[k][i] = (m.ovr + bonus + (m.ab?.[k] ?? 0) + d[k] - L) / 10; G[i] = m.role === "GK" ? 0 : LINE[m.role] === "DEF" ? 1 : LINE[m.role] === "MID" ? 2 : 3; for (let k = 0; k < 14; k++) D[k][i] = (z?.[k] ?? 0) / 10; DIST[i] = 0; WEAR[i] = 0; F[i] = m.role === "GK" ? 0 : -T.heavy * usual(); LEG[i] = Math.max(0.2, 1 - ((m.st ?? 50) - 50) * T.legs); TCH[i] = Math.exp(0.16 * D[TOUCH][i] + T.touch[m.role]); SHT[i] = Math.exp(0.32 * D[SHOOT][i] + T.shoot[m.role]); TKE[i] = Math.exp(0.6 * D[TAKE][i] + T.dare[m.role]); };
  side.forEach((s, k) => { const xy = seatsOf(s); s.xi.forEach((m, j) => { const i = k * N + j; sit(i, m, s.bonus); const [x, y] = xy[j]; SX[i] = m.role === "GK" ? 0 : cl((78 - y) / 62, 0, 1); SY[i] = ((x - 50) / 50) * 30; }); });
  const PAS = Q[0], CRE = Q[1], DRI = Q[2], DEF = Q[3], PHY = Q[4], FIN = Q[5], gkOf = [a.xi.findIndex((m) => m.role === "GK"), b.xi.findIndex((m) => m.role === "GK")].map((i, s) => s * N + Math.max(0, i));

  let end = 0, half = 1, s: 0 | 1 = 0, who = 0, bx = 52.5, by = 0, press = 0, near = -1, ring = 0, won = -99, wonX = 0, route0: "open" | "corner" | "setpiece" | "freekick" = "open", wideAt = -99, last = -1, lastX = 0, via: Shot["via"] = "", boxed = 0;
  const gone = [0, 0], sc: [number, number] = [0, 0], ADV = [0, 0];
  // 자기 쪽 좌표 — 0 자기 골문 → 105 상대 골문, 오른쪽이 +
  const ox = (k: number, v: number) => (k ? LX - v : v), oy = (k: number, v: number) => (k ? -v : v);
  const booked = new Uint8Array(2 * N);
  const put = (k: Kind, w: number, to: number, x: number, y: number, x2: number, y2: number, ok: boolean, p: number, dt: number, sd: 0 | 1 = s) => { if (!trace) return; log.push({ t, dt, k, side: sd, who: w < 0 ? -1 : w % N, to: to < 0 ? -1 : to % N, x, y, x2, y2, ok, p }); const f = new Float32Array(44); for (let i = 0; i < 22; i++) { f[i * 2] = X[i]; f[i * 2 + 1] = Y[i]; } snap.push(f); };

  /** 상대 수비 줄(내 쪽 좌표) — 골키퍼를 뺀 가장 깊은 상대. 이보다 앞서면 오프사이드. */
  const lineOf = (k: number) => { let m = 0; const o = (1 - k) * N; for (let i = o; i < o + N; i++) if (G[i] && OUT[i] <= t) { const v = ox(k, X[i]); if (v > m) m = v; } return Math.max(m, 52.5); };

  /** 읽힘 — 두 팀이 최근 25분에 침투 패스를 얼마나 자주 넣었나. 자주 온 공은 수비가 먼저 움직여 기다린다. */
  const MEM = [0, 0], AT = [0, 0], seen = (k: number) => MEM[k] * Math.max(0, 1 - (t - AT[k]) / 1500), note = (k: number) => { MEM[k] = seen(k) + 1; AT[k] = t; };
  /** dt 초 동안 22명이 움직인다 — 갈 곳은 자리·공의 위치·전술·성향, 갈 수 있는 거리는 다리 속도만큼. */
  const TX = new Float64Array(22), TY = new Float64Array(22), V = new Float64Array(22), E = new Float64Array(22).fill(1);
  function move(dt: number, pin = -1, set = false) {
    for (let k = 0; k < 2; k++) {
      const o = k * N, [p, l, , w] = TAC[k], x = ox(k, bx), y = oy(k, by), pl = PLN[k], has = k === s;
      if (has) {
        // 공을 가졌을 때 — 뒷줄은 공보다 약 30m 뒤, 앞줄은 상대 수비 줄에 걸친다. 상대 진영 깊이 들어가면 박스를 채운다
        ADV[k] = Math.min(ADV[k] + dt * 2.6, 64); const z = Math.max(x, Math.min(ADV[k], x + 26)), back = cl(z - T.rear + 4 * (l - 1) + (pl > 0 ? T.aBack : pl < 0 ? -T.dBack : 0), 11, 57), front = cl(lineOf(k) - 0.8, 34, 101), deep = x > 64, far = Math.abs(y) > 13;
        for (let i = o; i < o + N; i++) {
          if (!G[i]) { TX[i] = cl(x * 0.17, 3, 17); TY[i] = y * 0.1; V[i] = 5; continue; }
          let d = SX[i] + T.dHigh * D[HIGH][i]; const sy = SY[i], wide = Math.abs(sy) > 15; if (G[i] === 1 && wide) d += (x > 45 ? 0.2 : 0.08) + T.wBack * (w - 1) + (sy * y > 0 ? 0.08 : 0) + (pl > 0 ? T.aWing : pl < 0 ? -T.dWing : 0);
          if (G[i] === 3) d = 0.84 + 0.18 * d; else if (G[i] === 2) d = 0.06 + d * 0.98; if (G[i] !== 1) d += pl > 0 ? T.aUp : pl < 0 ? -T.dUp : 0; let tx = back + (front - back) * cl(d, 0, 1.02), ty = sy * (wide ? 1.32 : 1.12) * (1 + T.wOut * (w - 1)) * (1 + T.dWide * D[WIDE][i]) + y * 0.13;
          if (G[i] === 3 && !wide) tx -= Math.max(0, D[TOUCH][i]) * 2.2 * (x < 70 ? 1 : 0.4);                                                 // 관여가 많은 공격수는 내려와 받는다
          if (G[i] === 3 && wide && w === 0) ty *= 0.8;
          if (deep && (G[i] === 3 || i === late[k] || (SX[i] > 0.4 && !wide)) && !(sy * y > 0 && wide && i !== late[k])) { const q = ((i === late[k] ? T.late : G[i] === 3 ? T.stq : SX[i] > 0.6 ? 0.4 : T.midbox) + T.nBox * D[BOX][i]) * cl((x - 58) / 16, 0, 1); tx += (cl(93 + 1.2 * D[BOX][i], 88, 98) - tx) * cl(q, 0, 0.9); ty += ((far ? -Math.sign(y) * 2.5 : 0) + sy * 0.26 - ty) * cl(q, 0, 0.9); }
          TX[i] = Math.min(tx, G[i] === 1 && !wide ? 62 : 101); TY[i] = cl(ty, -32.5, 32.5); V[i] = 5.6; E[i] = 1;
        }
      } else {
        // 공이 없을 때 — 수비 줄은 공과의 거리로 오르내린다(라인 다이얼 한 칸 3~4m). 압박 다이얼은 어디서부터, 몇 명이 누르는지
        const line = cl(x * T.lineK - T.line0 + (l === 2 ? T.lineU : l ? 0 : -T.lineL) + (pl > 0 ? T.aLine : pl < 0 ? -T.dLine : 0), 5.5 + T.lineF * l, 57), len = T.len + T.pLen * (p - 1) + T.lLen * (l - 1) + (pl > 0 ? T.aLen : pl < 0 ? -T.dLen : 0), top = p === 2 ? Math.max(line + len, x - T.pTop) : line + len, spread = (x < 35 ? 0.56 : 0.66) * (1 + T.wDef * (w - 1) + T.lDef * (l - 1));
        for (let i = o; i < o + N; i++) {
          if (!G[i]) { TX[i] = cl(line * 0.24 + 0.5 * D[SWEEP][i], 2, 14); TY[i] = y * 0.13; V[i] = 5.5; continue; }
          const d = SX[i]; TX[i] = line + (top - line) * d; TY[i] = SY[i] * spread + y * 0.4; V[i] = x < 45 ? 6.9 : 5.8; E[i] = 1;
          const past = ox(k, X[i]) - x; if (past > 5) V[i] = G[i] === 3 ? T.lazy - T.pLazy * (p - 1) : G[i] === 2 ? T.lazy + 1 - T.pLazy * 0.85 * (p - 1) : 6.9;                          if (past > 5 && pl) V[i] -= pl > 0 ? T.aSlow : -T.dFast;      // 공보다 앞에 남은 선수 — 압박하러 올라갔을수록 늦게 돌아온다. 공격 지시면 더 늦고, 지키기면 서둘러 내려온다
          if (p < 2 && G[i] === 3 && x < 60 && (p === 0 || Math.abs(SY[i]) < 12)) TX[i] = Math.max(TX[i], T.outlet - 10 * p - (Math.abs(SY[i]) < 12 ? 0 : 8));                       // 역습의 출구 — 낮게 압박하는 팀은 공격수를 앞에 남긴다
        }
        // 마크 — 수비수와 수비형 미드필더는 자기 구역에 들어온 가장 위험한 상대를 골문 쪽에서 잡는다(끌려 나가면 그 자리가 빈다)
        if (!set) for (let i = o; i < o + N; i++) { if (G[i] !== 1 && !(G[i] === 2 && SX[i] < 0.45)) continue; let bj = -1, bd = 105; for (let j = (1 - k) * N; j < (1 - k) * N + N; j++) { if (G[j] < 2) continue; const ex = ox(k, X[j]), ey = oy(k, Y[j]), dx = ex - TX[i], dy = ey - TY[i], q = dx * dx + dy * dy; if (q < bd && ex < 62) { bd = q; bj = j; } } if (bj >= 0) { const ex = ox(k, X[bj]), ey = oy(k, Y[bj]), g = Math.sqrt(ex * ex + ey * ey) + 0.1; const bd2 = Math.sqrt((ex - x) ** 2 + (ey - y) ** 2), f = T.mark * cl(1.25 - bd2 / 34, 0.2, 1) * (Math.abs(ey) > 17 ? 0.72 : 1); TX[i] += (ex - (ex / g) * 1.8 - TX[i]) * f; TY[i] += (ey - (ey / g) * 1.8 - TY[i]) * f; } }
        // 누르기 — 압박을 시작하는 높이까지 온 공에 가장 가까운 선수부터
        const reach = [T.reach - T.reachL, T.reach, T.reach + T.reachU][p], n = x < (pl < 0 ? T.dBox : 30) ? 2 : x < reach ? 1 : 0;
        for (let q = 0, a0 = -1; q < n; q++) { let bi = -1, bd = 1e9; for (let i = o; i < o + N; i++) { if (!G[i] || i === a0 || OUT[i] > t) continue; const dx = X[i] - bx, dy = Y[i] - by, e = (dx * dx + dy * dy) * (1 - 0.12 * D[PRESS][i]) * (G[i] === 1 && SX[i] < 0.12 ? 1.6 : 1); if (e < bd) { bd = e; bi = i; } } if (bi < 0) break; a0 = bi; if (q && bd > 200) break; TX[bi] = x - (q ? 2.5 : 0.8) - (x < 40 && Math.abs(y) > 14 ? T.stand[l] : 0); TY[bi] = y * (q ? 0.9 : 0.98); V[bi] = 6.4; E[bi] = T.sprint * (1 + T.pRun * (p - 1)) * (1 + T.dSpent * D[PRESS][bi]); }
      }
    }
    for (let i = 0; i < 22; i++) {
      if (i === pin) continue; const k = i < N ? 0 : 1, tx = k ? LX - TX[i] : TX[i], ty = k ? -TY[i] : TY[i], dx = tx - X[i], dy = ty - Y[i], d = Math.sqrt(dx * dx + dy * dy), go = Math.max(0, dt - 0.35 - Math.max(0, OUT[i] - t)) * V[i] * (1 - 0.25 * F[i]);
      const m = d < go ? d : go; if (d > 0.01) { X[i] += (dx / d) * m; Y[i] += (dy / d) * m; } DIST[i] += m; WEAR[i] += m * E[i] * LEG[i] * T.tire * 0.001;
    }
    st[s].ball += dt; t += dt; const ref = usual(); for (let i = 0; i < 22; i++) F[i] = G[i] ? WEAR[i] + T.heavy * ((WEAR[i] > T.worn ? WEAR[i] - T.worn : 0) - ref) : WEAR[i];
  }
  /** 공 가진 선수를 가장 가까이서 누르는 상대와 눌린 정도(0~1). */
  function squeeze() { near = -1; let bd = 1e9, n = 0; const o = (1 - s) * N; for (let i = o; i < o + N; i++) { if (OUT[i] > t) continue; const dx = X[i] - bx, dy = Y[i] - by, e = dx * dx + dy * dy; if (e < 49) n++; if (e < bd) { bd = e; near = i; } } const d = Math.sqrt(bd); press = cl((5 - d) / 4, 0, 1) * (n > 1 ? 1 : 0.86); ring = n; return d; }

  const own = (i: number, x: number, y: number) => { who = i; s = i < N ? 0 : 1; bx = cl(x, 0.5, LX - 0.5); by = cl(y, -HY + 0.3, HY - 0.3); X[i] = bx; Y[i] = by; lines[i].touch++; };
  /** 이번 공격에 뒤늦게 박스로 들어갈 한 명 — 미드필더나 반대편 풀백, 박스 안 활동이 많은 선수일수록 자주. */
  const late = [-1, -1], arrive = (k: number) => { let bw = 0; late[k] = -1; for (let i = k * N; i < k * N + N; i++) { const fb = G[i] === 1 && Math.abs(SY[i]) > 15; if (G[i] !== 2 && !fb) continue; const w = (fb ? 0.35 : SX[i] > 0.4 ? 1 : 0.45) * Math.exp(0.5 * D[BOX][i] + 0.3 * D[HIGH][i]); bw += w; if (r() * bw < w) late[k] = i; } };
  /** 공을 뺏었다 — 그 자리에서 곧바로 반대 공격. */
  function turn(i: number, x: number, y: number, kind: Kind, from: number) {
    const k: 0 | 1 = i < N ? 0 : 1; lines[i].win++; if (from >= 0) { lines[from].lost++; st[1 - k].lost++; } if (ox(k, x) > 70) st[k].high++; if (press > 0.35 && near >= 0) st[k].pressWon++;
    s = k; own(i, x, y); arrive(k); ADV[k] = ox(k, x); won = t; wonX = ox(k, x); route0 = "open"; last = -1; via = ""; put(kind, i, from, x, y, x, y, true, 0, 0, k);
  }
  const nearest = (k: number, x: number, y: number, not = -1, gk = false) => { let bi = k * N, bd = 1e9; for (let i = k * N; i < k * N + N; i++) { if (i === not || (!G[i] && !gk)) continue; const dx = X[i] - x, dy = Y[i] - y, e = dx * dx + dy * dy; if (e < bd) { bd = e; bi = i; } } return bi; };
  /** 멈춘 공 — 두 팀이 자리를 다시 잡는다. */
  function rest(k: 0 | 1, i: number, x: number, y: number, kind: Kind, dt: number) { dead = true; s = k; bx = x; by = y; arrive(k); const q = st[k].ball; move(dt); st[k].ball = q; own(i, x, y); won = -99; route0 = "open"; last = -1; via = ""; put(kind, i, -1, x, y, x, y, true, 0, dt); }
  function kickoff(k: 0 | 1) { dead = true; s = k; bx = 52.5; by = 0; for (let i = 0; i < 22; i++) { const q = i < N ? 0 : 1, d = SX[i], v = G[i] ? Math.min(51, 24 + d * 27) : 5; X[i] = q ? LX - v : v; Y[i] = q ? -SY[i] * 0.85 : SY[i] * 0.85; } const f = nearest(k, 52.5, 0); own(f, 52.5, 0); won = -99; route0 = "open"; last = -1; via = ""; put(KIND.kick, f, -1, 52.5, 0, 52.5, 0, true, 0, 0); }

  /** 공과 골문 사이에 선 수비수 — 가까이 선 몸일수록 크게. */
  function bodies(k: number, x: number, y: number) { const o = (1 - k) * N, g = LX - x; let n = 0; for (let j = o; j < o + N; j++) { if (!G[j] || OUT[j] > t) continue; const ax = ox(k, X[j]) - x; if (ax < 0.4 || ax > g) continue; const h = oy(k, Y[j]) - y * (1 - ax / g), w = 1.1 + 2.6 * (ax / g), a = h < 0 ? -h : h; if (a < w) n += (1 - a / w) * (1.35 - 0.7 * (ax / g)); } return n; }
  /** 압박을 벗겨 냈나 — 앞으로 보낸 패스 한 번에 공보다 뒤에 남은 상대가 beat 명 이상이면, 뺏은 것과 같은 속공 상황이다. */
  function broke(k: number, x0: number) { const x = ox(k, bx); if (x0 > 58 || x < x0 + 9 || x > 80) return; let n = 0; for (let j = (1 - k) * N; j < (1 - k) * N + N; j++) if (ox(k, X[j]) < x - 1) n++; if (n >= T.beat) { won = t; wonX = Math.min(x0, 57); } }
  /** 역습 — 자기 진영에서 뺏어 12초 안에 끝낸 공격. */
  const quick = () => t - won < 12 && wonX < 58;
  /** 슛 — 막히나, 골문으로 가나, 골키퍼를 넘나. 들어갈 확률은 한 번만 정한다(기대 득점 → 결정력 ↔ 골키퍼). */
  function shoot(i: number, head: boolean, from: Shot["from"], pen = false) {
    const k = s, o: 0 | 1 = k ? 0 : 1, x = ox(k, bx), y = oy(k, by), gk = gkOf[o], d = Math.sqrt((LX - x) ** 2 + y * y), body = pen ? 0 : from === "freekick" ? 2.4 : bodies(k, x, y), xg = pen ? 0.78 : xgOf(x, y, from === "freekick" ? 0.2 : press, head, body);
    const f = (head ? 0.5 * (FIN[i] + PHY[i]) : FIN[i]) - F[i], g = Q[0][gk] - BASE.GK[0] / 10 - (men[gk].ab?.[0] ?? 0) / 10 - (d > 19 && !pen ? T.dFar * D[SWEEP][gk] : 0), p = sg(Math.log(xg / (1 - xg)) + T.fin * 10 * 0.1 * f * (pen ? 0.6 : 1) - T.gk * 10 * 0.1 * g * (pen ? 0.6 : 1));
    const br = route0 === "open" && from !== "pen" ? (from === "break" ? "break" : t - wideAt < 9 ? "wide" : "central") : from === "pen" ? (quick() ? "break" : t - wideAt < 9 ? "wide" : "central") : "set";
    const u = r(), pb = pen ? 0 : (1 - p) * cl(0.07 + T.blk * body, 0.04, 0.6) * (head ? 0.5 : 1), left = 1 - p - pb, sv = left * (pen ? 0.8 : cl(T.sot - 0.013 * d + 0.03 * f, 0.2, 0.7)), result: Shot["result"] = u < p ? "goal" : u < p + pb ? "block" : u < p + pb + sv ? "save" : u < p + pb + sv + left * 0.045 ? "post" : "wide";
    const m = st[k]; m.shots++; m.xg += xg; m.route[br] += xg; lines[i].shots++; lines[i].xg += xg; if (last >= 0) lines[last].key++;
    const side1 = r() < 0.5 ? -1 : 1, ex = result === "goal" ? side1 * (0.8 + r() * 2.5) : result === "save" ? side1 * r() * 2.6 : result === "post" ? side1 * 3.66 : result === "wide" ? side1 * (4.3 + r() * 2.2) : 0, ez = result === "wide" && r() < 0.4 ? 2.8 + r() * 1.4 : r() < 0.42 ? 1.4 + r() * 0.8 : 0.15 + r() * 0.5;
    put(pen ? KIND.pen : KIND.shot, i, last, bx, by, k ? 0 : LX, k ? -ex : ex, result === "goal", xg, 1.1);
    shots.push({ t, side: k, who: i % N, help: last < 0 ? -1 : last % N, xg, p, result, head, from, via, route: br, x, y, ex, ez, ev: log.length - 1 });
    if (result === "goal") { m.goals++; m.sot++; m.rGoals[br]++; sc[k]++; lines[i].goals++; if (last >= 0) lines[last].assists++; t += 48; kickoff(o); return; }
    if (result === "save") { m.sot++; st[o].saves++; lines[gk].saves++; const q = r(); if (q < 0.27) { corner(k); return; } if (q < 0.4) { const j = r() < 0.36 ? nearest(k, k ? 7 : LX - 7, oy(k, ex * 1.4), i) : nearest(o, k ? 7 : LX - 7, 0); if ((j < N ? 0 : 1) === k) { own(j, k ? 5 + r() * 5 : LX - 5 - r() * 5, k ? -ex * 1.5 : ex * 1.5); last = -1; via = ""; move(0.6, j); squeeze(); put(KIND.loose, j, -1, bx, by, bx, by, true, 0, 0.6); return; } turn(j, X[j], Y[j], KIND.loose, -1); return; } turn(gk, k ? 4 : LX - 4, 0, KIND.claim, -1); move(3.2, gk); return; }
    if (result === "block") { m.blocked++; const q = r(); if (q < 0.36) { corner(k); return; } const j = nearest(q < T.reb ? k : o, k ? bx - 4 : bx + 4, by * 0.8, i); if ((j < N ? 0 : 1) === k) { own(j, X[j], Y[j]); last = -1; move(1, j); return; } turn(j, X[j], Y[j], KIND.loose, -1); return; }
    if (result === "post" && r() < 0.5) { const j = nearest(r() < 0.35 ? k : o, k ? 8 : LX - 8, 0, i); if ((j < N ? 0 : 1) === k) { own(j, k ? 8 : LX - 8, 0); last = -1; move(0.8, j); squeeze(); return; } turn(j, X[j], Y[j], KIND.loose, -1); return; }
    goalkick(o);
  }
  function goalkick(k: 0 | 1) { rest(k, gkOf[k], k ? LX - 5.5 : 5.5, 0, KIND.goalkick, 21); }
  /** 뒷공간을 달린다 — 골문까지 먼 만큼 따라잡히기 쉽다. 따라잡히지 않으면 골키퍼와 마주한다. */
  function chase(i: number, d: number) {
    const k = s, x = ox(k, bx), y = oy(k, by), far = 91 - x; if (far < 2) return; const free = r() < Math.exp((-far / T.race) * Math.exp(-T.skill * (DRI[i] - F[i] - DEF[d] + F[d]) - (G[d] === 1 ? T.dTurn * D[AIR][d] : 0))), go = free ? far * (0.85 + 0.15 * r()) : far * (0.2 + 0.4 * r()), x0 = bx, y0 = by, nx = x + go, ny = y * (free ? 0.45 : 0.8);
    if (free) for (let j = (1 - k) * N; j < (1 - k) * N + N; j++) if (G[j] && ox(k, X[j]) < nx - 1) OUT[j] = Math.max(OUT[j], t + go / 7.6 + 1.2); st[k].carry++; put(KIND.carry, i, -1, x0, y0, k ? LX - nx : nx, k ? -ny : ny, true, 0, go / 7.6); own(i, k ? LX - nx : nx, k ? -ny : ny); move(go / 7.6, i); if (!free) { X[d] = bx + (k ? -1.2 : 1.2); Y[d] = by + 0.8; }
  }
  /** 공중 경합 — 이긴 쪽 선수. 자주 뜨는 선수가 공을 노리고 조금 더 이긴다(성향). 바탕은 경합 능력. */
  function air(i: number, j: number, home = 0): boolean { const a1 = i < N ? 0 : 1; st[a1].air++; st[1 - a1].air++; lines[i].air++; lines[j].air++; const w = r() < sg(home + T.skill * (PHY[i] - F[i] - PHY[j] + F[j]) + T.dAir * (D[AIR][i] - D[AIR][j])); st[w ? a1 : 1 - a1].airWon++; lines[w ? i : j].airWon++; return w; }
  /** 박스로 올린 공 — 문전의 한 명과 그를 잡는 수비가 겨룬다. 이기면 슛(또는 떨궈 준 공), 지면 걷어내기 · 골키퍼 · 코너킥. */
  function delivery(i: number, from: "open" | "break" | "corner" | "setpiece") {
    const k = s, o: 0 | 1 = k ? 0 : 1, set = from === "corner" || from === "setpiece", gk = gkOf[o]; let j = -1, bw = 0;
    for (let q = k * N; q < k * N + N; q++) { if (q === i || !G[q]) continue; const x = ox(k, X[q]), y = oy(k, Y[q]); if (!set && (x < 80 || Math.abs(y) > 20)) continue; const w = (set ? (G[q] === 1 ? (Math.abs(SY[q]) > 15 ? 0.25 : 1.5) : G[q] === 3 ? 1 : 0.6) : G[q] === 3 && Math.abs(SY[q]) < 12 ? 1 : 1.6) * Math.exp(0.5 * D[AIR][q] + 0.35 * PHY[q] + T.nBox * D[BOX][q]); bw += w; if (r() * bw < w) j = q; }
    const claim = 0.075 * Math.exp(0.35 * D[CLAIM][gk] - T.nSweep * D[SWEEP][gk]) * (set ? 1 : 0.9), good = sg(T.crs + D[CROSS][i] * (set ? 0.1 : T.dCross * (0.7 - press) - T.nCross) + 0.8 * T.skill * (CRE[i] - F[i]) - 0.5 * press + (set ? 0.35 : 0) + 0.04 * bw), n = st[k]; if (!set) { n.cross++; }
    if (r() < claim) { const cx = X[gk] + cl((k ? 5 : LX - 5) - X[gk], -8, 8), cy = Y[gk] + cl(-Y[gk], -6, 6); put(KIND.cross, i, -1, bx, by, cx, cy, false, good, 1.4); t += 1.4; turn(gk, cx, cy, KIND.claim, i); move(3, gk); return; }
    if (j < 0 || r() > good) { const c = nearest(o, k ? 9 : LX - 9, 0); put(KIND.cross, i, j, bx, by, X[c], Y[c], false, good, 1.4); st[o].clear++; if (r() < 0.17) { corner(k); return; } loose(k, o, k ? 26 + r() * 8 : LX - 26 - r() * 8, (r() - 0.5) * 34, c); return; }
    const jx = ox(k, X[j]), jy = oy(k, Y[j]), tx = cl(91.5 + r() * 8, jx - 5, jx + 8), ty = cl((r() - 0.5) * 13, jy - 6, jy + 6), x2 = k ? LX - tx : tx, y2 = k ? -ty : ty, m = nearest(o, x2, y2), headed = r() < (set ? 0.8 : 0.62), wins = headed ? air(j, m, -0.35) : r() < sg(-0.1 + T.skill * (FIN[j] - DEF[m]) * 0.7);
    if (!set) { if (wins) n.crossOk++; } put(KIND.cross, i, j, bx, by, x2, y2, wins, good, 1.4); X[m] += (x2 - X[m]) * 0.6; Y[m] += (y2 - Y[m]) * 0.6; t += 1.4;
    if (!wins) { st[o].clear++; if (r() < 0.18) { corner(k); return; } loose(k, o, k ? 25 + r() * 9 : LX - 25 - r() * 9, (r() - 0.5) * 36, m); return; }
    own(j, x2, y2); squeeze(); press = Math.max(press, 0.35); last = i; via = "cross"; if (from === "open" || from === "break") wideAt = t; if (r() < (headed ? 0.3 : 0.22)) { move(0.9, j); return; } shoot(j, headed, from === "open" ? (quick() ? "break" : "open") : from);
  }
  /** 걷어낸 공·떨어진 공 — 더 가까운 쪽이 대체로 줍는다. */
  function loose(att: 0 | 1, def: 0 | 1, x: number, y: number, by0: number) { const i = nearest(att, x, y), j = nearest(def, x, y); let di = Math.hypot(X[i] - x, Y[i] - y), dj = Math.hypot(X[j] - x, Y[j] - y);  put(KIND.clear, by0, -1, X[by0], Y[by0], x, y, true, 0, 1.6, by0 < N ? 0 : 1); if (r() < T.airL * 0.8) { if (air(i, j)) dj += 6; else di += 6; } if (r() < sg((dj - di) * 0.28 + 0.1)) { s = att; bx = x; by = y; move(Math.max(1.6, Math.hypot(X[i] - x, Y[i] - y) / 7), i); own(i, x, y); last = -1; via = ""; squeeze(); } else { s = def; bx = x; by = y; move(Math.max(1.6, Math.hypot(X[j] - x, Y[j] - y) / 7), j); turn(j, x, y, KIND.loose, -1); } }
  /** 문전에 모인다 — 센터백까지 올라간다. 걷어내면 그대로 역습에 노출된다. */
  function pack(k: 0 | 1) {
    const o = k ? 0 : 1; let q = 0; for (let i = k * N; i < k * N + N; i++) { if (!G[i]) { X[i] = k ? LX - 14 : 14; Y[i] = 0; continue; } const up = !(G[i] === 1 && Math.abs(SY[i]) > 15) && !(G[i] === 2 && SX[i] < 0.42), v = up ? 92 + (q % 3) * 3 : 64 + (q % 2) * 6, h = up ? -8 + (q * 3.4) % 17 : SY[i] * 0.4; q++; X[i] = k ? LX - v : v; Y[i] = k ? -h : h; }
    q = 0; for (let i = o * N; i < o * N + N; i++) { if (!G[i]) { X[i] = o ? LX - 2 : 2; Y[i] = 0; continue; } const stay = G[i] === 3 && Math.abs(SY[i]) < 12 && TAC[o][0] < 2, v = stay ? 46 : 5 + (q % 4) * 2.6, h = stay ? 0 : -9 + (q * 2.7) % 18; q++; X[i] = o ? LX - v : v; Y[i] = o ? -h : h; }
  }
  function corner(k: 0 | 1) {
    const o: 0 | 1 = k ? 0 : 1, y0 = (r() < 0.5 ? -1 : 1) * 33.5; st[k].corner++; s = k; let c = -1, bw = -9; for (let i = k * N; i < k * N + N; i++) if (G[i] > 1 || (G[i] === 1 && Math.abs(SY[i]) > 15)) { const w = CRE[i] + 0.4 * D[CROSS][i]; if (w > bw) { bw = w; c = i; } } pack(k);
    t += 27; const x = k ? 0.6 : LX - 0.6; own(c, x, k ? -y0 : y0); route0 = "corner"; press = 0; last = -1; put(KIND.corner, c, -1, bx, by, bx, by, true, 0, 27); delivery(c, "corner"); if (route0 === "corner" && s === o) route0 = "open";
  }
  /** 반칙 — 박스 안이면 페널티킥, 골문이 가까우면 직접 슛이나 올리기, 멀면 다시 이어 가기. */
  function foul(by1: number, on: number) {
    const k = s, o: 0 | 1 = k ? 0 : 1, x = ox(k, bx), y = oy(k, by), box = x > LX - 16.5 && Math.abs(y) < 20.2; if (box && r() >= T.pen) { if (r() < T.play) { move(0.5, on); return; } st[o].tackle++; turn(by1, bx, by, KIND.tackle, on); move(1.1, by1); return; }                 // 페널티 구역 안에서 불면 페널티킥, 아니면 그대로 이어 가거나 깨끗하게 뺏은 것 — 구역 안 프리킥은 없다
    st[o].foul++; const card = r() < 0.155 * (1 + 0.25 * D[BITE][by1]) && !booked[by1]; if (card) { st[o].yellow++; booked[by1] = 1; } put(KIND.foul, by1, on, bx, by, bx, by, true, card ? 1 : 0, 0, o);                       // 이미 경고를 받은 선수에게는 두 번째 카드를 주지 않는다(퇴장은 아직 없다)
    if (box) { let p = -1, bw = -9; for (let i = k * N; i < k * N + N; i++) if (G[i] && FIN[i] > bw) { bw = FIN[i]; p = i; } t += 62; own(p, k ? 11 : LX - 11, 0); last = -1; press = 0; shoot(p, false, "pen", true); return; }
    if (x > 70) { let c = k * N, bw = -9; for (let i = k * N; i < k * N + N; i++) if (G[i]) { const w = CRE[i] + 0.5 * FIN[i] + 0.3 * D[CROSS][i]; if (w > bw) { bw = w; c = i; } }
      const d = Math.hypot(LX - x, y); s = k; move(9); t += 22; own(c, bx, by); route0 = "setpiece"; last = -1; press = 0; const shoot1 = d < 29 && Math.abs(y) < 15 && r() < 0.62, high = !shoot1 && r() < 0.72; if (high) { const hx = X[c], hy = Y[c]; pack(k); X[c] = hx; Y[c] = hy; } put(KIND.free, c, -1, bx, by, bx, by, true, 0, 31);
      if (shoot1) { route0 = "freekick"; shoot(c, false, "freekick"); if (s === o) route0 = "open"; return; } if (high) { delivery(c, "setpiece"); if (s === o) route0 = "open"; return; } route0 = "open"; return; }
    rest(k, nearest(k, bx, by, -1, x < 20), bx, by, KIND.free, 13);
  }
  function restart(k: 0 | 1, x: number, y: number) { const i = nearest(k, x, y); rest(k, i, cl(x, 1, LX - 1), Math.sign(y || 1) * 33.4, KIND.throw, 13); }

  const RX = new Float64Array(11), RY = new Float64Array(11), W = new Float64Array(20), ZP = new Float64Array(11), LK = new Int32Array(11);
  /** 공 가진 선수의 한 수. */
  function act() {
    dead = false; const k = s, o: 0 | 1 = k ? 0 : 1, i = who, gk = !G[i], x = ox(k, bx), y = oy(k, by), dn = squeeze(), [, , tm, wd] = TAC[k], pl = PLN[k], me = st[k], now = lv(x, y), fr = F[i], brk = t - won < 11 && x < 80, line = lineOf(k); st[o].line += LX - line; st[o].lineN++; if (Math.abs(y) > 19 && x > 62) wideAt = t;
    if (press > 0.35) st[o].press++;
    // 눌린 채로 버티기 — 뺏기거나 반칙을 얻는다
    if (!gk && near >= 0 && press > 0.3) { const q = T.duel * press * Math.exp(0.55 * T.skill * 1.6 * (DEF[near] - F[near] - DRI[i] + fr)) * Math.max(0.2, 1 + T.dBite * D[BITE][near] + T.dPress[G[near]] * D[PRESS][near]) * T.tDuel[tm]; if (r() < q) { if (r() < T.foul * (1 + T.dFoul * D[BITE][near])) { foul(near, i); return; } st[o].tackle++; const n = near; if (r() < 0.2) { put(KIND.tackle, n, i, bx, by, bx, by, true, 0, 0.5, o); restart(k, bx, by); return; } turn(n, bx, by, KIND.tackle, i); move(1.1, n); return; } }
    const A = T.safe * (x < 40 ? 1 : 1 - T.tSafe * (tm - 1)) * (1 - (pl > 0 ? T.aRisk : -T.dRisk) * +!!pl) * (x < 24 ? T.calm : x < 35 ? 1.15 : 1), B = T.gain * (1 + T.tGain * (tm - 1)) * (1 + (pl > 0 ? T.aRisk : -T.dRisk) * +!!pl) * (brk ? 1 + T.brk * tm : 1); let sum = 0;
    // 1) 패스 — 동료 열 명 각각: 거리, 길목의 상대, 받는 선수가 얼마나 비었나
    const b0 = o * N; for (let q = 0; q < N; q++) { RX[q] = OUT[b0 + q] > t ? 1e4 : X[b0 + q] - bx; RY[q] = Y[b0 + q] - by; }
    const rel = cl((LX - line - T.lineK * (LX - x) + T.line0) / 4, -1.5, 1.5), hunt = near >= 0 ? Math.max(0, 1 + T.dPress[G[near]] * D[PRESS][near]) : 1, skl = T.skill * (PAS[i] - fr) + T.pass0 - T.passP * press * hunt + (x < 52 ? (x < 24 ? T.own + T.home : x < 34 ? T.own : T.own * 0.5) * (1 - T.pOwn * press) : x > 72 ? T.third : 0) + (gk ? 0.12 * D[FEET][i] : 0), far = T.long * T.tLong[tm] * Math.exp((gk ? D[KLONG][i] - T.dFeet / 0.34 * D[FEET][i] : D[LONG][i]) * 0.34), kill = Math.exp(0.22 * D[KEY][i]), wing = T.wWing[wd], mid = T.wMid[wd];
    for (let j = 0; j < N; j++) {
      const m = k * N + j; W[j] = 0; if (m === i) continue; const dx = X[m] - bx, dy = Y[m] - by, D2 = dx * dx + dy * dy; if (D2 < 9 || D2 > 3600) continue; const d = Math.sqrt(D2), mx = ox(k, X[m]), my = oy(k, Y[m]), high = d > 31, ay = my < 0 ? -my : my; let z = skl - (d > 7 ? T.passD * (d - 7) : 0) + (mx < x - 4 ? T.back : mx > x + 4 ? -T.fwd * (mx - x) * 0.1 : 0) - (high ? T.loft : 0);
      const g = B * (lv(mx, my) - now); let f = x > 40 ? (ay > 17 ? wing : mid) : 1; if (high) f *= far * (x < 38 ? 1 + T.out * press * (0.5 + 0.5 * tm) : 1); if (!G[m]) f *= x < 40 ? 1 : 0.12; f *= TCH[m]; if (mx > 78 && ay < 20) f *= kill; if (m === last) f *= 0.7;
      if (f * Math.exp(A * lp(z) + g) < sum * 0.012) continue;                                                                                     // 아무도 막지 않아도 고를 리 없는 패스는 더 재지 않는다
      const ux = dx / d, uy = dy / d; let lane = 0, lk = -1, rn = 1e9, rk = -1;
      for (let q = 0; q < N; q++) { const ax = RX[q], ey = RY[q], fx = ax - dx, fy = ey - dy, e = fx * fx + fy * fy; if (e < rn) { rn = e; rk = q; } const al = ax * ux + ey * uy; if (al > 1.5 && al < d - 0.5) { const h0 = ax * uy - ey * ux, h = h0 < 0 ? -h0 : h0, rc = 0.7 + 0.085 * al; if (h < rc) { const v = (1 - h / rc) * (1 + 0.22 * DEF[b0 + q]) * (G[b0 + q] === 3 ? 1 - T.front : 1); if (v > lane) { lane = v; lk = q; } } } }
      const tight = rn > 25 ? 0 : cl((5 - Math.sqrt(rn)) / 4, 0, 1); if (G[m] === 3 && !high) z += T.nTouch * D[TOUCH][m] - (T.nRun * D[RUN][m] + T.nAir * D[AIR][m]) * tight; if (G[m] > 1 && ay > 17) z += T.nWide * D[WIDE][m]; z -= T.lane * lane * (high ? 0.4 : 1) + T.tight * tight * (high ? 1.25 : 1) + 0.45 * T.skill * ((lk >= 0 ? DEF[b0 + lk] : 0) + (rk >= 0 ? DEF[b0 + rk] : 0) * tight);
      if (T.crowd && mx > 74 && ay < 22) { let c = 0; for (let q = 0; q < N; q++) { const fx = RX[q] - dx, fy = RY[q] - dy; if (fx * fx + fy * fy < 100) c++; } z -= T.crowd * (c - 2.5) + T.nKey * D[KEY][i] * (c - 1); } ZP[j] = z; LK[j] = lk >= 0 && lane > tight * 0.6 ? b0 + lk : rk < 0 ? -1 : b0 + rk; const w = f * Math.exp(A * lp(z) + g); W[j] = w; sum += w;
    }
    // 2) 침투 패스 — 수비 줄 뒤로. 줄이 높을수록 넓고, 뛰는 선수의 성향만큼 자주
    let run = -1, rz = 0; if (!gk && x > (brk ? 16 : 28) && line < 90) { let bw = 0; for (let m = k * N; m < k * N + N; m++) { if (m === i || G[m] < 2 || (G[m] === 2 && SX[m] < 0.5)) continue; const mx = ox(k, X[m]), d = Math.hypot(X[m] - bx, Y[m] - by); if (mx < line - 13 || mx < x + 2 || d > (brk ? 50 : 42)) continue; const w = Math.exp(0.42 * D[RUN][m]) * (G[m] === 3 ? (Math.abs(SY[m]) > 12 ? 1.6 : 1) : 0.6); bw += w; if (r() * bw < w) run = m; }
      if (run >= 0) { const c = nearest(o, X[run], Y[run]), room = LX - line; let cov = 0; for (let m = o * N; m < o * N + N; m++) if (G[m] && OUT[m] <= t && ox(k, X[m]) > x) cov++;                       // 공보다 골문 쪽에 남은 상대 — 적을수록 뒷공간이 진짜로 비어 있다
        rz = T.room0 + T.room * (room - 38) + T.cov * (T.cov0 - cov) + T.gap * (Math.min(9, Math.hypot(X[run] - X[c], Y[run] - Y[c])) - T.gap0) + T.skill * (0.85 * (CRE[i] - fr) + 0.6 * (DRI[run] - F[run] - DEF[c] + F[c])) - 0.85 * press - 0.016 * Math.max(0, Math.hypot(X[run] - bx, Y[run] - by) - 14) + T.dRun * D[RUN][run] + T.dKey * D[KEY][i] + (G[c] === 1 ? T.dTurn * D[AIR][c] : 0) - T.dSweep * D[SWEEP][gkOf[o]] * (room > 35 ? 1 : 0.3) - T.read * (seen(k) - T.read0); W[11] = T.through * Math.exp(T.roomW * (room - 38)) * Math.max(0.1, T.tThru[tm] + T.wThru[wd] - 1) * Math.exp(0.55 * A * 0.2 * lp(rz) + B * (lv(Math.min(line + 9, 95), oy(k, Y[run]) * 0.7) - now) * 0.8 + 0.25 * D[KEY][i] + 0.25 * D[RUN][run]) * (brk ? T.brkRun : 1); } else W[11] = 0; } else W[11] = 0;
    sum += W[11];
    // 3) 크로스 · 1대1 · 몰고 가기 · 슛 · 걷어내기
    const cx = !gk && x > 70 && Math.abs(y) > 13; let inbox = 0; if (cx) for (let m = k * N; m < k * N + N; m++) if (m !== i && ox(k, X[m]) > 82 && Math.abs(Y[m]) < 17) inbox++; W[12] = cx ? T.cross * T.wCross[wd] * Math.exp(0.5 * D[CROSS][i]) * (x > 84 ? 2 : 1) * Math.min(inbox, 4) * 0.4 : 0;
    const tz = near >= 0 ? -0.12 + D[TAKE][i] * (T.dTake * (2.2 - ring) - T.nTake) - (near >= 0 ? T.nBite * D[BITE][near] : 0) + T.skill * 1.5 * (DRI[i] - fr - DEF[near] + F[near]) : 0; W[13] = !gk && dn < 6.5 && x > 25 ? T.take * TKE[i] * Math.exp(0.6 * B * (lv(Math.min(x + 8, 101), y * 0.94) - now)) * (x > 60 ? 1.5 : 0.7) : 0;
    W[14] = !gk && dn > 5 && x < 92 ? T.carry * cl((dn - 4) / 6, 0, 1.6) * Math.exp(0.5 * B * (lv(Math.min(x + 9, 101), y) - now)) * (brk ? 1.7 : 1) : 0;
    const gd = Math.hypot(LX - x, y); let xg = 0; if (!gk && x > 66 && gd < 34) { xg = xgOf(x, y, press, false, bodies(k, x, y)); W[15] = T.shot * SHT[i] * Math.exp(T.shotG * (Math.log(xg) - Math.max(now, -3.6)) + (gd > 18 ? 0.4 * D[RANGE][i] : -0.1 * D[RANGE][i])) * (gd < 17 ? 1 : 0.8); } else W[15] = 0;
    W[16] = x < 34 && press > 0.4 ? T.clear * press * T.tClear[tm] * (x < 18 ? 2 : 1) * sum * 0.12 : 0; sum += W[12] + W[13] + W[14] + W[15] + W[16];
    let u = r() * sum, c = 0; for (; c < 16; c++) { u -= W[c]; if (u < 0) break; } if (!(sum > 0)) c = 16;
    const hold = T.hold * (pl > 0 ? T.aHold : pl < 0 ? T.dHold : 1) * (0.75 + 0.5 * r()) * (brk ? 0.72 : 1) * (1 - 0.25 * press);

    if (c < N) {
      const m = k * N + c, d = Math.hypot(X[m] - bx, Y[m] - by), long = d > 31, z = ZP[c] + (long ? (gk ? D[KLONG][i] : D[LONG][i]) * (T.nLong + T.dLong * (rel - 0.4)) : 0), h = r(), f = h < 0.5 ? 0.45 + 0.4 * r() : 1, q0 = LK[c] >= 0 ? LK[c] : nearest(o, X[m], Y[m]), ex = bx + (X[m] - bx) * f, ey = by + (Y[m] - by) * f, astray = Math.abs(oy(k, ey)) > 22, hit = r() < sg(z), fl = d / 15.5 + 0.25, ok = hit || (!astray && Math.hypot(X[q0] - ex, Y[q0] - ey) > 2.5 + 6.5 * fl), x0 = bx, y0 = by; me.pass++; lines[i].pass++; if (long) me.long++;
      if (ok) {
        if (long && r() < T.airC) { const q = nearest(o, X[m], Y[m]); if (Math.hypot(X[q] - X[m], Y[q] - Y[m]) < 6 && !air(m, q, T.airH)) { put(KIND.pass, i, m, x0, y0, X[m], Y[m], false, sg(z), fl); const hx = X[m], hy = Y[m]; bx = hx; by = hy; move(fl, q); turn(q, hx, hy, KIND.loose, i); move(0.8, q); return; } }
        me.passOk++; lines[i].passOk++; if (long) me.longOk++; if (ox(k, X[m]) > 70) me.f3++; put(KIND.pass, i, m, x0, y0, X[m], Y[m], true, sg(z), fl); const tx = X[m], ty = Y[m]; last = i; via = ""; if (near >= 0 && press > 0.3) { const q = T.dLunge[0] * D[BITE][near] + (G[near] > 1 ? T.dLunge[1] * D[PRESS][near] : 0); if (q > 0) OUT[near] = Math.max(OUT[near], t + fl + q); } bx = tx; by = ty; own(m, tx, ty); broke(k, x); move(fl + hold, m); return;
      }
      const q = q0; put(KIND.pass, i, m, x0, y0, ex, ey, false, sg(z), fl);
      if (astray && (r() < 0.42 || Math.hypot(X[q] - ex, Y[q] - ey) > 2.5 + 6.5 * fl)) { bx = ex; by = ey; restart(o, ex, ey); return; }
      if (long && r() < T.airL) { air(q, m, 9); if (r() < 0.6) st[o].clear++; } if (h < 0.14 && !long) st[o].cut++; s = k; bx = ex; by = ey; move(fl, q); turn(q, ex, ey, h < 0.14 && !long ? KIND.cut : KIND.loose, i); move(hold * 0.55, q); return;
    }
    if (c === 11 && run >= 0) {
      me.through++; me.pass++; lines[i].pass++; note(k); const off = r() < 0.17 * Math.exp(0.3 * D[RUN][run]) * (0.65 + 0.35 * TAC[o][1]) , tx = Math.min(line + 5 + r() * 9, 97), ty = oy(k, Y[run]) * (0.55 + 0.25 * r()), x2 = k ? LX - tx : tx, y2 = k ? -ty : ty, d = Math.hypot(x2 - bx, y2 - by), fl = d / 14 + 0.2;
      if (off) { const at = Math.min(99, Math.max(line, LX / 2) + 0.8 + r()), go = Math.min(101, at + 5.4 * fl); X[run] = k ? LX - at : at; me.offside++; put(KIND.offside, run, i, bx, by, k ? LX - go : go, Y[run], false, 0, fl); X[run] = k ? LX - go : go;                      // 찰 때 이미 수비 라인 뒤
        const q = nearest(o, X[run], Y[run], -1, true); rest(o, q, X[run], Y[run], KIND.free, 16); return; }
      if (r() < sg(rz)) { me.throughOk++; me.passOk++; lines[i].passOk++; if (tx > 70) me.f3++; put(KIND.through, i, run, bx, by, x2, y2, true, sg(rz), fl); bx = x2; by = y2; move(fl, run); own(run, x2, y2); last = i; via = "through"; chase(run, nearest(o, x2, y2)); return; }
      const g = gkOf[o], q = r() < 0.3 + 0.12 * D[SWEEP][g] ? g : nearest(o, x2, y2); put(KIND.through, i, run, bx, by, x2, y2, false, sg(rz), fl); bx = x2; by = y2; move(Math.max(fl, Math.hypot(X[q] - x2, Y[q] - y2) / 7), q); if (q !== g) st[o].cut++; turn(q, x2, y2, q === g ? KIND.claim : KIND.cut, i); move(1.6, q); return;
    }
    if (c === 12) { delivery(i, quick() ? "break" : "open"); return; }
    if (c === 13) {
      me.take++; lines[i].take++; const n = near; if (r() < sg(tz)) { me.takeOk++; lines[i].takeOk++; OUT[n] = t + 2.6; const go = 5.5 + r() * 4, x0 = bx, y0 = by, nx = Math.min(x + go, 101.5), ny = y * (x > 80 ? 0.86 : 0.97); if (r() < 0.13) { foul(n, i); return; } put(KIND.take, i, n, x0, y0, k ? LX - nx : nx, k ? -ny : ny, true, sg(tz), go / 6); own(i, k ? LX - nx : nx, k ? -ny : ny); move(go / 6, i); return; }
      if (r() < T.foul * 0.75) { foul(n, i); return; } st[o].tackle++; put(KIND.take, i, n, bx, by, bx, by, false, sg(tz), 0.7); if (r() < 0.22) { restart(k, bx, by); return; } turn(n, bx, by, KIND.tackle, i); move(1.2, n); return;
    }
    if (c === 14) { const go = 5 + r() * 6 + (brk ? 3 : 0), nx = Math.min(x + go, 97), ny = y * (x > 70 && Math.abs(y) < 22 ? 0.9 : 1), x0 = bx, y0 = by; me.carry++; put(KIND.carry, i, -1, x0, y0, k ? LX - nx : nx, k ? -ny : ny, true, 0, go / 6.2); own(i, k ? LX - nx : nx, k ? -ny : ny); move(go / 6.2, i); return; }
    if (c === 15) { shoot(i, false, quick() ? "break" : "open"); return; }
    me.clear++; const tx = x + 24 + r() * 22, ty = cl(y + (r() - 0.5) * 30, -36, 36); if (Math.abs(ty) > 33) { put(KIND.clear, i, -1, bx, by, k ? LX - tx : tx, k ? -ty : ty, true, 0, 1.6); restart(o, k ? LX - tx : tx, k ? -ty : ty); return; } loose(k, o, k ? LX - tx : tx, k ? -ty : ty, i);
  }

  /** 지시 — 시각 순서로 쌓아 두고 그때 적용한다. */
  const order = (x: Order) => { queue.push(x); queue.sort((p, q) => p.t - q.t); };
  const apply = (now = false) => { for (let q = 0; q < queue.length && queue[q].t <= t;) { const x = queue[q]; if (x.sub && !now && !dead && t - x.t < 120) { q++; continue; } queue.splice(q, 1); if (x.tac) TAC[x.side] = x.tac; if (x.plan) PLN[x.side] = x.plan === "attack" ? 1 : x.plan === "defend" ? -1 : 0; if (x.sub) enter(x.side, x.sub[0], x.sub[1]); } };
  /** 교체 한 번 — 다섯 명을 넘거나, 이미 뛰었거나 뛰고 있는 선수면 하지 않는다. */
  function enter(k: 0 | 1, slot: number, m: Man) { const i = k * N + slot; if (made[k] >= SUBS || been[k].has(pid(m)) || !men[i]) return; made[k]++; been[k].add(pid(m)); gone[k] += DIST[i]; lines[i].dist = DIST[i]; swaps.push({ t, side: k, slot, out: men[i], in: m, line: lines[i] }); lines[i] = blank(); booked[i] = 0; if (last === i) last = -1; sit(i, m, side[k].bonus); put(KIND.sub, i, -1, X[i], Y[i], X[i], Y[i], true, 0, 0, k); }
  /** 벤치를 규칙대로 — 지금 몸 상태의 OVR 보다 벤치 선수가 나은 자리부터 두 명까지. 지고 있으면 공격, 이기고 있으면 수비 쪽을 조금 먼저. 난수는 쓰지 않는다. */
  function mind(k: 0 | 1) {
    const B = side[k].bench, gap = t > WINDOWS[0] ? Math.sign(sc[k] - sc[1 - k]) : 0, fresh = 10 * T.heavy * usual(); if (!B?.length) return;
    for (let n = 0; n < 2; n++) { let top = 0, bi = -1, bb: Sub | null = null; for (let i = k * N; i < k * N + N; i++) { if (!G[i] || men[i].sub) continue; const now = men[i].ovr - 10 * F[i] - (gap < 0 ? [0, -0.5, 0.5, 1.5][G[i]] : gap > 0 ? [0, 1, 0.5, -0.5][G[i]] : 0); for (const b of B) { const v = b.v[men[i].role] + fresh - now; if (v > top && !been[k].has(pid(b.m))) { top = v; bi = i; bb = b; } } } if (!bb) return; enter(k, bi - k * N, into(bb, men[bi].role)); }
  }
  const tend = (now: boolean) => { for (const k of [0, 1] as const) if (coach[k] && seenAt[k] < WINDOWS.length && t >= WINDOWS[seenAt[k]] && (now || dead)) { seenAt[k]++; mind(k); } };
  /** 그 시각(초)까지. 한 반은 45분 — start(1|2) 로 킥오프하고 부른다. */
  const run = (to: number) => { end = to; let g = 0; while (t < end && g++ < 4000) { if (queue.length) apply(); if (half === 2) tend(false); if (trace) while (t >= beat) { cond.push(Float32Array.from(WEAR)); beat += 60; } act(); } for (const k of [0, 1]) { let n = gone[k]; for (let i = k * N; i < k * N + N; i++) n += DIST[i]; st[k].dist = n; } };
  const start = (n: 1 | 2) => { half = n; t = n === 1 ? 0 : 2700; for (let i = 0; i < 22; i++) OUT[i] = 0; beat = t; apply(true); if (n === 2) tend(true); kickoff(n === 1 ? 0 : 1); };
  const energy = (i: number) => WEAR[i];
  return { run, start, order, log, snap, shots, stat: st, lines, score: sc, men, swaps, /** 분마다 22명의 지친 정도(0 = 멀쩡, 보통 선수의 90분 = 0.24) — trace 일 때만 */ cond, energy, get t() { return t; }, get half() { return half; }, dist: DIST };
}
/** 한 경기 끝까지. */
export function full(a: Team, b: Team, seed: number, trace = false, orders: Order[] = [], coach?: readonly [boolean, boolean]) { const m = match(a, b, seed, trace, coach); for (const o of orders) m.order(o); m.start(1); m.run(2700); m.start(2); m.run(5400); return m; }
