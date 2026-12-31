import { LINE } from "../xi";
import { DUP } from "./pack";
import { hash, rng, weighted, type Rng } from "./rng";
import { tierOf, type Card, type Data, type Tier } from "./types";

// TONIGHT PACK — 곧 경기하는 선수 셋을 가린 채 보여 주고 하나를 고른다. 누구인지는 바로 열리지만 등급은 봉인된다: 그 선수의 다음 실제 경기 평점이 정한다.
// 재료(후보·힌트·예상 평점·결과)는 서버(src/tonight.py), 나누기·저장·채점은 여기. 등급은 OVR 을 바꾸지 않는다(분석 화면과 같은 숫자를 지킨다).
export type Seal = { id: string; eid: string; ko: string; comp: string; h: string; a: string; home: boolean; exp: number; hint: [number, number, number, number] };   // hint = 최근 5경기 · 시즌 · 위협 · 대진 (1~5, 0 = 모름)
export type Res = { eid: string; ko: string; h: string; a: string; hs: number; as: number; min: number; r: number; g: number; as_: number; /** 이 선수가 홈 팀이었나 — 봉인한 경기가 아니라 그 다음 경기의 결과일 수 있다 */ home?: boolean };
type Done = Seal & { res: Res };
/** from = 결과가 들어 있는 가장 이른 때(그 전 경기는 이 자료로 채점하지 않는다) · next = 사흘 안에 경기가 없을 때 다음 경기 · old = 열흘 넘은 결과까지 받았나 */
export type Night = { cards: Seal[]; done: Done[]; by: Map<string, Done[]>; from?: number; next?: string | null; old?: boolean };
type Game = [string, string, string, string, string, number | null, number | null];
type Raw = { built?: string; next?: string | null; games: Game[]; cards: (string | number)[][]; done: (string | number)[][] };
/** /api/tonight/old — 등급을 정하는 데 필요한 것만(힌트 없음). */
export type RawOld = { from: string; games: Game[]; done: (string | number)[][] };
const index = (xs: Done[]) => { const by = new Map<string, Done[]>(); for (const d of [...xs].sort((p, q) => Date.parse(p.ko) - Date.parse(q.ko))) by.set(d.id, [...(by.get(d.id) ?? []), d]); return by; };
export function parseNight(x: Raw): Night {
  const seal = (c: (string | number)[]): Seal => { const g = x.games[+c[1]]; return { id: String(c[0]), eid: g[0], ko: g[1], comp: g[2], h: g[3], a: g[4], home: !!c[2], exp: +c[3], hint: [+c[4], +c[5], +c[6], +c[7]] }; };
  const done = x.done.map((c): Done => { const s = seal(c), g = x.games[+c[1]]; return { ...s, res: { eid: s.eid, ko: s.ko, h: s.h, a: s.a, hs: g[5] ?? 0, as: g[6] ?? 0, min: +c[8], r: +c[9], g: +c[10], as_: +c[11], home: s.home } }; }).sort((p, q) => Date.parse(p.ko) - Date.parse(q.ko));
  const built = Date.parse(x.built ?? ""); return { cards: x.cards.map(seal), done, by: index(done), from: Number.isFinite(built) ? built - GIVE_UP : 0, next: x.next ?? null };
}
/** 오래된 결과를 더한다 — 연습(done)에는 안 쓴다(힌트가 없다). */
export function withOld(n: Night, x: RawOld): Night {
  const had = new Set(n.done.map((d) => `${d.id}|${d.eid}`)), more = x.done.flatMap((c): Done[] => { const g = x.games[+c[1]], id = String(c[0]), home = !!c[2]; return had.has(`${id}|${g[0]}`) ? [] : [{ id, eid: g[0], ko: g[1], comp: g[2], h: g[3], a: g[4], home, exp: 0, hint: [0, 0, 0, 0], res: { eid: g[0], ko: g[1], h: g[3], a: g[4], hs: g[5] ?? 0, as: g[6] ?? 0, min: +c[3], r: +c[4], g: +c[5], as_: +c[6], home } }]; });
  return { ...n, by: index([...n.done, ...more]), from: Math.min(n.from ?? 0, Date.parse(x.from)), old: true };
}
/** 두세 주 쉬었다 왔나 — 봉인한 경기가 지금 자료보다 오래됐으면 오래된 결과까지 받아야 한다. */
export const behind = (t: TN | undefined, n: Night) => !n.old && !!t && t.picks.some((p) => !p.grade && [p.me, p.ai].some((i) => Date.parse(p.trio[i].ko) < (n.from ?? 0)));

