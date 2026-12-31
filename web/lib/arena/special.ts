import { LINE } from "../xi";
import { stack } from "./copies";
import { pick, type Rng } from "./rng";
import type { Save } from "./store";
import { ticket } from "./mission";
import { pidOf, type Card, type Data, type Issue, type Sp } from "./types";

// HOT FORM(주간)·MONTHLY(월간) 카드 받기 — 팩은 세 장을 펼쳐 보이고 한 장을 고른다. 누가 나오는지는 실제 경기 기록이 정한다(src/arena_special.py).
// 값은 실제 카드로 돌려 정했다(2026-12-29, design/arena-card/special/eco.cjs): 무작위 한 장이면 네 장 중 0.9장만 선발에 쓰이고, 셋 중 하나를 고르면 2.1장.
export const SERIES: Record<Sp["kind"], { en: string; ko: string; price: number; up: [number, number] }> = { form: { en: "HOT FORM", ko: "주간 베스트", price: 800, up: [2, 1] }, month: { en: "MONTHLY XI", ko: "월간 베스트", price: 1500, up: [3, 2] } };
export const SHELF = 4, GAP = 6, AGAIN = 300;          // 팩으로 받을 수 있는 최근 호 · 한 번에 펼치는 세 장의 OVR 차이 · 이미 가진 카드가 TONIGHT 선정으로 또 나왔을 때 코인
export type Offer = { issue: string; ids: string[] };

export const shelf = (d: Data, kind: Sp["kind"]): Issue[] => d.issues.filter((i) => i.kind === kind).slice(0, SHELF);
export const onSale = (d: Data, key: string): Issue | null => { const i = d.issues.find((x) => x.key === key); return i && shelf(d, i.kind).includes(i) ? i : null; };
/** 세 장 — 기준 카드 하나를 고르게 뽑고, OVR 이 비슷하고(GAP 안) 자리가 다른 두 장을 붙인다. 82·78·91 처럼 답이 뻔한 세 장을 막는다. 모자라면 자리 → OVR 순으로 푼다. */
export function three(cards: Card[], r: Rng): Card[] {
  if (cards.length <= 3) return [...cards].sort((a, b) => b.ovr - a.ovr); const out = [pick(cards, r)], line = (c: Card) => LINE[c.pos];
  while (out.length < 3) {
    const rest = cards.filter((c) => !out.includes(c)), near = (g: number) => rest.filter((c) => out.every((o) => Math.abs(o.ovr - c.ovr) <= g)), other = (xs: Card[]) => xs.filter((c) => out.every((o) => line(o) !== line(c)));
    const from = [other(near(GAP)), near(GAP), other(near(GAP * 2)), near(GAP * 2), rest].find((x) => x.length)!; out.push(pick(from, r));
  }
  return out;
}
/** 지금 낼 값 — 무료 개봉권이 있으면 0. */
export const priceOf = (s: Save, kind: Sp["kind"]) => (ticket(s, kind) ? 0 : SERIES[kind].price);
/** 팩 열기 — 코인을 먼저 내고 세 장을 저장해 둔다(닫았다 와도 같은 세 장). */
export function openForm(s: Save, d: Data, key: string, r: Rng): Save | string {
  if (s.offer) return s; const i = onSale(d, key); if (!i) return "지금 열 수 없는 팩"; const left = i.cards.filter((c) => !s.own[c.id]), n = ticket(s, i.kind), price = priceOf(s, i.kind);
  if (!left.length) return "이 호의 카드 전부 보유"; if (s.coins < price) return "코인 부족";
  return { ...s, ...(n ? { start: { ...s.start!, tk: { ...s.start!.tk, [i.kind]: n - 1 } } } : null), coins: s.coins - price, packs: s.packs + 1, offer: { issue: key, ids: three(left, r).map((c) => c.id) } };
}
export function takeForm(s: Save, d: Data, i: number): { save: Save; card: Card } | null {
  const c = d.byId.get(s.offer?.ids[i] ?? ""); if (!c) return null; const { offer: _, ...rest } = s;
  const own = { ...s.own }, x = stack(own, c, () => ({ n: 1, at: s.day, ovr: c.ovr }));            // 특별판도 그 선수의 한 장 — FINISH 가 오르면 보상도 같이. 펼쳐 둔 사이 TONIGHT 선정으로 먼저 받은 카드여도 한 장으로 센다(낸 코인이 헛되지 않게)
  return { card: c, save: { ...rest, coins: s.coins + x.coin, own, fresh: [c.id, ...s.fresh].slice(0, 80) } };
}
/** TONIGHT 에서 고른 선수가 바로 그 경기로 베스트에 뽑히면 특별판을 그냥 준다(SCOUTED). 한 번 고른 카드로 한 번만. */
export function scouted(s: Save, d: Data): Save {
  const t = s.tn; if (!t || !d.issues.length) return s; const own = { ...s.own }; let coins = s.coins; const got: string[] = [];
  const picks = t.picks.map((p) => {
    const m = p.res?.[p.me]; if (p.sp || !m) return p; const day = m.ko.slice(0, 10), id = p.trio[p.me].id, i = d.issues.find((x) => x.from <= day && day <= x.to && x.kind === "form" && x.cards.some((c) => pidOf(c.id) === id)); if (!i) return p;
    const c = i.cards.find((x) => pidOf(x.id) === id)!; if (got.includes(c.id)) return { ...p, sp: c.id }; const x = stack(own, c, () => ({ n: 1, at: s.day, ovr: c.ovr, via: "tn" as const })); coins += x.had ? AGAIN : x.coin; if (!x.had) got.push(c.id); return { ...p, sp: c.id }; });
  return picks.some((p, i) => p !== t.picks[i]) ? { ...s, own, coins, gift: [...(s.gift ?? []), ...got], fresh: [...got, ...s.fresh].slice(0, 80), tn: { ...t, picks } } : s;
}
