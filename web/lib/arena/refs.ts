// 심판 셋 — 주심 하나, 옆줄의 부심 둘. 경기 계산에는 들어가지 않는다: 기록에 적힌 파울과 오프사이드를 보고 움직이는 사람일 뿐이다.
//   주심: 공에서 열 걸음 남짓 떨어져 비스듬히 뒤를 따라간다. 파울이면 달려와 휘슬을 불고 프리킥 방향을 가리키고, 경고면 카드를 든다.
//   부심: 가까운 옆줄이 상대 골문 쪽 절반, 먼 옆줄이 이쪽 골문 쪽 절반. 뒤에서 두 번째 수비와 나란히 서고, 오프사이드면 깃발을 든다.
import { blend, body, follow, gait, look, type Body, type Pose } from "./motion";
import { PL, PW, type XY } from "./play";

/** 0 주심 · 1 가까운 부심 · 2 먼 부심. x·y = 가려는 자리 */
export type Ref = { b: Body; x: number; y: number };
export type Call = { kind: "foul" | "offside" | /** 전반 · 경기 종료 */ "time"; /** 어긴 팀 */ side: 0 | 1; /** 부른 지 몇 초 */ t: number; p: XY; /** 오프사이드 선 */ x: number; card: boolean };
/** 휘슬이 울리는 때(부른 뒤 몇 초). */
export const BLOW = { foul: 0.32, offside: 0.95, time: 0.34 } as const;
/** 화면에서 이만큼은 이어 보여 준다(초). */
export const LAST = { foul: 3.1, card: 4.9, offside: 3.2 } as const;
const cl = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v), ez = (u: number) => { const x = cl(u, 0, 1); return x * x * (3 - 2 * x); }, over = (t: number, a: number, b: number, f = 0.22) => ez((t - a) / f) * (1 - ez((t - b) / f));

export const crew = (): Ref[] => [[52, 26], [78, PW + 1.2], [27, -1.2]].map(([x, y], i) => ({ b: body(x, y, i === 1 ? -Math.PI / 2 : Math.PI / 2, 4211 + i * 977), x, y }));
/** 어디로 갈까 — P = 22명의 자리(n0 = 이쪽 인원). dt < 0 이면 그 자리에 바로 세운다(장면이 바뀜). */
export function guide(rs: Ref[], P: XY[], n0: number, ball: XY, poss: 0 | 1, call: Call | null, dt: number) {
  const g = poss ? -1 : 1, foul = call?.kind === "foul" ? call : null, xs = (k: 0 | 1) => P.slice(k ? n0 : 0, k ? P.length : n0).map((p) => p[0]).sort((a, b) => (k ? b - a : a - b))[1] ?? PL / 2;
  const ty0 = cl(ball[1] - g * 8.5, 7, PW - 7), away = ty0 - ball[1]; let ty = ty0, tx = cl(ball[0] - g * Math.max(8, Math.sqrt(Math.max(0, 121 - away * away))), 13, PL - 13);                       // 공에서 11m 쯤, 공격 방향의 비스듬히 뒤
  if (foul) { const u = [PL / 2 - foul.p[0], PW / 2 - foul.p[1]], l = Math.hypot(u[0], u[1]) || 1; tx = foul.p[0] + (u[0] / l) * 2.9; ty = foul.p[1] + (u[1] / l) * 2.9; }
  const want: XY[] = [[tx, ty], [cl(Math.max(xs(1), ball[0]), PL / 2, PL), PW + 1.2], [cl(Math.min(xs(0), ball[0]), 0, PL / 2), -1.2]];                                                  // 부심 = 뒤에서 두 번째 수비와 공 가운데 골문에 가까운 쪽
  if (call?.kind === "offside") want[call.side ? 2 : 1][0] = call.x;
  rs.forEach((r, i) => {
    const [x, y] = want[i]; if (dt < 0) { r.x = r.b.x = r.b.tx = x; r.y = r.b.y = r.b.ty = y; r.b.vx = r.b.vy = r.b.sp = r.b.ax = r.b.hv = 0; r.b.h = Math.atan2(ball[1] - y, ball[0] - x); return; }
    const dx = x - r.x, dy = y - r.y, l = Math.hypot(dx, dy); const top = i ? 7.2 : foul ? 7 : 6.3, v = Math.min(top, l * (i ? 3 : 1.15)); if (l > (i ? 0.12 : 0.5)) { r.x += (dx / l) * v * dt; r.y += (dy / l) * v * dt; }
  });
}
export type Stand = { pose: Pose; hold: number };
/** 몸 — 걸음 위에 신호를 얹는다. hold 는 human.HOLD 의 번호(1 깃발 · 2 카드). */
export function signal(rs: Ref[], ball: XY, call: Call | null, dt: number, scale: number, clock: number): Stand[] {
  const flag = call?.kind === "offside" ? (call.side ? 2 : 1) : 0, t = call?.t ?? 0;
  return rs.map((r, i) => {
    const b = r.b; follow(b, r.x, r.y, dt, 7); let lock: number | null = null; const g = call?.side ? 0 : Math.PI;                                             // 프리킥은 어긴 팀의 골문 쪽으로
    if (!i && call) { const to = Math.atan2(call.p[1] - b.y, call.p[0] - b.x); lock = call.kind === "time" ? null : call.kind === "foul" ? (t < 1.05 || (call.card && t > 2.3) ? to : g) : t > BLOW.offside ? g : null; } if (i && (b.sp < 3.4 || flag === i)) lock = i === 1 ? -Math.PI / 2 : Math.PI / 2;
    look(b, ball[0], ball[1], dt, lock); let p = gait(b, dt, scale, ball[0], ball[1], clock), hold = i ? 1 : 0; const o = p.open;
    if (i) { p = blend(p, { arm: [p.arm[0], p.arm[1] * 0.35 + 0.05, p.arm[2], 0.12], open: [o[0], o[1], o[2], 0.24] }, 1); if (flag === i) p = blend(p, { arm: [p.arm[0], 2.98, p.arm[2], 0.03], open: [o[0], o[1], o[2], 0.06], lean: 0 }, ez((t - 0.45) / 0.3)); }
    else if (call) {
      const w = BLOW[call.kind]; p = blend(p, { arm: [p.arm[0], 0.98, p.arm[2], 2.18], open: [o[0], o[1], o[2], -0.36], head: 0 }, over(t, w - 0.22, w + 0.5));
      if (call.kind === "foul") { p = blend(p, { arm: [1.5, p.arm[1], 0.04, p.arm[3]], open: [o[0], o[1], 0.12, o[3]], lean: 0.02 }, over(t, 1.15, call.card ? 2.0 : 2.9)); if (call.card) { const u = over(t, 2.45, 4.6); if (t > 2.3 && t < 4.9) hold = 2; p = blend(p, { arm: [p.arm[0], 2.72, p.arm[2], 0.12], open: [o[0], o[1], o[2], 0.02], lean: -0.03 }, u); } }
      else if (call.kind === "time") p = blend(p, { arm: [2.45, 2.5, 0.12, 0.12], open: [o[0], o[1], 0.42, 0.42], lean: -0.02, head: 0 }, over(t, 1.05, 3.2, 0.3));                                           // 끝 — 두 팔을 들어 센터 서클을 가리킨다
      else p = blend(p, { arm: [p.arm[0], 2.95, p.arm[2], 0.05], open: [o[0], o[1], o[2], 0.04] }, over(t, 1.65, 3.4));
    }
    return { pose: p, hold };
  });
}