/** 등급 — 이름·한 줄 규칙·코인. 확률은 26/27 시즌 넉 달의 날마다 그 아침의 후보로 deal·choose·settle 을 그대로 돌려 무작위로 고른 61,402장(결장으로 BASE 가 된 6% 포함, 2026-12-31).
 *  처음 기준(3골 · 9 · 8 · 7)은 HISTORIC 이 0.2%(골키퍼는 0)라 한 달에 한 번이라도 본 사람이 12% 였다 → 자리마다 상위 1~2% · 5% · 20% 로(한 달에 57%). 코인은 하루 합이 그대로이도록 같이 내렸다(한 장 37.0 → 35.6). */
export const GRADES = [
  { key: "historic", en: "HISTORIC", ko: "역대급 활약", rule: "3골 또는 같은 자리 상위 1~2% 평점", cut: "3골 또는 상위 1~2%", coin: 500, p: 1.4 },
  { key: "phenom", en: "PHENOMENAL", ko: "압도적 활약", rule: "같은 자리 상위 5% 평점", cut: "상위 5%", coin: 200, p: 4.5 },
  { key: "hot", en: "ON FIRE", ko: "뜨거운 활약", rule: "같은 자리 상위 20% 평점", cut: "상위 20%", coin: 60, p: 14.3 },
  { key: "prime", en: "PRIME", ko: "좋은 활약", rule: "평점 7.0 이상", cut: "7.0 이상", coin: 25, p: 35.4 },
  { key: "base", en: "BASE", ko: "기본", rule: "평점 7.0 미만", cut: "7.0 미만", coin: 5, p: 44.4 }] as const;
export type Grade = (typeof GRADES)[number]["key"];
export type Line = "GK" | "DEF" | "MID" | "ATT";
/** 자리마다의 경계 [HISTORIC, PHENOMENAL, ON FIRE, PRIME] — 수비수는 9.1 이 공격수의 9.8 만큼 드물다. 고른 카드로 재면 네 자리 모두 HISTORIC 0.9~1.6% · PHENOMENAL 4.0~5.0% · ON FIRE 13~16%. */
export const CUTS: Record<Line, readonly [number, number, number, number]> = { ATT: [9.8, 9, 8, 7], MID: [9.6, 8.9, 8, 7], GK: [9.5, 8.9, 8, 7], DEF: [9.1, 8.4, 7.7, 7] };
export const LINES: Record<Line, string> = { ATT: "공격수", MID: "미드필더", DEF: "수비수", GK: "골키퍼" };
/** 평점 — 화면에 보이는 한 자리로 견준다. 6.96 은 '7.0' 으로 보이니 PRIME 이고, 7.42 와 7.38 은 같은 7.4 라 동률이다. */
export const one = (r: number) => +r.toFixed(1);
export const gradeInfo = (g: Grade) => GRADES.find((x) => x.key === g)!;
export const gradeOf = (r: number, goals: number, line: Line): Grade => { const k = goals >= 3 ? 0 : CUTS[line].findIndex((c) => one(r) >= c); return GRADES[k < 0 ? 4 : k].key; };
/** 등급 옆 한마디 — 3골이면 무엇을 했는지로. */
export const gradeKo = (g: Grade, r?: Res | null) => (g === "historic" && (r?.g ?? 0) >= 3 ? "해트트릭" : gradeInfo(g).ko);
const rank = (g: Grade) => GRADES.length - GRADES.findIndex((x) => x.key === g);

export const ROUNDS = [{ key: "ATT", en: "ATTACK", ko: "공격" }, { key: "MID", en: "MIDFIELD", ko: "미드필더" }, { key: "DEF", en: "DEFENCE", ko: "수비·골키퍼" }] as const;
export const HINTS = (line: string) => [["FORM", "최근 5경기"], ["SEASON", "시즌 평점"], line === "DEF" || line === "GK" ? ["CLEAN", "무실점 비율"] : ["THREAT", "골·도움"], ["MATCH", "대진 유리"]] as const;
/** 가린 세 장에 들어갈 확률 — 카드팩보다 이름 있는 선수가 자주 나온다(고르는 재미). 셋 중 하나만 갖는다. */
export const NIGHT_ODDS: Record<Tier, number> = { world: 1, elite: 7, star: 20, regular: 40, squad: 32 };
export const WIN = 20, ENOUGH = 9, MIN_PLAY = 15;          // AI 를 이기면 받는 코인 · 한 경기일에 이만큼은 있어야 그날만으로 세 장 · 이보다 짧게 뛴 경기는 안 세고 다음 경기로(후보의 4%, 열에 아홉이 BASE 였다)
const DAY = 864e5, HOUR = 36e5, GIVE_UP = 10 * DAY, RESUME = 4 * DAY, SURE = 12 * HOUR, LATE = 72 * HOUR;          // 열흘 기록 없음 = BASE · 휴식기 뒤에 더 주는 날 · 경기 자료에 AI 카드만 없다고 믿는 때 · 그 경기 자료가 아예 안 오면 비교 없이 확정

