"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Plan, Side } from "./engine";
import { openPack, DUP, PRICE, starter } from "./pack";
import { fresh, hash, today } from "./rng";
import { dayRivals, type Rival } from "./rivals";
import { autoXI, bestShape } from "./squad";
import { FORMATIONS } from "../xi";
import type { TN } from "./tonight";
import { STYLE, tierOf, type Card, type Data, type Style } from "./types";

// 저장 — 로그인 없이 이 브라우저에만(localStorage 'arena:v1'). 아이폰 사파리는 7일 동안 안 들어오면 지울 수 있어 '기록 옮기기' 코드(코드로 내보내기·불러오기)를 같이 둔다.
export type Own = { n: number; at: string; ovr: number };                                                  // n = 뽑힌 횟수 · at = 처음 뽑은 날 · ovr = 그때 OVR
export type Game = { opp: string; crest: string; gf: number; ga: number; coin: number; mom: string; rating: number };
export type Live = { i: number; seed: number; form: string; me: Side; opp: Side; plan?: Plan; subs?: [number, string][] };      // 시작한 경기 — 새로고침해도 같은 경기로 돌아온다
export type Rec = { w: number; d: number; l: number; gf: number; ga: number };
export type Save = { v: 1; key: string; coins: number; own: Record<string, Own>; fresh: string[]; form: string; xi: (string | null)[]; style: Style; miss: number; packs: number;
  day: string; free: boolean; rivals: Rival[]; games: (Game | null)[]; live: Live | null; month: string; rec: Rec; past: { month: string; rec: Rec }[]; tn?: TN };      // tn = TONIGHT PACK(고른 카드·등급·AI 전적)
export type Drawn = { card: Card; isNew: boolean; coin: number };

export const REWARD = [{ key: "EASY", w: 60, d: 25, l: 15 }, { key: "EVEN", w: 100, d: 40, l: 15 }, { key: "HARD", w: 180, d: 70, l: 20 }] as const;
const KEY = "arena:v1", ZERO: Rec = { w: 0, d: 0, l: 0, gf: 0, ga: 0 };
export const points = (r: Rec) => r.w * 3 + r.d;
const owned = (s: Save, d: Data): Card[] => Object.keys(s.own).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; });

/** 날이 바뀌면 — 무료 팩과 오늘의 세 경기. 상대는 그날 처음 들어왔을 때 가진 카드로 정해 두고 하루 동안 안 바꾼다(약한 팀을 세워 쉬운 상대를 고르지 못하게). */
export function roll(s: Save, d: Data, day = today()): Save {
  if (s.day === day) return s;
  const m = day.slice(0, 7), turn = s.month !== m;
  return { ...s, day, free: false, games: [null, null, null], live: null, rivals: dayRivals(d, owned(s, d), day), month: m, rec: turn ? ZERO : s.rec, past: turn && s.rec.w + s.rec.d + s.rec.l ? [{ month: s.month, rec: s.rec }, ...s.past].slice(0, 24) : s.past };
}
export function begin(d: Data): { save: Save; cards: Card[] } {
  const cards = starter(d.cards, fresh()), day = today(), form = bestShape(cards);
  const base: Save = { v: 1, key: Math.floor(fresh()() * 1e9).toString(36), coins: 0, own: Object.fromEntries(cards.map((c) => [c.id, { n: 1, at: day, ovr: c.ovr }])), fresh: [], form, xi: autoXI(cards, form), style: "balanced", miss: 0, packs: 0, day: "", free: false, rivals: [], games: [null, null, null], live: null, month: day.slice(0, 7), rec: ZERO, past: [] };
  return { save: roll(base, d, day), cards };
}
/** 팩 열기 — 결과를 먼저 저장하고 나서 보여 준다(보다가 닫아도 카드는 남는다). */
export function buy(s: Save, d: Data, premium: boolean): { save: Save; drawn: Drawn[] } | null {
  if (premium ? s.coins < PRICE : s.free) return null;
  const o = openPack(d.cards, fresh(), premium, s.miss), own = { ...s.own }, day = today(); let coins = s.coins - (premium ? PRICE : 0); const news: string[] = [];
  const drawn = o.cards.map((card): Drawn => { const had = own[card.id], coin = had ? DUP[tierOf(card.ovr).key] : 0; own[card.id] = had ? { ...had, n: had.n + 1 } : { n: 1, at: day, ovr: card.ovr }; coins += coin; if (!had) news.push(card.id); return { card, isNew: !had, coin }; });
  return { save: { ...s, own, coins, miss: o.miss, packs: s.packs + 1, free: premium ? s.free : true, fresh: [...news, ...s.fresh].slice(0, 80) }, drawn };
}
export const seedOf = (s: Save, i: number) => hash(`${s.key}|${s.day}|${i}`);
export function finish(s: Save, i: number, g: Omit<Game, "coin">): { save: Save; coin: number } {
  const r = REWARD[i], coin = g.gf > g.ga ? r.w : g.gf === g.ga ? r.d : r.l, rec = { w: s.rec.w + +(g.gf > g.ga), d: s.rec.d + +(g.gf === g.ga), l: s.rec.l + +(g.gf < g.ga), gf: s.rec.gf + g.gf, ga: s.rec.ga + g.ga };
  return { coin, save: { ...s, live: null, coins: s.coins + coin, rec, games: s.games.map((x, k) => (k === i ? { ...g, coin } : x)) } };
}

