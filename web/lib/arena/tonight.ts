import { LINE } from "../xi";
import { DUP } from "./pack";
import { hash, rng, weighted } from "./rng";
import { tierOf, type Card, type Data, type Tier } from "./types";

// TONIGHT PACK — 곧 경기하는 선수 셋을 가린 채 보여 주고 하나를 고른다. 누구인지는 바로 열리지만 등급은 봉인된다: 그 선수의 다음 실제 경기 평점이 정한다.
// 재료(후보·힌트·예상 평점·결과)는 서버(src/tonight.py), 나누기·저장·채점은 여기. 등급은 OVR 을 바꾸지 않는다(분석 화면과 같은 숫자를 지킨다).
export type Seal = { id: string; eid: string; ko: string; comp: string; h: string; a: string; home: boolean; exp: number; hint: [number, number, number, number] };   // hint = 최근 5경기 · 시즌 · 위협 · 대진 (1~5, 0 = 모름)
export type Res = { eid: string; ko: string; h: string; a: string; hs: number; as: number; min: number; r: number; g: number; as_: number };
type Done = Seal & { res: Res };
export type Night = { cards: Seal[]; done: Done[]; by: Map<string, Done[]> };
type Raw = { games: [string, string, string, string, string, number | null, number | null][]; cards: (string | number)[][]; done: (string | number)[][] };
export function parseNight(x: Raw): Night {
  const seal = (c: (string | number)[]): Seal => { const g = x.games[+c[1]]; return { id: String(c[0]), eid: g[0], ko: g[1], comp: g[2], h: g[3], a: g[4], home: !!c[2], exp: +c[3], hint: [+c[4], +c[5], +c[6], +c[7]] }; };
  const done = x.done.map((c): Done => { const s = seal(c), g = x.games[+c[1]]; return { ...s, res: { eid: s.eid, ko: s.ko, h: s.h, a: s.a, hs: g[5] ?? 0, as: g[6] ?? 0, min: +c[8], r: +c[9], g: +c[10], as_: +c[11] } }; }).sort((p, q) => Date.parse(p.ko) - Date.parse(q.ko));
  const by = new Map<string, Done[]>(); for (const d of done) by.set(d.id, [...(by.get(d.id) ?? []), d]);
  return { cards: x.cards.map(seal), done, by };
}

/** 등급 — 경계와 코인. 확률은 26/27 카드 선수의 출전 21,722번에서 잰 값(2026-12-29, 화면 ⓘ 에 그대로). */
export const GRADES = [
  { key: "historic", en: "HISTORIC", ko: "해트트릭", rule: "한 경기 3골 이상", cut: "3골 이상", coin: 800, p: 0.3 },
  { key: "phenom", en: "PHENOMENAL", ko: "압도적 활약", rule: "평점 9.0 이상", cut: "9.0 이상", coin: 250, p: 3.7 },
  { key: "hot", en: "ON FIRE", ko: "뜨거운 활약", rule: "평점 8.0 이상", cut: "8.0 이상", coin: 80, p: 12.3 },
  { key: "prime", en: "PRIME", ko: "제 몫", rule: "평점 7.0 이상", cut: "7.0 이상", coin: 25, p: 37.3 },
  { key: "base", en: "BASE", ko: "기본", rule: "평점 7.0 미만", cut: "7.0 미만", coin: 10, p: 46.7 }] as const;
export type Grade = (typeof GRADES)[number]["key"];
export const gradeInfo = (g: Grade) => GRADES.find((x) => x.key === g)!;
export const gradeOf = (r: number, goals: number): Grade => (goals >= 3 ? "historic" : r >= 9 ? "phenom" : r >= 8 ? "hot" : r >= 7 ? "prime" : "base");
const rank = (g: Grade) => GRADES.length - GRADES.findIndex((x) => x.key === g);

