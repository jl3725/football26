import type { Save } from "./store";
import type { Sp } from "./types";

// 창단 목표 — 처음 시작한 구단이 한 번만 받는 보상. 경기 보상과는 따로, 다섯 가지를 다 하면 500 코인(STAR PACK 한 번).
// 방문 보상 — 들어온 날을 센다(연속이 아니어도 됨 — 하루 쉬었다고 처음으로 돌아가지 않는다). 3일째 HOT FORM, 7일째 MONTHLY XI 무료 개봉권 한 장씩.
// 값은 실제 카드로 한 달을 돌려 정했다(2026-12-30, scripts/arena-check.cjs 의 '창단 목표').
export type Start = { got: string[]; /** 들어온 날 수 */ days: number; /** 마지막으로 센 날 */ at: string; /** 선발을 직접 바꾼 적 */ xi?: boolean; /** 무료 개봉권 */ tk?: Partial<Record<Sp["kind"], number>> };
const games = (s: Save) => [s.rec, ...s.past.map((p) => p.rec)].reduce((n, r) => ({ n: n.n + r.w + r.d + r.l, w: n.w + r.w }), { n: 0, w: 0 });
export type Goal = { id: string; en: string; ko: string; coin: number; need: number; at: (s: Save) => number; to: "club" | "squad" | "tonight" | "match" };
export const GOALS: Goal[] = [
  { id: "club", en: "FOUND YOUR CLUB", ko: "구단 이름과 문장 정하기", coin: 100, need: 1, at: (s) => +!!s.club, to: "club" },
  { id: "xi", en: "PICK YOUR XI", ko: "스쿼드에서 선발이나 포메이션 바꾸기", coin: 50, need: 1, at: (s) => +!!s.start?.xi, to: "squad" },
  { id: "win", en: "FIRST WIN", ko: "첫 승리", coin: 100, need: 1, at: (s) => games(s).w, to: "match" },
  { id: "three", en: "THREE MATCHES", ko: "경기 세 번 치르기", coin: 150, need: 3, at: (s) => games(s).n, to: "match" },
  { id: "night", en: "TONIGHT TRIO", ko: "TONIGHT 카드 세 장 고르기", coin: 100, need: 3, at: (s) => s.tn?.picks.length ?? 0, to: "tonight" },
];
export const VISITS: { id: string; day: number; kind: Sp["kind"] }[] = [{ id: "v3", day: 3, kind: "form" }, { id: "v7", day: 7, kind: "month" }];
export const startOf = (s: Save): Start => s.start ?? { got: [], days: 0, at: "" };
/** 날이 바뀌어 들어온 때 한 번 — 시계를 거꾸로 돌린 날은 세지 않는다. */
export const visit = (s: Save, day: string): Start => { const x = startOf(s); return day > x.at && x.days < VISITS[VISITS.length - 1].day ? { ...x, days: x.days + 1, at: day } : x; };
export const ticket = (s: Save, kind: Sp["kind"]) => s.start?.tk?.[kind] ?? 0;
/** 지금 받을 수 있는 보상. */
export const ready = (s: Save) => { const x = startOf(s); return { goals: GOALS.filter((g) => !x.got.includes(g.id) && g.at(s) >= g.need), visits: VISITS.filter((v) => !x.got.includes(v.id) && x.days >= v.day) }; };
export const over = (s: Save) => { const x = startOf(s); return [...GOALS, ...VISITS].every((g) => x.got.includes(g.id)); };
/** 받기 — 다 한 것만, 한 번만. */
export function claim(s: Save, id: unknown): { save: Save; coin: number } | string {
  const r = ready(s), g = r.goals.find((x) => x.id === id), v = r.visits.find((x) => x.id === id), x = startOf(s); if (!g && !v) return "아직 받을 수 없는 보상";
  const tk = v ? { ...x.tk, [v.kind]: ticket(s, v.kind) + 1 } : x.tk; return { coin: g?.coin ?? 0, save: { ...s, coins: s.coins + (g?.coin ?? 0), start: { ...x, got: [...x.got, String(id)], ...(tk ? { tk } : null) } } };
}
export const okStart = (x: unknown): boolean => { const s = x as Start, n = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= 0; return !!s && typeof s === "object" && Array.isArray(s.got) && s.got.every((g) => typeof g === "string") && n(s.days) && typeof s.at === "string" && (s.tk === undefined || (!!s.tk && typeof s.tk === "object" && Object.values(s.tk).every(n))); };
