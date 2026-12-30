// WebGL2 가 없는 브라우저에서 쓰는 평면 경기장 — 높은 자리에서 비스듬히 내려다보는 카메라(lib/cam)로 선·골대·패스 길을 그린다. 선수는 유니폼 색의 점.
import { camera, trace, type Cam, type Shot, type V3 } from "../cam";
import { PL, PW, type XY } from "./play";

export type Eye = { x: number; y: number; w: number };                               // 보는 곳(경기장 m)과 화면 너비에 담기는 거리(m)
const RAD = Math.PI / 180, R = 9.15, ARC = Math.acos(5.5 / R);
/** 경기장 자리 → 카메라 좌표. 가로 화면은 본부석, 폰은 이쪽 골문 뒤(이쪽이 위로 공격). */
export const world = (tall: boolean, X: number, Y: number): XY => (tall ? [Y - PW / 2, PL / 2 - X] : [X - PL / 2, Y - PW / 2]);
export function lens(tall: boolean, e: Eye, W: number, H: number): Cam {
  const [x, y] = world(tall, e.x, e.y), a = (tall ? 60 : 54) * RAD, zoom = 1.35, d = zoom * e.w, s: Shot = { eye: [x, y + d * Math.cos(a), d * Math.sin(a)], look: [x, y, 0], zoom };
  return camera(s, W, H);
}
const arc = (cx: number, cy: number, r: number, a: number, b: number, n = 40): XY[] => Array.from({ length: n + 1 }, (_, i) => { const t = a + ((b - a) * i) / n; return [cx + r * Math.cos(t), cy + r * Math.sin(t)]; });
const LINES: XY[][] = [[[0, 0], [PL, 0], [PL, PW], [0, PW], [0, 0]], [[PL / 2, 0], [PL / 2, PW]], arc(PL / 2, PW / 2, R, 0, 2 * Math.PI, 60), arc(11, PW / 2, R, -ARC, ARC, 20), arc(PL - 11, PW / 2, R, Math.PI - ARC, Math.PI + ARC, 20),
  ...[0, 1].flatMap((k): XY[][] => { const x = (d: number) => (k ? PL - d : d); return [[[x(0), 13.84], [x(16.5), 13.84], [x(16.5), 54.16], [x(0), 54.16]], [[x(0), 24.84], [x(5.5), 24.84], [x(5.5), 43.16], [x(0), 43.16]]]; }),
  arc(0, 0, 1, 0, Math.PI / 2, 6), arc(PL, 0, 1, Math.PI / 2, Math.PI, 6), arc(PL, PW, 1, Math.PI, 1.5 * Math.PI, 6), arc(0, PW, 1, 1.5 * Math.PI, 2 * Math.PI, 6)];
export type Trail = { a: XY; b: XY; u: number; lift: number; tone: "old" | "now" | "shot" };

