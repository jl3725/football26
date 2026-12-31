import { DUP } from "./pack";
import { pidOf, tierOf, type Card, type Tier } from "./types";

// FINISH — 같은 선수의 카드가 모일수록 그 카드가 더 좋게 만들어진다. OVR 은 사이트 값 그대로라 손대지 않는다(강해지는 것이 아니라 귀해지는 것).
// 세는 단위는 선수 — LIVE 와 특별판(HOT FORM·MONTHLY)을 한데 세고, 오른 단계는 그 선수의 모든 판에 같이 보인다. 특별판만 겹치는 일은 거의 없어 따로 세면 영영 오르지 않는다.
// 단계는 저장하지 않고 own[id].n(뽑힌 횟수)에서 센다: 예전 저장본도 그대로 열리고, 모아 둔 만큼 바로 오른다.
export type Fin = 0 | 1 | 2 | 3;
export const FINISH = [
  { en: "STANDARD", ko: "기본", what: "처음 받은 카드" },
  { en: "FOIL", ko: "포일", what: "재질 색 포일 바탕과 새긴 안쪽 선" },
  { en: "HOLO", ko: "홀로그램", what: "각도마다 색이 갈리는 홀로그램 필름" },
  { en: "SIGNATURE", ko: "시그니처", what: "진주 이름판과 바탕의 대형 이름" }] as const;
export const LAST = 3;
/** 단계마다 필요한 장수(처음 한 장 포함). 한 선수가 나올 확률은 어느 등급이든 비슷하다(한 장에 0.06~0.09%) — 낮은 등급은 사람이 많아 겹치는 카드도 그만큼 많고, 90+ 는 열두 명뿐이라 짧게.
    값은 실제 카드 1,371장으로 돌려 정했다(2026-12-31, 날마다 무료 팩·TONIGHT 세 장·세 경기를 다 하는 사람 60명): 첫 FOIL 3일 · 첫 HOLO 17일 · 첫 SIGNATURE 55일,
    30일에 FOIL 이상 44 · HOLO 이상 5장, 90일에 FOIL 이상 302 · HOLO 이상 94 · SIGNATURE 6장. 한 해면 다섯 등급 모두 SIGNATURE 가 나온다. 속도는 scripts/arena-check.cjs 3번이 지킨다. */
export const NEED: Record<Tier, readonly [number, number, number]> = { world: [2, 3, 4], elite: [2, 3, 4], star: [2, 3, 5], regular: [2, 3, 6], squad: [2, 3, 6] };
/** 단계에 오를 때 받는 코인 — 전환 코인(DUP)의 몇 배. 겹친 카드가 곧장 코인이 되지 않는 대신 여기서 돌려받아, 팩을 여는 속도는 전과 같다. */
export const STEP_PAY = [0, 1, 1, 3] as const;

export type Print = { /** 지금까지 모은 장수 */ n: number; f: Fin; need: readonly number[]; /** 다음 단계까지 남은 장수(마지막 단계면 0) */ left: number };
type Own = { n: number; ovr: number };
const read = (n: number, ovr: number): Print => { const need: readonly number[] = NEED[tierOf(ovr).key], f = need.filter((x) => n >= x).length as Fin; return { n, f, need, left: f < LAST ? need[f] - n : 0 }; };
/** 가진 카드 전부의 단계 — 카드 번호로 찾는다. 기준 등급은 그 선수를 받은 때의 OVR 가운데 가장 높은 것: 나중에 OVR 이 내려가도 단계는 내려가지 않는다. */
export function prints(own: Record<string, Own>): Map<string, Print> {
  const by = new Map<string, Own>(); for (const [id, o] of Object.entries(own)) { const p = pidOf(id), x = by.get(p); by.set(p, x ? { n: x.n + o.n, ovr: Math.max(x.ovr, o.ovr) } : o); }
  const at = new Map([...by].map(([p, x]) => [p, read(x.n, x.ovr)])); return new Map(Object.keys(own).map((id) => [id, at.get(pidOf(id))!]));
}
export function printOf(own: Record<string, Own>, id: string): Print | null {
  const p = pidOf(id); let n = 0, ovr = 0; for (const k of Object.keys(own)) if (k.endsWith(p) && pidOf(k) === p) { n += own[k].n; ovr = Math.max(ovr, own[k].ovr); } return n ? read(n, ovr) : null;
}
export type Added = { /** 이 카드를 이미 가지고 있었나 */ had: boolean; /** 받기 전(없던 선수면 null)과 받은 뒤 */ was: Print | null; now: Print; coin: number };
/** 카드 한 장 받기 — 어느 길(팩·TONIGHT·특별판)로든 여기 하나. 겹치면 장수가 오르고, 단계에 오르면 한 번 보상, 마지막 단계 뒤로는 전부 코인. own 은 그 자리에서 바뀐다(부르는 쪽이 복사본을 준다). */
export function stack<O extends Own>(own: Record<string, O>, c: Card, make: () => O): Added {
  const was = printOf(own, c.id), had = own[c.id]; own[c.id] = had ? { ...had, n: had.n + 1 } : make();
  const now = printOf(own, c.id)!, k = tierOf(c.ovr).key; let coin = 0;
  if (was) { if (had && was.f === LAST) coin = DUP[k]; else for (let f = was.f + 1; f <= now.f; f++) coin += Math.round(DUP[k] * STEP_PAY[f]); }
  return { had: !!had, was, now, coin };
}
