import type { Role } from "../xi";
import { cutsOf, type Cuts } from "./tactics";

/** 카드 한 장 = 실제 선수 한 명. OVR·자리·소속은 사이트 값 그대로(매일 바뀐다). g·a = 90분당 득점·도움(골 넣은 선수를 고르는 무게). */
export type Card = { id: string; name: string; club: string; lg: string; ovr: number; pos: Role; at: Partial<Record<Role, number>>; age: number; nat: string; photo: string; g: number; a: number; /** 능력 여섯 가지가 OVR 에서 벗어난 정도(tactics.AB 순서) — 세부 기록이 없으면 0 */ ab?: number[] | 0; /** 능력의 포지션 차이(0 이하, tactics.AB 순서) — 서버가 모든 필드 선수를 한 줄로 세워 잰 값, 화면에만 쓴다 */ lv?: number[] | 0; /** 성향(lib/arena/dna) — 기록이 없으면 0 · 새 경기 엔진만 쓴다 */ dna?: number[] | 0; /** 체력(서버 src/arena_stamina) — [값 5~95(50 = 같은 자리 평균), 잰 선발 수, 끝까지 뛴 수]. 기록이 없으면 0 · 새 경기 엔진만 쓴다 */ st?: [number, number, number] | 0; /** 특별판 — HOT FORM(주간)·MONTHLY(월간) */ sp?: Sp; /** OVR 이력 — [2026-10-14 부터 며칠째, OVR] 바뀐 날만 */ h?: [number, number][]; /** 잠재력 — 자리만(서버가 보내지 않는다, ovr.ts) */ pot?: number };
/** 특별판에 담긴 그때의 기록 — 발행한 뒤로 바뀌지 않는다. base = 그때 OVR, up = 더한 값, rank/of = 같은 자리 순위, pic = 특별판만의 사진(없으면 평소 사진). */
export type Sp = { kind: "form" | "month"; issue: string; tag: string; from: string; to: string; pid: string; first: boolean; role: string; base: number; up: number; r: number; g: number; a: number; cs: number; n: number; min: number; opp: string; ha: string; on: string; rank: number; of: number; avg: number | null; pic?: string };
export type Issue = { key: string; kind: Sp["kind"]; tag: string; from: string; to: string; at: string; of: number; cards: Card[] };
export type Style = "press" | "possession" | "counter" | "balanced";
/** 구단 성향 — 리그 안 순위 1~99. 재료가 없는 축은 빠져 있다(src/arena_pool.dna). */
export type Dna = Partial<Record<"poss" | "press" | "line" | "direct" | "wide" | "set", number>>;
export type Club = { team: string; league: string; logo: string; color: string; formation: string; ovr: number; style: Style; dna?: Dna; xi: { /** 선수 번호 — 옛 배포본에는 없다 */ id?: string; name: string; role: Role; x: number; y: number; ovr: number; photo: string }[]; /** 벤치 — 선수 번호 일곱(지금 뛸 수 있는 그 구단 선수) */ bench?: string[] };
export type Data = { /** 카드 목록 — 팩에서 나오는 선수(OVR 72+) */ cards: Card[]; /** 경기에 설 수 있는 선수 — 목록 + 특별판 + 필요할 때 받은 목록 밖의 선수(men.ts) */ byId: Map<string, Card>; /** 이름|구단 → 카드 — 선발에 번호가 없던 옛 배포본에서만 */ byName: Map<string, Card>; clubs: Club[]; /** 성향 → 다이얼 경계(상대로 나오는 구단끼리) */ cuts?: Cuts; crests: Record<string, [string, string]>; /** 특별판 — 새 호가 앞 */ issues: Issue[]; /** Card.h 의 0일 */ h0: string; /** 자료를 만든 날 — 새로 못 만들어 지난번 것이 온 때만 */ old?: string };
type RawSp = Omit<Sp, "kind" | "issue" | "tag" | "from" | "to" | "pid" | "base"> & { id: string; name: string; club: string; lg: string; pos: Role; at: Card["at"]; age: number; nat: string; photo: string; ovr: number };
type Raw = { fields: string[]; players: unknown[][]; clubs: Club[]; crests: Data["crests"]; h0?: string; old?: string; issues?: (Omit<Issue, "cards"> & { cards: RawSp[] })[] };
/** 카드 번호 → 선수. 특별판은 '호:선수' — 같은 선수는 한 경기에 한 장만 나선다. */
export const pidOf = (id: string) => id.slice(id.indexOf(":") + 1);
/** 특별판에 붙는 지금 선수의 것 — 능력·성향·체력·90분당 기록. 숫자는 발행 때 값과 지금 값 중 높은 쪽. */
export const revive = (c: Card, live: Card): Pick<Card, "age" | "g" | "a" | "h" | "ab" | "lv" | "dna" | "st" | "ovr" | "at"> => ({ age: live.age, g: live.g, a: live.a, h: live.h, ab: live.ab, lv: live.lv, dna: live.dna, st: live.st, ovr: Math.max(c.ovr, live.ovr), at: Object.fromEntries(([...new Set([...Object.keys(c.at), ...Object.keys(live.at)])] as Role[]).map((k) => [k, Math.max(c.at[k] ?? 0, live.at[k] ?? 0)])) });
/** 특별판 — 발행 때 숫자(그때 OVR + 더한 값)는 그대로, 지금 OVR 이 더 높으면 지금 값. 90분당 득점·도움은 지금 선수의 것. */
function special({ cards: _, ...i }: Omit<Issue, "cards"> & { cards: RawSp[] }, x: RawSp, live?: Card): Card {
  const { id, name, club, lg, pos, at, age, nat, photo, ovr, ...rec } = x, c: Card = { id: `${i.key}:${id}`, name, club, lg, pos, age, nat, photo, g: .08, a: .08, ovr: ovr + x.up, at: Object.fromEntries((Object.keys(at) as Role[]).map((k) => [k, at[k]! + x.up])), sp: { ...rec, kind: i.kind, issue: i.key, tag: i.tag, from: i.from, to: i.to, pid: id, base: ovr } };
  return live ? { ...c, ...revive(c, live) } : c;
}
/** 서버의 한 줄(fields 순서) → 카드. */
export const cardsOf = (fields: string[], rows: unknown[][]): Card[] => rows.map((r) => Object.fromEntries(fields.map((f, i) => [f, r[i]])) as unknown as Card);
export function parse(x: Raw): Data {
  const cards = cardsOf(x.fields, x.players);
  const byId = new Map(cards.map((c) => [c.id, c])), issues = (x.issues ?? []).map((i): Issue => ({ ...i, cards: i.cards.map((c) => special(i, c, byId.get(c.id))) })).sort((a, b) => b.to.localeCompare(a.to)); for (const i of issues) for (const c of i.cards) byId.set(c.id, c);
  return { cards, clubs: x.clubs, cuts: cutsOf(x.clubs ?? []), crests: x.crests ?? {}, issues, h0: x.h0 ?? "", old: x.old, byId, byName: new Map(cards.map((c) => [`${c.name}|${c.club}`, c])) };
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
/** 체력 — 화면과 엔진이 같이 쓰는 값. 기록이 없으면 같은 자리 평균 50, 선발 10경기 미만은 추정. */
export const legsOf = (c: Pick<Card, "st">) => { const [v, n, all] = c.st || [50, 0, 0]; return { v, n, all, est: n < 10 }; };
