import { blend, ease, fit, type Shot, type V3 } from "./cam";
import { legAt, type Scene } from "./goalScene";

/** 카메라 세 자리 — 공이 출발하는 곳(넓게) → 슛 순간 → 골문. still = 멈춘 그림(길 전체가 한 화면). */
export function shots(s: Scene, W: number, H: number) {
  const o = s.legs[0].a, [sx, sy] = s.scorer.at, tall = W < H * 0.95, all: V3[] = [...s.legs.flatMap((l): V3[] => [l.a, legAt(l, 0.5), l.b]), [-3.7, 0, 2.6], [3.7, 0, 0], [sx, sy, 2.4]], back = Math.max(o[1], sy), m = tall ? { l: 0.14, r: 0.14, t: 0.16, b: 0.3 } : { l: 0.07, r: 0.07, t: 0.17, b: 0.2 };
  // 찬 선수 뒤에서 골문을 본다(멀리서 찬 슛일수록 그 각도가 보인다). 폰은 세로가 길어 더 높은 데서 내려다본다.
  const d = Math.hypot(sx - s.net[0], sy) || 1, vx = ((sx - s.net[0]) / d) * 0.8, vy = Math.max(sy, 4) / d + 0.35, n = Math.hypot(vx, vy), far = Math.min(1, d / 24), bk = 12.5 - far * 2.5;
  const still = fit({ eye: [(o[0] + sx) * 0.22, back + (tall ? 15 : 25), tall ? 27 : 13.5], look: [(o[0] + sx) * 0.24, back * (tall ? 0.5 : 0.32), 0.8], zoom: tall ? 1.5 : 1.05 }, all, W, H, m);
  const wide = fit({ eye: [o[0] * 0.3, back + (tall ? 14 : 22), tall ? 25 : 12], look: [o[0] * 0.36, back * (tall ? 0.55 : 0.4), 0.8], zoom: tall ? 1.6 : 1.1 }, [o, [o[0], o[1], 2.4], [0, 0, 1], [sx, sy, 2.4]], W, H, m);
  const near = fit({ eye: [sx + (vx / n) * bk, sy + (vy / n) * bk, tall ? 8.5 : 4.9 - far], look: [sx * 0.35 + s.net[0] * 0.3, sy * 0.3, tall ? 0.2 : 1.1], zoom: tall ? 1.7 : 1.15 }, [[sx, sy, 2.5], [sx, sy, 0], [-3.7, 0, 2.6], [3.7, 0, 0]], W, H, m);
  const net = fit({ eye: [s.net[0] * 0.5 + sx * 0.25, Math.min(sy + 9, 19), tall ? 5.4 : 3.2], look: [s.net[0] * 0.5, 0, tall ? 0.7 : 1.25], zoom: tall ? 1.7 : 1.35 }, [[-3.9, 0, 2.7], [3.9, 0, 0]], W, H, m);
  return { still, wide, near, net };
}
/** 토막마다 시작하는 때(초). */
export const startsOf = (s: Scene) => s.legs.map((_, i) => s.contact - s.legs.slice(i, -1).reduce((n, l) => n + l.dur, 0));
/** 그 순간의 카메라 — 출발점 → 슛 → 골문 → 길 전체. */
export function shotAt(s: Scene, v: ReturnType<typeof shots>, t: number): Shot {
  const over = t - s.total, go = Math.min(1.1, s.legs.length > 1 ? s.legs[s.legs.length - 2].dur * 0.5 : s.contact), cut = ease((t - (s.contact - go)) / go), w = blend(blend(v.wide, v.near, cut), v.net, ease((over + 0.12) / 0.8) * 0.75);
  return over > 1.1 ? blend(w, v.still, ease((over - 1.1) / 0.8)) : w;
}
