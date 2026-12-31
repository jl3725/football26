import { benchOf, into } from "./bench";
import { PLAN, reply, SUBS, type Plan } from "./engine";
import { manage, rethink } from "./odds";
import { mySide, NM, type Foe } from "./rivals";
import { slotsOf, type Form } from "./shape";
import { match, type Order, type Team } from "./sim";
import type { Live } from "./store";
import { okTac, tacOf, type Read, type Tac } from "./tactics";
import { pidOf, type Card, type Data } from "./types";
import { dress, film, squadOf, type Film } from "./v3";

// 본경기 — 새 엔진(sim.ts)으로 치르는 한 경기의 규칙. 킥오프 때 두 팀(선발 · 벤치 · 성향 · 체력)을 통째로 적어 두고, 그 뒤로는 지시(cmd)만 쌓는다.
// 같은 두 팀 · 씨앗 · 지시면 늘 같은 경기라, 점수는 저장하지 않고 다시 계산한다(화면도 서버도 이 파일).
/** 이쪽 지시 하나 — t 초부터. sub = [자리, 들어갈 카드]. */
export type Cmd = { t: number; tac?: Tac; plan?: Plan; sub?: [number, string] };
export const HALF = 2700, END = 5400;

/** 내 팀 — 선발 · 자리 · 벤치. */
export const mine = (xi: Card[], form: Form, s: { style: Parameters<typeof mySide>[2]; tac?: Tac }, own: Card[], bench: (string | null)[] | undefined, d: Data): Team => dress(mySide(xi, form, s.style, s.tac), slotsOf(form).map((q) => [q.x, q.y]), d.byId, benchOf(own, xi.map((c) => c.id), bench));
/** 상대 팀 — 구단은 서버가 고른 일곱 명이(못 받은 선수가 있으면 그 구단의 남은 카드로 채운다), 국가 올스타는 그 나라의 남은 선수가 벤치에. */
export const theirs = (f: Foe, d: Data): Team => {
  const xi = f.side.xi.map((m) => m.id ?? null), ids = f.kind === "nemesis" ? f.set?.bench : f.bench, men = (ids ?? []).flatMap((x) => { const c = d.byId.get(x); return c ? [c] : []; });
  return dress(f.side, f.xy, d.byId, f.kind === "nemesis" ? benchOf(men, f.set!.xi, ids) : f.kind === "club" ? benchOf(ids && men.length === ids.length ? men : [...men, ...squadOf(d.cards, f.name, f.league)], xi, ids) : benchOf(d.cards.filter((c) => f.name === c.nat || f.name === "World XI").slice(0, 60), xi));
};
/** 상대 감독이 내 선발을 보고 다이얼을 고른 뒤의 상대. THE NEMESIS 는 공개한 그대로 — 이쪽이 찾은 답이 통해야 한다(하프타임 대응만). */
export const ready = (me: Team, foe: Team, i: number, seed: number): { side: Team; reads: Read[] } => (i === NM ? { side: foe, reads: [] } : manage(foe, me, i, seed));

