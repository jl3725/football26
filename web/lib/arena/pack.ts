import { LINE } from "../xi";
import { pick, weighted, type Rng } from "./rng";
import { TIERS, tierOf, type Card, type Tier } from "./types";

// 카드팩 — 돈으로 사는 길은 없다(경기에서 번 코인만). 확률은 화면(팩 ⓘ)에 이 표 그대로 보여 준다.
// 값은 실제 선수 분포로 30일을 돌려 정했다(2026-12-28): 첫 90+ 가운데값 13일, 30일 안 83%, 선발 평균 78 → 87.6.
// TONIGHT PACK(하루 세 장 + 등급 코인)이 더해진 뒤: 첫 90+ 가운데값 8일 안팎, 선발 평균 88.5(2026-12-29, scripts/arena-check.cjs 3번).
export const ODDS: Record<Tier, number> = { world: 0.7, elite: 4.5, star: 14, regular: 36, squad: 44.8 };
export const PRICE = 500, PITY = 10, PACK = 5;
/** 겹친 카드를 바꿔 주는 코인. */
export const DUP: Record<Tier, number> = { world: 500, elite: 150, star: 50, regular: 20, squad: 10 };
const inTier = (cards: Card[], k: Tier) => cards.filter((c) => tierOf(c.ovr).key === k);

export function draw(cards: Card[], r: Rng, floor?: Tier): Card {
  const end = floor ? TIERS.findIndex((t) => t.key === floor) : TIERS.length - 1, ts = TIERS.slice(0, end + 1).filter((t) => inTier(cards, t.key).length);
  return pick(inTier(cards, weighted(ts, (t) => ODDS[t.key], r).key), r);
}
/** 다섯 장 — premium 은 한 장이 82+ 확정. miss = 86+ 없이 연 팩 수(이번 팩까지 PITY 개째면 한 장이 86+ 확정). 한 팩 안에서는 겹치지 않는다. */
export function openPack(cards: Card[], r: Rng, premium: boolean, miss: number): { cards: Card[]; miss: number } {
  const out: Card[] = [], sure: Tier | undefined = miss + 1 >= PITY ? "elite" : premium ? "star" : undefined;
  while (out.length < PACK) { const c = draw(cards, r, out.length === PACK - 1 && !(sure && out.some((x) => x.ovr >= TIERS.find((t) => t.key === sure)!.min)) ? sure : undefined); if (!out.some((x) => x.id === c.id)) out.push(c); }
  return { cards: out.sort((a, b) => a.ovr - b.ovr), miss: out.some((c) => c.ovr >= 86) ? 0 : miss + 1 };
}
/** 처음 받는 18명 — 자리마다 고르게(GK 2 · 수비 6 · 미드필더 5 · 공격 5), 한 명은 스타(82~85). 바로 11명을 짤 수 있다. */
export function starter(cards: Card[], r: Rng): Card[] {
  const out: Card[] = [], line = (c: Card) => LINE[c.pos], base = cards.filter((c) => c.ovr <= 80), add = (xs: Card[]) => { const ys = xs.filter((c) => !out.includes(c)); if (ys.length) out.push(pick(ys, r)); };
  add(cards.filter((c) => c.ovr >= 82 && c.ovr <= 85 && line(c) !== "GK"));
  const star = out[0], need: [string[], number][] = [[["GK"], 2], [["LB"], 1], [["RB"], 1], [["CB"], 4], [["DM"], 2], [["CM"], 2], [["AM"], 1], [["LW"], 1], [["RW"], 1], [["ST"], 2]];
  for (const [pos, n] of need) for (let i = out.filter((c) => c === star && pos.includes(c.pos)).length; i < n; i++) add(base.filter((c) => pos.includes(c.pos)));
  while (out.length < 18) add(base.filter((c) => line(c) === "ATT" || line(c) === "MID"));
  return out.slice(0, 18).sort((a, b) => a.ovr - b.ovr);
}