export const ROUNDS = [{ key: "ATT", en: "ATTACK", ko: "공격" }, { key: "MID", en: "MIDFIELD", ko: "미드필더" }, { key: "DEF", en: "DEFENCE", ko: "수비·골키퍼" }] as const;
export const HINTS = (line: string) => [["FORM", "최근 5경기"], ["SEASON", "시즌 평점"], line === "DEF" || line === "GK" ? ["CLEAN", "무실점 비율"] : ["THREAT", "골·도움"], ["MATCH", "대진 유리"]] as const;
/** 가린 세 장에 들어갈 확률 — 카드팩보다 이름 있는 선수가 자주 나온다(고르는 재미). 셋 중 하나만 갖는다. */
export const NIGHT_ODDS: Record<Tier, number> = { world: 1, elite: 7, star: 20, regular: 40, squad: 32 };
export const WIN = 20, OPEN_H = 36;          // AI 를 이기면 받는 코인 · 이 시간 안에 시작하는 경기의 선수
const DAY = 864e5, HOUR = 36e5, GIVE_UP = 10 * DAY, LATE = 40 * HOUR;

export type Pick = { day: string; round: number; trio: Seal[]; me: number; ai: number; ovr: number; isNew: boolean; res?: (Res | null)[]; grade?: Grade; vs?: "w" | "d" | "l"; coin?: number; seen?: boolean; none?: boolean; guest?: boolean; /** 이 경기로 받은 HOT FORM 카드 */ sp?: string };
export type Best = { g: Grade; r: number; at: string; n: number };      // at = 그 경기 날짜
export type Eye = { n: number; me: number; ai: number };                          // 셋 중 최고를 맞힌 수 — 나와 AI
export type TN = { day: string; offers: (Seal[] | null)[]; picks: Pick[]; vs: { w: number; d: number; l: number }; best: Record<string, Best>; count?: Partial<Record<Grade, number>>; eye?: Record<string, Eye> };      // count·eye = 처음부터의 합(picks 는 최근 것만 남긴다)
export const emptyTN: TN = { day: "", offers: [], picks: [], vs: { w: 0, d: 0, l: 0 }, best: {} }, KEEP = 60;
/** 셋 중 실제 평점이 가장 높았던 카드 — 뛴 선수가 둘은 되어야 비교가 된다. */
export function best3(p: Pick): number | null { const r = (p.res ?? []).map((x) => x?.r ?? 0); return r.filter(Boolean).length < 2 ? null : r.indexOf(Math.max(...r)); }
/** 결과를 본 기록은 가볍게 — 저장본이 작아야 계정 저장이 빠르다. */
export const slim = (p: Pick): Pick => ({ ...p, trio: p.trio.map((s) => ({ ...s, comp: "", hint: [0, 0, 0, 0] as Seal["hint"] })), res: p.res?.map((r, i) => (r && i !== p.me ? { ...r, eid: "", ko: "", h: "", a: "", hs: 0, as: 0 } : r)) });
export function tally(t: TN): { count: Partial<Record<Grade, number>>; eye: Record<string, Eye> } {
  if (t.count && t.eye) return { count: { ...t.count }, eye: { ...t.eye } }; const x = { count: {} as Partial<Record<Grade, number>>, eye: {} as Record<string, Eye> }; for (const p of t.picks) if (p.grade) add(x, p); return x;
}
function add(x: { count: Partial<Record<Grade, number>>; eye: Record<string, Eye> }, p: Pick) { if (!p.none) x.count[p.grade!] = (x.count[p.grade!] ?? 0) + 1; const b = best3(p), k = ROUNDS[p.round].key, e = x.eye[k] ?? { n: 0, me: 0, ai: 0 }; if (b != null) x.eye[k] = { n: e.n + 1, me: e.me + +(b === p.me), ai: e.ai + +(b === p.ai) }; }

