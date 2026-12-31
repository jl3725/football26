import { plus, tally, zero, type Job, type Sum } from "./tally";

// 경기 여러 판을 워커 몇 개에 나눠 돌린다. 워커를 못 쓰는 브라우저는 작은 묶음으로 끊어 이 자리에서 돌린다.
let id = 0; const crew: Worker[] = [], wait = new Map<number, (s: Sum) => void>(), CHUNK = 20;
const size = () => Math.max(1, Math.min(4, (typeof navigator === "undefined" ? 2 : navigator.hardwareConcurrency || 2) - 1));
function up(): boolean {
  if (crew.length) return true; if (typeof Worker === "undefined") return false;
  try { for (let i = 0; i < size(); i++) { const w = new Worker(new URL("./lab.worker.ts", import.meta.url)); w.onmessage = (e: MessageEvent<{ id: number; sum: Sum }>) => { const f = wait.get(e.data.id); wait.delete(e.data.id); f?.(e.data.sum); }; crew.push(w); } return true; } catch { return false; }
}
/** n 판 — 끝나는 대로 step 으로 지금까지의 합을 알린다. stop() 이 참이면 남은 묶음은 버린다. */
export async function runMany(job: Omit<Job, "from" | "to">, n: number, step?: (s: Sum) => void, stop: () => boolean = () => false): Promise<Sum> {
  const all = zero(), parts: [number, number][] = []; for (let i = 0; i < n; i += CHUNK) parts.push([i, Math.min(n, i + CHUNK)]);
  const ok = up(), lanes = ok ? crew.length : 1; let k = 0;
  await Promise.all(Array.from({ length: lanes }, async (_, w) => { while (k < parts.length && !stop()) { const [from, to] = parts[k++], j: Job = { ...job, from, to }; const s = ok ? await new Promise<Sum>((r) => { const i = ++id; wait.set(i, r); crew[w].postMessage({ id: i, job: j }); }) : await new Promise<Sum>((r) => setTimeout(() => r(tally(j)), 0)); if (stop()) return; plus(all, s); step?.(all); } }));
  return all;
}
/** 화면을 떠날 때. */
export const rest = () => { crew.splice(0).forEach((w) => w.terminate()); wait.clear(); };
export const lanes = () => crew.length || size();
