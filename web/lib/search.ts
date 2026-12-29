import { useEffect, useState } from "react";
import { foldName, getDatabase, getNamesKo, type DbPlayer } from "./api";

// 이름 찾기 한 곳 — 전체 검색·선수 비교·FIT CHECK·MANAGER SWAP 이 같은 규칙을 쓴다(2026-12-29). 예전엔 칸마다 규칙이 달라
// '벨링엄'이 전체 검색에선 되고 비교에선 안 되고, 'Kane'은 이름이 겹치는 선수가 있다고 거절됐다.
// 낱말 단위로 견준다: 온전한 낱말(0) → 낱말 앞(1) → 낱말 속 세 글자 이상(2). 순서(Son Heung-min)·띄어쓰기(손 흥민)·붙임표·악센트는 무시.

const CHO = [..."ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ"], JUNG = [..."ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ"], JONG = ["", ..."ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ"];
const SPLIT: Record<string, string> = { "ㄳ": "ㄱㅅ", "ㄵ": "ㄴㅈ", "ㄶ": "ㄴㅎ", "ㄺ": "ㄹㄱ", "ㄻ": "ㄹㅁ", "ㄼ": "ㄹㅂ", "ㄽ": "ㄹㅅ", "ㄾ": "ㄹㅌ", "ㄿ": "ㄹㅍ", "ㅀ": "ㄹㅎ", "ㅄ": "ㅂㅅ", "ㅘ": "ㅗㅏ", "ㅙ": "ㅗㅐ", "ㅚ": "ㅗㅣ", "ㅝ": "ㅜㅓ", "ㅞ": "ㅜㅔ", "ㅟ": "ㅜㅣ", "ㅢ": "ㅡㅣ" };
/** 한글을 낱자로 — 치는 중인 글자(벨ㄹ·벨리)도 '벨링엄'의 앞부분이라 결과가 깜빡이며 사라지지 않는다. */
const jamo = (s: string) => [...s].map((c) => {
  const n = c.charCodeAt(0) - 0xac00, x = n < 0 || n > 11171 ? c : CHO[Math.floor(n / 588)] + JUNG[Math.floor((n % 588) / 28)] + JONG[n % 28];
  return [...x].map((y) => SPLIT[y] ?? y).join("");
}).join("");
const words = (s: string) => foldName(s).replace(/['’.]/g, "").split(/[\s\-–·,]+/).filter(Boolean).map(jamo);
const SAME: Record<string, string> = { jr: "junior", utd: "united" };

type Spelling = { w: string[]; sq: string; rq: string; rot: string };
export type Key = Spelling[];
export type Query = { w: string[]; sq: string; ok: boolean };
/** 한 사람·한 구단 → 찾을 낱말들. names = 알려진 표기 전부(영문·한글·별칭). */
export const keyOf = (names: (string | undefined | null)[]): Key => names.filter((n): n is string => !!n).map((n) => {
  const w = words(n); return { w, sq: w.join(""), rq: [...w].reverse().join(""), rot: w.length > 1 ? w[w.length - 1] + w.slice(0, -1).join("") : "" };
});
export const queryOf = (q: string): Query => { const w = words(q); return { w, sq: w.join(""), ok: foldName(q.trim()).length >= 2 || /[가-힣]/.test(q) }; };
/** 0 온전한 낱말 · 1 낱말 앞(붙여 쓴 이름 포함) · 2 낱말 속 · −1 없음 */
export function score(q: Query, key: Key): number {
  let best = -1;
  for (const k of key) {
    let s = 0;
    for (const x of q.w) {
      const y = SAME[x] ?? x;
      s = Math.max(s, k.w.some((t) => t === x || t === y || SAME[t] === y) ? 0 : k.w.some((t) => t.startsWith(x) || (x.length > 1 && t.startsWith(y))) ? 1 : x.length >= 3 && k.w.some((t) => t.includes(x)) ? 2 : 9);
    }
    if (s === 9 && q.sq.length >= 4 && (k.sq.startsWith(q.sq) || k.rq.startsWith(q.sq) || k.sq.endsWith(q.sq) || k.rot.startsWith(q.sq))) s = 1;
    if (s < 9 && (best < 0 || s < best)) best = s;
  }
  return best;
}

export type ClubHit = { club: string; league: string; logo: string; ko: string; power: number };      // power = 상위 11명 OVR 평균 — '레알'의 첫 줄은 Real Madrid
export type CoachHit = { name: string; club: string; league: string };
export type Names = { players: { p: DbPlayer; key: Key; full: Key }[]; clubs: { c: ClubHit; key: Key }[]; coaches: { m: CoachHit; key: Key }[]; part?: boolean };      // part = 한글 이름표를 못 받아 영문만
let cache: Promise<Names> | null = null;
/** 전 리그 이름표 — 처음 찾을 때 한 번(선수 DB·한글 이름은 api.ts 가 세션에 담아 둔다). 한글 이름을 못 받으면 영문만으로. */
export const names = (): Promise<Names> => (cache ??= Promise.all([getDatabase(), getNamesKo().catch(() => ({ players: {}, clubs: {}, part: true } as Awaited<ReturnType<typeof getNamesKo>> & { part?: boolean }))]).then(([db, ko]) => {
  const only = new Map<string, string | null>();                                          // 이적하면 '선수|구단'이 어긋난다 — 그 이름이 하나뿐이면 이름만으로
  for (const [k, v] of Object.entries(ko.players)) { const n = k.slice(0, k.lastIndexOf("|")); only.set(n, only.has(n) && only.get(n) !== v ? null : v); }
  const clubs = new Map<string, ClubHit>(), alias = (c: string) => [c, ko.clubs[c], ...(ko.club_alias?.[c] ?? [])];
  const ovr = new Map<string, number[]>();
  for (const p of db.players) if (p.squad) { if (!clubs.has(p.squad)) clubs.set(p.squad, { club: p.squad, league: p.league, logo: p.logo, ko: ko.clubs[p.squad] ?? "", power: 0 }); ovr.set(p.squad, [...(ovr.get(p.squad) ?? []), p.ovr]); }
  for (const c of clubs.values()) { const x = ovr.get(c.club)!.sort((a, b) => b - a).slice(0, 11); c.power = x.reduce((a, b) => a + b, 0) / 11; }
  if ("part" in ko) cache = null;                                                        // 다음에 다시 — 한 번 실패로 창을 닫을 때까지 한글 검색이 안 됐다
  return {
    part: "part" in ko, players: db.players.map((p) => { const id = `${p.player}|${p.squad}`, n = [p.player, ko.players[id] ?? only.get(p.player), ...(ko.player_alias?.[id] ?? [])]; return { p, key: keyOf(n), full: keyOf([`${p.player} ${p.squad}`, `${n[1] ?? p.player} ${ko.clubs[p.squad] ?? p.squad}`]) }; }),
    clubs: [...clubs.values()].map((c) => ({ c, key: keyOf(alias(c.club)) })),
    coaches: (ko.managers ?? []).map(([name, club, league, kr]) => ({ m: { name, club, league }, key: keyOf([name, kr]) })),
  };
}).catch((e) => { cache = null; throw e; }));

/** 찾으려 할 때(on)만 불러온다. */
export function useNames(on: boolean): { ix: Names | null; fail: boolean } {
  const [ix, setIx] = useState<Names | null>(null), [fail, setFail] = useState(false);
  const [n, again] = useState(0);                                                        // 못 받으면 3초부터 간격을 늘려 다섯 번까지 다시(무료 서버는 첫 요청이 자주 끊긴다)
  useEffect(() => {
    if (!on || (ix && !ix.part)) return; let live = true, t = 0;
    const retry = () => { if (n < 5) t = window.setTimeout(() => again(n + 1), 3000 * 2 ** n); };
    names().then((x) => { if (live) { setIx(x); setFail(false); if (x.part) retry(); } }, () => { if (live) { setFail(true); retry(); } });
    return () => { live = false; clearTimeout(t); };
  }, [on, n]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ix, fail };
}
const top = <T,>(xs: T[], s: (x: T) => number, by: (a: T, b: T) => number, n: number) => xs.map((x) => [s(x), x] as const).filter((x) => x[0] >= 0).sort((a, b) => a[0] - b[0] || by(a[1], b[1])).slice(0, n).map((x) => x[1]);
/** 선수 — 이름이 맞는 순서, 같으면 OVR. 구단 이름으로 찾으면('Saka Arsenal', '아스널') 그 구단 선수가 뒤에 붙는다. */
export const findPlayers = (ix: Names, text: string, n = 8, where?: (p: DbPlayer) => boolean): DbPlayer[] => { const q = queryOf(text); return q.ok ? top(ix.players, (x) => { if (where && !where(x.p)) return -1; const s = score(q, x.key); if (s >= 0) return s; const f = score(q, x.full); return f === 0 || f === 1 ? 3 + f : -1; }, (a, b) => b.p.ovr - a.p.ovr, n).map((x) => x.p) : []; };
export const findClubs = (ix: Names, text: string, n = 5): ClubHit[] => { const q = queryOf(text); return q.ok ? top(ix.clubs, (x) => score(q, x.key), (a, b) => b.c.power - a.c.power, n).map((x) => x.c) : []; };
export const findCoaches = (ix: Names, text: string, n = 5): CoachHit[] => { const q = queryOf(text); return q.ok ? top(ix.coaches, (x) => score(q, x.key), (a, b) => a.m.name.length - b.m.name.length, n).map((x) => x.m) : []; };
/** 한글 조합 중의 Enter 는 글자를 끝맺는 키 — 고르기·보내기로 받지 않는다. */
export const composing = (e: { nativeEvent: { isComposing?: boolean; keyCode?: number } }) => !!e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229;
