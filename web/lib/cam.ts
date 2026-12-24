// 입체 카메라 — 경기장(m)을 화면(px)으로. 선·공·얼굴·열지도가 모두 같은 at() 을 쓴다.
// 좌표: x = 화면 오른쪽 방향, y = 화면 안쪽에서 앞으로(작을수록 멀다), z = 높이. 카메라는 y 가 큰 쪽에 서서 y 가 작은 쪽을 본다.
export type V3 = [number, number, number];
export type Shot = { eye: V3; look: V3; zoom: number };                      // zoom = 초점 거리 ÷ 화면 너비
export type Cam = { at: (x: number, y: number, z?: number) => [number, number, number]; depth: (p: V3) => number; W: number; H: number };   // [화면 x, 화면 y, 1m 의 px(0 = 카메라 뒤)]

export function camera(s: Shot, W: number, H: number): Cam {
  const d = [s.look[0] - s.eye[0], s.look[1] - s.eye[1], s.look[2] - s.eye[2]], n = Math.hypot(...d) || 1, f = d.map((v) => v / n), h = Math.hypot(f[0], f[1]) || 1e-6, F = s.zoom * W;
  const r = [-f[1] / h, f[0] / h], u = [(-f[2] * f[0]) / h, (-f[2] * f[1]) / h, h];
  return { W, H, depth: (p) => (p[0] - s.eye[0]) * f[0] + (p[1] - s.eye[1]) * f[1] + (p[2] - s.eye[2]) * f[2], at: (x, y, z = 0) => { const a = x - s.eye[0], b = y - s.eye[1], c = z - s.eye[2], q = a * f[0] + b * f[1] + c * f[2]; if (q < 0.6) return [0, 0, 0]; const k = F / q; return [W / 2 + (a * r[0] + b * r[1]) * k, H / 2 - (a * u[0] + b * u[1] + c * u[2]) * k, k]; } };
}
export const ease = (t: number) => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const blend = (a: Shot, b: Shot, t: number): Shot => ({ eye: mix(a.eye, b.eye, t), look: mix(a.look, b.look, t), zoom: a.zoom + (b.zoom - a.zoom) * t });
/** 점들이 모두 화면 안(여백 m)에 들어올 때까지 당겨 잡는다. */
export function fit(s: Shot, pts: V3[], W: number, H: number, m = { l: 0.08, r: 0.08, t: 0.14, b: 0.1 }): Shot {
  let q = s; for (let i = 0; i < 60; i++) { const c = camera(q, W, H); if (pts.every((p) => { const [x, y, k] = c.at(...p); return k > 0 && x > W * m.l && x < W * (1 - m.r) && y > H * m.t && y < H * (1 - m.b); })) return q; q = { ...q, zoom: q.zoom * 0.955 }; }
  return q;
}
/** 이어진 점들을 한 길로 — 카메라 뒤로 넘어가는 데서 정확히 자른다(면은 잘린 자리를 이어 닫는다). */
const NEAR = 0.8;
export function trace(c: CanvasRenderingContext2D, cam: Cam, pts: V3[], close = false) {
  const n = pts.length; let on = false, any = false; c.beginPath();
  const to = (p: V3) => { const [x, y] = cam.at(...p); if (on || (close && any)) c.lineTo(x, y); else c.moveTo(x, y); on = any = true; };
  for (let i = 0; i < n + (close ? 1 : 0); i++) {
    const p = pts[i % n], d = cam.depth(p); if (i) { const q = pts[i - 1], e = cam.depth(q); if (d > NEAR !== e > NEAR) { const cut = mix(q, p, (NEAR - e) / (d - e)); to(cut); if (d <= NEAR) on = false; } }
    if (d > NEAR && !(close && i === n)) to(p); else if (d <= NEAR) on = false;
  }
  if (close && any) c.closePath();
}
/** 두 점 사이를 잘게 — 원근에서 카메라 뒤로 넘어가는 긴 선도 보이는 데까지 그린다. */
export const seg = (a: V3, b: V3, n = 24): V3[] => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));
