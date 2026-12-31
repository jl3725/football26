import { assign, FORMATIONS, LINE, type Role, type Slot } from "../xi";

// 자리 — 포메이션은 출발점이고, 선수는 경기장 아무 데나 둘 수 있다. 역할은 놓은 곳이 정한다(zoneOf). 여섯 포메이션의 자리는 전부 자기 역할 그대로 나온다.
// 눈금은 xi.FORMATIONS 와 같다: x 0(왼쪽)~100, y 0(상대 골문)~100(이쪽 골문). 골키퍼(0번)는 골문 앞에서 움직이지 않는다.
// 새 엔진(sim.ts)은 이 좌표 그대로 선수를 세운다. 운영 엔진(engine.ts)은 자리의 역할만 읽는다.
export type XY = [number, number];
/** 포메이션 이름이거나, 직접 놓은 열한 자리. */
export type Form = string | Slot[];
export const slotsOf = (f: Form): Slot[] => (typeof f === "string" ? FORMATIONS[f] : f);
/** 놓을 수 있는 곳(골키퍼 제외)과 두 선수 사이의 최소 거리. */
export const FIELD = { x0: 8, x1: 92, y0: 13, y1: 80, gx: 12, gy: 14 } as const;
/** 라인별 최소 인원 — 극단적인 대형은 새 엔진에서 스스로 손해라(scripts/arena-check.cjs) 막는 것은 이것뿐. */
export const LEAST = { DEF: 3, MID: 1 } as const;
const WIDE = 26;
/** 경기장 어디가 어느 역할인가 — 측면은 y 48 을 경계로 풀백과 윙, 가운데는 이쪽 골문에서부터 CB · DM · CM · AM · ST. */
export function zoneOf(x: number, y: number): Role {
  if (Math.abs(x - 50) > WIDE) return y >= 48 ? (x < 50 ? "LB" : "RB") : x < 50 ? "LW" : "RW";
  return y >= 66.5 ? "CB" : y >= 54.5 ? "DM" : y >= 40 ? "CM" : y >= 25 ? "AM" : "ST";
}
export const spotsOf = (form: string): XY[] => FORMATIONS[form].map((s): XY => [s.x, s.y]);
/** 열한 자리 — 직접 놓은 자리가 없으면 포메이션 그대로. */
export const slotsAt = (form: string, xy?: XY[]): Slot[] => (xy ? xy.map(([x, y], i): Slot => ({ role: i ? zoneOf(x, y) : "GK", x, y })) : FORMATIONS[form]);
/** 저장본에 직접 놓은 자리가 있으면(지금 규칙에도 맞을 때만) 그 자리. */
export const atOf = (s: { xy?: XY[] }): XY[] | undefined => (s.xy && okXY(s.xy) ? s.xy : undefined);
/** 화면에 적는 대형 — "4-4-2" · "4-4-2 자리 조정" · "3-1-4-2 직접 배치". */
export const shownOf = (s: { form: string; xy?: XY[] }): string => { const n = nameOf(s.form, atOf(s)); return n.own ? `${n.name} ${n.name === s.form ? "자리 조정" : "직접 배치"}` : n.name; };
/** 저장본의 자리 — 포메이션과 다르면 직접 놓은 자리, 같으면 이름(계산이 가볍다). */
export const formOf = (s: { form: string; xy?: XY[] }): Form => { const at = atOf(s); return at ? slotsAt(s.form, at) : s.form; };
const near = (a: XY, b: XY) => ((a[0] - b[0]) / FIELD.gx) ** 2 + ((a[1] - b[1]) / FIELD.gy) ** 2 < 1, inside = ([x, y]: XY) => x >= FIELD.x0 && x <= FIELD.x1 && y >= FIELD.y0 && y <= FIELD.y1;
const count = (xy: XY[]) => { const n: Record<string, number> = { DEF: 0, MID: 0, ATT: 0 }; xy.forEach(([x, y], i) => { if (i) n[LINE[zoneOf(x, y)]]++; }); return n; };
/** 놓을 수 없는 이유(화면 글) — 괜찮으면 null. */
export function whyNot(xy: XY[]): string | null {
  const n = count(xy); if (n.DEF < LEAST.DEF) return `수비 최소 ${LEAST.DEF}명`; if (n.MID < LEAST.MID) return `미드필더 최소 ${LEAST.MID}명`;
  for (let i = 1; i < 11; i++) { if (!inside(xy[i])) return "경기장 밖"; for (let j = i + 1; j < 11; j++) if (near(xy[i], xy[j])) return "선수 간격 부족"; } return null;
}
/** 저장해도 되는 자리인가 — 정수 열한 쌍, 골키퍼는 제자리, 위의 규칙. */
export const okXY = (v: unknown): v is XY[] => Array.isArray(v) && v.length === 11 && v.every((p) => Array.isArray(p) && p.length === 2 && Number.isInteger(p[0]) && Number.isInteger(p[1])) && v[0][0] === 50 && v[0][1] === 92 && !whyNot(v as XY[]);
export const same = (xy: XY[], form: string) => FORMATIONS[form].every((s, i) => s.x === xy[i][0] && s.y === xy[i][1]);
/** i 번 선수를 [x, y] 에 — 경기장 안으로 당기고, 다른 선수와 붙으면 가장 가까운 빈 곳으로. */
export function settle(xy: XY[], i: number, to: XY): XY {
  const c = (v: number, a: number, b: number) => Math.round(Math.max(a, Math.min(b, v))), p: XY = [c(to[0], FIELD.x0, FIELD.x1), c(to[1], FIELD.y0, FIELD.y1)], free = (q: XY) => inside(q) && xy.every((o, j) => !j || j === i || !near(q, o));
  if (!i) return [50, 92]; if (free(p)) return p;
  for (let r = 1; r <= 40; r++) for (let k = 0, n = 8 + r * 2; k < n; k++) { const a = (k / n) * Math.PI * 2, q: XY = [Math.round(p[0] + Math.cos(a) * r), Math.round(p[1] + Math.sin(a) * r)]; if (free(q)) return q; } return xy[i];
}
/** 대형의 이름 — 포메이션에서 조금 옮긴 것(가장 먼 선수도 10 안쪽)이면 그 이름, 아니면 줄마다의 인원, 줄이 서지 않으면 CUSTOM. */
export function nameOf(form: string, xy?: XY[]): { name: string; own: boolean } {
  if (!xy || same(xy, form)) return { name: form, own: false };
  let best = "", low = 10; for (const f of Object.keys(FORMATIONS)) { const S = spotsOf(f).slice(1), M = xy.slice(1), cost = M.map((p) => S.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) ** 2)), far = Math.max(...assign(cost).map((j, i) => Math.sqrt(cost[i][j]))); if (far < low) { low = far; best = f; } }
  if (best) return { name: best, own: true };
  const ys = xy.slice(1).map((p) => p[1]).sort((a, b) => b - a), rows: number[][] = []; for (const y of ys) { const r = rows[rows.length - 1]; if (r && r[r.length - 1] - y < 8 && r[0] - y < 15) r.push(y); else rows.push([y]); }
  return { name: rows.length >= 3 && rows.length <= 5 ? rows.map((r) => r.length).join("-") : "CUSTOM", own: true };
}
