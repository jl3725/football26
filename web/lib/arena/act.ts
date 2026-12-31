import type { Plan } from "./engine";
import { during, filmOf, mine, rally, ready, theirs } from "./bout";
import { open, rivalOf, scheme, target, teamOf, weekOf } from "./nemesis";
import { foeOf, NM } from "./rivals";
import { fresh, today } from "./rng";
import { begin, buy, ENGINE, finish, fresh3, lastOf, report, rivalAt, roll, seedOf, type Drawn, type Line, type Live, type Save } from "./store";
import { choose, deal, emptyTN, GRADES, hit, rehearse, settle, slim, type Grade, type Night } from "./tonight";
import { claim, GOALS, startOf, ticket, VISITS } from "./mission";
import { openForm, scouted, takeForm } from "./special";
import { BENCH } from "./bench";
import { formOf, okXY, same, whyNot, type XY } from "./shape";
import { FORMATIONS } from "../xi";
import { okTac, PRESET, styleOf, tacOf, type Tac } from "./tactics";
import { mean } from "./squad";
import { pidOf, STYLE, tierOf, type Card, type Data, type Style, type Tier } from "./types";
import { badgeOf, isBadge, MARKS, type Badge, type Ident } from "./club";

// 저장본을 바꾸는 길은 이 함수 하나 — 화면은 '무엇을 하겠다'만 보내고, 될 일인지와 결과는 여기서 정한다.
// 로그인하지 않으면 브라우저가, 로그인하면 서버(app/account/[op])가 같은 함수를 돌린다. 그래서 코인·카드·전적을 화면에서 고쳐 보낼 수 없다.
export type Adm = { do: "day" } | { do: "nemesis" } | { do: "grade"; grade?: Grade } | { do: "card"; id: string } | { do: "reset" };
export type Act = { t: "begin" } | { t: "sync" } | { t: "pack"; premium: boolean } | { t: "xi"; form: string; xi: (string | null)[]; /** 직접 놓은 자리 — 없으면 포메이션 그대로 */ xy?: XY[]; /** 벤치도 함께 바꿀 때(선발과 벤치를 맞바꿈) */ bench?: (string | null)[] } | { t: "bench"; /** null = 자동 */ bench: (string | null)[] | null } | { t: "style"; style: Style } | { t: "tac"; tac: Tac }
  | { t: "nemesis" } | { t: "start"; /** 0 · 1 · 2 = 오늘의 경기, 3 = THE NEMESIS */ i: number; /** 교체를 벤치에 맡김 */ auto?: boolean } | { t: "sub"; /** 경기 시각(초) — 그 뒤 공이 멈출 때 */ at: number; subs: [number, string][] } | { t: "second"; plan: Plan; subs: [number, string][]; tac?: Tac } | { t: "full" } | { t: "choose"; round: number; me: number } | { t: "seen"; /** 오래된 것부터 이만큼만 — 없으면 전부 */ n?: number; /** 방금 본 그 카드 [날, 라운드] — 보는 사이 더 오래된 봉인이 풀려도 엉뚱한 카드를 봤다고 적지 않게 */ of?: [string, number] } | { t: "form"; issue: string } | { t: "take"; i: number } | { t: "gift" } | { t: "claim"; /** 창단 목표·방문 보상의 이름 */ id: string } | { t: "club"; name: string; badge: Badge } | ({ t: "adm" } & Adm);
export type Env = { now: number; night: Night | null; test?: boolean };            // test = 관리자의 시험용 저장본(코인 무한, 날짜 넘기기)
export type Out = { save: Save; drawn?: Drawn[]; cards?: Card[]; coin?: number; xp?: number; end?: End };      // xp = 이번 행동으로 오른 구단 경험치
/** 이번 행동으로 끝난, 자정을 넘긴 경기 — 오늘의 칸(games)에는 남지 않아 따로 알린다. */
export type End = { i: number; opp: string; gf: number; ga: number; coin: number };
export type No = { err: string; save?: Save };                                    // save = 거절했지만 저장본은 새것(킥오프가 지나 후보가 바뀐 때)
export const RICH = 999_999;
const DAY = 864e5, int = (x: unknown, lo: number, hi: number): x is number => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi;
export const dayOf = (s: Save | null, now: number) => today(now + (s?.off ?? 0) * DAY);

