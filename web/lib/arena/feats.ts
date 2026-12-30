import type { Rated } from "./engine";
import type { Own } from "./store";
import { surname } from "../names";
// 경기 뒤에 남는 기록 — 이 구단에서의 출전·골·도움·최고 평점이 이번 경기로 넘은 고비. 한 선수는 한 줄로 묶는다.
export type Feat = { id: string; who: string; ko: string; w: number };
const over = (was: number, now: number, steps: number[]) => [...steps].reverse().find((s) => was < s && now >= s);
/** before = 경기 전 카드 기록. 큰 고비의 선수부터 최대 n 명. 첫 경기처럼 데뷔가 셋을 넘으면 데뷔전은 뺀다. */
export function feats(before: Record<string, Own>, men: Rated[], n = 4): Feat[] {
  const mine = men.filter((m) => !m.side && m.id && before[m.id]), debut = mine.filter((m) => !before[m.id!].p?.[0]).length <= 3, out: Feat[] = [];
  for (const m of mine) {
    const [p, g, a, r] = before[m.id!].p ?? [0, 0, 0, 0], xs: [string, number][] = [];
    if (m.goals >= 3) xs.push(["해트트릭", 100]);
    if (m.goals) { const s = over(g, g + m.goals, [1, 5, 10, 25, 50, 100]); if (s) xs.push(s === 1 ? ["구단 데뷔 골", 60] : [`구단 통산 ${s}골`, 70 + s / 10]); }
    if (m.assists) { const s = over(a, a + m.assists, [1, 5, 10, 25, 50, 100]); if (s) xs.push(s === 1 ? ["구단 첫 도움", 50] : [`구단 통산 ${s}도움`, 65 + s / 10]); }
    const s = over(p, p + 1, [10, 25, 50, 100, 200]); if (s) xs.push([`구단 ${s}경기 출전`, 55 + s / 10]);
    if (p >= 2 && m.rating >= 7.5 && m.rating > r) xs.push([`개인 최고 평점 ${m.rating.toFixed(1)}`, 40 + m.rating]);
    if (!p && debut) xs.push(["구단 데뷔전", 30 + m.rating]);
    if (xs.length) out.push({ id: m.id!, who: surname(m.name), ko: xs.sort((x, y) => y[1] - x[1]).slice(0, 2).map((x) => x[0]).join(" · "), w: xs[0][1] });
  }
  return out.sort((x, y) => y.w - x.w).slice(0, n);
}
