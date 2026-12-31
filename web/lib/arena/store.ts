import type { Plan } from "./engine";
import type { Cmd } from "./bout";
import type { Team } from "./sim";
import { openPack, PRICE, starter } from "./pack";
import { stack, type Print } from "./copies";
import { fresh, hash, today } from "./rng";
import { beaten, nmSeed, okNm, rivalOf, weekOf, type Nm, type NmLog, type Try } from "./nemesis";
import { dayRivals, NM, type Rival } from "./rivals";
import { autoXI, bestShape } from "./squad";
import type { Ident } from "./club";
import type { XY } from "./shape";
import { FORMATIONS } from "../xi";
import type { Offer } from "./special";
import type { TN } from "./tonight";
import { okTac, type Tac } from "./tactics";
import { okStart, visit, type Start } from "./mission";
import { growth, type Grow } from "./grow";
import { okGrown } from "./ovr";
import { STYLE, type Card, type Data, type Style } from "./types";

// 저장 — 로그인 없이 이 브라우저에만(localStorage 'arena:v1'). 아이폰 사파리는 7일 동안 안 들어오면 지울 수 있어 '기록 옮기기' 코드(코드로 내보내기·불러오기)를 같이 둔다.
export type Own = { n: number; at: string; ovr: number; via?: "tn"; /** 성장 보상을 치른 가장 높은 OVR — 없으면 ovr(grow.ts) */ top?: number; /** 훈련으로 오른 OVR — 아직 없는 기능의 자리(ovr.ts) */ tr?: number; p?: [number, number, number, number] };                                                  // n = 뽑힌 횟수(FINISH 가 이것으로 정해진다 — copies.ts) · at = 처음 뽑은 날 · ovr = 그때 OVR · via = TONIGHT 선정으로 받음 · p = 이 구단에서 [출전, 골, 도움, 최고 평점]
export type Game = { opp: string; crest: string; gf: number; ga: number; coin: number; mom: string; rating: number; /** 오늘 끝난 경기를 다시 열어 볼 재료 */ rep?: Live };
export type Live = { /** 경기 계산의 판(ENGINE) — 다르면 옛 엔진으로 시작한 경기(킥오프부터 다시) */ v?: number; /** 자정을 넘긴 경기 — 시작한 날. 그날의 칸은 이미 비워졌다(roll) */ day?: string; /** 주가 바뀐 뒤까지 이어진 THE NEMESIS — 그 주의 몇 번째 도전이었나 */ nth?: number; i: number; seed: number; form: string; /** 직접 놓은 자리 */ xy?: XY[]; /** 킥오프 때의 두 팀 — 선발 · 자리 · 벤치 · 성향 · 체력까지 그때 그대로 */ me: Team; opp: Team; /** 교체를 벤치에 맡긴 경기 */ auto?: true; /** 이쪽 지시(bout.ts) — 시각 순서 */ cmd?: Cmd[]; /** 하프타임 지시 — 있으면 후반이 시작된 경기 */ plan?: Plan; /** 상대 감독의 하프타임 대응 */ ai?: { plan: Plan; tac: Tac } };      // 시작한 경기 — 새로고침해도 같은 경기로 돌아온다
/** 경기 계산의 판 — 저장본은 두 팀과 지시만 적고 경기는 다시 계산하므로, 엔진(sim.ts)의 답이 달라지면 하나 올린다. 안 올리면 끝난 경기를 다시 열 때 적힌 점수와 다른 경기가 나온다. 3 = 12/31 첫 본경기 · 4 = 성향의 득실과 실제 구단 기준 전술 균형 */
export const ENGINE = 4;
/** 지금 엔진으로 치른 경기인가 — 그 전에 시작한 경기는 이어 보거나 다시 열지 않고 킥오프부터. */
export const fresh3 = (l: Live | null | undefined): l is Live => l?.v === ENGINE;
export type Rec = { w: number; d: number; l: number; gf: number; ga: number };
export type Save = { v: 1; key: string; coins: number; own: Record<string, Own>; fresh: string[]; form: string; /** 직접 놓은 열한 자리(shape.ts) — 없으면 포메이션 그대로 */ xy?: XY[]; xi: (string | null)[]; /** 정해 둔 벤치 — 없으면 자동(bench.ts) */ bench?: (string | null)[]; style: Style; /** 다이얼 — 없으면 style 의 기본값(전술 v2 전의 저장본) */ tac?: Tac; miss: number; packs: number;
  day: string; free: boolean; rivals: Rival[]; games: (Game | null)[]; live: Live | null; month: string; rec: Rec; past: { month: string; rec: Rec }[]; tn?: TN; off?: number; offer?: Offer; gift?: string[]; club?: Ident; xp?: number; start?: Start; /** 이번 주 THE NEMESIS */ nm?: Nm; nmLog?: NmLog; /** 오늘 받은 성장 보상 */ grow?: Grow };      // tn = TONIGHT PACK(고른 카드·등급·AI 전적) · off = 관리자 시험용으로 넘긴 날 수 · offer = 열어 둔 특별판 팩의 세 장 · gift = 받았다고 아직 안 알린 특별판 · club = 정해 둔 구단 이름·문장 · xp = 구단 경험치(없으면 가진 카드·전적으로 센다 — 규칙은 act.ts) · start = 창단 목표와 방문 보상(mission.ts)