// 구단 레벨 — 경기를 치르고 새 카드를 얻으면 경험치가 오른다. 보상은 문장 표식이 풀리는 것뿐, 코인·카드는 주지 않는다(재화 흐름은 그대로).
// 값은 매일 세 경기·무료 팩·TONIGHT 세 장을 다 하는 사람 기준으로 잡았다: 하루 110~130 → 한 달 LV 13 · 넉 달 LV 25 · 한 해 LV 43 안팎(scripts/arena-check.cjs 가 120일을 돌려 잰다).
export const XP = { game: [{ w: 24, d: 12, l: 8 }, { w: 32, d: 16, l: 8 }, { w: 44, d: 22, l: 10 }, { w: 80, d: 30, l: 14 }], card: { world: 40, elite: 18, star: 10, regular: 6, squad: 4 } as Record<Tier, number>, first: 100, step: 40, top: 99 } as const;
/** 구단 평판 — 레벨 구간의 이름. */
export const REP = [{ lv: 35, en: "WORLDWIDE", ko: "세계" }, { lv: 20, en: "CONTINENTAL", ko: "대륙" }, { lv: 10, en: "NATIONAL", ko: "전국" }, { lv: 5, en: "REGIONAL", ko: "권역" }, { lv: 1, en: "LOCAL", ko: "지역" }] as const;
export const NAME = { min: 2, max: 16 } as const;
const n0 = (x: unknown) => (typeof x === "number" && Number.isFinite(x) && x > 0 ? x : 0), cardXp = (ovr: number) => XP.card[tierOf(n0(ovr)).key];
const gameXp = (i: number, gf: number, ga: number) => { const x = XP.game[i] ?? XP.game[1]; return gf > ga ? x.w : gf === ga ? x.d : x.l; };
/** 경험치 칸이 없던 저장본 — 가진 카드와 지난 전적으로 처음 값을 센다. 난이도는 남아 있지 않아 top 이 아니면 EVEN 으로. */
export function seedXp(s: Save, top = false): number {
  const g = XP.game[top ? 2 : 1], rec = [s.rec, ...(Array.isArray(s.past) ? s.past.map((p) => p?.rec) : [])];
  return Object.values(s.own).reduce((n, o) => n + cardXp(o?.ovr), 0) + rec.reduce((n, r) => n + n0(r?.w) * g.w + n0(r?.d) * (top ? g.w : g.d) + n0(r?.l) * (top ? g.w : g.l), 0);
}
export const xpOf = (s: Save) => Math.floor(n0(s.xp ?? seedXp(s)));
/** 다음 레벨까지 필요한 경험치 — 레벨마다 step 씩 는다. */
export const needOf = (lv: number) => XP.first + XP.step * (lv - 1);
/** 경험치 → 레벨. at = 이 레벨에서 쌓은 값, need = 다음 레벨까지 필요한 값(최고 레벨이면 0). */
export function levelOf(xp: number): { lv: number; at: number; need: number; rep: (typeof REP)[number] } {
  let lv = 1, at = Math.floor(n0(xp)); while (lv < XP.top && at >= needOf(lv)) { at -= needOf(lv); lv++; }
  return { lv, at, need: lv < XP.top ? needOf(lv) : 0, rep: REP.find((r) => lv >= r.lv)! };
}
const HIDDEN = new RegExp("[\\p{Cc}\\p{Cf}]", "gu");          // 줄바꿈 밖의 제어 글자와 폭 없는 글자
/** 구단 이름 — 앞뒤·겹친 공백과 안 보이는 글자를 정리한 뒤 2~16자. 아니면 null. */
export const tidyName = (x: string) => x.normalize("NFC").replace(/\s+/g, " ").replace(HIDDEN, "").replace(/ {2,}/g, " ").trim();
export const clubName = (x: unknown): string | null => { if (typeof x !== "string" || x.length > 200) return null; const t = tidyName(x), n = Array.from(t).length; return n >= NAME.min && n <= NAME.max ? t : null; };
/** 화면에 그릴 구단 — 정하지 않았거나 깨진 값이면 기본값(이름은 빈칸, 문장은 저장본 열쇠로 정한 것). */
export const clubOf = (s: Save): Ident => ({ name: clubName(s.club?.name) ?? "", badge: isBadge(s.club?.badge) ? { s: s.club.badge.s, p: s.club.badge.p, m: s.club.badge.m, a: s.club.badge.a, b: s.club.badge.b } : badgeOf(s.key) });
/** 브라우저에서 가져온 기록의 구단·경험치 — 이름과 문장은 규칙대로만, 경험치는 가진 카드와 전적으로 설명되는 값까지만. */
export function carried(s: Save): Pick<Save, "club" | "xp" | "start"> {
  const xp = Math.min(xpOf(s), seedXp(s, true)), name = clubName(s.club?.name), b = s.club?.badge;
  const q = startOf(s), got = [...new Set(q.got)].filter((g) => [...GOALS, ...VISITS].some((v) => v.id === g)), start = { ...q, got, days: Math.min(q.days, 7), tk: Object.fromEntries(VISITS.map((v) => [v.kind, got.includes(v.id) ? Math.min(1, ticket(s, v.kind)) : 0])) };      // 개봉권은 받은 적이 있을 때 한 장까지
  return { xp, ...(s.start ? { start } : null), club: name && isBadge(b) && MARKS[b.m].lv <= levelOf(xp).lv ? { name, badge: { s: b.s, p: b.p, m: b.m, a: b.a, b: b.b } } : undefined };
}

