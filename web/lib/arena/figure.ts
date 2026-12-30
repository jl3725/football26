// 경기장 위의 선수 모형 — 파일을 받지 않고 단면을 이어 붙여 만든다(약 1,000점). 서 있는 자세 하나를 만들어 두고, 관절은 그릴 때 돌린다(pitch3d.ts 의 셰이더).
// 좌표: x = 선수의 오른쪽, y = 앞, z = 위(m). 점마다 [자리 3 · 법선 3 · 부위 · 색 번호 · 관절을 따라가는 정도].
export const PART = { body: 0, head: 1, thighL: 2, thighR: 3, shinL: 4, shinR: 5, armL: 6, armR: 7, foreL: 8, foreR: 9 } as const;
export const INK = { skin: 0, shirt: 1, shorts: 2, sock: 3, boot: 4, hair: 5, trim: 6 } as const;
export const JOINT = { hip: [0.1, 0.93], knee: 0.5, shoulder: [0.215, 1.44], elbow: 1.16, waist: 0.96 } as const;
export type Mesh = { v: Float32Array; i: Uint16Array };
type Ring = { c: [number, number, number]; r: [number, number]; ink: number; w: number; /** 네모에 가까운 정도(2 = 타원) */ e?: number };

/** 단면을 이어 관으로 — 이웃한 단면의 기울기로 법선을 매끈하게. 같은 자리에 색이 다른 단면 둘을 두면 색이 딱 갈린다. */
function loft(out: number[], ix: number[], part: number, rs: Ring[], n = 12, caps: [boolean, boolean] = [false, false]) {
  const base = out.length / 9, at = (g: Ring, t: number): [number, number, number] => { const c = Math.cos(t), s = Math.sin(t), k = 2 / (g.e ?? 2); return [g.c[0] + g.r[0] * Math.sign(c) * Math.abs(c) ** k, g.c[1] + g.r[1] * Math.sign(s) * Math.abs(s) ** k, g.c[2]]; };
  const near = (j: number, d: 1 | -1) => { let k = j; while (rs[k + d] && Math.abs(rs[k].c[2] - rs[j].c[2]) + Math.abs(rs[k].c[1] - rs[j].c[1]) + Math.abs(rs[k].r[0] - rs[j].r[0]) < 1e-4) k += d; return rs[k]; };
  rs.forEach((g, j) => { for (let k = 0; k <= n; k++) {
    const t = (k / n) * 2 * Math.PI, p = at(g, t), a = at(near(j, -1), t), b = at(near(j, 1), t), q = at(g, t + 0.05), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    let m = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]]; const l = Math.hypot(...m) || 1; m = m.map((x) => x / l); if (m[0] * (p[0] - g.c[0]) + m[1] * (p[1] - g.c[1]) < 0) m = m.map((x) => -x);
    out.push(...p, ...m, part, g.ink, g.w); } });
  for (let j = 0; j < rs.length - 1; j++) for (let k = 0; k < n; k++) { const p = base + j * (n + 1) + k, q = p + n + 1; ix.push(p, q, p + 1, p + 1, q, q + 1); }
  caps.forEach((on, z) => { if (!on) return; const j = z ? rs.length - 1 : 0, g = rs[j], c = out.length / 9; out.push(...g.c, 0, 0, z ? (g.c[2] >= rs[0].c[2] ? 1 : -1) : g.c[2] >= rs[rs.length - 1].c[2] ? 1 : -1, part, g.ink, g.w); for (let k = 0; k < n; k++) ix.push(c, base + j * (n + 1) + k, base + j * (n + 1) + k + 1); });
}
const ball = (c: [number, number, number], r: [number, number, number], ink: number, w: number, m = 7): Ring[] => Array.from({ length: m + 1 }, (_, i) => { const a = -Math.PI / 2 + (Math.PI * i) / m, k = Math.max(0.02, Math.cos(a)); return { c: [c[0], c[1], c[2] + r[2] * Math.sin(a)], r: [r[0] * k, r[1] * k], ink, w }; });

