import { FORMATIONS, LINE } from "../xi";
import { benchOf, into, subOf } from "./bench";
import { AB, DIALS, tacOf, type Tac } from "./tactics";
import { KEEPER, TRAIT } from "./dna";
import { forecast, wdl } from "./odds";
import { mySide, NM, type Rival } from "./rivals";
import { hash } from "./rng";
import type { Man } from "./engine";
import type { Team } from "./sim";
import { autoXI, bestShape, mean, slotOvr, solo } from "./squad";
import { slotsOf } from "./shape";
import type { Live } from "./store";
import { pidOf, type Card, type Data } from "./types";
import { dress } from "./v3";

// THE NEMESIS — 이쪽이 가진 카드만으로 이쪽 선발을 이기려고 짠 상대. 한 주에 하나, 공개한 뒤에는 바뀌지 않아 이쪽이 답을 찾을 수 있다.
//   고르는 법: 포메이션 × 다이얼 81가지를 전부 예상식(odds.forecast)에 넣고, 나은 몇 개에서 벤치 카드를 한 명씩 바꿔 끼워 승률이 오르는 쪽으로. 능력치 보너스는 없다.
//   이유(why)와 단서(clue)도 같은 예상식 — 상대의 수 하나를 되돌려 놓고 승률이 얼마나 빠지는지 잰 값이라, 꾸며 낸 설명이 아니다.
export const TRIES = 3, SHY = 1.5;
/** 한 팀의 준비 — 포메이션(직접 놓은 자리는 읽지 않는다) · 카드 번호 · 다이얼. */
export type Lineup = { form: string; xi: string[]; tac: Tac };
export type Try = { gf: number; ga: number; coin: number; day: string; /** 상대가 벤치에서 꺼낸 선수 가운데 가장 잘한 선수 [카드, 골, 도움, 평점] */ pick?: [string, number, number, number] };
export type Nm = { /** 그 주의 월요일 */ wk: string; /** 상대가 보고 준비한 이쪽 선발 */ me: Lineup; /** 지금 선발이 최고 구성보다 많이 약해서 최고 구성을 상대로 준비함 */ best?: true; foe: Lineup & { bench: string[] }; games: Try[]; /** 마지막 경기를 다시 여는 재료 */ rep?: Live };
/** 지난 주들 — [월요일, 이긴 도전 차례(0 = 못 이김)]. */
export type NmLog = [string, number][];

/** 그날이 든 주의 월요일. */
export const weekOf = (day: string) => { const t = Date.parse(`${day}T00:00:00Z`); return new Date(t - ((new Date(t).getUTCDay() + 6) % 7) * 864e5).toISOString().slice(0, 10); };
export const beaten = (n: Nm) => n.games.findIndex((g) => g.gf > g.ga) + 1;
/** 더 도전할 수 있나 — 이기면 그 주는 끝. */
export const open = (n: Nm | undefined, day: string): n is Nm => !!n && n.wk === weekOf(day) && !beaten(n) && n.games.length < TRIES;
export const nmSeed = (key: string, n: Nm) => hash(`${key}|nm|${n.wk}|${n.games.length}`);
export const rivalOf = (n: Nm): Rival => ({ kind: "nemesis", name: "THE NEMESIS", league: "", set: n.foe });