export function act(s0: Save | null, d: Data, a: Act, e: Env): Out | No {
  const out = grown(s0, one(s0, d, a, e), a), rich = (s?: Save) => (s && e.test ? { ...s, coins: RICH, free: false } : s);
  return "err" in out ? { ...out, save: rich(out.save) } : { ...out, save: rich(out.save)! };
}
/** 경험치 — 이번 행동으로 새로 생긴 카드와 끝난 경기만큼. 어느 길로 얻은 카드든 여기 한 곳에서 센다. 처음부터 다시(관리자 초기화)면 0 에서. */
function grown(s0: Save | null, o: Out | No, a: Act): Out | No {
  if ("err" in o) return o; const s = o.save, was = s0 && s0.key === s.key ? s0 : null; let n = o.end ? gameXp(o.end.i, o.end.gf, o.end.ga) : 0;
  if (was?.own !== s.own) for (const id of Object.keys(s.own)) if (!was?.own[id]) n += cardXp(s.own[id].ovr);
  const i = a.t === "full" ? was?.live?.i : undefined, g = i == null ? null : lastOf(s, i); if (g && lastOf(was!, i!) !== g) n += gameXp(i!, g.gf, g.ga);
  return n ? { ...o, xp: n, save: { ...s, xp: (was ? xpOf(was) : 0) + n } } : o;
}
function one(s0: Save | null, d: Data, a: Act, e: Env): Out | No {
  if (a.t === "begin") { if (s0) return { err: "이미 시작한 기록" }; const b = begin(d, e.now); return { save: night(b.save, d, e), cards: b.cards }; }
  if (!s0) return { err: "시작하지 않은 기록" };
  const s = roll(s0, d, dayOf(s0, e.now)), own = (id: unknown): id is string => typeof id === "string" && !!s.own[id] && d.byId.has(id), late = fresh3(s.live) && s.live.day ? s.live : null;
  // 자정을 넘긴 경기 — 이어서 끝내거나, 새 경기를 시작하면 지금까지의 지시로 끝난다(진행 중인 경기는 늘 하나). 며칠이 지나도 같다: 결과는 씨앗과 지시로 이미 정해져 있어 미뤄 얻는 것이 없다
  if (late && a.t === "full") return late.plan ? over(s, late) : { err: "끝나지 않은 경기" };
  if (late && a.t === "start") { let x: Out; try { x = over(s, late); } catch { x = { save: { ...s, live: null } }; } const o = one(x.save, d, a, e); return "err" in o ? o : { ...x, save: o.save }; }            // 읽지 못하는 옛 경기가 새 경기를 막지 않게
  switch (a.t) {
    case "sync": return { save: night(s, d, e) };
    case "pack": { const r = buy(s, d, a.premium === true); return r ? { save: r.save, drawn: r.drawn } : { err: a.premium ? "코인 부족" : "오늘의 무료 팩은 이미 개봉" }; }
    case "xi": {
      if (!Object.hasOwn(FORMATIONS, a.form) || !Array.isArray(a.xi) || a.xi.length !== 11) return { err: "없는 포메이션" };
      const xs = a.xi.filter((x) => x != null); if (!xs.every(own) || new Set(xs).size !== xs.length) return { err: "가지고 있지 않은 카드" }; if (new Set(xs.map(pidOf)).size !== xs.length) return { err: "같은 선수는 한 장만 출전" };
      if (a.xy !== undefined && !okXY(a.xy)) { const v = a.xy as unknown as XY[]; return { err: (Array.isArray(v) && v.length === 11 && v.every((p) => Array.isArray(p) && p.length === 2) && whyNot(v)) || "놓을 수 없는 자리" }; }
      const xi = a.xi.map((x) => x ?? null), xy = a.xy && !same(a.xy, a.form) ? a.xy.map(([x, y]): XY => [x, y]) : undefined, seats = benched(a.bench, xi, own); if (typeof seats === "string") return { err: seats };
      const moved = a.form !== s.form || JSON.stringify(xy) !== JSON.stringify(s.xy) || xi.some((x, i) => x !== s.xi[i]), { xy: _, ...rest } = s;
      return { save: { ...rest, form: a.form, xi, ...(xy ? { xy } : null), ...(seats ? { bench: seats } : null), ...(moved && !s.start?.xi ? { start: { ...startOf(s), xi: true } } : null) } }; }
    case "bench": { const { bench: _, ...rest } = s; if (a.bench === null) return { save: s.bench ? rest : s }; const seats = benched(a.bench, s.xi, own); if (typeof seats === "string") return { err: seats }; return seats ? { save: { ...rest, bench: seats } } : { err: "없는 벤치" }; }
    case "style": return Object.hasOwn(STYLE, a.style) ? { save: { ...s, style: a.style, tac: [...PRESET[a.style]] as Tac } } : { err: "없는 전술" };            // 기본 전술 = 다이얼 묶음
    case "tac": return okTac(a.tac) ? { save: { ...s, tac: [...a.tac] as Tac, style: styleOf(a.tac).style } } : { err: "없는 전술" };            // 이름표 = 가장 가까운 기본 전술
    case "nemesis": {
      if (s.nm && foeOf(d, rivalOf(s.nm))) return { save: s }; const xi = s.xi.map((x) => (own(x) ? d.byId.get(x)! : null)), mineAll = Object.keys(s.own).flatMap((id) => (own(id) ? [d.byId.get(id)!] : [])); if (xi.length !== 11 || xi.some((c) => !c)) return { err: "선발 11명 부족" };
      const f = formOf(s), now = { form: s.form, xi: xi as Card[], tac: tacOf(s) }, me = target(mineAll, now, mean(xi, f)), team = me === now ? mine(xi as Card[], f, s, mineAll, s.bench, d) : teamOf(me, mineAll, d);
      return { save: { ...s, nm: { wk: weekOf(s.day), me: { form: me.form, xi: me.xi.map((c) => c.id), tac: me.tac }, ...(me === now ? null : { best: true as const }), foe: scheme(mineAll, team, d), games: s.nm?.games ?? [] } } }; }      // 상대 카드가 명단에서 빠졌으면 치른 기록은 두고 다시 짠다
    case "start": {
      const rv = int(a.i, 0, NM) ? rivalAt(s, a.i) : undefined; if (!rv || (a.i === NM ? !open(s.nm, s.day) : s.games[a.i])) return { err: a.i === NM ? "이번 주 도전 완료" : "오늘 치를 수 없는 경기" }; if (fresh3(s.live)) return s.live.i === a.i ? { save: s } : { err: "진행 중인 다른 경기 있음" };
      const xi = s.xi.map((x) => (own(x) ? d.byId.get(x)! : null)), foe = foeOf(d, rv); if (xi.length !== 11 || xi.some((c) => !c) || !foe) return { err: "선발 11명 부족" };
      const seed = seedOf(s, a.i), me = mine(xi as Card[], formOf(s), s, Object.keys(s.own).flatMap((id) => (own(id) ? [d.byId.get(id)!] : [])), s.bench, d);
      return { save: { ...s, live: { v: ENGINE, i: a.i, seed, form: s.form, ...(s.xy && okXY(s.xy) ? { xy: s.xy } : null), ...(a.auto === true ? { auto: true as const } : null), me, opp: ready(me, theirs(foe, d), a.i, seed).side } } }; }                              // 상대 감독은 내 선발을 보고 난이도만큼 다이얼을 옮긴다
    case "sub": { const l = s.live; if (!fresh3(l)) return { err: "진행 중인 경기 없음" }; const r = during(l, a.at, a.subs); return typeof r === "string" ? { err: r } : { save: { ...s, live: r } }; }
    case "second": {
      const l = s.live; if (!fresh3(l)) return { err: "진행 중인 경기 없음" }; if (l.plan) return { save: s };
      const r = rally(l, a.plan, a.subs, a.tac); return typeof r === "string" ? { err: r } : { save: { ...s, live: r } }; }
    case "full": {
      const l = s.live; if (!fresh3(l) || !l.plan) return { err: "끝나지 않은 경기" }; const m = played(l), foe = rivalAt(s, l.i), dark = l.i === NM ? new Set(s.nm?.foe.xi.filter((x) => !s.nm!.me.xi.includes(x))) : null, star = dark && m.all.filter((x) => x.side === 1 && x.id && dark.has(x.id)).sort((p, q) => q.rating - p.rating)[0];
      const r = finish(s, l.i, { opp: foe?.name ?? l.opp.name, crest: l.opp.logo ?? "", gf: m.gf, ga: m.ga, mom: m.mom.name, rating: m.mom.rating, rep: report(l) }, m.men, star ? [star.id!, star.goals, star.assists, star.rating] : undefined); return { save: r.save, coin: r.coin }; }
    case "choose": {
      if (!int(a.round, 0, 2) || !int(a.me, 0, 2) || !e.night) return { err: "고를 수 없는 카드" };
      const t = s.tn ?? emptyTN, was = t.offers[a.round], y = deal(t, e.night, d, s.key, s.day, e.now), s1 = { ...s, tn: y }; if (!was || !y.offers[a.round]?.every((x, k) => x.id === was[k].id)) return { err: y.offers[a.round] ? "경기 시작·결장으로 새 후보 · 다시 선택" : "고를 수 있는 경기 없음", save: s1 };
      const x = choose(s1, d, a.round, a.me, s.day); return x ? { save: x } : { err: "이미 고른 라운드" }; }
    case "form": { const r = openForm(s, d, String(a.issue), fresh()); return typeof r === "string" ? { err: r } : { save: r }; }
    case "take": { if (!int(a.i, 0, 2)) return { err: "고를 수 없는 카드" }; const r = takeForm(s, d, a.i); return r ? { save: r.save, cards: [r.card] } : { err: "열어 둔 팩 없음" }; }
    case "club": {
      const name = clubName(a.name); if (!name) return { err: `구단 이름은 ${NAME.min}~${NAME.max}자` }; if (!isBadge(a.badge)) return { err: "고를 수 없는 문장" };
      const m = MARKS[a.badge.m], b = a.badge; if (m.lv > levelOf(xpOf(s)).lv) return { err: `${m.en} 표식은 LV ${m.lv}부터` };
      return { save: { ...s, club: { name, badge: { s: b.s, p: b.p, m: b.m, a: b.a, b: b.b } } } }; }
    case "claim": { const r = claim(s, a.id); return typeof r === "string" ? { err: r } : r; }
    case "gift": { const { gift: _, ...rest } = s; return { save: s.gift ? rest : s }; }
    case "seen": { const of = Array.isArray(a.of) ? a.of : null; let n = int(a.n, 1, 99) ? a.n : Infinity; return { save: s.tn ? { ...s, tn: { ...s.tn, picks: s.tn.picks.map((p) => (p.grade && !p.seen && (of ? p.day === of[0] && p.round === of[1] : n-- > 0) ? slim({ ...p, seen: true }) : p)) } } : s }; }
    case "adm": return e.test ? adm(s, d, a, e) : { err: "관리자 전용" };
  }
  return { err: "모르는 요청" };
}
/** 벤치로 저장할 일곱 칸 — 가진 카드, 겹치지 않고, 선발에 없는 선수만. 보내지 않았으면 undefined, 안 되면 이유. */
function benched(v: unknown, xi: (string | null)[], own: (id: unknown) => id is string): (string | null)[] | undefined | string {
  if (v === undefined) return undefined; if (!Array.isArray(v) || v.length !== BENCH) return `벤치는 ${BENCH}명`; const ids = v.filter((x) => x != null); if (!ids.every(own)) return "가지고 있지 않은 카드";
  const p = (ids as string[]).map(pidOf), on = new Set(xi.flatMap((x) => (x ? [pidOf(x)] : []))); return new Set(p).size !== p.length ? "같은 선수는 벤치에 한 장만" : p.some((x) => on.has(x)) ? "선발에 있는 선수" : v.map((x) => (x as string | null) ?? null);
}
/** 끝난 경기의 등급 확정 + 그 경기로 베스트에 뽑힌 카드 + 오늘의 세 라운드. */
function night(s0: Save, d: Data, e: Env): Save { if (!e.night) return scouted(s0, d); const x = scouted(settle(s0, e.night, e.now, d), d), y = deal(x.tn ?? emptyTN, e.night, d, x.key, x.day, e.now); return y === x.tn ? x : { ...x, tn: y }; }
/** 저장된 씨앗 · 두 팀 · 지시로 경기를 다시 계산 — 화면이 보낸 점수는 쓰지 않는다. */
export function played(l: Live) {
  const f = filmOf(l), men: Line[] = f.rated.flatMap((x) => (x.side === 0 && x.id ? [{ id: x.id, g: x.goals, a: x.assists, r: x.rating }] : [])); return { men, all: f.rated, gf: f.score[0], ga: f.score[1], mom: [...f.rated].sort((p, q) => q.rating - p.rating)[0] };
}
/** 자정을 넘긴 경기의 끝 — 그날의 칸은 없으니 코인 · 시작한 달의 전적 · 선수 기록만. 하프타임 지시를 안 낸 경기는 그대로 후반까지. */
function over(s: Save, l: Live): Out {
  const { nm, ...bare } = s, x = l.plan ? l : rally(l, "keep", [], undefined) as Live, m = played(x), mon = l.day!.slice(0, 7), now = mon === s.month, rec0 = now ? s.rec : s.past.find((p) => p.month === mon)?.rec ?? { w: 0, d: 0, l: 0, gf: 0, ga: 0 };
  const g = { opp: l.opp.name, gf: m.gf, ga: m.ga }, r = finish({ ...bare, rec: rec0, games: [] }, l.i, { ...g, crest: l.opp.logo ?? "", mom: m.mom.name, rating: m.mom.rating }, m.men), rec = r.save.rec, end = { i: l.i, ...g, coin: r.coin };
  // 주가 바뀐 뒤 끝난 THE NEMESIS — 그 주의 기록 한 줄에만 남고, 시즌 전적과 이번 주 상대는 그대로
  if (l.i === NM) { const wk = weekOf(l.day!), log = s.nmLog ?? [], had = log.find((x) => x[0] === wk)?.[1] ?? 0; return { coin: r.coin, end, save: { ...r.save, rec: s.rec, games: s.games, ...(nm ? { nm } : null), nmLog: [[wk, had || (g.gf > g.ga ? l.nth ?? 1 : 0)] as [string, number], ...log.filter((x) => x[0] !== wk)].sort((p, q) => q[0].localeCompare(p[0])).slice(0, 26) } }; }
  return { coin: r.coin, end, save: { ...r.save, games: s.games, ...(nm ? { nm } : null), ...(now ? null : { rec: s.rec, past: [{ month: mon, rec }, ...s.past.filter((p) => p.month !== mon)].sort((p, q) => q.month.localeCompare(p.month)).slice(0, 24) }) } };
}
/** 시험 도구 — 하루 넘기기 · 봉인 카드 등급 바로 확정(실제로 있었던 같은 자리의 활약으로, tonight.rehearse) · 카드 추가 · 처음부터. */
function adm(s: Save, d: Data, a: Adm, e: Env): Out | No {
  if (a.do === "day") { const x = { ...s, off: (s.off ?? 0) + 1 }; return { save: night(roll(x, d, dayOf(x, e.now)), d, e) }; }
  if (a.do === "nemesis") { const { nm: _, ...rest } = s; return { save: { ...rest, live: s.live?.i === NM ? null : s.live } }; }
  if (a.do === "reset") return one(null, d, { t: "begin" }, { ...e });
  if (a.do === "card") { const c = d.byId.get(a.id); if (!c) return { err: "없는 카드" }; return { save: s.own[c.id] ? s : { ...s, own: { ...s.own, [c.id]: { n: 1, at: s.day, ovr: c.ovr } }, fresh: [c.id, ...s.fresh].slice(0, 80) } }; }
  const t = s.tn; if (!t?.picks.some((p) => !p.grade)) return { err: "봉인 카드 없음" }; if (a.grade && !GRADES.some((g) => g.key === a.grade)) return { err: "없는 등급" };
  return { save: settle(s, rehearse(t, e.night, d, fresh(), a.grade), e.now, d) };
}
/** 기록실에 남길 확정된 선택 — 서버가 한 줄씩 저장한다. */
export const record = (p: NonNullable<Save["tn"]>["picks"][number]) => { const m = p.res?.[p.me], x = p.res?.[p.ai]; return { day: p.day, round: p.round, card: p.trio[p.me].id, ai: p.trio[p.ai].id, ovr: p.ovr, grade: p.none ? "none" : p.grade ?? null, rating: m?.r ?? null, ai_rating: x?.r ?? null, goals: m?.g ?? null, hit: hit(p, p.me), ai_hit: hit(p, p.ai), vs: p.vs ?? null, coin: p.coin ?? null }; };