/** coin = 단계에 오른 보상, 마지막 단계 뒤로는 전환 코인 · was·now = 이 카드 앞뒤의 FINISH(처음 받은 선수면 was 없음) */
export type Drawn = { card: Card; isNew: boolean; coin: number; was?: Print | null; now?: Print };

export const REWARD = [{ key: "EASY", w: 60, d: 25, l: 15 }, { key: "EVEN", w: 100, d: 40, l: 15 }, { key: "HARD", w: 180, d: 70, l: 20 }, { key: "NEMESIS", w: 400, d: 80, l: 30 }] as const;
const ZERO: Rec = { w: 0, d: 0, l: 0, gf: 0, ga: 0 };
export const points = (r: Rec) => r.w * 3 + r.d;
const owned = (s: Save, d: Data): Card[] => Object.keys(s.own).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; });

/** 날이 바뀌면 — 무료 팩과 오늘의 세 경기. 상대는 그날 처음 들어왔을 때 가진 카드로 정해 두고 하루 동안 안 바꾼다(약한 팀을 세워 쉬운 상대를 고르지 못하게). */
function renew(s: Save, d: Data, day: string): Save {
  if (s.day === day) return s.start?.at ? s : { ...s, start: visit(s, day) };          // 방문을 세기 전의 저장본 — 오늘을 첫날로
  const m = day.slice(0, 7), turn = s.month !== m, g = growth(s, d, day);            // 가진 카드의 OVR 이 오른 만큼(GROWTH) — 하루 한 번
  // 한 주에 하나인 경기는 날이 바뀌어도 이어진다 — 주가 바뀌면 기록 한 줄로 남기고 새 상대
  const old = s.nm && s.nm.wk !== weekOf(day) ? s.nm : null, { nm: _, ...rest } = s, b: Save = old ? { ...rest, ...(old.games.length ? { nmLog: [[old.wk, beaten(old)] as [string, number], ...(s.nmLog ?? [])].slice(0, 26) } : null) } : s;
  return { ...b, ...(g ? { own: g.own, coins: s.coins + g.grow.coin } : null), grow: g?.grow, start: visit(s, day), day, free: false, games: [null, null, null], live: !old && s.live?.i === NM ? s.live : null, rivals: dayRivals(d, owned(s, d), day), month: m, rec: turn ? ZERO : s.rec, past: turn && s.rec.w + s.rec.d + s.rec.l ? [{ month: s.month, rec: s.rec }, ...s.past].slice(0, 24) : s.past };
}
/** 시작한 경기는 날이 바뀌어도 이어진다 — 오늘의 칸은 비워 새 세 경기를 주고, 경기에는 시작한 날을 적어 둔다. 이어서 끝내든 새 경기를 시작하든 그날 것으로 한 번만 끝난다(act.ts over). THE NEMESIS 는 주가 바뀔 때만 여기에 온다(같은 주 안에서는 renew 가 그대로 둔다). */
export function roll(s: Save, d: Data, day = today()): Save { const x = renew(s, d, day), l = s.live; return !x.live && fresh3(l) ? { ...x, live: { ...l, day: l.day ?? s.day, ...(l.i === NM && !l.day && s.nm ? { nth: s.nm.games.length + 1 } : null) } } : x; }
/** 화면의 경기 자리 — 0 · 1 · 2 는 오늘의 경기, LATE 는 자정을 넘긴 경기. */
export const LATE = -1, seatOf = (l: Live) => (l.day ? LATE : l.i);
export const airs = (s: Save, i: number) => fresh3(s.live) && seatOf(s.live) === i;
export function begin(d: Data, now = Date.now()): { save: Save; cards: Card[] } {
  const cards = starter(d.cards, fresh()), day = today(now), form = bestShape(cards);
  const base: Save = { v: 1, key: Math.floor(fresh()() * 1e9).toString(36), coins: 0, own: Object.fromEntries(cards.map((c) => [c.id, { n: 1, at: day, ovr: c.ovr }])), fresh: [], form, xi: autoXI(cards, form), style: "balanced", miss: 0, packs: 0, day: "", free: false, rivals: [], games: [null, null, null], live: null, month: day.slice(0, 7), rec: ZERO, past: [] };
  return { save: roll(base, d, day), cards };
}
/** 팩 열기 — 결과를 먼저 저장하고 나서 보여 준다(보다가 닫아도 카드는 남는다). */
export function buy(s: Save, d: Data, premium: boolean): { save: Save; drawn: Drawn[] } | null {
  if (premium ? s.coins < PRICE : s.free) return null;
  const o = openPack(d.cards, fresh(), premium, s.miss), own = { ...s.own }, day = s.day; let coins = s.coins - (premium ? PRICE : 0); const news: string[] = [];
  const drawn = o.cards.map((card): Drawn => { const x = stack(own, card, () => ({ n: 1, at: day, ovr: card.ovr })); coins += x.coin; if (!x.had) news.push(card.id); return { card, isNew: !x.had, coin: x.coin, was: x.was, now: x.now }; });
  return { save: { ...s, own, coins, miss: o.miss, packs: s.packs + 1, free: premium ? s.free : true, fresh: [...news, ...s.fresh].slice(0, 80) }, drawn };
}
export const seedOf = (s: Save, i: number) => (i === NM && s.nm ? nmSeed(s.key, s.nm) : hash(`${s.key}|${s.day}|${i}`));
/** 그 칸의 상대와, 그 칸에서 방금 끝난 경기 — 오늘의 세 경기와 THE NEMESIS 를 한 길로 읽는다. */
export const rivalAt = (s: Save, i: number): Rival | undefined => (i === NM ? s.nm && rivalOf(s.nm) : s.rivals[i]);
export const lastOf = (s: Save, i: number): { gf: number; ga: number; coin: number } | null => (i === NM ? s.nm?.games.at(-1) ?? null : s.games[i] ?? null);
/** 끝난 경기의 재료 — 같은 씨앗과 두 팀이면 같은 경기가 다시 나온다. 사진 주소는 빼고 담는다(화면은 이름과 구단으로 찾는다). */
export const report = (l: Live): Live => { const off = <T extends { photo: string }>(m: T): T => ({ ...m, photo: "" }), bare = (s: Team): Team => ({ ...s, xi: s.xi.map(off), ...(s.bench ? { bench: s.bench.map((b) => ({ ...b, m: off(b.m) })) } : null) }); return { ...l, me: bare(l.me), opp: bare(l.opp) }; };
export type Line = { id: string; g: number; a: number; r: number };
/** 경기 끝 — 코인·전적과, 뛴 카드마다 이 구단에서의 기록. */
export function finish(s: Save, i: number, g: Omit<Game, "coin">, men: Line[] = [], pick?: Try["pick"]): { save: Save; coin: number } {
  const own = { ...s.own }; for (const m of men) { const o = own[m.id]; if (o) { const p = o.p ?? [0, 0, 0, 0]; own[m.id] = { ...o, p: [p[0] + 1, p[1] + m.g, p[2] + m.a, Math.max(p[3], m.r)] }; } }
  const r = REWARD[i], coin = g.gf > g.ga ? r.w : g.gf === g.ga ? r.d : r.l; if (i === NM && s.nm) return { coin, save: { ...s, own, live: null, coins: s.coins + coin, nm: { ...s.nm, games: [...s.nm.games, { gf: g.gf, ga: g.ga, coin, day: s.day, ...(pick ? { pick } : null) }], ...(g.rep ? { rep: g.rep } : null) } } };      // 시즌 승점은 오늘의 세 경기만
  const rec = { w: s.rec.w + +(g.gf > g.ga), d: s.rec.d + +(g.gf === g.ga), l: s.rec.l + +(g.gf < g.ga), gf: s.rec.gf + g.gf, ga: s.rec.ga + g.ga };
  return { coin, save: { ...s, own, live: null, coins: s.coins + coin, rec, games: s.games.map((x, k) => (k === i ? { ...g, coin } : x)) } };
}