// 언제의 경기인가 — 화면의 말('오늘 밤')과 제목을 정하는 곳은 여기 하나.
// 하루는 새벽 6시에 넘어간다: 유럽 경기는 한국 시각으로 자정을 넘겨서, 1월 2일 05:00 경기도 '1월 1일 밤'이다. 12/31 에 1월 2일 경기를 '오늘 밤'이라 적던 것(36시간 안이면 전부 오늘 밤)을 고쳤다.
export type When = { en: string; ko: string; /** 메뉴처럼 좁은 자리 */ sm: string; /** 지금부터 다음 새벽 6시 전에 모두 시작 */ tonight: boolean; /** 팩 이름 — 오늘 밤이 아니면 TONIGHT 이라 부르지 않는다 */ pack: string };
export const PACK_AWAY = "MATCHDAY PACK";
const dayNo = (t: number) => Math.floor((t + 9 * HOUR) / DAY), nightNo = (t: number) => dayNo(t - 6 * HOUR), WD = "일월화수목금토";
const band = (t: number) => { const h = new Date(t + 9 * HOUR).getUTCHours(); return h >= 18 || h < 6 ? "밤" : h < 12 ? "오전" : "오후"; }, md = (n: number) => { const k = new Date(n * DAY); return { m: k.getUTCMonth() + 1, d: k.getUTCDate(), wd: WD[k.getUTCDay()] }; };
export function when(kos: (string | number)[], now: number): When | null {
  const xs = kos.map((k) => (typeof k === "number" ? k : Date.parse(k))).filter(Number.isFinite); if (!xs.length) return null;
  const today = dayNo(now), ds = xs.map((t) => nightNo(t) - today), lo = Math.min(...ds), hi = Math.max(...ds), bs = new Set(xs.map(band)), b = bs.size === 1 ? [...bs][0] : "", say = (en: string, ko: string, sm = ko, tonight = false): When => ({ en, ko, sm, tonight, pack: tonight ? "TONIGHT PACK" : PACK_AWAY });
  if (lo === hi && lo <= 0) return lo < 0 ? say("TONIGHT", "오늘 새벽", "오늘 새벽", true) : b === "밤" ? say("TONIGHT", "오늘 밤", "오늘 밤", true) : say("TODAY", b ? `오늘 ${b}` : "오늘");      // lo < 0 = 자정을 넘겨서 본 오늘 새벽 경기
  if (hi <= 0) return say("TODAY", "오늘"); if (lo === 1 && hi === 1) return say("TOMORROW", b ? `내일 ${b}` : "내일"); if (hi === 1) return say("MATCHDAY", "오늘·내일");
  const p = md(today + lo), q = md(today + hi); return lo === hi ? say("NEXT MATCHDAY", `${p.m}월 ${p.d}일 (${p.wd})${b ? ` ${b}` : ""}`, `${p.m}월 ${p.d}일`) : say("NEXT MATCHDAYS", `${p.m}월 ${p.d}일–${p.m === q.m ? "" : `${q.m}월 `}${q.d}일`, `${p.m}/${p.d}–${q.m}/${q.d}`);
}
/** 지금 할 말 — 등급 도착 > 고를 것 > 봉인 대기 > 다음 경기. 메뉴·로비·홈의 띠·상점이 같은 것을 읽는다. w = 그 경기가 언제인지, games = 그 경기일의 경기 수, live = 봉인 가운데 이미 시작한 수. */
export type Stage = { k: "news" | "pick" | "wait" | "none"; n: number; w: When | null; games: number; live: number; pack: string };
export function stage(t: TN | undefined, n: Night | null, now: number): Stage {
  const ko = (s: Seal) => Date.parse(s.ko), tn = t ?? emptyTN, news = tn.picks.filter((p) => p.grade && !p.seen).length, todo = n ? left(tn) : [], kos = todo.flatMap((i) => tn.offers[i]!.map(ko)), sealed = tn.picks.filter((p) => !p.grade).map((p) => ko(p.trio[p.me])), ahead = sealed.filter((k) => k > now), soon = (n?.cards ?? []).map(ko).filter((k) => k > now), first = Math.min(...soon.map(nightNo));
  const at = kos.length ? kos : ahead.length ? ahead : sealed.length ? [] : soon.length ? soon.filter((k) => nightNo(k) === first) : n?.next ? [n.next] : [], w = when(at, now), days = new Set(kos.map(nightNo));
  return { k: news ? "news" : todo.length ? "pick" : sealed.length ? "wait" : "none", n: news || todo.length || sealed.length, w, games: new Set((n?.cards ?? []).filter((s) => ko(s) > now && days.has(nightNo(ko(s)))).map((s) => s.eid)).size, live: sealed.length - ahead.length, pack: w?.pack ?? PACK_AWAY };
}

