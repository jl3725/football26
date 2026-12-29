/** 씨앗이 같으면 결과도 같은 난수 — 새로고침으로 경기 결과를 다시 뽑을 수 없게, 오늘의 상대가 모두에게 같게. */
export type Rng = () => number;
export function rng(seed: number): Rng {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
/** 팩은 진짜 난수로 — 열 때 정해지고 그 자리에서 저장된다. */
export const fresh = (): Rng => { const b = new Uint32Array(1); crypto.getRandomValues(b); return rng(b[0]); };
export const pick = <T>(xs: readonly T[], r: Rng): T => xs[Math.min(xs.length - 1, Math.floor(r() * xs.length))];
/** 무게대로 하나 — 무게가 모두 0 이면 고르게. */
export function weighted<T>(xs: readonly T[], w: (x: T) => number, r: Rng): T {
  const ws = xs.map((x) => Math.max(0, w(x))), sum = ws.reduce((a, b) => a + b, 0); if (sum <= 0) return pick(xs, r);
  let k = r() * sum; for (let i = 0; i < xs.length; i++) { k -= ws[i]; if (k < 0) return xs[i]; } return xs[xs.length - 1];
}
export const poisson = (l: number, r: Rng): number => { let k = 0, p = Math.exp(-l), s = p; const u = r(); while (u > s && k < 40) { k++; p *= l / k; s += p; } return k; };
/** 오늘(한국 날짜) — 하루가 바뀌는 때는 한국 자정. */
export const today = (now = Date.now()): string => new Date(now + 9 * 3600_000).toISOString().slice(0, 10);
