import type { Role } from "../xi";

/** 카드 한 장 = 실제 선수 한 명. OVR·자리·소속은 사이트 값 그대로(매일 바뀐다). g·a = 90분당 득점·도움(골 넣은 선수를 고르는 무게). */
export type Card = { id: string; name: string; club: string; lg: string; ovr: number; pos: Role; at: Partial<Record<Role, number>>; age: number; nat: string; photo: string; g: number; a: number };
export type Style = "press" | "possession" | "counter" | "balanced";
export type Club = { team: string; league: string; logo: string; color: string; formation: string; ovr: number; style: Style; xi: { name: string; role: Role; x: number; y: number; ovr: number; photo: string }[] };
export type Data = { cards: Card[]; byId: Map<string, Card>; byName: Map<string, Card>; clubs: Club[]; crests: Record<string, [string, string]> };
type Raw = { fields: string[]; players: unknown[][]; clubs: Club[]; crests: Data["crests"] };
export function parse(x: Raw): Data {
  const cards = x.players.map((r) => Object.fromEntries(x.fields.map((f, i) => [f, r[i]])) as unknown as Card);
  return { cards, clubs: x.clubs, crests: x.crests ?? {}, byId: new Map(cards.map((c) => [c.id, c])), byName: new Map(cards.map((c) => [`${c.name}|${c.club}`, c])) };
}

export const STYLE: Record<Style, { en: string; ko: string; beats?: Style }> = {
  press: { en: "HIGH PRESS", ko: "전방 압박", beats: "possession" }, possession: { en: "POSSESSION", ko: "점유", beats: "counter" },
  counter: { en: "COUNTER", ko: "역습", beats: "press" }, balanced: { en: "BALANCED", ko: "균형" } };
/** 등급 이름·범위 — 카드 재질(lib/ui futTier)과 같은 경계에 82·77 만 더 나눈다. */
export const TIERS = [
  { key: "world", en: "WORLD CLASS", ko: "월드클래스", min: 90, max: 199 }, { key: "elite", en: "ELITE", ko: "엘리트", min: 86, max: 89 },
  { key: "star", en: "STAR", ko: "스타", min: 82, max: 85 }, { key: "regular", en: "REGULAR", ko: "주전급", min: 77, max: 81 },
  { key: "squad", en: "SQUAD", ko: "스쿼드", min: 0, max: 76 }] as const;
export type Tier = (typeof TIERS)[number]["key"];
export const tierOf = (ovr: number) => TIERS.find((t) => ovr >= t.min)!;