export type Pick = { day: string; round: number; trio: Seal[]; me: number; ai: number; ovr: number; isNew: boolean; res?: (Res | null)[]; grade?: Grade; vs?: "w" | "d" | "l"; coin?: number; seen?: boolean; none?: boolean; guest?: boolean; /** 이 경기로 받은 HOT FORM 카드 */ sp?: string };
export type Best = { g: Grade; r: number; at: string; n: number };      // at = 그 경기 날짜
export type Eye = { n: number; me: number; ai: number };                          // 셋 중 최고를 맞힌 수 — 나와 AI
export type TN = { day: string; offers: (Seal[] | null)[]; picks: Pick[]; vs: { w: number; d: number; l: number }; best: Record<string, Best>; count?: Partial<Record<Grade, number>>; eye?: Record<string, Eye> };      // count·eye = 처음부터의 합(picks 는 최근 것만 남긴다)
export const emptyTN: TN = { day: "", offers: [], picks: [], vs: { w: 0, d: 0, l: 0 }, best: {} }, KEEP = 60;
/** 셋 중 실제 평점이 가장 높은 카드를 골랐나 — 뛴 선수가 둘은 되어야 비교가 된다. 같은 평점이면 둘 다 맞힌 것. */
export function hit(p: Pick, i: number): boolean | null { const r = (p.res ?? []).map((x) => (x ? one(x.r) : 0)); return r.filter(Boolean).length < 2 ? null : r[i] === Math.max(...r); }
/** 기록은 최근 60장 — 결과까지 본 것부터 지운다. 평점 수집이 3주 멈추면 봉인만 60장이 넘을 수 있는데, 그때 오래된 봉인이 코인도 없이 사라지지 않게. */
const trim = (xs: Pick[]) => { let n = xs.length - KEEP; return n > 0 ? xs.filter((p) => !(n > 0 && p.grade && p.seen && n--)) : xs; };
/** 결과를 본 기록은 가볍게 — 저장본이 작아야 계정 저장이 빠르다. */
export const slim = (p: Pick): Pick => ({ ...p, trio: p.trio.map((s) => ({ ...s, comp: "", hint: [0, 0, 0, 0] as Seal["hint"] })), res: p.res?.map((r, i) => (r && i !== p.me ? { ...r, eid: "", ko: "", h: "", a: "", hs: 0, as: 0 } : r)) });
export function tally(t: TN): { count: Partial<Record<Grade, number>>; eye: Record<string, Eye> } {
  if (t.count && t.eye) return { count: { ...t.count }, eye: { ...t.eye } }; const x = { count: {} as Partial<Record<Grade, number>>, eye: {} as Record<string, Eye> }; for (const p of t.picks) if (p.grade) add(x, p); return x;
}
function add(x: { count: Partial<Record<Grade, number>>; eye: Record<string, Eye> }, p: Pick) { if (!p.none) x.count[p.grade!] = (x.count[p.grade!] ?? 0) + 1; const b = hit(p, p.me), k = ROUNDS[p.round].key, e = x.eye[k] ?? { n: 0, me: 0, ai: 0 }; if (b != null) x.eye[k] = { n: e.n + 1, me: e.me + +b, ai: e.ai + +!!hit(p, p.ai) }; }