const T = (l: Live) => [l.me as Team, l.opp as Team] as const, coach = (l: Live) => [!!l.auto, true] as const;
/** 저장된 지시 → 엔진의 지시. 들어갈 선수는 킥오프 때 적어 둔 벤치에서. */
export function orders(l: Live): Order[] {
  const [me] = T(l), out: Order[] = (l.cmd ?? []).flatMap((c): Order[] => { const b = c.sub && me.bench?.find((x) => x.m.id === c.sub![1]); return c.sub ? (b ? [{ t: c.t, side: 0, sub: [c.sub[0], into(b, me.xi[c.sub[0]].role)] }] : []) : [{ t: c.t, side: 0, ...(c.tac ? { tac: c.tac } : null), ...(c.plan ? { plan: c.plan } : null) }]; });
  return l.ai ? [...out, { t: HALF, side: 1, tac: l.ai.tac, plan: l.ai.plan }] : out;
}
/** 상대 감독의 하프타임 — 전반 점수와 내 전술을 보고. 전반은 그 뒤의 지시로 바뀌지 않으므로 전반만 돌려 정한다. */
export function answer(l: Live): NonNullable<Live["ai"]> { const [me, opp] = T(l), m = match(me, opp, l.seed, false, coach(l)); for (const o of orders({ ...l, ai: undefined })) if (o.t < HALF) m.order(o); m.start(1); m.run(HALF); return { plan: reply(m.score[1], m.score[0]), tac: rethink(opp, me, l.i, l.seed) }; }
/** 경기 전체의 기록. */
export const filmOf = (l: Live): Film => { const [me, opp] = T(l); return film(me, opp, l.seed, orders(l), coach(l)); };
/** 킥오프 때 적어 둔 상대 — 시작한 뒤의 화면은 오늘의 상대가 아니라 이 경기의 상대를 그린다(자정을 넘겨도, 그 구단이 명단에서 빠져도). */
export const foeIn = (l: Live): Foe => ({ kind: "club", name: l.opp.name, league: l.opp.xi[0].league, crest: l.opp.logo ?? "", color: l.opp.color, formation: "", ovr: 0, style: l.opp.style, tac: tacOf(l.opp), note: "", side: l.opp, xy: l.opp.xy ?? [] });

/** 지금까지 쓴 교체. */
export const used = (l: Live) => (l.cmd ?? []).flatMap((c) => (c.sub ? [c.sub] : []));
/** 교체할 수 없는 이유 — 괜찮으면 null. 벤치에 앉은 선수만, 다섯 명까지, 뛰었던 선수는 못 돌아온다. */
export function barred(l: Live, subs: unknown): string | null {
  if (!Array.isArray(subs) || used(l).length + subs.length > SUBS) return "교체 인원 초과"; if (l.auto && subs.length) return "자동 교체로 시작한 경기";
  const [me] = T(l), on = new Set([...me.xi.map((m) => pidOf(m.id ?? "")), ...used(l).map((x) => pidOf(x[1]))]), seat = new Set((me.bench ?? []).map((b) => b.m.id)), outs = new Set<number>();
  for (const x of subs) { if (!Array.isArray(x) || !Number.isInteger(x[0]) || x[0] < 0 || x[0] > 10 || outs.has(x[0]) || typeof x[1] !== "string" || on.has(pidOf(x[1]))) return "교체할 수 없는 선수"; if (!seat.has(x[1])) return "벤치에 없는 선수"; outs.add(x[0]); on.add(pidOf(x[1])); }
  return null;
}
/** 경기 중 교체 — 앞의 지시보다 뒤, 지금 뛰는 반 안에서. */
export function during(l: Live, at: unknown, subs: [number, string][]): Live | string {
  const [lo, hi] = l.plan ? [HALF, END] : [1, HALF], last = Math.max(lo, ...(l.cmd ?? []).map((c) => c.t)); if (!Number.isInteger(at) || (at as number) < last || (at as number) >= hi) return "교체할 수 없는 시각";
  const no = barred(l, subs) ?? (subs.length ? null : "교체할 선수 없음"); return no ?? { ...l, cmd: [...(l.cmd ?? []), ...subs.map((sub): Cmd => ({ t: at as number, sub }))] };
}
/** 하프타임 — 지시 · 전술 · 교체를 한 번에. 상대의 대응도 이때 정해 적는다. */
export function rally(l: Live, plan: unknown, subs: unknown, tac: unknown): Live | string {
  if (typeof plan !== "string" || !Object.hasOwn(PLAN, plan)) return "없는 지시"; if (tac !== undefined && !okTac(tac)) return "없는 전술"; const no = barred(l, subs); if (no) return no;
  return { ...l, plan: plan as Plan, ai: answer(l), cmd: [...(l.cmd ?? []), { t: HALF, plan: plan as Plan, ...(tac ? { tac: [...(tac as Tac)] as Tac } : null) }, ...(subs as [number, string][]).map((sub): Cmd => ({ t: HALF, sub }))] };
}
/** 후반의 내 전술. */
export const tacNow = (l: Live): Tac => (l.cmd ?? []).reduce((t, c) => c.tac ?? t, tacOf(l.me));