export function footballer(): Mesh {
  const v: number[] = [], i: number[] = [], K = INK, P = PART;
  // 몸통 — 아랫단은 살짝 나풀거리게 넓고, 어깨는 네모지게
  loft(v, i, P.body, [{ c: [0, 0, 0.8], r: [0.172, 0.13], ink: K.shorts, w: 0, e: 2.3 }, { c: [0, 0, 0.93], r: [0.176, 0.128], ink: K.shorts, w: 0, e: 2.3 }], 16, [true, false]);
  loft(v, i, P.body, [{ c: [0, -0.005, 0.9], r: [0.192, 0.142], ink: K.shirt, w: 0.1, e: 2.3 }, { c: [0, 0, 0.98], r: [0.18, 0.13], ink: K.shirt, w: 0.35, e: 2.3 }, { c: [0, 0, 1.1], r: [0.176, 0.122], ink: K.shirt, w: 0.75, e: 2.3 }, { c: [0, 0.004, 1.24], r: [0.2, 0.134], ink: K.shirt, w: 1, e: 2.4 },
    { c: [0, 0.002, 1.36], r: [0.222, 0.134], ink: K.shirt, w: 1, e: 2.5 }, { c: [0, -0.004, 1.44], r: [0.2, 0.112], ink: K.shirt, w: 1, e: 2.4 }, { c: [0, -0.006, 1.49], r: [0.128, 0.088], ink: K.shirt, w: 1 }, { c: [0, -0.004, 1.515], r: [0.078, 0.07], ink: K.shirt, w: 1 },
    { c: [0, -0.004, 1.515], r: [0.078, 0.07], ink: K.trim, w: 1 }, { c: [0, 0, 1.535], r: [0.066, 0.064], ink: K.trim, w: 1 }], 18);
  loft(v, i, P.head, [{ c: [0, -0.004, 1.5], r: [0.054, 0.056], ink: K.skin, w: 1 }, { c: [0, 0.004, 1.6], r: [0.052, 0.056], ink: K.skin, w: 1 }], 10);
  loft(v, i, P.head, ball([0, 0.012, 1.695], [0.098, 0.116, 0.136], K.skin, 1, 9), 14);
  for (const s of [-1, 1] as const) {
    const L = s < 0, hx = 0.098 * s;
    // 바지통 → 허벅지 → 정강이(양말) → 축구화
    loft(v, i, L ? P.thighL : P.thighR, [{ c: [hx * 0.9, 0, 0.95], r: [0.092, 0.118], ink: K.shorts, w: 0.35 }, { c: [hx, 0, 0.84], r: [0.1, 0.118], ink: K.shorts, w: 0.8 }, { c: [hx * 1.04, 0.002, 0.72], r: [0.108, 0.122], ink: K.shorts, w: 1 }, { c: [hx * 1.06, 0.004, 0.64], r: [0.114, 0.126], ink: K.shorts, w: 1 }], 12);
    loft(v, i, L ? P.thighL : P.thighR, [{ c: [hx, 0.004, 0.74], r: [0.082, 0.092], ink: K.skin, w: 1 }, { c: [hx, 0.006, 0.62], r: [0.073, 0.08], ink: K.skin, w: 1 }, { c: [hx, 0.008, 0.545], r: [0.06, 0.066], ink: K.skin, w: 1 }], 10);
    loft(v, i, L ? P.shinL : P.shinR, [{ c: [hx, 0.008, 0.55], r: [0.06, 0.066], ink: K.skin, w: 0.15 }, { c: [hx, 0.01, 0.5], r: [0.058, 0.063], ink: K.skin, w: 0.5 }, { c: [hx, 0.002, 0.445], r: [0.057, 0.061], ink: K.skin, w: 1 }, { c: [hx, 0.002, 0.445], r: [0.062, 0.067], ink: K.sock, w: 1 },
      { c: [hx, -0.012, 0.35], r: [0.061, 0.07], ink: K.sock, w: 1 }, { c: [hx, -0.008, 0.22], r: [0.048, 0.053], ink: K.sock, w: 1 }, { c: [hx, 0, 0.1], r: [0.04, 0.046], ink: K.sock, w: 1 }, { c: [hx, 0.004, 0.06], r: [0.044, 0.056], ink: K.sock, w: 1 }], 10);
    loft(v, i, L ? P.shinL : P.shinR, ball([hx, 0.062, 0.042], [0.05, 0.142, 0.05], K.boot, 1, 6), 10);
    // 소매 → 팔 → 손
    const ax = JOINT.shoulder[0] * s;
    loft(v, i, L ? P.armL : P.armR, [{ c: [ax * 0.86, -0.004, 1.475], r: [0.05, 0.06], ink: K.shirt, w: 0.25 }, { c: [ax * 1.02, -0.002, 1.44], r: [0.068, 0.076], ink: K.shirt, w: 0.7 }, { c: [ax * 1.08, 0, 1.35], r: [0.066, 0.072], ink: K.shirt, w: 1 }, { c: [ax * 1.1, 0, 1.235], r: [0.066, 0.07], ink: K.shirt, w: 1 },
      { c: [ax * 1.1, 0, 1.235], r: [0.068, 0.072], ink: K.trim, w: 1 }, { c: [ax * 1.1, 0, 1.205], r: [0.067, 0.071], ink: K.trim, w: 1 }], 10, [true, false]);
    loft(v, i, L ? P.armL : P.armR, [{ c: [ax * 1.1, 0, 1.26], r: [0.044, 0.047], ink: K.skin, w: 1 }, { c: [ax * 1.1, 0, 1.18], r: [0.041, 0.043], ink: K.skin, w: 1 }], 8);
    loft(v, i, L ? P.foreL : P.foreR, [{ c: [ax * 1.1, 0, 1.19], r: [0.041, 0.043], ink: K.skin, w: 0.3 }, { c: [ax * 1.1, 0, 1.13], r: [0.042, 0.044], ink: K.skin, w: 1 }, { c: [ax * 1.1, 0.002, 0.95], r: [0.03, 0.032], ink: K.skin, w: 1 }], 8);
    loft(v, i, L ? P.foreL : P.foreR, ball([ax * 1.1, 0.006, 0.9], [0.03, 0.046, 0.062], K.skin, 1, 5), 8);
  }
  return { v: new Float32Array(v), i: new Uint16Array(i) };
}
/** 공 · 원기둥(골대) — 같은 점 모양. 공은 반지름 1. */
export function sphere(n = 14, m = 10): Mesh { const v: number[] = [], i: number[] = []; loft(v, i, 0, ball([0, 0, 0], [1, 1, 1], 0, 1, m), n); return { v: new Float32Array(v), i: new Uint16Array(i) }; }

