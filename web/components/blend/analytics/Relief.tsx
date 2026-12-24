"use client";
import { useEffect, useRef } from "react";
import { blend, camera, ease, fit, seg, trace, type Cam, type Shot, type V3 } from "@/lib/cam";
import { NX, NY } from "@/lib/territory";

// 활동 지형 — 어두운 경기장 위에 오래 머문 칸일수록 기둥이 높고 밝다. 한 가지 색의 밝기로만 크기를 나타낸다(높이는 보조).
const RAMP: [number, [number, number, number]][] = [[0, [17, 27, 35]], [0.16, [38, 35, 33]], [0.36, [104, 60, 22]], [0.6, [190, 104, 22]], [0.82, [245, 158, 48]], [1, [255, 229, 168]]];
const tone = (v: number, k = 1) => { const i = Math.max(1, RAMP.findIndex(([s]) => v <= s)), [a, p] = RAMP[i - 1], [b, q] = RAMP[i], u = Math.max(0, Math.min(1, (v - a) / (b - a))); return `rgb(${p.map((c, n) => Math.min(255, Math.round((c + (q[n] - c) * u) * k))).join(" ")})`; };
export const RAMP_CSS = `linear-gradient(90deg, ${RAMP.map(([s, c]) => `rgb(${c.join(" ")}) ${s * 100}%`).join(", ")})`;
const TOP = 12, ARC = Math.acos(5.5 / 9.15), pt = (x: number, y: number): [number, number] => [x / 105, y / 68];
const line = (a: [number, number], b: [number, number], n = 40) => Array.from({ length: n + 1 }, (_, i) => pt(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n)), arc = (x: number, y: number, r: number, a: number, b: number) => Array.from({ length: 41 }, (_, i) => { const t = a + ((b - a) * i) / 40; return pt(x + r * Math.cos(t), y + r * Math.sin(t)); });
const box = (x0: number, w: number, d: number) => { const x1 = x0 ? 105 - d : d; return [...line([x0, 34 - w], [x1, 34 - w], 14), ...line([x1, 34 - w], [x1, 34 + w], 26), ...line([x1, 34 + w], [x0, 34 + w], 14)]; };
const LINES = [line([0, 0], [105, 0], 64), line([0, 68], [105, 68], 64), line([0, 0], [0, 68]), line([105, 0], [105, 68]), line([52.5, 0], [52.5, 68]), arc(52.5, 34, 9.15, 0, 2 * Math.PI), box(0, 20.16, 16.5), box(105, 20.16, 16.5), box(0, 9.16, 5.5), box(105, 9.16, 5.5), arc(11, 34, 9.15, -ARC, ARC), arc(94, 34, 9.15, Math.PI - ARC, Math.PI + ARC)];

export type Place = (l: number, t: number, z?: number) => [number, number, number];
const world = (tall: boolean) => (l: number, t: number, z = 0): V3 => (tall ? [t * 68, (1 - l) * 105, z] : [l * 105, t * 68, z]);
/** l = 길이(0 자기 골문 → 1 상대 골문), t = 폭(0 왼쪽 → 1 오른쪽). 넓으면 본부석(공격 →), 폰은 골문 뒤(공격 ↑). box = 그 자리만 가까이. */
export function shotOf(W: number, H: number, tall: boolean, box?: { l: [number, number]; t: [number, number]; top: number; side: number }): Shot {
  const w = world(tall); if (!box) return fit(tall ? { eye: [34, 105 + 22, 128], look: [34, 55, 0], zoom: 3 } : { eye: [52.5, 68 + 34, 96], look: [52.5, 35, 0], zoom: 3 }, [w(0, 0), w(1, 0), w(0, 1), w(1, 1), w(1, 0.5, 3), w(0, 1, -3), w(0.4, 0, 11), w(0.6, 0, 11)], W, H, tall ? { l: 0.02, r: 0.02, t: 0.07, b: 0.04 } : { l: 0.015, r: 0.015, t: 0.1, b: 0.05 });
  const [cx, cy] = w((box.l[0] + box.l[1]) / 2, (box.t[0] + box.t[1]) / 2); return fit({ eye: [cx, cy + 62, 104], look: [cx, cy, 0], zoom: 6 }, box.l.flatMap((l) => box.t.map((t) => w(l, t))), W, H, { l: box.side / W, r: box.side / W, t: box.top / H, b: 0.07 });
}
export const placeOf = (s: Shot, W: number, H: number, tall: boolean): Place => { const cam = camera(s, W, H), w = world(tall); return (l, t, z = 0) => cam.at(...w(l, t, z)); };

