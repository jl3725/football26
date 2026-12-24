import type { HeatmapData, HeatmapPlayer } from "./api";

// 활동 지도 계산 — 선수마다 활동 구역 비중에 출전 시간을 곱해 더한다(후보의 짧은 출전이 주전과 같은 무게가 되지 않게).
export const NX = 34, NY = 22;                                                     // 기둥 수(길이 × 폭, 한 칸 약 3.1m)
export const DEEP = ["수비 지역", "중원", "공격 지역"], SIDE = ["왼쪽", "중앙", "오른쪽"];
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
export type Spread = { cells: number[]; zone: number[][]; deep: number[]; side: number[]; final: number[]; l: number; t: number };

/** 활동 칸(gw×gh) → 비중 1 로 맞춘 칸, 3×3 구역 %, 앞뒤·좌우 %, 공격 지역 안 좌우 %, 평균 자리(0~1). */
export function spreadOf(grid: number[], gw: number, gh: number): Spread {
  const tot = sum(grid) || 1, cells = grid.map((v) => v / tot), z = [0, 1, 2].map(() => [0, 0, 0]); let l = 0, t = 0;
  const part = (k: number, n: number, t: number) => Math.max(0, Math.min((k + 1) / n, (t + 1) / 3) - Math.max(k / n, t / 3)) * n;          // 폭이 8줄이라 3등분 경계에 걸친다 — 걸친 만큼 나눠 담는다
  cells.forEach((v, i) => { const x = i % gw, y = Math.floor(i / gw); for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) z[a][b] += v * part(x, gw, a) * part(y, gh, b); l += (v * (x + 0.5)) / gw; t += (v * (y + 0.5)) / gh; });
  const pct = (v: number) => Math.round(v * 100), at = sum(z[2]) || 1;
  return { cells, zone: z.map((r) => r.map(pct)), deep: z.map((r) => pct(sum(r))), side: [0, 1, 2].map((k) => pct(z[0][k] + z[1][k] + z[2][k])), final: z[2].map((v) => pct(v / at)), l, t };
}
export function teamSpread(d: HeatmapData): Spread {
  const all = new Array(d.gw * d.gh).fill(0) as number[]; d.players.filter((p) => p.line !== "GK").forEach((p) => { const s = sum(p.grid) || 1; p.grid.forEach((v, i) => { all[i] += (v / s) * p.minutes; }); });
  return spreadOf(all, d.gw, d.gh);
}
/** 칸 값 → 기둥 높이(가장 높은 곳 = 1). 거의 안 간 곳은 바닥에 붙인다. */
export function surface(cells: number[], gw: number, gh: number): Float32Array {
  const out = new Float32Array(NX * NY), kern = (n: number, m: number, sd: number) => Array.from({ length: m }, (_, i) => { const u = ((i + 0.5) / m) * n - 0.5, w = Array.from({ length: n }, (_, c) => Math.exp(-((u - c) ** 2) / (2 * sd * sd))), s = sum(w); return w.map((v) => v / s); });
  const kx = kern(gw, NX, 0.72), ky = kern(gh, NY, 0.66); let top = 1e-9;
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { let v = 0; for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) v += cells[y * gw + x] * kx[i][x] * ky[j][y]; out[j * NX + i] = v; top = Math.max(top, v); }
  for (let i = 0; i < out.length; i++) out[i] = Math.max(0, (out[i] / top - 0.16) / 0.84) ** 1.45; return out;
}
/** 평균 대형 — 출전 많은 필드 10명 + 골키퍼, 수비진 높이·팀 길이·폭(m). */
export function shapeOf(d: HeatmapData) {
  const by = [...d.players].sort((a, b) => b.minutes - a.minutes), gk = by.find((p) => p.line === "GK"), men = [...(gk ? [gk] : []), ...by.filter((p) => p.line !== "GK").slice(0, 10)].filter((p) => sum(p.grid) > 0).map((p) => ({ p, ...spreadOf(p.grid, d.gw, d.gh) }));
  const line = (k: string) => { const x = men.filter((m) => m.p.line === k), w = sum(x.map((m) => m.p.minutes)); return w ? (sum(x.map((m) => m.l * m.p.minutes)) / w) * 105 : null; }, out = men.filter((m) => m.p.line !== "GK").map((m) => m.t * 68), def = line("DEF"), att = line("ATT") ?? line("MID");
  return { men, def, len: def !== null && att !== null ? att - def : null, width: out.length > 5 ? Math.max(...out) - Math.min(...out) : null };
}
export type Man = { p: HeatmapPlayer } & Spread;
