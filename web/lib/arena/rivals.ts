import { FORMATIONS } from "../xi";
import type { Man, Side } from "./engine";
import { hash, pick, rng } from "./rng";
import { slotsOf, type Form } from "./shape";
import { autoXI, bestShape, links, mean, slotOvr } from "./squad";
import { styleOf, tacFrom, tacOf, type Tac } from "./tactics";
import type { Card, Club, Data, Dna, Style } from "./types";

/** 오늘의 상대 — club = 실제 구단의 이번 시즌 최다 선발, stars = 그 나라 최고 선수 11명(구단 전력을 넘어선 스쿼드의 HARD 상대). */
export type Rival = { kind: "club" | "stars" | "nemesis"; name: string; league: string; /** THE NEMESIS 의 준비 — 전부 이쪽 카드(nemesis.ts) */ set?: { form: string; xi: string[]; bench: string[]; tac: Tac } };
/** 경기 칸 번호 — 0 · 1 · 2 는 오늘의 세 경기, 3 은 한 주에 하나인 THE NEMESIS. */
export const NM = 3;
/** 이쪽 카드로 짠 상대의 모습 — 실제 구단이 아니라 색과 문장을 정해 둔다. */
export const DARK = { color: "#c6d0e0", crest: "/arena/nemesis.svg", note: "보유 카드로 짠 팀" } as const;
export type Foe = Rival & { crest: string; color: string; formation: string; ovr: number; style: Style; note: string; side: Side; xy: [number, number][]; /** 구단 성향(데이터) — 국가 올스타는 없다 */ dna?: Dna; /** 구단의 벤치 — 서버가 고른 선수 번호 */ bench?: string[]; tac: Tac };
const HUE = ["#c8102e", "#1f5fbf", "#0b7a4b", "#d98a1f", "#7a3fb0", "#0e7c86", "#b8336a", "#4a5a78"], NATS = 14, WORLD = "World XI";
/** 세 상대의 자리 — 상대 OVR − 가진 카드로 짤 수 있는 최고 전력. 새 엔진으로 잰 'OVR 차 → 승률'에서 EASY 70% · EVEN 40% · HARD 22%(무승부까지 센 전체 경기, 전술을 안 바꾸는 이용자와 고르는 이용자의 가운데)가 되는 차.
 *  손으로 고치지 않는다: 엔진을 바꾸면 scripts/arena-fit.cjs 다음에 scripts/arena-difficulty.cjs --write. 상대의 능력치는 어느 난이도에서도 그대로다. */
export const GAP = [-5.5, -0.6, 3.3];