export default function Relief({ W, H, tall, shot, face, dim, lines, zone }: { W: number; H: number; tall: boolean; shot: Shot; face: Float32Array; dim: number; lines: { pts: [number, number][]; color: string }[]; zone: [number, number] | null }) {
  const ref = useRef<HTMLCanvasElement>(null), shown = useRef<{ f: Float32Array; dim: number; shot: Shot; W: number } | null>(null);
  useEffect(() => {
    const el = ref.current, c = el?.getContext("2d"); if (!el || !c || !W) return; const r = Math.min(2, window.devicePixelRatio || 1); el.width = Math.round(W * r); el.height = Math.round(H * r);
    const last = shown.current, from = { f: last?.f ?? new Float32Array(face.length), dim: last?.dim ?? dim, shot: last?.W === W ? last.shot : shot }, now = new Float32Array(face.length), w = world(tall); let cam = camera(from.shot, W, H), cur = from.shot;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, flat = (pts: [number, number][], z = 0.05) => pts.map(([l, t]) => w(l, t, z)); let raf = 0, t0 = 0;
    // 먼 칸부터, 같은 줄에선 화면 가장자리부터 — 가운데 카메라에서 앞 기둥이 뒤를 제대로 가린다
    const far = tall ? NX : NY, wideN = tall ? NY : NX, order = Array.from({ length: far }, (_, a) => a).flatMap((a) => Array.from({ length: wideN }, (_, b) => b).sort((p, q) => Math.abs(q + 0.5 - wideN / 2) - Math.abs(p + 0.5 - wideN / 2)).map((b) => (tall ? [NX - 1 - a, b] : [b, a])));
    const draw = (u: number) => {
      const k = ease(u), dm = from.dim + (dim - from.dim) * k; cur = blend(from.shot, shot, k); cam = camera(cur, W, H); for (let i = 0; i < now.length; i++) now[i] = from.f[i] + (face[i] - from.f[i]) * k;
      c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, W, H);
      const poly = (p: V3[], fill: string) => { trace(c, cam, p, true); c.fillStyle = fill; c.fill(); };
      poly([w(0, 0, -2.4), w(1, 0, -2.4), w(1, 1, -2.4), w(0, 1, -2.4)], "#04070b"); poly(tall ? [w(0, 0), w(0, 1), w(0, 1, -2.4), w(0, 0, -2.4)] : [w(0, 1), w(1, 1), w(1, 1, -2.4), w(0, 1, -2.4)], "#0c1922");
      for (let i = 0; i < 14; i++) poly([w(i / 14, 0), w((i + 1) / 14, 0), w((i + 1) / 14, 1), w(i / 14, 1)], i % 2 ? "#142430" : "#111f2a");
      c.lineJoin = "round"; c.strokeStyle = "rgb(214 230 240 / .55)"; c.lineWidth = 1.4; for (const l of LINES) { trace(c, cam, flat(l)); c.stroke(); }
      for (const x of [0, 1]) { trace(c, cam, [w(x, 0.5 - 3.66 / 68), w(x, 0.5 - 3.66 / 68, 2.44), w(x, 0.5 + 3.66 / 68, 2.44), w(x, 0.5 + 3.66 / 68)]); c.strokeStyle = "#fff"; c.lineWidth = 2; c.stroke(); }
      if (zone) { const [a, b] = zone, q = 1 / 3; poly([w(a * q, b * q, 0.04), w((a + 1) * q, b * q, 0.04), w((a + 1) * q, (b + 1) * q, 0.04), w(a * q, (b + 1) * q, 0.04)], "rgb(255 255 255 / .16)"); }
      const gap = 0.13; for (const [i, j] of order) {
        const v = now[j * NX + i]; if (v < 0.03) continue; const z = v * TOP * Math.max(0, dm - 0.3) / 0.7, l0 = (i + gap) / NX, l1 = (i + 1 - gap) / NX, a0 = (j + gap) / NY, a1 = (j + 1 - gap) / NY, on = !zone || (Math.min(2, Math.floor(((i + 0.5) / NX) * 3)) === zone[0] && Math.min(2, Math.floor(((j + 0.5) / NY) * 3)) === zone[1]);
        c.globalAlpha = (on ? 1 : 0.3) * (dm < 0.6 ? 0.55 : 1) * Math.min(1, 0.35 + v * 3);
        if (z > 0.15) { const m = tall ? (a0 + a1) / 2 < 0.5 : (l0 + l1) / 2 < 0.5; poly(tall ? [w(l0, a0), w(l0, a1), w(l0, a1, z), w(l0, a0, z)] : [w(l0, a1), w(l1, a1), w(l1, a1, z), w(l0, a1, z)], tone(v, 0.62)); poly(tall ? (m ? [w(l0, a1), w(l1, a1), w(l1, a1, z), w(l0, a1, z)] : [w(l0, a0), w(l1, a0), w(l1, a0, z), w(l0, a0, z)]) : (m ? [w(l1, a0), w(l1, a1), w(l1, a1, z), w(l1, a0, z)] : [w(l0, a0), w(l0, a1), w(l0, a1, z), w(l0, a0, z)]), tone(v, 0.44)); }
        poly([w(l0, a0, z), w(l1, a0, z), w(l1, a1, z), w(l0, a1, z)], tone(v));
      }
      c.globalAlpha = 1;
      for (const q of lines) { trace(c, cam, flat(q.pts.flatMap((a, i): [number, number][] => (i ? seg([q.pts[i - 1][0], q.pts[i - 1][1], 0], [a[0], a[1], 0], 14).map(([x, y]) => [x, y]) : [])), 0.4)); c.strokeStyle = "rgb(6 10 14 / .7)"; c.lineWidth = 8; c.stroke(); c.strokeStyle = q.color; c.lineWidth = 3.6; c.stroke(); }
    };
    const tick = (t: number) => { t0 ||= t; const u = calm ? 1 : Math.min(1, (t - t0) / 700); draw(u); if (u < 1) raf = requestAnimationFrame(tick); else shown.current = { f: face, dim, shot, W }; };
    raf = requestAnimationFrame(tick); return () => { cancelAnimationFrame(raf); shown.current = { f: now.slice(), dim, shot: cur, W }; };
  }, [W, H, tall, shot, face, dim, lines, zone]);
  return <canvas ref={ref} aria-hidden="true" />;
}