const num = (x: unknown) => typeof x === "number" && Number.isFinite(x), obj = (x: unknown) => !!x && typeof x === "object" && !Array.isArray(x);
const good = (x: unknown): x is Save => { const s = x as Save; return obj(s) && (s.tn === undefined || (obj(s.tn) && obj(s.tn.vs) && obj(s.tn.best) && Array.isArray(s.tn.offers) && Array.isArray(s.tn.picks) && s.tn.picks.every((p) => Array.isArray(p?.trio) && p.trio.length === 3))) && s.v === 1 && num(s.coins) && s.coins >= 0 && num(s.miss) && num(s.packs) && typeof s.key === "string" && typeof s.day === "string" && typeof s.month === "string" && obj(s.own) && Object.values(s.own).every((o) => obj(o) && num(o.n) && num(o.ovr)) && s.form in FORMATIONS && s.style in STYLE && Array.isArray(s.xi) && s.xi.length === 11 && [s.games, s.rivals, s.fresh, s.past].every(Array.isArray) && obj(s.rec) && Object.values(s.rec).every(num); };
/** 가진 카드의 마지막 모습 — 카드로 나오는 기준(OVR 72) 아래로 내려가거나 명단에서 빠진 선수도 카드는 남긴다(새로 뽑히지는 않는다). */
const SNAP = "arena:cards";
function keep(d: Data, s: Save | null): void {
  if (!s) return;
  try { const old = JSON.parse(localStorage.getItem(SNAP) ?? "{}") as Record<string, Card>, out: Record<string, Card> = {}; for (const id of Object.keys(s.own)) { const c = d.byId.get(id) ?? old[id]; if (!c) continue; if (!d.byId.has(id)) d.byId.set(id, c); out[id] = c; } localStorage.setItem(SNAP, JSON.stringify(out)); } catch { /* 저장 공간이 없으면 이번 화면에서만 */ }
}
export const read = (): Save | null => { try { const x = JSON.parse(localStorage.getItem(KEY) ?? "null"); return good(x) ? x : null; } catch { return null; } };
const write = (s: Save | null) => { try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); return true; } catch { return false; } };
/** 저장본 하나를 화면이 같이 쓴다. 다른 창에서 바꾼 것도 받는다(두 창에서 같은 팩을 두 번 열지 못하게 — 바꾸기 전에 늘 저장된 값을 다시 읽는다). */
export function useSave(d: Data | null) {
  const [s, setS] = useState<Save | null | undefined>(undefined), ref = useRef<Save | null>(null), [ok, setOk] = useState(true);
  const put = useCallback((x: Save | null) => { ref.current = x; setS(x); setOk(write(x)); if (d) keep(d, x); }, [d]);
  useEffect(() => {
    if (!d) return;
    const load = () => { const x = read(); if (!x) { ref.current = null; setS(null); return; } keep(d, x); const y = roll(x, d); if (y !== x) put(y); else { ref.current = x; setS(x); } };
    load(); navigator.storage?.persist?.().catch(() => {});
    const st = (e: StorageEvent) => { if (e.key === KEY) load(); }, vis = () => { if (document.visibilityState === "visible" && ref.current) load(); };
    window.addEventListener("storage", st); document.addEventListener("visibilitychange", vis); return () => { window.removeEventListener("storage", st); document.removeEventListener("visibilitychange", vis); };
  }, [d, put]);
  const now = useCallback(() => read() ?? ref.current, []);
  return { save: s, put, now, ok };
}

const b64 = (u: Uint8Array) => { let t = ""; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t); };
const pipe = async (u: Uint8Array, t: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([u as BlobPart]).stream().pipeThrough(t as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
/** 저장본 ↔ 글자 코드 — 다른 기기로 옮기거나 보관. 진행 중인 경기는 빼고 담는다. */
export async function toCode(s: Save): Promise<string> { return `ARENA1.${b64(await pipe(new TextEncoder().encode(JSON.stringify({ ...s, live: null })), new CompressionStream("deflate-raw")))}`; }
export async function fromCode(code: string): Promise<Save | null> {
  try { const t = code.replace(/\s+/g, ""); if (!t.startsWith("ARENA1.")) return null; const u = Uint8Array.from(atob(t.slice(7)), (c) => c.charCodeAt(0)), x = JSON.parse(new TextDecoder().decode(await pipe(u, new DecompressionStream("deflate-raw")))); return good(x) ? x : null; } catch { return null; }
}
