// ARENA 2D 경기 — 슛 하나(engine.Chance)를 '전개 → 연결 → 슛'의 몇 토막으로 풀고, 그동안 22명이 어디에 서는지 정한다.
// 결과(누가·어디서·어떻게·들어갔나)는 engine 이 이미 정한 것이고 여기는 그림만 — 같은 경기는 늘 같은 전개로 보인다.
// 좌표 두 가지: 공격 기준 [x 오른쪽 +, y 상대 골라인에서 거리] / 경기장 [X 이쪽 골라인 0 → 상대 골라인 105, Y 먼 쪽 0 → 가까운 쪽 68].
import { surname } from "../names";
import { LINE } from "../xi";
import type { Chance, Man, Side } from "./engine";
import type { Tac } from "./tactics";
import { hash, rng, weighted, type Rng } from "./rng";

export const PL = 105, PW = 68;
export type XY = [number, number];
export const toField = (side: 0 | 1, x: number, y: number): XY => (side ? [y, PW / 2 - x] : [PL - y, PW / 2 + x]);
export const toAttack = (side: 0 | 1, X: number, Y: number): XY => (side ? [PW / 2 - Y, X] : [Y - PW / 2, PL - X]);
const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), mix = (a: number, b: number, u: number) => a + (b - a) * u, gap = (a: XY, b: XY) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** 한 토막 — ball: a → b 를 dur 초 동안. start = 공이 who 에게 온다, pass = who → to, run = who 가 몰고 간다, shot = 골문으로. */
export type Step = { kind: "start" | "pass" | "run" | "shot"; tag: string; ko: string; at: number; dur: number; who: number; to: number | null; a: XY; b: XY; lift: number };
export type Setup = "corner" | "cross" | "freekick" | "pen" | null;
export type Move = { side: 0 | 1; chance: Chance; steps: Step[]; set: Setup; contact: number; hit: number; total: number; shooter: number; helper: number; end: { tag: string; ko: string } };
/** 선수가 그 시각에 있어야 할 자리(공격 기준) — 패스를 받거나 차는 순간. */
export type Date_ = { t: number; p: XY };

const FOOT: Record<string, string> = { header: "헤더", left: "왼발 슛", right: "오른발 슛", "": "슛" };
const where = (x: number) => (x < -11 ? "왼쪽" : x > 11 ? "오른쪽" : "중앙");
const HOLD = 0.34, AFTER = { goal: 2.9, save: 1.35, post: 1.35, wide: 1.25, block: 1.1 };