/** 자세 — 관절 각도(라디안). 셰이더가 그대로 받는다. */
export type Pose = { leg: [number, number, number, number]; arm: [number, number, number, number]; lean: number; roll: number; lift: number };      // leg = [왼 엉덩이, 오른 엉덩이, 왼 무릎, 오른 무릎] · arm = [왼 어깨, 오른 어깨, 팔꿈치, 벌림]
const mix = (a: number, b: number, u: number) => a + (b - a) * u, cl = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** 뛰는 자세 — v = 속력(m/s), ph = 걸음의 위상. 빠를수록 보폭·무릎·팔이 커지고 앞으로 기운다. */
export function running(v: number, ph: number): Pose {
  const s = cl(v / 6.6), go = cl(v / 1.1), A = go * mix(0.32, 0.95, s), K = go * mix(0.55, 1.75, s), sn = Math.sin(ph), knee = (p: number) => 0.09 + K * Math.max(0, Math.cos(p + 0.42)) ** 1.25;
  return { leg: [A * sn + s * 0.16, -A * sn + s * 0.16, knee(ph), knee(ph + Math.PI)], arm: [-A * 0.85 * sn, A * 0.85 * sn, mix(0.25, 1.45, go * mix(0.45, 1, s)), mix(0.16, 0.2, s)], lean: go * mix(0.05, 0.26, s), roll: 0, lift: go * mix(0.012, 0.055, s) * Math.abs(Math.cos(ph)) };
}
/** 차기(−1 뒤로 뺀 순간 → 0 맞는 순간 → 1 끝까지 뻗은 순간)를 뛰는 자세에 섞는다. */
export function kicking(p: Pose, k: number, u: number): Pose {
  const hip = k < 0 ? mix(0.1, -0.95, -k) : mix(0.1, 1.15, k), knee = k < 0 ? mix(0.25, 1.5, -k) : mix(0.25, 0.12, k), m = (a: number, b: number) => mix(a, b, u);
  return { ...p, leg: [m(p.leg[0], -0.12 - 0.12 * k), m(p.leg[1], hip), m(p.leg[2], 0.24), m(p.leg[3], knee)], arm: [m(p.arm[0], 0.5 + 0.35 * -k), m(p.arm[1], -0.45 * k), m(p.arm[2], 0.5), m(p.arm[3], 0.62)], lean: m(p.lean, k > 0 ? -0.08 : 0.14) };
}
/** 두 팔 들고 — 골을 넣은 뒤. */
export const cheer = (p: Pose, u: number, ph: number): Pose => ({ ...p, arm: [mix(p.arm[0], 2.5 + 0.18 * Math.sin(ph * 1.7), u), mix(p.arm[1], 2.6 - 0.18 * Math.sin(ph * 1.7), u), mix(p.arm[2], 0.3, u), mix(p.arm[3], -0.42, u)], lean: p.lean * (1 - u) });
/** 골키퍼가 몸을 날림 — d = 방향(±1), u = 0 → 1 뻗기. */
export const dive = (d: number, u: number): Pose => ({ leg: [mix(0.2, d > 0 ? -0.1 : 0.55, u), mix(0.2, d > 0 ? 0.55 : -0.1, u), mix(0.5, d > 0 ? 0.25 : 0.9, u), mix(0.5, d > 0 ? 0.9 : 0.25, u)], arm: [mix(0.6, 2.95, u), mix(0.6, 2.95, u), mix(0.7, 0.08, u), mix(0.5, -0.1, u)], lean: 0.12 * (1 - u), roll: d * 1.32 * u, lift: 0 });
/** 골키퍼 준비 자세 — 무릎을 굽히고 팔을 앞으로 벌림. */
export const ready = (p: Pose, u: number): Pose => ({ ...p, leg: [mix(p.leg[0], 0.42, u), mix(p.leg[1], 0.42, u), mix(p.leg[2], 0.78, u), mix(p.leg[3], 0.78, u)], arm: [mix(p.arm[0], 0.45, u), mix(p.arm[1], 0.45, u), mix(p.arm[2], 0.8, u), mix(p.arm[3], 0.5, u)], lean: mix(p.lean, 0.26, u), lift: mix(p.lift, -0.07, u) });
