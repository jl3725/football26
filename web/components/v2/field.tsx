"use client";
import { useId } from "react";
import k from "./kit.module.css";

// 중계 카메라 각도의 경기장 — 두 팀이 함께 선다. l = 길이(0 홈 골문 → 1 원정 골문), t = 폭(0 먼 쪽 → 1 가까운 쪽).
// 넓은 화면은 본부석 시점(가로), 폰은 홈 골문 뒤 시점(세로). 선·골대·선수가 모두 같은 at() 을 쓴다.
type P = [number, number];
const L = 105, T = 68, R = 9.15, SPOT = 11, ARC = Math.acos(5.5 / R);

function field(W: number, H: number, A: number, top: number, bot: number, near: number, tall: boolean) {
  const sc = (v: number) => 1 / (1 + (1 - v) * A), far = sc(0), BOT = H - bot;
  const at = (l: number, t: number): P => { const [u, v] = tall ? [t, 1 - l] : [l, t]; return [W / 2 + (u - 0.5) * near * sc(v), BOT - ((BOT - top) * (1 - sc(v))) / (1 - far)]; };
  const pts = (xs: P[]) => xs.map(([l, t]) => at(l, t).map((n) => n.toFixed(1)).join(",")).join(" ");
  const box = (l0: number, t0: number, l1: number, t1: number) => pts([[l0, t0], [l1, t0], [l1, t1], [l0, t1]]);
  const arc = (c: number, a0: number, a1: number) => pts(Array.from({ length: 41 }, (_, i): P => { const a = a0 + ((a1 - a0) * i) / 40; return [c + (R / L) * Math.cos(a), 0.5 + (R / T) * Math.sin(a)]; }));
  const net = (l: number) => {                                                   // 골대 — 기둥 높이 2.44m 를 그 자리 축척으로
    const [x0, y0] = at(l, 0.5 - 3.66 / T), [x1, y1] = at(l, 0.5 + 3.66 / T), h = (v: number) => (2.44 / (tall ? T : L)) * near * sc(v) * 1.15, v0 = tall ? 1 - l : 0.446, v1 = tall ? 1 - l : 0.554;
    return `${x0},${y0} ${x0},${y0 - h(v0)} ${x1},${y1 - h(v1)} ${x1},${y1}`;
  };
  return { W, H, tall, at, sc: (l: number, t: number) => sc(tall ? 1 - l : t), top, nets: [net(0), net(1)],
    grass: Array.from({ length: 18 }, (_, i) => box((i - 2) / 14, -0.07, (i - 1) / 14, 1.4)),
    lines: [box(0, 0, 1, 1), pts([[0.5, 0], [0.5, 1]]), arc(0.5, 0, 2 * Math.PI), arc(SPOT / L, -ARC, ARC), arc(1 - SPOT / L, Math.PI - ARC, Math.PI + ARC),
      pts([[0, 0.204], [0.157, 0.204], [0.157, 0.796], [0, 0.796]]), pts([[1, 0.204], [0.843, 0.204], [0.843, 0.796], [1, 0.796]]),
      pts([[0, 0.365], [0.052, 0.365], [0.052, 0.635], [0, 0.635]]), pts([[1, 0.365], [0.948, 0.365], [0.948, 0.635], [1, 0.635]])] };
}
export const TV = field(1000, 530, 0.42, 96, 22, 975, false), TALLTV = field(600, 1150, 0.13, 104, 24, 580, true),
  MIDTV = field(600, 820, 0.17, 84, 22, 580, true);                              // 460~620px 칸(경기 상세 옆 칸) — 세로 시점 그대로 한 화면에 들어오는 비율
export const XITV = field(600, 880, 0.12, 74, 20, 584, true);                      // 한 팀만 세우는 자리(ARENA 스쿼드) — 카드 다섯 줄이 겹치지 않는 비율
export const LONGTV = field(600, 1290, 0.13, 104, 24, 580, true);                // 폰에서 두 팀 22명 — 줄마다 얼굴·이름이 안 겹치는 길이
export const TABTV = field(1000, 690, 0.36, 92, 24, 975, false);                  // 태블릿 폭 — 다섯 줄 수비도 이름이 안 가리는 높이
export const SKYTV = field(1000, 612, 0.42, 178, 22, 975, false), SKYTAB = field(1000, 780, 0.36, 182, 24, 975, false);   // 위로 솟는 그림(보강 빛기둥)이 먼 쪽에서도 안 잘리는 하늘
export type Field = typeof TV;
/** 한 줄에 선 선수끼리 최소 간격 — 스리백처럼 가운데 몰린 줄은 이름이 겹쳐서 좌우로 벌린다. */
export function spread<T extends { x: number; y: number }>(xs: T[], gap = 22): T[] {
  const rows: T[][] = [];
  for (const p of [...xs].sort((a, b) => a.y - b.y)) { const r = rows[rows.length - 1]; if (r && p.y - r[0].y < 6) r.push(p); else rows.push([p]); }
  return rows.flatMap((r) => { const s = [...r].sort((a, b) => a.x - b.x), tight = s.some((p, i) => i > 0 && p.x - s[i - 1].x < gap); return tight ? s.map((p, i) => ({ ...p, x: 50 + (i - (s.length - 1) / 2) * Math.min(gap, 84 / Math.max(1, s.length - 1)) })) : s; });
}
/** 포메이션 자리(x 0~100 좌우, y 87 골키퍼 → 17 최전방) → 두 팀이 함께 선 경기장의 자리. */
export function seat(f: Field, home: boolean, x: number, y: number) {
  const own = 0.035 + (Math.max(0, 87 - y) / 70) * 0.425, across = 0.5 + (x / 100 - 0.5) * 0.98;
  return { l: home ? own : 1 - own, t: f.tall === home ? across : f.tall ? 1 - across : home ? across : 1 - across };
}

export function FieldGround({ f }: { f: Field }) {
  const id = `fg${useId().replace(/:/g, "")}`;                                  // 한 화면에 크기가 다른 경기장이 여럿이면 잔디 자르는 틀이 섞인다 — 틀마다 고유 id
  return (
    <svg className={k.court} viewBox={`0 0 ${f.W} ${f.H}`} aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#05080a" /><stop offset="1" stopColor="#0d1512" /></linearGradient>
        <radialGradient id={`${id}-lamp`} cx=".5" cy="0" r=".9"><stop offset="0" stopColor="#eafff0" stopOpacity=".2" /><stop offset="1" stopColor="#eafff0" stopOpacity="0" /></radialGradient>
        <radialGradient id={`${id}-edge`} cx=".5" cy=".55" r=".72"><stop offset=".55" stopColor="#04100a" stopOpacity="0" /><stop offset="1" stopColor="#04100a" stopOpacity=".78" /></radialGradient>
        <clipPath id={`${id}-turf`}><rect x="0" y={f.tall ? 0 : f.top - 14} width={f.W} height={f.H} /></clipPath>
      </defs>
      <rect width={f.W} height={f.H} fill={`url(#${id}-sky)`} />
      <g clipPath={`url(#${id}-turf)`}>{f.grass.map((g, i) => <polygon key={i} points={g} className={i % 2 ? k.grassB : k.grassA} />)}</g>
      <rect width={f.W} height={f.H} fill={`url(#${id}-edge)`} /><rect width={f.W} height={f.H} fill={`url(#${id}-lamp)`} />
      <g className={k.chalk}>{f.lines.map((l, i) => (i ? <polyline key={i} points={l} /> : <polygon key={i} points={l} />))}</g>
      <g className={k.net}>{f.nets.map((n) => <polyline key={n} points={n} />)}</g>
    </svg>
  );
}