/** 슛 하나의 전개. xy = 그 팀 11명의 포메이션 자리(x 0~100 왼→오른, y 87 골키퍼 → 17 최전방). */
export function moveOf(c: Chance, side: Side, xy: [number, number][], seed: number): Move {
  const r = rng(hash(c.rec.id) + seed), xi = side.xi, rec = c.rec, [sx, sy] = rec.shot, S = Math.max(0, xi.indexOf(c.shooter)), H = c.helper ? xi.indexOf(c.helper) : -1, steps: Step[] = [];
  const nm = (i: number) => surname(xi[i]?.name ?? ""), wing = (i: number) => cl(((xy[i]?.[0] ?? 50) - 50) / 38, -1, 1), metres = Math.max(1, Math.round(Math.hypot(sx, sy)));
  let t = 0, at: XY = [0, 60];
  const add = (kind: Step["kind"], tag: string, ko: string, who: number, to: number | null, b: XY, speed: number, lift = 0, min = 0.42) => { const a = at, dur = Math.max(min, gap(a, b) / speed); steps.push({ kind, tag, ko, at: t, dur, who, to, a, b, lift }); t += dur + (kind === "shot" ? 0 : HOLD * (0.8 + r() * 0.5)); at = b; };
  const from = (kinds: string[], not: number[], x: number) => pickMan(xi, xy, kinds, [...not, S, H], x, r);
  const shot = () => { const foot = FOOT[rec.how]; add("shot", rec.how === "header" ? "HEADER" : "SHOT", `${nm(S)} ${foot} · ${metres}m`, S, null, endOf(c), rec.how === "header" ? 21 : 27, rec.end[1] > 1.4 ? 0.9 : 0.2, 0.3); };

  let set: Setup = null;
  if (rec.start === "pen") { set = "pen"; at = [0, 11]; add("start", "PENALTY", `${nm(S)} 페널티킥`, S, null, at, 1, 0, 1.1); shot(); }
  else if (rec.start === "freekick") { set = "freekick"; at = [sx, sy]; add("start", "FREE KICK", `${nm(S)} 직접 프리킥 · ${metres}m`, S, null, at, 1, 0, 1.2); shot(); }
  else if (rec.start === "corner" || rec.start === "setpiece") {
    const corner = rec.start === "corner", o: XY = rec.from ? [rec.from[0], Math.max(corner ? 0.6 : 14, rec.from[1])] : [r() < 0.5 ? -33.4 : 33.4, 0.6], direct = H >= 0 && rec.via === "cross"; set = corner ? "corner" : "cross";
    const taker = direct || (H >= 0 && gap(o, [sx, sy]) > 14 && r() < 0.5) ? H : from(["MID", "ATT"], [], o[0]); at = o;
    add("start", corner ? "CORNER" : "FREE KICK", `${nm(taker)} ${corner ? "코너킥" : "프리킥"} · ${o[0] < 0 ? "왼쪽" : "오른쪽"}`, taker, null, o, 1, 0, 1.05);
    if (taker === H || H < 0) add("pass", "DELIVERY", `문전의 ${nm(S)}`, taker, S, [sx, sy], 20, 3.6, 0.8);
    else { const m: XY = [cl(-Math.sign(o[0]) * 6 + sx * 0.3, -13, 13), cl(sy + 2.5, 5, 15)]; add("pass", "DELIVERY", `${nm(H)} 머리로 연결`, taker, H, m, 20, 3.6, 0.8); add("pass", "SECOND BALL", `${nm(S)} 앞에 떨어진 공`, H, S, [sx, sy], 13, 0.8, 0.4); }
    shot();
  } else {
    const brk = rec.start === "break", sd = H >= 0 && Math.abs(wing(H)) > 0.35 ? Math.sign(wing(H)) : sx >= 0 ? 1 : -1, deep = brk ? cl(sy + 48, 58, 74) : cl(sy + 32 + r() * 6, 40, 58), m1 = from(brk ? ["DEF", "MID"] : ["MID", "DEF"], [], sx * 0.4), o: XY = [cl(wing(m1) * 17 + (r() - 0.5) * 6, -24, 24), deep];
    at = o; add("start", brk ? "COUNTER" : "BUILD UP", brk ? `${nm(m1)} 차단, 역습 시작` : `${deep > 48 ? "후방" : "중원"}에서 ${nm(m1)} 전개`, m1, null, o, 1, 0, 0.6);
    if (H < 0) {                                                                                                         // 혼자 만든 기회 — 받아서 몰고 들어간다
      const g: XY = [cl(sx * 1.35 + Math.sign(sx || sd) * 4, -29, 29), cl(sy + (brk ? 24 : 15), sy + 9, 52)];
      add("pass", brk ? "LONG BALL" : "PASS", `${where(g[0])}의 ${nm(S)}에게 연결`, m1, S, g, brk ? 21 : 17, brk ? 2 : 0); add("run", "DRIBBLE", `${nm(S)} 단독 돌파`, S, null, [sx, sy], 8.4, 0, 0.7);
    } else if (rec.via === "cross") {
      const w: XY = [sd * (26 + r() * 4), cl(sy + 20 + r() * 5, 24, 40)], c1: XY = [sd * (22 + r() * 6), cl(sy + 2 + r() * 4, 6, 15)];
      add("pass", Math.abs(w[0] - o[0]) > 26 ? "SWITCH" : "PASS", `${where(w[0])}의 ${nm(H)}에게 연결`, m1, H, w, 18, Math.abs(w[0] - o[0]) > 26 ? 2.2 : 0); add("run", "ON THE WING", `${nm(H)} 측면 돌파`, H, null, c1, 9, 0, 0.8); add("pass", "CROSS", `${nm(H)} 크로스 · 문전의 ${nm(S)}`, H, S, [sx, sy], 19, 3, 0.7);
    } else if (rec.via === "through" || brk) {
      const h: XY = [cl(sx * 0.35 + wing(H) * 9, -24, 24), cl(sy + 18 + (brk ? 6 : 0), 20, 46)];
      add("pass", "PASS", `${nm(H)}에게 연결`, m1, H, h, 17); if (brk) add("run", "DRIVE", `${nm(H)} 빠른 전진`, H, null, [h[0] * 0.92, Math.max(sy + 12, h[1] - 9)], 9, 0, 0.6); add("pass", "THROUGH BALL", `수비 뒤 공간 · ${nm(S)} 침투`, H, S, [sx, sy], 15.5, 0, 0.6);
    } else if (Math.abs(wing(H)) > 0.5 && sy < 15 && Math.abs(sx) < 12) {                                                // 측면 선수의 도움 — 골라인까지 가서 뒤로 내준다
      const w: XY = [sd * (22 + r() * 5), cl(sy + 17, 20, 34)], b: XY = [sd * (12 + r() * 5), cl(sy - 5 + r() * 2, 4, 9)];
      add("pass", "PASS", `${where(w[0])}의 ${nm(H)}에게 연결`, m1, H, w, 17); add("run", "ON THE WING", `${nm(H)} 박스 안으로`, H, null, b, 9, 0, 0.8); add("pass", "CUTBACK", `${nm(H)} 컷백 · 문전의 ${nm(S)}`, H, S, [sx, sy], 15, 0, 0.42);
    } else {
      const m2 = from(["MID", "ATT"], [m1], sd * 14), q: XY = [cl(wing(m2) * 24, -29, 29), cl(sy + 22, 26, 44)], h: XY = [cl(sx * 0.4 + wing(H) * 12, -27, 27), cl(sy + 9, 12, 34)];
      if (gap(q, h) > 9) add("pass", "PASS", `${where(q[0])}의 ${nm(m2)}에게 연결`, m1, m2, q, 17);
      add("pass", "BETWEEN LINES", `수비 사이의 ${nm(H)}`, gap(q, h) > 9 ? m2 : m1, H, h, 17); add("pass", "KEY PASS", `${nm(H)}, ${nm(S)}에게 결정적 패스`, H, S, [sx, sy], 15, 0, 0.42);
    }
    shot();
  }
  const last = steps[steps.length - 1], long = (last.at + last.dur) / 9; if (long > 1) for (const s of steps) { s.at /= long; s.dur /= long; }              // 긴 전개는 조금 빠르게 — 슛까지 9초를 넘지 않는다
  const hit = last.at + last.dur;
  return { side: c.side, chance: c, steps, set, contact: last.at, hit, total: hit + AFTER[c.result], shooter: S, helper: H, end: verdict(c) };
}
/** 슛의 결과 한 줄. */
export function verdict(c: Chance): { tag: string; ko: string } {
  const rec = c.rec, k = rec.end[0] < 0 ? "왼쪽" : "오른쪽", gk = surname(c.keeper), who = surname(c.shooter.name);
  return { goal: { tag: "GOAL", ko: `${who} 득점${c.helper ? ` · ${surname(c.helper.name)} 도움` : ""}` }, save: { tag: "SAVED", ko: `${gk || "골키퍼"} 선방` }, post: { tag: "WOODWORK", ko: `${k} 골대` }, wide: { tag: "OFF TARGET", ko: rec.end[1] > 2.6 ? "골대 위로 빗나감" : `${k}으로 빗나감` }, block: { tag: "BLOCKED", ko: "수비 차단" } }[c.result];
}
/** 공이 멈추는 곳 — 골은 그물 안, 빗나가면 골라인 뒤, 선방은 골키퍼 앞, 차단은 슛 길의 앞쪽. */
export function endOf(c: Chance): XY { const [gx] = c.rec.end, [sx, sy] = c.rec.shot; return c.result === "goal" ? [gx, -1.5] : c.result === "wide" ? [gx * 1.18, -4] : c.result === "save" ? [gx, 0.9] : c.result === "post" ? [Math.sign(gx) * 3.66, 0] : [mix(sx, gx, 0.32), sy * 0.68]; }
/** 전개에 낄 선수 — 그 라인에서, 공이 지날 쪽에 가까울수록. */
function pickMan(xi: Man[], xy: [number, number][], lines: string[], not: number[], x: number, r: Rng): number {
  const all = xi.map((_, i) => i).filter((i) => xi[i].role !== "GK" && !not.includes(i)), at = (i: number) => (((xy[i]?.[0] ?? 50) - 50) / 50) * 31, w = (i: number) => (LINE[xi[i].role] === lines[0] ? 3 : LINE[xi[i].role] === lines[1] ? 1 : 0.05) * Math.exp(-(((at(i) - x) / 22) ** 2));
  return weighted(all, w, r);
}
/** 차고 받는 선수의 약속 — 그 시각에 그 자리. */
export function datesOf(m: Move, line: (by: number) => number): Map<number, Date_[]> {
  const out = new Map<number, Date_[]>(), put = (i: number, t: number, p: XY) => { const l = out.get(i) ?? []; l.push({ t, p }); out.set(i, l); };
  m.steps.forEach((s, k) => {
    if (s.kind === "start") { const up: XY = m.set === "pen" || m.set === "freekick" ? [s.b[0] - 1.6, s.b[1] + 3.8] : s.b; put(s.who, m.set ? 0 : s.at + s.dur * 0.7, up); if (m.set) put(s.who, s.at + s.dur, m.steps[k + 1]?.a ?? s.b); else put(s.who, s.at + s.dur, s.b); return; }
    put(s.who, s.at, s.a); if (s.kind === "run") put(s.who, s.at + s.dur, s.b);
    if (s.kind === "pass" && s.to != null) {
      if (s.tag === "THROUGH BALL") put(s.to, s.at, [s.b[0] * 1.12 + (s.b[0] > 0 ? 1 : -1), Math.max(s.b[1] + 6, line(s.a[1]) + 0.8)]);                       // 스루패스는 수비 줄에 걸친 자리에서 뛰어든다
      put(s.to, s.at + s.dur, s.b);
    }
  });
  for (const l of out.values()) l.sort((a, b) => a.t - b.t);
  return out;
}