/** 나라별 올스타 — 자리가 채워지는 나라만. 4-3-3 고정(고르는 계산을 가볍게). */
export function nations(cards: Card[]): { name: string; xi: Card[]; ovr: number }[] {
  const by = new Map<string, Card[]>(); for (const c of cards) if (c.nat) { const g = by.get(c.nat); if (g) g.push(c); else by.set(c.nat, [c]); }
  const all = [...by].filter(([, g]) => g.length >= 16 && g.some((c) => c.pos === "GK")).map(([name, g]) => {
    const pool = [...g.filter((c) => c.pos === "GK").slice(0, 2), ...g.filter((c) => c.pos !== "GK").slice(0, 34)], id = new Map(pool.map((c) => [c.id, c])), xi = autoXI(pool, "4-3-3").map((x) => id.get(x ?? "")!).filter(Boolean);
    return { name, xi, ovr: mean(xi, "4-3-3") }; }).filter((n) => n.xi.length === 11).sort((a, b) => b.ovr - a.ovr).slice(0, NATS);
  const pool = [...cards.filter((c) => c.pos === "GK").slice(0, 2), ...cards.filter((c) => c.pos !== "GK").slice(0, 60)], id = new Map(pool.map((c) => [c.id, c])), xi = autoXI(pool, "4-3-3").map((x) => id.get(x ?? "")!).filter(Boolean);
  return xi.length === 11 ? [{ name: WORLD, xi, ovr: mean(xi, "4-3-3") }, ...all] : all;                                      // 맨 위 = 전 세계 최고 11명
}
/** 그날의 세 상대 — GAP 만큼 떨어진 높이에서 가까운 여섯 팀 가운데 날짜로 하나씩. 그 높이에 구단이 셋도 없으면(맨 위가 그렇다) 국가 올스타까지. HARD 부터 고른다: 스쿼드가 셀수록 남은 강팀이 적다. */
export function dayRivals(d: Data, mine: Card[], day: string): Rival[] {
  const f = bestShape(mine), id = new Map(mine.map((c) => [c.id, c])), me = mean(autoXI(mine, f).map((x) => id.get(x ?? "") ?? null), f), r = rng(hash(`${day}|rivals`)), out: (Rival & { ovr: number })[] = [];
  [...GAP].reverse().forEach((g) => {
    const t = me + g, stars = d.clubs.filter((c) => Math.abs(c.ovr - t) <= 1).length < 3 ? nations(d.cards) : [];
    const near: (Rival & { gap: number; ovr: number })[] = [...d.clubs.map((c) => ({ kind: "club" as const, name: c.team, league: c.league, ovr: c.ovr, gap: Math.abs(c.ovr - t) })), ...stars.map((n) => ({ kind: "stars" as const, name: n.name, league: "", ovr: n.ovr, gap: Math.abs(n.ovr - t) }))]
      .filter((c) => !out.some((o) => o.name === c.name)).sort((a, b) => a.gap - b.gap), pool = near.filter((c) => c.gap <= near[0].gap + 1).slice(0, 6);
    if (pool.length) { const { kind, name, league, ovr } = pick(pool, r); out.push({ kind, name, league, ovr }); }
  });
  return out.sort((a, b) => a.ovr - b.ovr).map(({ kind, name, league }) => ({ kind, name, league }));                      // EASY ≤ EVEN ≤ HARD
}
const man = (c: Card, role: Man["role"]): Man => ({ id: c.id, name: c.name, role, ovr: slotOvr(c, role), g: c.g, a: c.a, photo: c.photo, club: c.club, league: c.lg, ...(c.ab ? { ab: c.ab } : null) });
/** 내 선발 → 경기에 나갈 팀. */
export function mySide(xi: Card[], form: Form, style: Style, tac?: Tac): Side { const S = slotsOf(form); return { name: "MY XI", color: "#ff4d5e", style, tac: tacOf({ style, tac }), bonus: links(xi).bonus, xi: xi.map((c, i) => man(c, S[i].role)) }; }
/** 성향을 다이얼로 — 구단은 데이터(리그 안 순위), 재료가 없는 축과 국가 올스타는 선발 11명의 능력 분포에서. */
const dress = (s: Side, dna?: Dna, cut?: Data["cuts"]): Side => { const tac = tacFrom(dna, s, cut); return { ...s, tac, style: styleOf(tac).style }; };
export const clubAt = (d: Pick<Data, "clubs">, v: Pick<Rival, "name" | "league">): Club | undefined => d.clubs.find((x) => x.team === v.name && x.league === v.league) ?? d.clubs.find((x) => x.team === v.name);
export function foeOf(d: Data, v: Rival): Foe | null {
  if (v.kind === "nemesis") {
    const n = v.set, xi = (n?.xi ?? []).flatMap((x) => { const c = d.byId.get(x); return c ? [c] : []; }); if (!n || xi.length !== 11) return null; const style = styleOf(n.tac).style;
    return { ...v, crest: DARK.crest, color: DARK.color, formation: n.form, ovr: Math.round(mean(xi, n.form) * 10) / 10, style, tac: n.tac, note: DARK.note, xy: slotsOf(n.form).map((s) => [s.x, s.y]), side: { ...mySide(xi, n.form, style, n.tac), name: v.name, color: DARK.color, logo: DARK.crest } };
  }
  if (v.kind === "stars") {
    const n = nations(d.cards).find((x) => x.name === v.name); if (!n) return null; const color = HUE[hash(v.name) % HUE.length], side = dress({ name: v.name, color, style: "balanced", bonus: 0, xi: n.xi.map((c, i) => man(c, FORMATIONS["4-3-3"][i].role)) });
    return { ...v, crest: "", color, formation: "4-3-3", ovr: Math.round(n.ovr * 10) / 10, style: side.style, tac: side.tac!, note: v.name === WORLD ? "전체 최고 11명" : "국가 최고 11명", xy: FORMATIONS["4-3-3"].map((s) => [s.x, s.y]), side };
  }
  const c = clubAt(d, v); if (!c) return null;
  const xi = c.xi.map((m): Man => { const k = (m.id ? d.byId.get(m.id) : undefined) ?? d.byName.get(`${m.name}|${c.team}`); return { id: k?.id, name: m.name, role: m.role, ovr: m.ovr, g: k?.g ?? 0.06, a: k?.a ?? 0.06, photo: m.photo, club: c.team, league: c.league, ...(k?.ab ? { ab: k.ab } : null) }; });
  const side = dress({ name: c.team, color: c.color, logo: c.logo, style: c.style, bonus: 0, xi }, c.dna, d.cuts);
  return { ...v, league: c.league, crest: c.logo, color: c.color, formation: c.formation, ovr: c.ovr, style: side.style, tac: side.tac!, dna: c.dna, note: "이번 시즌 가장 자주 쓴 선발", xy: c.xi.map((m) => [m.x, m.y]), side, ...(c.bench ? { bench: c.bench } : null) };
}
/** 교체 — 그 자리에 들어온 선수의 그 자리 OVR. */
export const swap = (s: Side, subs: [number, string][], d: Data): Side => ({ ...s, xi: s.xi.map((m, i): Man => { const id = subs.find((x) => x[0] === i)?.[1], c = id ? d.byId.get(id) : undefined; return c ? { id: c.id, name: c.name, role: m.role, ovr: slotOvr(c, m.role), g: c.g, a: c.a, photo: c.photo, club: c.club, league: c.lg, sub: true, ...(c.ab ? { ab: c.ab } : null) } : m; }) });