const lineOf = (c?: Card) => (c ? (LINE[c.pos] === "GK" ? "DEF" : LINE[c.pos]) : "");
/** 채점하는 자리 — 고를 때 보여 준 라운드의 자리 그대로(그 뒤 대표 포지션이 바뀌어도). 수비 라운드의 골키퍼만 따로. */
export const lineIn = (round: number, c?: Card): Line => (c && LINE[c.pos] === "GK" ? "GK" : ROUNDS[round].key);
/** 결과에 적을 사실 — 골키퍼는 골 대신 실점, 수비수는 실점도. home = 봉인할 때의 홈·원정(옛 기록에는 결과에 없다). */
export const conceded = (r: Res, home: boolean) => ((r.home ?? home) ? r.as : r.hs);
export function facts(r: Res, line: Line, home: boolean): [string, number | string][] {
  const ga = conceded(r, home), gf = r.hs + r.as - ga, end = gf > ga ? "승" : gf === ga ? "무" : "패"; return line === "GK" ? [["실점", ga], ["팀 결과", end]] : line === "DEF" ? [["실점", ga], ["골·도움", r.g + r.as_]] : [["골", r.g], ["도움", r.as_]];
}
/** 한 줄로 — '2골 1도움' · '무실점' · '3실점'. 수비수의 무실점은 한 시간 넘게 뛴 경기만. */
export function deedKo(r: Res, line: Line, home: boolean): string {
  const ga = conceded(r, home), clean = !ga && r.min >= 60 && (line === "GK" || line === "DEF"); return [r.g ? `${r.g}골` : "", r.as_ ? `${r.as_}도움` : "", clean ? "무실점" : line === "GK" && ga ? `${ga}실점` : ""].filter(Boolean).join(" ");
}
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
/** 지금 고를 수 있는 후보 — 킥오프 전만, 가장 이른 경기일부터. 그날만으로 모자라면 하루씩 넓힌다(자료는 사흘치). skip = 이미 봉인한 선수. */
export function open(n: Night, d: Data, line: string, now: number, skip: Set<string> = new Set()): Seal[] {
  const c = n.cards.filter((s) => Date.parse(s.ko) > now + 5 * 6e4 && !skip.has(s.id) && lineOf(d.byId.get(s.id)) === line), of = (s: Seal) => nightNo(Date.parse(s.ko)); let out: Seal[] = [];
  for (const k of [...new Set(c.map(of))].sort((p, q) => p - q)) { out = c.filter((s) => of(s) <= k); if (out.length >= ENOUGH) break; } return out;
}
/** 오늘의 세 라운드 — 처음 볼 때 정해 두고 하루 동안 안 바꾼다. 아직 안 고른 라운드는 한 명이라도 킥오프가 지나거나 경기가 미뤄지거나 결장이 되면 새 세 장, 시각만 바뀌었으면 시각만. 새 세 장의 씨앗은 앞의 세 장이라 새로고침으로 다시 뽑을 수 없다. */
export function deal(t: TN, n: Night, d: Data, key: string, day: string, now: number): TN {
  const same = t.day === day, sealed = new Set(t.picks.filter((p) => !p.grade).map((p) => p.trio[p.me].id)), live = new Map(n.cards.map((s) => [s.id, s]));
  const offers = ROUNDS.map((r, i) => {
    const old = same ? t.offers[i] ?? null : null; if (same && t.picks.some((p) => p.day === day && p.round === i)) return old;
    if (old) { const cur = old.map((s) => live.get(s.id)); if (!live.size && old.every((s) => Date.parse(s.ko) > now)) return old; if (cur.every((s, k) => s && s.eid === old[k].eid && Date.parse(s.ko) > now)) return cur.every((s, k) => s!.ko === old[k].ko) ? old : old.map((s, k) => ({ ...s, ko: cur[k]!.ko })); }
    return trio(open(n, d, r.key, now, sealed), d, r.key, hash(`${key}|${day}|tn${i}${old ? `|${old.map((s) => s.id).join()}` : ""}`), sealed); });
  return same && offers.every((o, i) => o === (t.offers[i] ?? null)) ? t : { ...t, day, offers };
}
export const left = (t: TN) => t.offers.flatMap((o, i) => (o && !t.picks.some((p) => p.day === t.day && p.round === i) ? [i] : []));