const lineOf = (c?: Card) => (c ? (LINE[c.pos] === "GK" ? "DEF" : LINE[c.pos]) : "");
/** 네 힌트에서 나머지 둘에 한 번도 뒤지지 않는 카드가 있나 — 그런 세 장은 고를 것이 없다. */
export const easy = (t: Seal[]) => t.some((s) => t.every((o) => o === s || s.hint.every((v, k) => v >= o.hint[k])));
/** 같은 라인에서 셋 — 겹치지 않고, 한 경기에서는 많아야 둘, 답이 뻔한 세 장은 다시. 씨앗이 같으면 같은 세 장. */
export function trio(xs: Seal[], d: Data, line: string, seed: number, skip: Set<string> = new Set()): Seal[] | null {
  let first: Seal[] | null = null; for (let k = 0; k < 40; k++) { const t = draw3(xs, d, line, k ? hash(`${seed}|${k}`) : seed, skip); if (!t) return first; if (!easy(t)) return t; first ??= t; } return first;
}
function draw3(xs: Seal[], d: Data, line: string, seed: number, skip: Set<string>): Seal[] | null {
  let pool = xs.filter((s) => !skip.has(s.id) && lineOf(d.byId.get(s.id)) === line); const r = rng(seed), out: Seal[] = [];
  while (out.length < 3 && pool.length) {
    const by = new Map<Tier, Seal[]>(); for (const s of pool) { const k = tierOf(d.byId.get(s.id)!.ovr).key; by.set(k, [...(by.get(k) ?? []), s]); }
    const k = weighted([...by.keys()], (t) => NIGHT_ODDS[t], r), g = by.get(k)!, s = g[Math.min(g.length - 1, Math.floor(r() * g.length))]; out.push(s);
    pool = pool.filter((x) => x.id !== s.id && out.filter((o) => o.eid === x.eid).length < 2);
  }
  return out.length === 3 ? out : null;
}
/** AI 의 선택 — 셋 중 예상 평점이 가장 높은 선수. 사용자가 고르기 전에 이미 정해져 있다. */
export const aiOf = (t: Seal[]) => t.reduce((b, s, i) => (s.exp > t[b].exp ? i : b), 0);
export function why(s: Seal, line: string): string {
  const w: [number, string][] = [[s.hint[1], "시즌 평점 상위권"], [s.hint[3], s.home ? "홈에서 유리한 대진" : "전력에서 앞서는 대진"], [s.hint[0], "최근 5경기 상승세"], [s.hint[2], line === "DEF" ? "무실점이 잦은 팀" : "골·도움 위협"]];
  const xs = w.filter((x) => x[0] >= 4).sort((p, q) => q[0] - p[0]).slice(0, 2).map((x) => x[1]); return xs.length ? xs.join(" · ") : "셋 중 예상 평점 최고";
}
/** 지금 고를 수 있는 후보 — 킥오프 전만. 오늘 밤(36시간)이 모자라면 사흘까지. */
export function open(n: Night, d: Data, line: string, now: number): Seal[] {
  const c = n.cards.filter((s) => Date.parse(s.ko) > now + 5 * 6e4 && lineOf(d.byId.get(s.id)) === line), near = c.filter((s) => Date.parse(s.ko) < now + OPEN_H * HOUR); return near.length >= 9 ? near : c;
}
/** 오늘의 세 라운드 — 처음 볼 때 정해 두고 하루 동안 안 바꾼다. 다 끝난(킥오프 지난) 라운드는 새 후보로 다시. */
export function deal(t: TN, n: Night, d: Data, key: string, day: string, now: number): TN {
  const same = t.day === day, sealed = new Set(t.picks.filter((p) => !p.grade).map((p) => p.trio[p.me].id));
  const offers = ROUNDS.map((r, i) => { const old = same ? t.offers[i] : null, used = same && t.picks.some((p) => p.day === day && p.round === i); if (old && (used || old.every((s) => Date.parse(s.ko) > now))) return old; return used ? null : trio(open(n, d, r.key, now), d, r.key, hash(`${key}|${day}|tn${i}${old ? now : ""}`), sealed); });
  return same && offers.every((o, i) => o === (t.offers[i] ?? null)) ? t : { ...t, day, offers };
}
export const left = (t: TN) => t.offers.flatMap((o, i) => (o && !t.picks.some((p) => p.day === t.day && p.round === i) ? [i] : []));

