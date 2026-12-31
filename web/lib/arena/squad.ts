import { assign, FORMATIONS, LINE, NEAR, type Role } from "../xi";
import { slotsOf, type Form } from "./shape";
import { pidOf, type Card } from "./types";

/** 그 자리에 섰을 때의 OVR — 실제로 뛰어 본 자리는 사이트의 포지션별 OVR, 아니면 멀수록 깎는다(Best XI 빌더와 같은 기준). */
export function slotOvr(c: Card, role: Role): number {
  const v = c.at[role]; if (v != null) return v;
  if (role === "GK" || c.pos === "GK") return c.ovr - 40;
  if (NEAR[c.pos]?.includes(role)) return c.ovr - 6;
  return c.ovr - (LINE[c.pos] === LINE[role] ? 8 : 12);
}
export type Links = { bonus: number; club: { name: string; n: number }[]; nat: { name: string; n: number }[]; pairs: [number, number, "club" | "nat"][] };
export const LINK = { club: 0.25, nat: 0.12, max: 2 };
/** 같은 구단·같은 나라 선수끼리의 호흡 — 두 명씩 묶어 더한다(게임 규칙, 실제 효과를 잰 값이 아니다). */
export function links(xi: (Card | null)[]): Links {
  const pairs: Links["pairs"] = [], club = new Map<string, number>(), nat = new Map<string, number>();
  for (const c of xi) if (c) { club.set(c.club, (club.get(c.club) ?? 0) + 1); if (c.nat) nat.set(c.nat, (nat.get(c.nat) ?? 0) + 1); }
  for (let i = 0; i < xi.length; i++) for (let j = i + 1; j < xi.length; j++) { const a = xi[i], b = xi[j]; if (!a || !b) continue; if (a.club === b.club) pairs.push([i, j, "club"]); else if (a.nat && a.nat === b.nat) pairs.push([i, j, "nat"]); }
  const top = (m: Map<string, number>) => [...m].filter(([, n]) => n > 1).map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
  return { bonus: Math.min(LINK.max, Math.round(pairs.reduce((s, p) => s + LINK[p[2]], 0) * 10) / 10), club: top(club), nat: top(nat), pairs };
}
/** 한 선수에 한 장 — 여러 판을 가졌으면 가장 센 것(같으면 특별판). */
export function solo(cards: Card[]): Card[] { const by = new Map<string, Card>(); for (const c of cards) { const p = pidOf(c.id), o = by.get(p); if (!o || c.ovr > o.ovr || (c.ovr === o.ovr && c.sp && !o.sp)) by.set(p, c); } return by.size === cards.length ? cards : [...by.values()]; }
/** 가진 카드로 그 포메이션(또는 직접 놓은 자리)에서 합이 가장 큰 배치. */
export function autoXI(all: Card[], formation: Form): (string | null)[] {
  const cards = solo(all);
  const slots = slotsOf(formation); if (!cards.length) return slots.map(() => null);
  const pool = cards.length >= slots.length ? cards : [...cards, ...Array(slots.length - cards.length).fill(null)];
  return assign(slots.map((s) => pool.map((c) => (c ? -slotOvr(c as Card, s.role) : 0)))).map((i) => (i >= 0 && pool[i] ? (pool[i] as Card).id : null));
}
/** 가진 카드로 가장 센 포메이션. */
export function bestShape(cards: Card[]): string {
  const byId = new Map(cards.map((c) => [c.id, c])); let best = "4-3-3", top = -1;
  for (const f of Object.keys(FORMATIONS)) { const s = autoXI(cards, f).reduce((n, id, i) => n + (id ? slotOvr(byId.get(id)!, FORMATIONS[f][i].role) : 0), 0); if (s > top) { top = s; best = f; } }
  return best;
}
/** 가진 카드로 만들 수 있는 최고 구성과, 지금보다 얼마나 나은지. */
export function better(own: Card[], now: (Card | null)[], form: Form): { form: string; xi: (string | null)[]; gain: number } {
  const f = bestShape(own), xi = autoXI(own, f), id = new Map(own.map((c) => [c.id, c])); return { form: f, xi, gain: mean(xi.map((x) => id.get(x ?? "") ?? null), f) - mean(now, form) };
}
export const mean = (xi: (Card | null)[], formation: Form): number => { const S = slotsOf(formation), v = xi.map((c, i) => (c ? slotOvr(c, S[i].role) : 40)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