type Bag = { coins: number; own: Record<string, { n: number; at: string; ovr: number }>; fresh: string[]; tn?: TN };
/** 고르기 — 카드는 바로 내 것(선발에도 쓸 수 있다), 등급만 봉인. */
export function choose<S extends Bag>(s: S, d: Data, round: number, me: number, day: string): S | null {
  const t = s.tn ?? emptyTN, o = t.offers[round], c = o && d.byId.get(o[me].id); if (!o || !c || t.picks.some((p) => p.day === day && p.round === round)) return null;
  const had = s.own[c.id], pick: Pick = { day, round, trio: o, me, ai: aiOf(o), ovr: c.ovr, isNew: !had };
  return { ...s, coins: s.coins + (had ? DUP[tierOf(c.ovr).key] : 0), own: { ...s.own, [c.id]: had ? { ...had, n: had.n + 1 } : { n: 1, at: day, ovr: c.ovr } }, fresh: had ? s.fresh : [c.id, ...s.fresh].slice(0, 80), tn: { ...t, picks: trim([...t.picks, pick]) } };
}
/** 봉인한 뒤 첫 경기의 기록 — 그 경기 번호이거나(날짜가 당겨져도) 그 뒤 due 전까지의 경기. least = 이만큼은 뛴 경기만(0 분은 '시간 모름'이라 센다). */
const resOf = (n: Night, s: Seal, least: number, due: number): Res | null => n.by.get(s.id)?.find((x) => (x.eid === s.eid || Date.parse(x.ko) >= Date.parse(s.ko) - HOUR) && Date.parse(x.ko) < due && (!x.res.min || x.res.min >= least))?.res ?? null;
/** 견줄 카드(AI·놓친 카드)의 기록 — 고를 때 내건 그 경기만. 뒤의 경기까지 찾으면 언제 들어왔느냐에 따라 AI 의 평점이 달라진다. */
const thatOf = (n: Night, s: Seal): Res | null => n.by.get(s.id)?.find((x) => x.eid === s.eid || Math.abs(Date.parse(x.ko) - Date.parse(s.ko)) < 36 * HOUR)?.res ?? null;
/** 봉인이 끝나는 때 — 킥오프부터 열흘. 기록이 흐르는 동안만 센다: 휴식기나 평점 수집이 멈춘 때(12월 3주)는 다시 기록이 들어온 날부터 나흘 더, 아직이면 끝이 없다(Infinity).
 *  지금 시각이 아니라 기록의 날짜로만 정해서, 날마다 온 사람과 3주 만에 온 사람이 같은 답을 받는다. */
const dueOf = (kos: number[], at: number) => { const k = kos.find((x) => x >= at + GIVE_UP - 2 * DAY); return k == null ? Infinity : k < at + GIVE_UP ? at + GIVE_UP : k + RESUME; };
/** 채점 — line = 내 카드의 자리. void_ = AI 카드의 경기 자료가 없어 비교하지 않음(결장이면 내 승리). */
export function judge(p: Pick, res: (Res | null)[], line: Line, void_ = false): Pick {
  const m = res[p.me]; if (!m) return { ...p, res, grade: "base", none: true, coin: gradeInfo("base").coin };
  const a = res[p.ai], grade = gradeOf(m.r, m.g, line), vs = p.me === p.ai || (!a && void_) ? undefined : !a || one(m.r) > one(a.r) ? "w" : one(m.r) === one(a.r) ? "d" : "l"; return { ...p, res, grade, vs, coin: gradeInfo(grade).coin + (vs === "w" ? WIN : 0) };
}
/** 끝난 경기를 찾아 봉인을 푼다 — 결장·15분 미만이면 다음 경기까지 봉인이 이어지고, 열흘이 지나면 있는 기록으로(없으면 BASE). AI 카드의 경기가 아직이면 기다린다. */
export function settle<S extends Bag>(s: S, n: Night, now: number, d: Data): S {
  const t = s.tn; if (!t || !t.picks.some((p) => !p.grade)) return s;
  let coins = s.coins, any = false; const vs = { ...t.vs }, best = { ...t.best }, sum = tally(t), from = n.from ?? 0, all = [...n.by.values()].flat(), told = new Set(all.map((x) => x.eid)), kos = all.map((x) => Date.parse(x.ko)).sort((p, q) => p - q);
  const picks = t.picks.map((p) => {
    if (p.grade) return p; const me = p.trio[p.me], ai = p.trio[p.ai], at = Date.parse(me.ko), on = Date.parse(ai.ko), gone = at < from; if (!n.old && (gone || on < from)) return p;      // 이 자료보다 오래된 봉인 — 뒤의 경기로 잘못 채점하지 않게 오래된 결과를 받을 때까지
    const due = dueOf(kos, at), end = gone || now >= due + SURE, m = gone ? null : resOf(n, me, MIN_PLAY, due) ?? (end ? resOf(n, me, 0, due) : null); if (!m && !end) return p;
    const res = p.trio.map((x, i) => (i === p.me ? m : Date.parse(x.ko) < from ? null : thatOf(n, x))), miss = !!m && p.ai !== p.me && !res[p.ai];
    const out = told.has(ai.eid) && now - on > SURE; if (miss && !out && now - on < LATE) return p;       // out = 그 경기 자료는 왔는데 AI 카드만 없음(결장)
    const q = judge(p, res, lineIn(p.round, d.byId.get(me.id)), !out); any = true; coins += q.coin ?? 0; if (q.vs) vs[q.vs]++; add(sum, q);
    const r = q.res![q.me]; if (r) { const b = best[me.id], up = !b || rank(q.grade!) > rank(b.g) || (q.grade === b.g && r.r > b.r); best[me.id] = { ...(up ? { g: q.grade!, r: r.r, at: r.ko.slice(0, 10) } : b), n: (b?.n ?? 0) + 1 }; }
    return q; });
  return any ? { ...s, coins, tn: { ...t, picks, vs, best, ...sum } } : s;
}
/** 자리와 등급에 맞는 경기 한 장면 — [평점 아래, 위, 골, 도움, 팀 득점, 실점]. 골키퍼는 골이 없고 무실점으로. */
const SCENE: Record<Line, Record<Grade, [number, number, number, number, number, number]>> = {
  GK: { historic: [9.5, 10, 0, 0, 1, 0], phenom: [8.9, 9.4, 0, 0, 1, 0], hot: [8, 8.8, 0, 0, 0, 0], prime: [7, 7.9, 0, 0, 2, 1], base: [5.6, 6.9, 0, 0, 1, 3] }, DEF: { historic: [9.1, 9.9, 1, 1, 3, 0], phenom: [8.4, 9, 0, 1, 2, 0], hot: [7.7, 8.3, 0, 0, 1, 0], prime: [7, 7.6, 0, 0, 1, 1], base: [5.8, 6.9, 0, 0, 0, 2] },
  MID: { historic: [9.6, 10, 2, 1, 4, 1], phenom: [8.9, 9.5, 1, 1, 3, 1], hot: [8, 8.8, 1, 0, 2, 1], prime: [7, 7.9, 0, 0, 1, 1], base: [5.9, 6.9, 0, 0, 0, 1] }, ATT: { historic: [9.9, 10, 3, 0, 4, 1], phenom: [9, 9.7, 2, 0, 3, 1], hot: [8, 8.9, 1, 0, 2, 1], prime: [7, 7.9, 0, 1, 1, 0], base: [5.9, 6.9, 0, 0, 0, 1] } };