type Bag = { coins: number; own: Record<string, { n: number; at: string; ovr: number }>; fresh: string[]; tn?: TN };
/** 고르기 — 카드는 바로 내 것(선발에도 쓸 수 있다), 등급만 봉인. */
export function choose<S extends Bag>(s: S, d: Data, round: number, me: number, day: string): S | null {
  const t = s.tn ?? emptyTN, o = t.offers[round], c = o && d.byId.get(o[me].id); if (!o || !c || t.picks.some((p) => p.day === day && p.round === round)) return null;
  const had = s.own[c.id], pick: Pick = { day, round, trio: o, me, ai: aiOf(o), ovr: c.ovr, isNew: !had };
  return { ...s, coins: s.coins + (had ? DUP[tierOf(c.ovr).key] : 0), own: { ...s.own, [c.id]: had ? { ...had, n: had.n + 1 } : { n: 1, at: day, ovr: c.ovr } }, fresh: had ? s.fresh : [c.id, ...s.fresh].slice(0, 80), tn: { ...t, picks: [...t.picks, pick].slice(-KEEP) } };
}
const resOf = (n: Night, s: Seal): Res | null => n.by.get(s.id)?.find((x) => Date.parse(x.ko) >= Date.parse(s.ko) - HOUR)?.res ?? null;
export function judge(p: Pick, res: (Res | null)[]): Pick {
  const m = res[p.me]; if (!m) return { ...p, res, grade: "base", none: true, coin: gradeInfo("base").coin };
  const a = res[p.ai], grade = gradeOf(m.r, m.g), vs = p.me === p.ai ? undefined : !a || m.r > a.r ? "w" : m.r === a.r ? "d" : "l"; return { ...p, res, grade, vs, coin: gradeInfo(grade).coin + (vs === "w" ? WIN : 0) };
}
/** 끝난 경기를 찾아 봉인을 푼다 — 결장이면 다음 경기까지 봉인이 이어지고, 열흘 안에 기록이 없으면 BASE. AI 카드의 경기가 아직이면 기다린다. */
export function settle<S extends Bag>(s: S, n: Night, now: number): S {
  const t = s.tn; if (!t || !t.picks.some((p) => !p.grade)) return s;
  let coins = s.coins, hit = false; const vs = { ...t.vs }, best = { ...t.best }, sum = tally(t);
  const picks = t.picks.map((p) => {
    if (p.grade) return p; const res = p.trio.map((x) => resOf(n, x)), me = p.trio[p.me], ai = p.trio[p.ai];
    if (!res[p.me] ? now - Date.parse(me.ko) < GIVE_UP : !res[p.ai] && now - Date.parse(ai.ko) < LATE) return p;
    const q = judge(p, res); hit = true; coins += q.coin ?? 0; if (q.vs) vs[q.vs]++; add(sum, q);
    const r = q.res![q.me]; if (r) { const b = best[me.id], up = !b || rank(q.grade!) > rank(b.g) || (q.grade === b.g && r.r > b.r); best[me.id] = { ...(up ? { g: q.grade!, r: r.r, at: r.ko.slice(0, 10) } : b), n: (b?.n ?? 0) + 1 }; }
    return q; });
  return hit ? { ...s, coins, tn: { ...t, picks, vs, best, ...sum } } : s;
}
/** 연습 — 이미 끝난 하루의 경기에서 세 장. 힌트와 예상은 그 경기 전 기록으로만 만들어 둔 것이라 결과를 새지 않는다. 코인·전적 없음. */
export function practice(n: Night, d: Data, seed: number): { day: string; line: string; pick: Omit<Pick, "me"> } | null {
  const days = [...new Set(n.done.map((x) => x.ko.slice(0, 10)))].filter((k) => n.done.filter((x) => x.ko.startsWith(k)).length >= 40), r = rng(seed); if (!days.length) return null;
  const day = days[Math.floor(r() * days.length)], line = ROUNDS[Math.floor(r() * 3)].key, o = trio(n.done.filter((x) => x.ko.startsWith(day)), d, line, seed); if (!o) return null;
  return { day, line, pick: { day, round: ROUNDS.findIndex((x) => x.key === line), trio: o, ai: aiOf(o), ovr: 0, isNew: false, res: (o as Done[]).map((x) => x.res) } };
}
/** 킥오프 — 한국 시각. */
export const kick = (iso: string) => { const k = new Date(Date.parse(iso) + 9 * HOUR); return { d: `${k.getUTCMonth() + 1}/${k.getUTCDate()}`, wd: "일월화수목금토"[k.getUTCDay()], t: k.toISOString().slice(11, 16) }; };
