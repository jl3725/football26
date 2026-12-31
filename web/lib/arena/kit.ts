// 경기 유니폼 — 내 구단은 문장의 두 색과 무늬, 상대는 구단 색. 두 팀이 비슷하면 상대가 원정 유니폼(흰색·남색·노란색 중 가장 다른 것)을 입는다.
import { COLORS, type Badge } from "./club";
type V3 = [number, number, number];
type Wear = { shirt: V3; second: V3; shorts: V3; sock: V3; trim: V3; boot: V3; /** 발밑 고리 */ glow: V3; pat: number };
export type Kit = Wear & { gk: Wear };
const rgb = (h: string): V3 => [1, 3, 5].map((i) => (parseInt(h.slice(i, i + 2), 16) || 0) / 255) as V3, hex = (v: V3) => `#${v.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255).toString(16).padStart(2, "0")).join("")}`;
/** 화면 색 → 빛의 세기(그리기는 빛으로 계산한다). */
export const light = (h: string): V3 => rgb(h).map((x) => x ** 2.2) as V3;
const lum = (h: string) => { const [r, g, b] = rgb(h); return 0.3 * r + 0.59 * g + 0.11 * b; }, blend = (a: string, b: string, u: number) => { const p = rgb(a), q = rgb(b); return hex(p.map((v, i) => v + (q[i] - v) * u) as V3); };
/** 두 색이 멀리서 갈리는 정도 — 밝기와 색을 함께. */
export function apart(a: string, b: string): number { const p = rgb(a), q = rgb(b), m = (p[0] + q[0]) / 2, d = p.map((v, i) => v - q[i]); return Math.sqrt((2 + m) * d[0] ** 2 + 4 * d[1] ** 2 + (3 - m) * d[2] ** 2) / 3; }
const AWAY = ["#eef1f5", "#16233f", "#f1c62e", "#1c1f26"], KEEP = ["#f0b429", "#7b45c9", "#14b3c4", "#ef6a2c", "#e84f93"], TURF = "#2f7a3c";
/** 어두운 바탕의 막대·글자에 쓰는 색 — 남색·검정 구단은 보일 만큼만 밝힌다. */
export const onDark = (h: string) => { let c = h; for (let i = 0; i < 8 && lum(c) < 0.24; i++) c = blend(c, "#ffffff", 0.14); return c; };
/** [내 유니폼, 상대 유니폼] 의 바탕색. */
export function shirts(b: Badge, foe: string): [string, string] {
  const a = COLORS[b.a]?.[1] ?? "#c8102e", s = b.p ? COLORS[b.b]?.[1] ?? a : a, far = (c: string) => Math.min(apart(c, a), 0.12 + apart(c, s)); return [a, far(foe) >= 0.3 ? foe : [...AWAY].sort((p, q) => far(q) - far(p))[0]];
}
export function kits(b: Badge, foe: string): { kit: [Kit, Kit]; color: [string, string] } {
  const [a, o] = shirts(b, foe), s = COLORS[b.b]?.[1] ?? "#ffffff", used = [a, o], wear = (m: string, n: string, pat: number): Wear => { const pale = lum(m) > 0.62, sh = pat || apart(m, n) > 0.3 ? n : pale ? "#1b2230" : blend(m, "#000000", 0.45), tr = lum(m) > 0.5 ? (lum(n) < 0.4 ? n : "#1b2230") : lum(n) > 0.5 ? n : "#f2f4f7"; return { shirt: light(m), second: light(n), shorts: light(sh), sock: light(m), trim: light(tr), boot: light(pale ? "#1a1d24" : "#eceff3"), glow: rgb(onDark(m)), pat }; };
  const gk = () => { const c = [...KEEP].sort((p, q) => Math.min(...used.map((u) => apart(q, u)), apart(q, TURF)) - Math.min(...used.map((u) => apart(p, u)), apart(p, TURF)))[0]; used.push(c); return { ...wear(c, "#1b2230", 0), sock: light(c) }; };
  return { kit: [{ ...wear(a, s, b.p), gk: gk() }, { ...wear(o, o === foe ? (lum(o) > 0.62 ? "#1b2230" : "#f2f4f7") : onDark(foe), 0), gk: gk() }], color: [onDark(a), onDark(o)] };
}
/** 심판 옷 — 두 팀과 골키퍼 네 벌에서 가장 먼 색. */
export function whistle(ks: [Kit, Kit]): Wear {
  const used = ks.flatMap((k) => [k.shirt, k.gk.shirt]).map((v) => hex(v.map((x) => x ** (1 / 2.2)) as V3)), far = (c: string) => Math.min(...used.slice(0, 1).concat(used.slice(2, 3)).map((u) => apart(c, u)), ...used.map((u) => apart(c, u) + 0.12)), c = ["#14171d", "#e9e13c", "#3cc3d9", "#e2574a"].sort((p, q) => far(q) - far(p))[0], dark = lum(c) < 0.3;
  return { shirt: light(c), second: light(c), shorts: light("#14171d"), sock: light(dark ? "#14171d" : "#1b2028"), trim: light(dark ? "#d8dde5" : "#14171d"), boot: light("#0d0f13"), glow: rgb("#ffffff"), pat: 0 };
}