/** 그 등급이면 이만큼까지는 먹어도 말이 되는 실점 — 26/27 실제 기록: 8점 넘은 골키퍼·7.7 넘은 수비수의 97%가 2실점 이하, 9.7 넘은 골키퍼는 전부 1실점 이하. */
const CAP: Record<Grade, number> = { historic: 1, phenom: 2, hot: 2, prime: 3, base: 9 };
/** 시험 모드의 경기 결과 — 지난 열흘 실제로 있었던 같은 자리·같은 등급의 활약을 빌려 온다(팀 이름은 봉인한 경기, 점수는 그 선수 쪽으로 맞춤). 그 등급이 자료에 없으면 SCENE. want 가 없으면 공개한 확률대로.
 *  같은 경기의 카드끼리는 점수가 하나 — 골키퍼·수비수가 먹을 수 있는 실점을 먼저 정하고, 공격수의 골이 모자라면 그 안에서 점수를 올린다. */
export function rehearse(t: TN, n: Night | null, d: Data, r: Rng, want?: Grade): Night {
  type Play = { sc: [number, number]; cap: [number, number]; used: [number, number]; xs: Done[] };      // 홈·원정의 [득점, 득점의 한계, 카드들이 이미 쓴 골] · 이 경기의 카드들
  const roll = (): Grade => { let k = r() * 100; for (const g of GRADES) { k -= g.p; if (k < 0) return g.key; } return "base"; }, by = new Map<string, Done[]>(), done: Done[] = [], open_ = t.picks.filter((p) => !p.grade), games = new Map<string, Play>(), side = (x: Done): [number, number] => (x.home ? [x.res.hs, x.res.as] : [x.res.as, x.res.hs]);
  const pool = new Map<string, Done[]>(); for (const x of n?.done ?? []) { const c = d.byId.get(x.id), l = c && LINE[c.pos]; if (l && x.res.min >= MIN_PLAY) { const k = `${l}|${gradeOf(x.res.r, x.res.g, l as Line)}`; pool.set(k, [...(pool.get(k) ?? []), x]); } }
  const put = (s: Seal, line: Line, g: Grade) => {
    if (by.has(s.id)) return; const back = line === "GK" || line === "DEF", cap = back ? CAP[g] : 9, z = SCENE[line][g], xs = (pool.get(`${line}|${g}`) ?? []).filter((x) => side(x)[1] <= cap), me = s.home ? 0 : 1, op = 1 - me, m = games.get(s.eid), any = (ys: Done[]) => ys[Math.floor(r() * ys.length)];
    const need = (x: Done) => (m?.used[me] ?? 0) + x.res.g + x.res.as_, had = m && [m.sc[me], m.sc[op]].join(), fit = m ? xs.filter((x) => need(x) <= m.sc[me] && (!back || !side(x)[1] === !m.sc[op])) : xs, near = fit.filter((x) => side(x).join() === had), x = any(near.length ? near : fit) ?? (m && xs.filter((q) => need(q) <= m.cap[me]).sort((p, q) => need(p) - need(q))[0]), use = (m?.used[me] ?? 0) + (x ? x.res.g + x.res.as_ : z[2] + z[3]);
    const ok = !m || (use <= Math.max(m.sc[me], m.cap[me]) && m.sc[op] <= cap), [gf, ga] = x ? side(x) : [z[4], z[5]], q = x ? x.res : { min: 90, r: +(z[0] + r() * (z[1] - z[0])).toFixed(2), g: z[2], as_: z[3] }, own: Play = m && ok ? m : { sc: s.home ? [gf, ga] : [ga, gf], cap: [9, 9], used: [0, 0], xs: [] };      // ok 가 아니면(무실점 골키퍼와 그를 상대로 3골) 이 카드만 따로 점수를 갖는다
    own.sc[me] = Math.max(own.sc[me], own === m ? use : 0); own.cap[op] = Math.min(own.cap[op], Math.max(cap, own.sc[op])); own.used[me] += q.g; if (!m) games.set(s.eid, own);
    const o: Done = { ...s, res: { min: q.min, r: q.r, g: q.g, as_: q.as_, eid: s.eid, ko: s.ko, h: s.h, a: s.a, hs: 0, as: 0, home: s.home } }; own.xs.push(o); for (const k of own.xs) { k.res.hs = own.sc[0]; k.res.as = own.sc[1]; } done.push(o); by.set(s.id, [o]); };
  const mine = open_.map((p): [Seal, Line] => [p.trio[p.me], lineIn(p.round, d.byId.get(p.trio[p.me].id))]), ORDER = ["GK", "DEF", "ATT", "MID"]; for (const [s, l] of mine.sort((p, q) => ORDER.indexOf(p[1]) - ORDER.indexOf(q[1]))) put(s, l, want ?? roll());      // 내 카드부터 — 같은 선수가 다른 라운드의 놓친 카드여도 고른 등급이 먼저
  for (const p of open_) for (const s of p.trio) put(s, lineIn(p.round, d.byId.get(s.id)), roll()); return { cards: [], done, by };
}
/** 연습 — 이미 끝난 하루의 경기에서 세 장. 힌트와 예상은 그 경기 전 기록으로만 만들어 둔 것이라 결과를 새지 않는다. 코인·전적 없음. */
export function practice(n: Night, d: Data, seed: number): { day: string; line: string; pick: Omit<Pick, "me"> } | null {
  const on = new Map<number, Done[]>(); for (const x of n.done) { const k = nightNo(Date.parse(x.ko)); on.set(k, [...(on.get(k) ?? []), x]); } const days = [...on].filter(([, xs]) => xs.length >= 40), r = rng(seed); if (!days.length) return null;      // 하루 = 화면의 '밤'과 같은 뜻
  const [k, xs] = days[Math.floor(r() * days.length)], day = new Date(k * DAY).toISOString().slice(0, 10), line = ROUNDS[Math.floor(r() * 3)].key, o = trio(xs, d, line, seed); if (!o) return null;
  return { day, line, pick: { day, round: ROUNDS.findIndex((x) => x.key === line), trio: o, ai: aiOf(o), ovr: 0, isNew: false, res: (o as Done[]).map((x) => x.res) } };
}
/** 킥오프 — 한국 시각. */
export const kick = (iso: string) => { const k = new Date(Date.parse(iso) + 9 * HOUR); return { d: `${k.getUTCMonth() + 1}/${k.getUTCDate()}`, wd: "일월화수목금토"[k.getUTCDay()], t: k.toISOString().slice(11, 16) }; };
