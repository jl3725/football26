import type { Route, Tac } from "./tactics";

// 전술판 — 다이얼 네 개가 선수 자리와 구역을 어떻게 바꾸는지. 그림의 자리일 뿐 경기 계산에는 쓰지 않는다(경기 계산은 tactics.ts).
// l = 길이(0 이쪽 골문 → 1 상대 골문), t = 폭(0 왼쪽 → 1 오른쪽).
export type Phase = "attack" | "defend";
export type Pt = { l: number; t: number };
const LINE = [.15, .225, .315], FRONT = [.43, .54, .68], PUSH = [.3, .37, .44], mix = (a: number, b: number, k: number) => a + (b - a) * k, WIDE = new Set(["LW", "RW", "LB", "RB"]);
/** 수비 라인의 높이. */
export const lineOf = (t: Tac) => LINE[t[1]];
/** 압박이 시작되는 높이(그 위로는 상대가 공을 편히 못 다룬다). */
export const pressFrom = (t: Tac) => [.4, .55, .7][2 - t[0]] - .02;
/** 한 팀 열한 자리 — 수비할 때는 라인·압박, 공격할 때는 라인·공격 방향이 자리를 정한다. */
export function shape(S: { role: string; x: number; y: number }[], tac: Tac, ph: Phase): Pt[] {
  const out = S.filter((s) => s.role !== "GK").map((s) => s.y), back = Math.max(...out), top = Math.min(...out);
  const [d, f] = ph === "defend" ? [LINE[tac[1]], FRONT[tac[0]]] : [PUSH[tac[1]], .8];
  return S.map((s) => {
    if (s.role === "GK") return { l: ph === "attack" ? .05 + .03 * tac[1] : .03 + .012 * tac[1], t: .5 };
    const k = (back - s.y) / (back - top), side = WIDE.has(s.role), w = ph === "defend" ? .82 : side ? [.74, .92, 1.06][tac[3]] : [.82, .9, .98][tac[3]], up = ph === "attack" && (s.role === "LB" || s.role === "RB") ? [.02, .06, .13][tac[3]] : 0;
    return { l: mix(d, f, k) + up, t: Math.min(.95, Math.max(.05, .5 + (s.x / 100 - .5) * w)) };
  });
}
/** 길마다 위협이 생기는 자리(공격하는 쪽 기준) — 상대 수비 라인 뒤는 라인이 높을수록 깊다. */
export function spots(r: Route, foeLine: number): (Pt & { rl: number; rt: number })[] {
  const back = 1 - foeLine; return r === "central" ? [{ l: Math.min(.86, back + .01), t: .5, rl: .1, rt: .19 }] : r === "wide" ? [{ l: .83, t: .1, rl: .13, rt: .11 }, { l: .83, t: .9, rl: .13, rt: .11 }] : r === "break" ? [{ l: Math.min(.93, (back + 1) / 2 - .01), t: .5, rl: Math.max(.045, (1 - back) / 2.4), rt: .34 }] : [{ l: .955, t: .5, rl: .045, rt: .13 }];
}
/** SQUAD 의 카드 자리 — 전술판만큼은 아니어도 라인·압박·공격 방향대로 조금씩 움직인다(카드끼리 겹치지 않는 폭 안에서). */
export function lean(s: { role: string; x: number; y: number }, t: Tac): { x: number; y: number } {
  if (s.role === "GK") return s; const back = Math.max(0, (s.y - 40) / 37), front = Math.max(0, (45 - s.y) / 30); return { x: 50 + (s.x - 50) * (WIDE.has(s.role) ? [.9, 1, 1.05][t[3]] : 1), y: s.y - (t[1] - 1) * 2.6 * Math.min(1, back) - (t[0] - 1) * 1.6 * Math.min(1, front) };
}