const num = (x: unknown) => typeof x === "number" && Number.isFinite(x), obj = (x: unknown) => !!x && typeof x === "object" && !Array.isArray(x);
export const good = (x: unknown): x is Save => { const s = x as Save; return obj(s) && (s.tn === undefined || (obj(s.tn) && obj(s.tn.vs) && obj(s.tn.best) && Array.isArray(s.tn.offers) && Array.isArray(s.tn.picks) && s.tn.picks.every((p) => Array.isArray(p?.trio) && p.trio.length === 3))) && s.v === 1 && num(s.coins) && s.coins >= 0 && num(s.miss) && num(s.packs) && typeof s.key === "string" && typeof s.day === "string" && typeof s.month === "string" && obj(s.own) && Object.values(s.own).every((o) => obj(o) && num(o.n) && num(o.ovr) && (o.top === undefined || num(o.top)) && okGrown(o.tr) && (o.p === undefined || (Array.isArray(o.p) && o.p.length === 4 && o.p.every(num)))) && (s.offer === undefined || (obj(s.offer) && Array.isArray(s.offer.ids))) && (s.gift === undefined || Array.isArray(s.gift)) && (s.xp === undefined || (num(s.xp) && s.xp >= 0)) && (s.start === undefined || okStart(s.start)) && (s.nm === undefined || okNm(s.nm)) && (s.nmLog === undefined || (Array.isArray(s.nmLog) && s.nmLog.every((x) => Array.isArray(x) && typeof x[0] === "string" && num(x[1])))) && (s.grow === undefined || (obj(s.grow) && num(s.grow.coin) && Array.isArray(s.grow.list) && s.grow.list.every((x) => Array.isArray(x) && x.length === 5))) && (s.club === undefined || (obj(s.club) && typeof s.club.name === "string" && s.club.name.length <= 64 && obj(s.club.badge))) && s.form in FORMATIONS && s.style in STYLE && (s.tac === undefined || okTac(s.tac)) && (s.xy === undefined || Array.isArray(s.xy)) && (s.bench === undefined || (Array.isArray(s.bench) && s.bench.every((x) => x === null || typeof x === "string"))) && Array.isArray(s.xi) && s.xi.length === 11 && [s.games, s.rivals, s.fresh, s.past].every(Array.isArray) && obj(s.rec) && Object.values(s.rec).every(num); };
const b64 = (u: Uint8Array) => { let t = ""; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t); };
const pipe = async (u: Uint8Array, t: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([u as BlobPart]).stream().pipeThrough(t as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
/** 저장본 ↔ 글자 코드 — 다른 기기로 옮기거나 보관. 진행 중인 경기는 빼고 담는다. */
export async function toCode(s: Save): Promise<string> { return `ARENA1.${b64(await pipe(new TextEncoder().encode(JSON.stringify({ ...s, live: null, games: s.games.map((g) => (g ? { ...g, rep: undefined } : g)), ...(s.nm ? { nm: { ...s.nm, rep: undefined } } : null) })), new CompressionStream("deflate-raw")))}`; }
export async function fromCode(code: string): Promise<Save | null> {
  try { const t = code.replace(/\s+/g, ""); if (!t.startsWith("ARENA1.")) return null; const u = Uint8Array.from(atob(t.slice(7)), (c) => c.charCodeAt(0)), x = JSON.parse(new TextDecoder().decode(await pipe(u, new DecompressionStream("deflate-raw")))); return good(x) ? x : null; } catch { return null; }
}
