import { LAST, prints } from "./copies";
import type { Save } from "./store";
import { pidOf, tierOf, type Data, type Tier } from "./types";

// GROWTH — 가진 카드의 실제 선수가 사이트 OVR 이 오르면 받는 코인. 선발에 못 드는 낮은 카드도 모아 둘 까닭: 장수만큼 더 받고, 낮은 등급일수록 한 칸의 값이 크다(많이 자라는 쪽도 낮은 등급이다).
// 날이 바뀔 때 한 번(store.ts roll) — 브라우저와 서버가 같은 함수를 돌린다. own[id].top 에 '값을 치른 가장 높은 OVR'을 적어 두어, 내려갔다 다시 오른 만큼은 다시 주지 않는다.
/** OVR 한 칸 × 한 장의 코인 */
export const GROW: Record<Tier, number> = { squad: 10, regular: 7, star: 5, elite: 3, world: 3 };
/** 하루에 주는 가장 큰 값 — 넘치는 몫은 다음 날로 넘어간다(주말 경기가 반영되는 날은 전체 카드의 50~80장이 한꺼번에 오른다). 며칠 만에 오면 그 날수만큼, 이레까지.
    실제 OVR 이력(2026-10-14~12-30)으로 돌린 값: 첫 달 하루 18코인 · 석 달째 하루 90코인, 팩은 90일에 183 → 194개(+6%), 첫 90+ 와 선발 평균은 그대로. */
export const GROW_DAY = 150, GROW_AWAY = 7;
/** 한 선수가 한 번에 받는 칸 — 자료를 바로잡아 크게 뛴 값은 성장이 아니다 */
export const GROW_STEP = 3;
export type Grow = { day: string; coin: number; /** 이번에 값을 치른 선수 수 */ n: number; /** 큰 것부터 다섯 — [카드, 전, 뒤, 장수, 코인] */ list: [string, number, number, number, number][] };

const away = (from: string, to: string) => { const n = Math.round((Date.parse(to) - Date.parse(from)) / 864e5); return Number.isFinite(n) ? Math.max(1, Math.min(GROW_AWAY, n)) : 1; };
/** 어제 저장본 → 오늘 줄 성장 보상. 없으면 null. */
export function growth(s: Pick<Save, "own" | "day">, d: Data, day: string): { own: Save["own"]; grow: Grow } | null {
  const up = Object.entries(s.own).flatMap(([id, o]) => { const c = d.byId.get(id), was = o.top ?? o.ovr; return c && !c.sp && c.ovr > was ? [{ id, was, now: c.ovr }] : []; }); if (!up.length) return null;
  const pr = prints(s.own), cap = GROW_DAY * away(s.day, day), own = { ...s.own }, list: Grow["list"] = []; let coin = 0;
  for (const x of up.map((u) => { const p = pr.get(u.id)!, n = Math.min(p.n, p.need[LAST - 1]); return { ...u, n, pay: Math.min(GROW_STEP, u.now - u.was) * n * GROW[tierOf(u.was).key] }; }).sort((a, b) => b.pay - a.pay || b.now - a.now || (pidOf(a.id) < pidOf(b.id) ? -1 : 1))) {
    const pay = Math.min(x.pay, GROW_DAY); if (coin + pay > cap) continue; coin += pay;            // 다 못 들어가는 카드는 통째로 다음 날(top 을 안 올려 둔다)
    own[x.id] = { ...own[x.id], top: x.now }; list.push([x.id, x.was, x.now, x.n, pay]); }
  return { own, grow: { day, coin, n: list.length, list: list.slice(0, 5) } };
}