const net = (a: Team, b: Team) => { const [w, , l] = wdl(forecast(a, b).goals); return w - l; }, win = (a: Team, b: Team) => wdl(forecast(a, b).goals)[0];
const TACS: Tac[] = Array.from({ length: 81 }, (_, i) => [Math.floor(i / 27) % 3, Math.floor(i / 9) % 3, Math.floor(i / 3) % 3, i % 3] as Tac);
/** 카드로 세운 팀 — 벤치까지. */
export const teamOf = (l: { form: string; xi: Card[]; tac: Tac }, own: Card[], d: Data, bench?: string[]): Team => dress(mySide(l.xi, l.form, "balanced", l.tac), slotsOf(l.form).map((s) => [s.x, s.y]), d.byId, benchOf(own, l.xi.map((c) => c.id), bench));
/** 이쪽을 이기려고 짠 팀 — me 는 지금 선발(최고 구성보다 SHY 넘게 약하면 최고 구성을 상대로 준비한다 — 일부러 약한 팀을 세워 두고 공개하지 못하게). */
export function scheme(own: Card[], me: Team, d: Data): Lineup & { bench: string[] } {
  const all = solo(own), ids = new Map(all.map((c) => [c.id, c])); type P = { form: string; xi: Card[]; tac: Tac; v: number }; const tops: P[] = [];
  for (const form of Object.keys(FORMATIONS)) {
    const xi = autoXI(all, form).map((x) => ids.get(x ?? "")!); if (xi.some((c) => !c)) continue; const t = teamOf({ form, xi, tac: TACS[0] }, all, d);
    for (const tac of TACS) tops.push({ form, xi, tac, v: net({ ...t, tac }, me) });
  }
  tops.sort((p, q) => q.v - p.v); const seen = new Set<string>(), few = tops.filter((p) => { const k = `${p.form}${p.tac[2]}${p.tac[3]}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 4);
  // 벤치에서 한 명씩 — 그 자리 OVR 이 지금 선수보다 8 넘게 낮으면 보지 않는다
  const climb = (p: P): P => {
    let b = p; const S = slotsOf(p.form);
    for (let pass = 0; pass < 3; pass++) {
      const was = b.v; for (let i = 0; i < 11; i++) for (const c of all) {
        if (b.xi.includes(c) || (S[i].role === "GK") !== (c.pos === "GK") || slotOvr(c, S[i].role) < slotOvr(b.xi[i], S[i].role) - 8) continue;
        const xi = b.xi.map((x, j) => (j === i ? c : x)), v = net(teamOf({ ...b, xi }, all, d), me); if (v > b.v + 1e-3) b = { ...b, xi, v };
      }
      const t = teamOf(b, all, d); for (const tac of TACS) { const v = net({ ...t, tac }, me); if (v > b.v + 1e-3) b = { ...b, tac, v }; }
      if (b.v - was < 1e-3) break;
    } return b; };
  const best = few.map(climb).sort((p, q) => q.v - p.v)[0];
  return { form: best.form, xi: best.xi.map((c) => c.id), tac: best.tac, bench: benchOf(all, best.xi.map((c) => c.id)).flatMap((c) => (c ? [c.id] : [])) };
}
/** 상대가 보고 준비할 이쪽 선발. */
export function target(own: Card[], now: { form: string; xi: Card[]; tac: Tac }, power: number): { form: string; xi: Card[]; tac: Tac } {
  const f = bestShape(own), id = new Map(own.map((c) => [c.id, c])), xi = autoXI(own, f).map((x) => id.get(x ?? "")!); return xi.every(Boolean) && mean(xi, f) - power > SHY ? { form: f, xi, tac: now.tac } : now;
}

/** 다이얼 한 칸의 이름 — [내려갔을 때, 올라갔을 때]. */
export const STEP: readonly (readonly [string, string])[] = [["낮은 압박", "강한 압박"], ["내려선 수비 라인", "높은 수비 라인"], ["짧은 템포", "빠른 템포"], ["중앙 집중", "측면 공격"]];
/** 상대가 둔 수 하나 — pct = 그 수를 되돌리면 빠지는 상대 승률(%p). */
export type Move = { pct: number } & ({ k: "dial"; dial: number; to: number } | { k: "form"; from: string; to: string } | { k: "man"; slot: number; in: string; out: string; /** 가장 크게 작용한 점 */ why?: { what: string; more: boolean; ovr?: number }; /** 그 점이 통하는 까닭 — 다이얼을 '보통'으로 돌리면 효과가 크게 준다 */ on?: { mine: boolean; dial: number; step: number } });
const turned = (t: Team, i: number, v = 1): Team => ({ ...t, tac: tacOf(t).map((x, k) => (k === i ? v : x)) as Tac });
/** 상대의 수를 하나씩 되돌려 본다 — 큰 것부터. 되돌려도 승률이 1%p 안 빠지면 적지 않는다. */
export function moves(n: Nm, own: Card[], d: Data): Move[] {
  const by = d.byId, cards = (l: Lineup) => l.xi.map((x) => by.get(x)!), A = cards(n.foe), B = cards(n.me); if ([...A, ...B].some((c) => !c)) return [];
  const all = solo(own), foe = teamOf({ ...n.foe, xi: A }, all, d, n.foe.bench), me = teamOf({ ...n.me, xi: B }, all, d), top = win(foe, me), out: Move[] = [], pc = (v: number) => Math.round((top - v) * 1000) / 10;
  n.foe.tac.forEach((v, i) => { if (v !== 1) out.push({ k: "dial", dial: i, to: v, pct: pc(win(turned(foe, i), me)) }); });
  if (n.foe.form !== n.me.form) { const id = new Map(all.map((c) => [c.id, c])), xi = autoXI(all, n.me.form).map((x) => id.get(x ?? "")!); if (xi.every(Boolean)) out.push({ k: "form", from: n.me.form, to: n.foe.form, pct: pc(win(teamOf({ form: n.me.form, xi, tac: n.foe.tac }, all, d), me)) }); }
  const S = slotsOf(n.foe.form), on = new Set(n.foe.xi.map(pidOf)), was = new Set(n.me.xi.map(pidOf)), spare = B.filter((c) => !on.has(pidOf(c.id)));
  A.map((c, i) => ({ c, i })).filter(({ c }) => !was.has(pidOf(c.id))).forEach(({ c, i }) => {
    const role = S[i].role, fit = (x: Card) => slotOvr(x, role) + (LINE[x.pos] === LINE[role] ? 4 : 0), old = [...spare].sort((p, q) => fit(q) - fit(p))[0]; if (!old || (role === "GK") !== (old.pos === "GK")) return; spare.splice(spare.indexOf(old), 1);
    const put = (t: Team, m: Partial<Man>): Team => ({ ...t, xi: t.xi.map((x, j) => (j === i ? { ...x, ...m } : x)) }), m = foe.xi[i], o = teamOf({ ...n.foe, xi: A.map((x, j) => (j === i ? old : x)) }, all, d, n.foe.bench).xi[i], pct = pc(win(put(foe, o), me)); if (pct < 1) return;
    // 이 선수의 어느 점이 승률을 올렸나 — 하나씩 옛 선수 것으로 바꿔 본다
    const T = role === "GK" ? KEEPER : TRAIT, parts: { what: string; more: boolean; ovr?: number; m: Partial<Man> }[] = [{ what: "OVR", more: true, ovr: m.ovr - o.ovr, m: { ovr: o.ovr } },
      ...T.map((t, k) => ({ what: t.ko, more: (m.dna?.[k] ?? 0) > (o.dna?.[k] ?? 0), m: { dna: (m.dna ?? T.map(() => 0)).map((v, j) => (j === k ? o.dna?.[k] ?? 0 : v)) } })), ...AB.map((t, k) => ({ what: t.ko, more: (m.ab?.[k] ?? 0) > (o.ab?.[k] ?? 0), m: { ab: AB.map((_, j) => (j === k ? o.ab?.[k] ?? 0 : m.ab?.[j] ?? 0)) } }))];
    const drop = (a: Team, b: Team, x: Partial<Man>) => win(a, b) - win(put(a, x), b), hit = parts.map((p) => ({ p, v: drop(foe, me, p.m) })).sort((p, q) => q.v - p.v)[0]; let at: { mine: boolean; dial: number; step: number } | undefined, low = 0.65;
    if (hit.v > 0.004 && hit.p.what !== "OVR") for (const mine of [true, false]) tacOf(mine ? me : foe).forEach((v, k) => { if (v === 1) return; const r = drop(mine ? foe : turned(foe, k), mine ? turned(me, k) : me, hit.p.m) / hit.v; if (r < low) { low = r; at = { mine, dial: k, step: v }; } });
    out.push({ k: "man", slot: i, in: c.id, out: old.id, pct, ...(hit.v > 0.004 ? { why: { what: hit.p.what, more: hit.p.more, ...(hit.p.ovr ? { ovr: hit.p.ovr } : null) } } : null), ...(at ? { on: at } : null) });
  });
  return out.filter((x) => x.pct >= 1).sort((p, q) => q.pct - p.pct);
}
/** 단서 — 지금 이쪽 선발로 잰 값. 다이얼은 어느 것이 가장 큰 빈틈인지만, 선수는 누구를 넣으면 승률이 가장 오르는지. */
export function clues(me: Team, foe: Team, own: Card[], d: Data): { dial?: { i: number; pct: number }; man?: { id: string; slot: number; pct: number } } {
  const base = win(me, foe), t = tacOf(me); let dial: { i: number; pct: number } | undefined, man: { id: string; slot: number; pct: number } | undefined; const up = (v: number) => Math.round((v - base) * 1000) / 10;
  t.forEach((v, i) => { for (const k of [0, 1, 2]) if (k !== v) { const p = up(win(turned(me, i, k), foe)); if (p >= 1 && p > (dial?.pct ?? 0)) dial = { i, pct: p }; } });
  const on = new Set(me.xi.map((m) => pidOf(m.id ?? ""))); for (const c of solo(own)) if (!on.has(pidOf(c.id))) me.xi.forEach((m, slot) => { if ((m.role === "GK") !== (c.pos === "GK")) return; const s = into(subOf(c), m.role); if (s.ovr < m.ovr - 8) return; const p = up(win({ ...me, xi: me.xi.map((x, j) => (j === slot ? s : x)) }, foe)); if (p >= 0.5 && p > (man?.pct ?? 0)) man = { id: c.id, slot, pct: p }; });
  return { dial, man };
}
const ids = (x: unknown, n?: number) => Array.isArray(x) && (n === undefined || x.length === n) && x.every((v) => typeof v === "string"), okTac3 = (t: unknown) => Array.isArray(t) && t.length === DIALS.length && t.every((v) => v === 0 || v === 1 || v === 2), okSet = (x: unknown) => { const l = x as Lineup; return !!l && typeof l === "object" && l.form in FORMATIONS && ids(l.xi, 11) && okTac3(l.tac); };
/** 저장본에 든 것이 온전한가. */
export const okNm = (x: unknown): x is Nm => { const n = x as Nm; return !!n && typeof n === "object" && typeof n.wk === "string" && okSet(n.me) && okSet(n.foe) && ids(n.foe.bench) && Array.isArray(n.games) && n.games.length <= TRIES && n.games.every((g) => !!g && [g.gf, g.ga, g.coin].every((v) => typeof v === "number" && Number.isFinite(v))); };
export { NM };