export function paint(c: CanvasRenderingContext2D, cam: Cam, tall: boolean, r: number, colors: [string, string], trails: Trail[], ring: { p: XY; t: number; c: string } | null) {
  const { W, H } = cam, v = (X: number, Y: number, z = 0): V3 => { const [x, y] = world(tall, X, Y); return [x, y, z]; }, poly = (p: V3[], fill: string | CanvasGradient) => { trace(c, cam, p, true); c.fillStyle = fill; c.fill(); }, path = (p: V3[], w: number, s: string) => { trace(c, cam, p); c.lineWidth = w; c.strokeStyle = s; c.stroke(); };
  c.setTransform(r, 0, 0, r, 0, 0); c.setLineDash([]); c.globalAlpha = 1; c.lineJoin = "round"; c.lineCap = "round";
  c.fillStyle = "#070c0f"; c.fillRect(0, 0, W, H);
  const k = cam.at(...v(PL / 2, PW / 2))[2] || 8; poly([v(-9, -7), v(PL + 9, -7), v(PL + 9, PW + 7), v(-9, PW + 7)], "#0d3f2c");                                              // 트랙까지 덮는 짙은 잔디
  for (let i = 0; i < 20; i++) { const a = (i * PL) / 20, b = ((i + 1) * PL) / 20; poly([v(a, 0), v(b, 0), v(b, PW), v(a, PW)], i % 2 ? "#17684a" : "#135a40"); }
  c.globalAlpha = 0.05; for (let i = 0; i < 10; i += 2) poly([v(0, i * 6.8), v(PL, i * 6.8), v(PL, (i + 1) * 6.8), v(0, (i + 1) * 6.8)], "#fff"); c.globalAlpha = 1;                 // 가로로도 한 번 깎은 결
  for (const [k0, col] of [[0, colors[0]], [1, colors[1]]] as const) { const x = k0 ? PL + 5 : -5; poly([v(x, 6), v(x, PW - 6), v(x, PW - 6, 1.1), v(x, 6, 1.1)], "#0a1016"); c.globalAlpha = 0.55; poly([v(x, 6.4, 0.2), v(x, PW - 6.4, 0.2), v(x, PW - 6.4, 0.9), v(x, 6.4, 0.9)], col); c.globalAlpha = 1; }      // 골문 뒤 광고판 — 그 골문을 지키는 팀 색
  for (const l of LINES) path(l.map(([X, Y]) => v(X, Y)), Math.max(1.1, k * 0.13), "rgb(236 255 246 / .66)");
  c.fillStyle = "rgb(236 255 246 / .8)"; for (const X of [11, PL / 2, PL - 11]) { const [x, y] = cam.at(...v(X, PW / 2)); c.beginPath(); c.arc(x, y, Math.max(1.4, k * 0.17), 0, 7); c.fill(); }
  for (const s of [0, 1]) {                                                                                            // 골대와 그물
    const x = s ? PL : 0, back = s ? PL + 2.1 : -2.1, y0 = PW / 2 - 3.66, y1 = PW / 2 + 3.66; poly([v(x, y0), v(back, y0), v(back, y1), v(x, y1)], "rgb(4 12 10 / .5)");
    for (let i = 0; i <= 8; i++) { const y = y0 + (i * 7.32) / 8; path([v(x, y, 2.44), v(back, y, 1.9), v(back, y)], 0.8, "rgb(235 245 250 / .3)"); }
    for (let i = 0; i <= 3; i++) { const z = (i * 1.9) / 3; path([v(x, y0, z), v(back, y0, z), v(back, y1, z), v(x, y1, z)], 0.8, "rgb(235 245 250 / .26)"); }
    path([v(x, y0), v(x, y0, 2.44), v(x, y1, 2.44), v(x, y1)], Math.max(2, k * 0.24), "#fff");
  }
  for (const t of trails) {                                                                                            // 공이 지나온 길 — 지난 토막은 점선, 지금 토막은 실선, 슛은 금색
    const n = 18, p = Array.from({ length: n + 1 }, (_, i): V3 => { const u = (t.u * i) / n; return v(t.a[0] + (t.b[0] - t.a[0]) * u, t.a[1] + (t.b[1] - t.a[1]) * u, 0.05 + t.lift * 4 * u * (1 - u)); }), old = t.tone === "old";
    if (!old && t.lift > 0.5) { c.globalAlpha = 0.3; path(p.map(([x, y]): V3 => [x, y, 0.02]), 3, "#000"); c.globalAlpha = 1; }
    c.setLineDash(old ? [2, 8] : []); if (!old) { c.globalAlpha = 0.22; path(p, 9, t.tone === "shot" ? "#ffd666" : "#fff"); } c.globalAlpha = old ? 0.5 : 0.95; path(p, old ? 1.8 : 2.8, t.tone === "shot" ? "#ffe27a" : "#fff"); c.globalAlpha = 1; c.setLineDash([]);
  }
  if (ring) for (const d of [0, 0.22, 0.44]) { const u = (ring.t - d) / 1.1; if (u <= 0 || u >= 1) continue; c.globalAlpha = (1 - u) * 0.9; path(arc(ring.p[0], ring.p[1], 0.8 + u * 9, 0, 2 * Math.PI, 36).map(([X, Y]) => v(X, Y, 0.05)), 2.4, ring.c); c.globalAlpha = 1; }
  const edge = c.createRadialGradient(W / 2, H * 0.52, Math.min(W, H) * 0.46, W / 2, H * 0.52, Math.max(W, H) * 0.68); edge.addColorStop(0, "rgb(3 9 9 / 0)"); edge.addColorStop(1, "rgb(3 9 9 / .62)"); c.fillStyle = edge; c.fillRect(0, 0, W, H);
}
/** 평면 그림 한 장 — 경기장 위에 두 팀의 점과 공. */
export function flat(c: CanvasRenderingContext2D, cam: Cam, tall: boolean, r: number, colors: [string, string], trails: Trail[], men: { x: number; y: number; side: 0 | 1; on: number }[], ball: { x: number; y: number; z: number }) {
  paint(c, cam, tall, r, colors, trails, null); const dot = (x: number, y: number, z: number, R: number, fill: string, line: string, w: number) => { const [a, b] = cam.at(...world(tall, x, y), z); c.beginPath(); c.arc(a, b, R, 0, 7); c.fillStyle = fill; c.fill(); c.lineWidth = w; c.strokeStyle = line; c.stroke(); };
  for (const m of men) dot(m.x, m.y, 0, m.on > 0.4 ? 10 : 8, colors[m.side], m.on > 0.4 ? "#fff" : "rgb(0 0 0 / .6)", m.on > 0.4 ? 2.5 : 1.5); dot(ball.x, ball.y, ball.z, 5, "#fff", "#10151c", 1.5);
}
