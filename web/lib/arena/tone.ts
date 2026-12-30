// 선수 모형의 살빛·머리빛 — 카드에 쓰는 그 사진의 가운데와 위쪽 색을 그대로 옮긴다. 사진을 읽을 수 없으면(다른 서버가 막은 그림·빈 실루엣) 모두 같은 기본 색.
import { light } from "./kit";
type V3 = [number, number, number];
export type Tone = { skin: V3; hair: V3 };
export const TONE: Tone = { skin: light("#b98a6a"), hair: light("#2b2019") };
const done = new Map<string, Promise<Tone>>();
export function toneOf(src: string): Promise<Tone> {
  if (!src || typeof Image === "undefined") return Promise.resolve(TONE);
  let p = done.get(src); if (!p) { p = new Promise<Tone>((ok) => {
    const im = new Image(); im.crossOrigin = "anonymous"; im.onerror = () => ok(TONE); im.onload = () => { try {
      const c = document.createElement("canvas"); c.width = 28; c.height = 36; const x = c.getContext("2d", { willReadFrequently: true })!; x.drawImage(im, 0, 0, 28, 36); const d = x.getImageData(0, 0, 28, 36).data;
      const mid = (x0: number, y0: number, x1: number, y1: number): V3 | null => { const px: number[][] = []; for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) { const o = (j * 28 + i) * 4; if (d[o + 3] > 200) px.push([d[o], d[o + 1], d[o + 2]]); } if (px.length < 8) return null; px.sort((a, b) => a[0] + a[1] + a[2] - b[0] - b[1] - b[2]); const m = px.slice(Math.floor(px.length * 0.3), Math.ceil(px.length * 0.75)); return [0, 1, 2].map((k) => m.reduce((s, v) => s + v[k], 0) / m.length) as V3; };
      const s = mid(10, 15, 18, 22), h = mid(10, 3, 18, 6), hx = (v: V3) => `#${v.map((q) => Math.round(q).toString(16).padStart(2, "0")).join("")}`;
      if (!s || Math.max(...s) - Math.min(...s) < 14) return ok(TONE); ok({ skin: light(hx(s)), hair: h && h[0] + h[1] + h[2] < (s[0] + s[1] + s[2]) * 0.98 ? light(hx(h)) : TONE.hair }); } catch { ok(TONE); } }; im.src = src; }); done.set(src, p); }
  return p;
}