/** 수비 줄 — 공이 멀면 올라서고 가까우면 박스 앞까지 내려앉는다. 라인 다이얼 한 칸 = 4.5m(그림에만 — 결과는 engine 이 이미 정했다). */
export const lineOf = (by: number, t?: Tac) => cl(by - 14 + (t && by > 30 ? (t[1] - 1) * 4.5 : 0), 8, 46);
const depth = (y: number) => cl(((87 - y) / 70 - 0.15) / 0.8, 0, 1);
/** 공이 (bx, by) 에 있을 때 공격 팀 선수의 자리 — 라인이 높으면 뒤도 올라서고, 측면 공격은 벌려 선다. */
export function attacking(xy: [number, number], gk: boolean, bx: number, by: number, t?: Tac): XY {
  const back = cl(by + 25 - (t ? (t[1] - 1) * 5 : 0), 40, 84), wide = t ? [0.84, 1, 1.1][t[3]] : 1; if (gk) return [bx * 0.08, cl(back + 22, 66, 99)];
  const d = depth(xy[1]), front = Math.max(lineOf(by) + 0.6, by - 15); return [cl(((xy[0] - 50) / 50) * 31 * wide * (1 - 0.16 * d * (by < 24 ? 1 : 0)) + bx * 0.12, -32.6, 32.6), mix(back, front, d)];
}
/** 막는 팀 선수의 자리(같은 공격 기준 좌표) — 강한 압박은 줄 사이를 좁히고 공 쪽으로 몰린다. */
export function defending(xy: [number, number], gk: boolean, bx: number, by: number, t?: Tac): XY {
  if (gk) { const y = cl(by * 0.1, 0.9, 5); return [cl(bx * (y / Math.max(8, by)) * 1.6, -3, 3), y]; }
  const d = depth(xy[1]), p = t ? t[0] - 1 : 0, span = by > 34 ? 26 - p * 3 : 19; return [cl((-(xy[0] - 50) / 50) * (by < 26 ? 19 : 25 - p * 2) + bx * (by < 26 ? 0.42 : 0.34 + p * 0.07), -31, 31), lineOf(by, t) + d * span];
}
/** 멈춘 공 — 코너킥·프리킥·페널티의 자리. 공격 [선수 → 자리], 수비 [선수 → 자리]. */
export function setPlaces(m: Move, att: Side, def: Side, attXy: [number, number][], defXy: [number, number][]): { att: Map<number, XY>; def: Map<number, XY>; wall: number[] } {
  const A = new Map<number, XY>(), D = new Map<number, XY>(), s0 = m.steps[0], o = s0.b, side = Math.sign(o[0]) || 1, lift = m.set === "cross" ? 5 : 0, order = (s: Side, xy: [number, number][], skip: number[]) => s.xi.map((_, i) => i).filter((i) => s.xi[i].role !== "GK" && !skip.includes(i)).sort((a, b) => depth(xy[b][1]) - depth(xy[a][1]));
  const ak = att.xi.findIndex((x) => x.role === "GK"), dk = def.xi.findIndex((x) => x.role === "GK"); if (ak >= 0) A.set(ak, [0, 88]); if (dk >= 0) D.set(dk, [m.set === "freekick" ? cl(-o[0] * 0.12, -1.6, 1.6) : 0, 0.9]);
  if (m.set === "pen" || m.set === "freekick") {
    const wall = m.set === "freekick" ? 4 : 0, dist = Math.hypot(o[0], o[1]) || 1, ux = -o[0] / dist, uy = -o[1] / dist, near: XY = [o[0] + ux * 9.15 + side * 1.1, o[1] + uy * 9.15], ds = order(def, defXy, []), as = order(att, attXy, [s0.who]);
    const ring: XY[] = m.set === "pen" ? [[-9, 18], [9, 18], [-14, 19.5], [14, 19.5], [-4.5, 21.5], [4.5, 21.5], [-19, 24], [19, 24], [0, 25], [-9, 34], [9, 34]] : [[-7, 11], [8, 11.5], [13, 14], [-13, 14], [2.5, 12.5], [-3, 17], [17, 21], [-18, 24], [6, 34]].map(([x, y]): XY => [x * (o[0] > 0 ? -1 : 1), y]);
    ds.slice(0, wall).forEach((i, k) => D.set(i, [near[0] + (k - (wall - 1) / 2) * -uy * 0.86, near[1] + (k - (wall - 1) / 2) * ux * 0.86]));
    ds.slice(wall).forEach((i, k) => { const p = ring[m.set === "pen" ? (k * 2) % ring.length : k % ring.length]; D.set(i, m.set === "pen" ? p : [p[0] * 0.92, p[1] - 1.8]); });
    as.forEach((i, k) => { const p = ring[m.set === "pen" ? (k * 2 + 1) % ring.length : k % ring.length]; A.set(i, k > 6 ? [p[0], p[1] + 24] : [p[0] + (m.set === "pen" ? 1.3 : 0), p[1]]); });
    return { att: A, def: D, wall: ds.slice(0, wall) };
  }
  const box: XY[] = [[-side * 1.5, 6.5], [-side * 6, 8.5], [side * 3.4, 6], [-side * 0.5, 11.5], [side * 6.5, 10.5]], edge: XY[] = [[side * 2, 19.5], [-side * 13, 18]], rest: XY[] = [[-9, 47], [10, 48], [0, 55]];
  const big = order(att, attXy, [s0.who]).sort((a, b) => head(att.xi[b]) - head(att.xi[a])); big.forEach((i, k) => { const p = k < 5 ? box[k] : k < 7 ? edge[k - 5] : rest[(k - 7) % 3]; A.set(i, k < 5 ? [p[0], p[1] + lift] : p); });
  const guard: XY[] = [...box.map(([x, y]): XY => [x + side * 1.4, y - 2.3 + lift]), [side * 3.5, 1.4], [side * 7.5, 4.8 + lift], [-side * 3, 3.6 + lift], [side * 1, 16.5 + lift * 0.5], [-side * 9, 42]];
  order(def, defXy, []).reverse().forEach((i, k) => D.set(i, guard[k % guard.length]));
  return { att: A, def: D, wall: [] };
}
const head = (m: Man) => (m.role === "CB" ? 3 : m.role === "ST" ? 2.5 : LINE[m.role] === "MID" ? 1 : m.role === "LB" || m.role === "RB" ? 0 : 1.2);
