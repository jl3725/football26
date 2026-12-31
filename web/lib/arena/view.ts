// 경기를 보던 자리와 배속 — 저장본과 별개로 이 브라우저에만. 경기 결과에는 영향이 없다.
const AT = "arena:at", SPEED = "arena:speed", AUTO = "arena:auto";
const get = (k: string): string | null => { try { return localStorage.getItem(k); } catch { return null; } }, put = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* 저장 못 하면 처음부터 */ } };
/** 어느 경기의 몇 분까지 봤는지. */
export const mark = (seed: number, min: number) => put(AT, `${seed}:${min}`);
export const seenTo = (seed: number): number => { const [s, m] = (get(AT) ?? "").split(":").map(Number); return s === seed && Number.isInteger(m) && m >= 0 && m <= 90 ? m : 0; };
export const SPEEDS = [1, 2, 4] as const;
export const speedOf = (): number => { const v = Number(get(SPEED)); return (SPEEDS as readonly number[]).includes(v) ? v : 1; };
export const keepSpeed = (v: number) => put(SPEED, String(v));
/** 교체를 벤치에 맡기나 — 마지막에 고른 대로. */
export const autoOf = (): boolean => get(AUTO) === "1";
export const keepAuto = (v: boolean) => put(AUTO, v ? "1" : "0");
