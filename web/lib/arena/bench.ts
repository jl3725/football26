import { assign, LINE, type Role } from "../xi";
import type { Man } from "./engine";
import { slotOvr, solo } from "./squad";
import { pidOf, type Card } from "./types";

// 벤치 — 일곱 명. 정해 두지 않은 자리는 자리별로 가장 나은 카드가 채운다(골키퍼 한 명 · 수비 · 중원 · 측면 · 공격이 고루).
// 교체는 한 경기에 다섯 명까지, 벤치에서만, 나간 선수는 다시 못 들어온다. 운영 경기는 하프타임에, 새 엔진은 경기 중에도.
export const BENCH = 7;
const COVER: Role[][] = [["GK"], ["CB"], ["LB", "RB"], ["DM", "CM"], ["CM", "AM"], ["LW", "RW"], ["ST"]];
const ORDER: Record<string, number> = { GK: 0, DEF: 1, MID: 2, ATT: 3 };
/** 지금 벤치 — own = 가진 카드, xi = 선발, saved = 정해 둔 벤치(카드 번호, 빈칸은 null). 선발에 올라간 선수와 없는 카드는 빼고, 빈칸은 채운다. */
export function benchOf(own: Card[], xi: (string | null)[], saved?: (string | null)[]): (Card | null)[] {
  const used = new Set(xi.flatMap((x) => (x ? [pidOf(x)] : []))), by = new Map(own.map((c) => [c.id, c])), out: (Card | null)[] = Array(BENCH).fill(null);
  (saved ?? []).slice(0, BENCH).forEach((id, i) => { const c = id ? by.get(id) : undefined; if (c && !used.has(pidOf(c.id))) { out[i] = c; used.add(pidOf(c.id)); } });
  const holes = out.flatMap((c, i) => (c ? [] : [i])), pool = solo(own).filter((c) => !used.has(pidOf(c.id))); if (!holes.length || !pool.length) return out;
  // 이미 정한 선수가 맡는 자리는 빼고 남은 자리부터 — 정한 선수마다 가장 어울리는 묶음 하나를 지운다
  const fit = (c: Card, rs: Role[]) => Math.max(...rs.map((r) => (r === "GK" && c.pos !== "GK" ? c.ovr - 40 : slotOvr(c, r)))), left = COVER.map((r, i) => ({ r, i }));
  for (const c of out) if (c) { let b = -1, v = -1e9; left.forEach((x, k) => { const q = fit(c, x.r) - (x.r[0] === "GK" && c.pos !== "GK" ? 99 : 0); if (q > v) { v = q; b = k; } }); left.splice(b, 1); }
  const top = [...pool].sort((p, q) => q.ovr - p.ovr), few = [...new Set([...top.slice(0, 40), ...top.filter((c) => c.pos === "GK").slice(0, 2)])], cand = few.length >= holes.length ? few : [...few, ...Array(holes.length - few.length).fill(null)] as (Card | null)[];
  const pick = assign(left.slice(0, holes.length).map((x) => cand.map((c) => (c ? -fit(c, x.r) : 0)))).map((i) => cand[i] ?? null);
  if (!saved) return pick.filter((c): c is Card => !!c).sort((p, q) => ORDER[LINE[p.pos]] - ORDER[LINE[q.pos]] || q.ovr - p.ovr).concat(Array(BENCH).fill(null) as never[]).slice(0, BENCH);
  holes.forEach((h, k) => { out[h] = pick[k] ?? null; }); return out;
}
/** 새 엔진에 넘기는 벤치 — 어느 자리에 들어가도 그 자리 OVR 을 알 수 있게 전부 적어 둔다(일꾼 스레드에는 카드표가 없다). */
export type Sub = { m: Man; v: Record<Role, number> };
const ROLES: Role[] = ["GK", "LB", "CB", "RB", "DM", "CM", "AM", "LW", "RW", "ST"];
export const subOf = (c: Card): Sub => ({ m: { id: c.id, name: c.name, role: c.pos, ovr: c.ovr, g: c.g, a: c.a, photo: c.photo, club: c.club, league: c.lg, sub: true, ...(c.ab ? { ab: c.ab } : null), ...(c.dna ? { dna: c.dna } : null), ...(c.st ? { st: c.st[0] } : null) }, v: Object.fromEntries(ROLES.map((r) => [r, slotOvr(c, r)])) as Record<Role, number> });
/** 그 자리에 들어간 모습. */
export const into = (b: Sub, role: Role): Man => ({ ...b.m, role, ovr: b.v[role] });
