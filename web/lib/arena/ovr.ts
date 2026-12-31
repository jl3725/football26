import type { Own } from "./store";
import type { Card } from "./types";

// 한 선수의 네 숫자 — 어디서든 여기로만 읽는다. 육성(훈련)과 잠재력은 아직 없는 기능이라 자리만 있다: 화면에 적지 않고, 경기에도 더하지 않는다.
export type Ovrs = { /** REAL — 지금 카드의 OVR. 사이트 값 그대로 매일 바뀌고, 특별판은 발행 때 값 */ real: number; /** 이 구단에서 키운 만큼 — 훈련이 생기기 전에는 늘 0 */ grown: number; /** 처음 얻었을 때의 OVR — 안 가진 카드면 null */ first: number | null; /** POTENTIAL — 서버가 아직 보내지 않는다 */ pot: number | null };
/** 키울 수 있는 가장 큰 폭 — 저장본 점검(store.ts good)의 한도. */
export const GROWN = 20;
export const ovrsOf = (c: Pick<Card, "ovr" | "pot">, o?: Own): Ovrs => ({ real: c.ovr, grown: o?.tr ?? 0, first: o?.ovr ?? null, pot: c.pot ?? null });
/** 얻은 뒤로 사이트 OVR 이 움직인 폭 — 특별판은 굳은 값이라 0. */
export const moved = (c: Card, o?: Own): number => { const { real, first } = ovrsOf(c, o); return first == null || c.sp ? 0 : real - first; };
export const okGrown = (x: unknown): boolean => x === undefined || (Number.isInteger(x) && (x as number) >= 0 && (x as number) <= GROWN);
/** 브라우저 기록을 계정으로 옮길 때 — 키웠다는 값은 가져오지 않는다(브라우저에서 고쳐 적을 수 있다). */
export const raw = (o: Own): Own => { const { tr: _, ...rest } = o; return rest; };
