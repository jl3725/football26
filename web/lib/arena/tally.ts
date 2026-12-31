import { goals, playHalf, type Side } from "./engine";
import { full, type Shot, type Team } from "./sim";

// 여러 경기를 돌려 더한 값 — 예상 결과와 엔진 비교에 쓴다. 화면(워커 lab.worker)과 점검 스크립트(scripts/arena-sim.cjs)가 같은 함수를 쓴다.
export type Nums = Record<string, number>;
/** 경기 묶음의 합 — s = 팀별 합, q = 골·기회의 길, pl = 지켜보는 선수(slot)의 합, ms = 계산에 든 시간. */
export type Sum = { n: number; w: number; d: number; l: number; g0: number; g5: number; s: [Nums, Nums]; q: [Nums, Nums]; pl: Nums; /** 포지션별 합(n = 사람 수) — 새 엔진만 */ ro: Record<string, Nums>; ms: number };
export type Job = { engine: "new" | "old"; teams: Team[]; pairs: [number, number][]; from: number; to: number; seed: number; /** 첫째 팀에서 지켜볼 선수 차례 */ slot?: number; /** 벤치를 규칙대로 쓰는 쪽(새 엔진) */ coach?: [boolean, boolean] };
export const zero = (): Sum => ({ n: 0, w: 0, d: 0, l: 0, g0: 0, g5: 0, s: [{}, {}], q: [{}, {}], pl: {}, ro: {}, ms: 0 });
const add = (a: Nums, k: string, v: number) => { a[k] = (a[k] ?? 0) + v; }, each = (a: Nums, b: Nums) => { for (const k in b) add(a, k, b[k]); };
export function plus(a: Sum, b: Sum): Sum { for (const k of ["n", "w", "d", "l", "g0", "g5", "ms"] as const) a[k] += b[k]; for (const i of [0, 1] as const) { each(a.s[i], b.s[i]); each(a.q[i], b.q[i]); } each(a.pl, b.pl); for (const r in b.ro) each((a.ro[r] ??= {}), b.ro[r]); return a; }
const SKIP = new Set(["route", "rGoals", "line", "lineN", "gap", "dist", "ball"]);
export function tally(j: Job): Sum {
  const z = zero(), t0 = performance.now();
  for (let i = j.from; i < j.to; i++) {
    const [p, q] = j.pairs[i % j.pairs.length], a = j.teams[p], b = j.teams[q], seed = j.seed + i * 131; let x = 0, y = 0;
    if (j.engine === "new") {
      const m = full(a, b, seed, false, [], j.coach); [x, y] = m.score; const ball = m.stat[0].ball + m.stat[1].ball || 1;
      for (const k of [0, 1] as const) { const st = m.stat[k] as unknown as Record<string, number>; for (const c in st) if (!SKIP.has(c)) add(z.s[k], c, st[c]); add(z.s[k], "poss", (100 * m.stat[k].ball) / ball); each(z.q[k], m.stat[k].rGoals as unknown as Nums); }
      m.lines.forEach((l, i) => { const o = (z.ro[(i < 11 ? a : b).xi[i % 11].role] ??= {}); add(o, "n", 1); each(o, l as unknown as Nums); }); for (const w of m.swaps) each((z.ro[w.out.role] ??= {}), w.line as unknown as Nums);
      if (j.slot != null) { const L = m.lines[j.slot] as unknown as Nums; each(z.pl, L); for (const s of m.shots as Shot[]) if (!s.side && s.who === j.slot) { add(z.pl, "sx", Math.hypot(105 - s.x, s.y)); if (s.head) add(z.pl, "head", 1); if (s.via === "through") add(z.pl, "thru", 1); if (s.via === "cross") add(z.pl, "fromCross", 1); if (Math.hypot(105 - s.x, s.y) > 18) add(z.pl, "far", 1); } }
    } else {
      const h = [playHalf(1, a as Side, b as Side, seed), playHalf(2, a as Side, b as Side, seed)], cs = [...h[0].chances, ...h[1].chances], ev = [...h[0].events, ...h[1].events]; x = goals(cs, 0); y = goals(cs, 1);
      for (const k of [0, 1] as const) { const c = cs.filter((v) => v.side === k), t = z.s[k]; add(t, "goals", k ? y : x); add(t, "shots", c.length); add(t, "sot", c.filter((v) => v.result === "goal" || v.result === "save").length); add(t, "blocked", c.filter((v) => v.result === "block").length); add(t, "saves", cs.filter((v) => v.side !== k && v.result === "save").length); add(t, "xg", c.reduce((n, v) => n + v.xg, 0)); add(t, "poss", k ? 100 - (h[0].poss + h[1].poss) / 2 : (h[0].poss + h[1].poss) / 2);
        add(t, "corner", ev.filter((e) => e.side === k && e.kind === "corner").length + c.filter((v) => v.rec.start === "corner").length); add(t, "foul", ev.filter((e) => e.side === k && e.kind === "foul").length); add(t, "offside", ev.filter((e) => e.side === k && e.kind === "offside").length); add(t, "high", ev.filter((e) => e.side === k && e.kind === "regain").length); for (const v of c) if (v.result === "goal" && v.route) add(z.q[k], v.route, 1); }
      if (j.slot != null) { const who = a.xi[j.slot].name, mine = cs.filter((c) => !c.side && c.shooter.name === who); add(z.pl, "shots", mine.length); add(z.pl, "goals", mine.filter((c) => c.result === "goal").length); add(z.pl, "xg", mine.reduce((n, c) => n + c.xg, 0)); add(z.pl, "head", mine.filter((c) => c.rec.how === "header").length); add(z.pl, "assists", cs.filter((c) => !c.side && c.result === "goal" && c.helper?.name === who).length); }
    }
    z.n++; z.w += +(x > y); z.d += +(x === y); z.l += +(x < y); z.g0 += +(x + y === 0); z.g5 += +(x + y > 4);
  }
  z.ms = performance.now() - t0; return z;
}
