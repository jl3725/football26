// 경기 선수의 몸 — 자리(어디로 가나)는 엔진과 Pitch 가 정하고, 여기는 그 자리까지 몸이 어떻게 움직이나만 정한다. 그림이 없는 순수 계산이라 arena-check 가 그대로 돌린다.
//   ① 몸은 관성이 있다: 자리로 곧장 끌려가지 않고 속도를 올리고 줄이며 따라간다(follow). 방향을 틀면 안쪽으로 기울고, 급히 서면 뒤로 젖힌다.
//   ② 몸이 보는 쪽과 가는 쪽은 다르다: 느릴 때는 공을 보며 옆걸음·뒷걸음, 빠르면 가는 쪽을 본다. 고개는 늘 공을 찾는다.
//   ③ 하는 일은 겹쳐 얹는다: 차기 · 받기 · 태클 · 넘어짐 · 헤더 …(acts). 언제 누가 했는지는 기록에서 온다.
// 각도는 라디안. 다리·팔은 [왼, 오른] · 엉덩이 + = 앞으로, 무릎·팔꿈치 + = 굽힘, open = 옆으로 벌림.
export type Pose = { leg: [number, number, number, number]; arm: [number, number, number, number]; open: [number, number, number, number]; /** 허리 위를 앞으로 */ lean: number; /** 옆으로 기울기(+ 오른쪽) */ roll: number; /** 온몸을 앞(+)·뒤(−)로 눕힘 */ tip: number; /** 어깨 돌리기 */ twist: number; /** 고개 돌리기 */ head: number; /** 몸 전체 높이(m) */ lift: number };      // leg·arm = [왼 관절, 오른 관절, 왼 굽힘, 오른 굽힘] · open = [왼 다리, 오른 다리, 왼팔, 오른팔]
export type Body = { x: number; y: number; vx: number; vy: number; tx: number; ty: number; /** 보는 방향 */ h: number; hv: number; ph: number; sp: number; ax: number; near: number; on: number; seed: number };
/** 지금 하는 일 — t = 그 일이 일어나는 순간에서 몇 초(앞은 −). p = 세기 0~1, at = 향하는 곳. */
export type Act = { i: number; k: "kick" | "take" | "tackle" | "slide" | "stumble" | "fall" | "head" | "jump" | "feint" | "lunge" | "catch" | "throw" | "shield"; t: number; p: number; x: number; y: number; left?: boolean };

const cl = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v), mix = (a: number, b: number, u: number) => a + (b - a) * u, ez = (u: number) => { const x = cl(u); return x * x * (3 - 2 * x); }, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** 꺾은선 — 속력마다 정해 둔 값을 잇는다. */
const at = (v: number, xs: readonly number[], ys: readonly number[]) => { if (v <= xs[0]) return ys[0]; for (let i = 1; i < xs.length; i++) if (v <= xs[i]) return mix(ys[i - 1], ys[i], (v - xs[i - 1]) / (xs[i] - xs[i - 1])); return ys[ys.length - 1]; };
/** 떠올랐다 가라앉는 정도 — a 에서 시작해 b~c 에서 1, d 에서 끝. */
const swell = (t: number, a: number, b: number, c: number, d: number) => (t <= a || t >= d ? 0 : t < b ? ez((t - a) / (b - a)) : t <= c ? 1 : 1 - ez((t - c) / (d - c)));

export const body = (x: number, y: number, h: number, seed: number): Body => ({ x, y, vx: 0, vy: 0, tx: x, ty: y, h, hv: 0, ph: (seed % 63) / 10, sp: 0, ax: 0, near: 0, on: 0, seed });
/** 자리를 따라간다 — 임계 감쇠라 넘치지 않고, 목표가 일정하게 달리면 뒤처지지 않는다. 아주 먼 자리(장면이 바뀜)는 바로 옮긴다. */
export function follow(b: Body, x: number, y: number, dt: number, k = 8) {
  if (dt <= 0) return; if (Math.hypot(x - b.x, y - b.y) > 5 || Math.hypot(x - b.tx, y - b.ty) > Math.max(2.4, 16 * dt)) { b.x = b.tx = x; b.y = b.ty = y; b.vx = b.vy = 0; b.sp = b.ax = 0; return; }
  let ux = (x - b.tx) / dt, uy = (y - b.ty) / dt; const u = Math.hypot(ux, uy), top = 10; if (u > top) { ux *= top / u; uy *= top / u; } b.tx = x; b.ty = y;
  const e = Math.exp(-k * dt), one = (p: number, v: number, q: number, w: number): [number, number] => { const y0 = p - (q - w * dt), a = v - w + k * y0, d = (y0 + a * dt) * e; return [q + d, w + (v - w - k * a * dt) * e]; };
  const [nx, vx] = one(b.x, b.vx, x, ux), [ny, vy] = one(b.y, b.vy, y, uy), was = b.sp; b.x = nx; b.y = ny; b.vx = vx; b.vy = vy; b.sp = Math.hypot(vx, vy); b.ax += ((b.sp - was) / dt - b.ax) * (1 - Math.exp(-dt * 7));
}
/** 어디를 보나 — 빠를수록 가는 쪽, 느릴수록 공. lock 이 있으면(차기·태클) 그쪽. */
export function look(b: Body, bx: number, by: number, dt: number, lock: number | null) {
  if (dt <= 0) return; const v = b.sp, w = ez((v - 2.3) / 2.2), to = Math.atan2(by - b.y, bx - b.x), go = v > 0.15 ? Math.atan2(b.vy, b.vx) : to, goal = lock ?? to + wrap(go - to) * w, k = lock == null ? 6.5 - 2 * cl(v / 7) : 13, lim = lock == null ? mix(7.5, 4.6, cl(v / 7)) : 15;
  const d = wrap(goal - b.h), want = cl(d * k, -lim, lim); b.hv += (want - b.hv) * (1 - Math.exp(-dt * 16)); const s = b.hv * dt; b.h += Math.abs(s) > Math.abs(d) && s * d > 0 ? d : s;
}

const V = [0, 0.9, 2, 3.5, 5.5, 8] as const, SWING = [0, 0.27, 0.42, 0.62, 0.86, 1.04], KNEE = [0, 0.6, 0.85, 1.3, 1.8, 2.1], CYCLE = [0.9, 1.15, 1.75, 2.5, 3.5, 4.4], ELBOW = [0.22, 0.28, 0.5, 1.35, 1.5, 1.6], LEAN = [0, 0.02, 0.05, 0.1, 0.17, 0.26];
/** 걷고 뛴다 — 몸이 보는 쪽 기준 앞뒤·옆 속력에서 걸음을 만든다. 디딘 발이 미끄러지지 않게 한 걸음의 길이와 속력을 맞춘다. */
export function gait(b: Body, dt: number, scale: number, bx: number, by: number, clock: number): Pose {
  const c = Math.cos(b.h), s = Math.sin(b.h), vf = b.vx * c + b.vy * s, vl = -b.vx * s + b.vy * c, v = b.sp, go = ez(v / 0.7), run = ez((v - 1.9) / 1.5), dir = v > 0.2 ? cl(vf / v, -1, 1) : 1, side = v > 0.2 ? cl(vl / v, -1, 1) : 0;
  b.ph += ((dt * v) / (at(v, V, CYCLE) * (dir < -0.3 || Math.abs(side) > 0.7 ? 0.72 : 1) * (0.45 + scale * 0.55))) * 6.2832; const p = b.ph, sn = Math.sin(p), cs = Math.cos(p), A = go * at(v, V, SWING) * (dir < 0 ? 0.72 : 1) * Math.abs(dir) * Math.sign(dir || 1), K = go * at(v, V, KNEE) * mix(0.55, 1, Math.abs(dir)), D = go * 0.4 * Math.abs(side) * cl(v / 2.4, 0.3, 1);
  const lead = 0.17 * run * Math.max(0, dir), base = 0.1 + 0.1 * run + 0.16 * Math.abs(side) * go, up = (q: number) => base + K * Math.max(0, Math.cos(q + 0.45 * (dir < 0 ? -1 : 1))) ** 1.2, still = 1 - go, sway = Math.sin(clock * 1.25 + b.seed), el = at(v, V, ELBOW), pump = A * mix(0.7, 0.92, run), stance = 0.93 * (1 - Math.cos(A * sn));
  const to = Math.atan2(by - b.y, bx - b.x), turn = cl((v * b.hv) / 9.8, -0.5, 0.5);
  return {
    leg: [A * sn + lead + still * 0.04, -A * sn + lead - still * 0.03, up(p), up(p + Math.PI)], arm: [-pump * sn + 0.05 * run, pump * sn + 0.05 * run, el - 0.38 * run * sn, el + 0.38 * run * sn],
    open: [D * Math.max(0, -sn * Math.sign(side || 1)) + 0.045, D * Math.max(0, sn * Math.sign(side || 1)) + 0.045, mix(0.13, 0.2, run) + 0.12 * Math.abs(side) * go, mix(0.13, 0.2, run) + 0.12 * Math.abs(side) * go],
    lean: at(v, V, LEAN) * Math.max(0.35, dir) + cl(b.ax * 0.028, -0.2, 0.17) + still * 0.02 * sway + 0.03, roll: cl(turn * 0.75, -0.34, 0.34) + still * 0.014 * Math.sin(clock * 0.8 + b.seed * 2) + side * go * 0.05, tip: 0, twist: go * mix(0.07, 0.2, run) * sn * Math.max(0, dir), head: cl(wrap(to - b.h), -1.15, 1.15) * mix(0.9, 0.55, run),
    lift: go * mix(-stance, 0.055 * sn * sn - 0.02, run) - 0.015 * Math.abs(side) * go };
}

/** 두 자세를 섞는다(u = 1 이면 q). */
export function blend(p: Pose, q: Partial<Pose>, u: number): Pose {
  if (u <= 0) return p; const o = { ...p } as Record<string, unknown>; for (const k in q) { const a = p[k as keyof Pose], b = q[k as keyof Pose]; o[k] = Array.isArray(a) ? a.map((x, i) => mix(x, (b as number[])[i], u)) : mix(a as number, b as number, u); } return o as Pose;
}
const flip = (q: Partial<Pose>): Partial<Pose> => { const o = { ...q }; for (const k of ["leg", "arm", "open"] as const) if (q[k]) { const [a, b, c, d] = q[k]!; o[k] = [b, a, d, c]; } if (q.twist != null) o.twist = -q.twist; if (q.roll != null) o.roll = -q.roll; return o; };

/** 수비 자세 — 무릎을 굽혀 낮추고 팔을 벌린다. */
export const low = (p: Pose, u: number): Pose => ({ ...p, leg: [p.leg[0] + 0.3 * u, p.leg[1] + 0.3 * u, p.leg[2] + 0.55 * u, p.leg[3] + 0.55 * u], open: [p.open[0] + 0.12 * u, p.open[1] + 0.12 * u, p.open[2] + 0.28 * u, p.open[3] + 0.28 * u], arm: [p.arm[0] + 0.15 * u, p.arm[1] + 0.15 * u, mix(p.arm[2], 0.75, u * 0.7), mix(p.arm[3], 0.75, u * 0.7)], lean: p.lean + 0.16 * u, lift: p.lift - 0.055 * u });
/** 골키퍼 준비 자세. */
export const ready = (p: Pose, u: number): Pose => blend(p, { leg: [p.leg[0] * 0.5 + 0.4, p.leg[1] * 0.5 + 0.4, p.leg[2] * 0.4 + 0.72, p.leg[3] * 0.4 + 0.72], arm: [0.5, 0.5, 0.75, 0.75], open: [p.open[0] + 0.12, p.open[1] + 0.12, 0.5, 0.5], lean: 0.27, lift: -0.075 }, u);
/** 골키퍼가 몸을 날림 — d = 방향(±1), u = 0 → 1 뻗기. */
export const dive = (d: number, u: number): Pose => { const p: Pose = { leg: [mix(0.4, -0.12, u), mix(0.4, 0.6, u), mix(0.75, 0.2, u), mix(0.75, 1.05, u)], arm: [mix(0.6, 2.7, u), mix(0.6, 2.95, u), mix(0.7, 0.3, u), mix(0.7, 0.06, u)], open: [mix(0.15, 0.1, u), mix(0.15, 0.3, u), mix(0.45, -0.05, u), mix(0.45, 0.12, u)], lean: 0.2 * (1 - u), roll: 1.34 * u, tip: 0, twist: 0.25 * u, head: 0.2 * u, lift: -0.06 * (1 - u) }; return d > 0 ? p : ({ ...p, ...flip(p) } as Pose); };
/** 골을 넣은 뒤 — 선수마다 다르게: 두 팔 들기 · 두 팔 벌려 달리기 · 주먹 쥐기. */
export function cheer(p: Pose, u: number, ph: number, kind: number): Pose {
  const w = Math.sin(ph * 1.6); return blend(p, kind === 0 ? { arm: [2.55 + 0.15 * w, 2.6 - 0.15 * w, 0.25, 0.3], open: [p.open[0], p.open[1], -0.42, -0.42], lean: -0.05, head: 0 } : kind === 1 ? { arm: [0.12, 0.12, 0.12, 0.12], open: [p.open[0], p.open[1], 1.42 + 0.1 * w, 1.42 - 0.1 * w], lean: 0.12, roll: p.roll + 0.1 * w } : { arm: [p.arm[0], 2.15 + 0.35 * Math.abs(w), p.arm[2], 1.15], open: [p.open[0], p.open[1], 0.2, -0.2], lean: 0.04 }, u);
}

/** 하는 일을 자세에 얹는다 — 돌려주는 값은 [자세, 땅에서 뜬 높이]. */
export function perform(p: Pose, a: Act): [Pose, number] {
  const t = a.t; let q: Partial<Pose> = {}, u = 0, z = 0;
  if (a.k === "kick") {                                                                                  // 디딤발을 심고, 차는 다리를 뒤로 뺐다가 맞히고, 끝까지 뻗는다. 짧은 패스는 발 안쪽으로 작게
    const w = mix(0.5, 1, a.p), k = t < 0 ? -swell(t, -0.3 - 0.08 * a.p, -0.11, -0.1, 0) : ez(t / 0.16); u = swell(t, -0.32 - 0.08 * a.p, -0.13, 0.16, 0.36 + 0.14 * a.p);
    q = { leg: [-0.16 * w - 0.14 * Math.max(0, k), k < 0 ? 0.12 + 1.12 * w * k : 0.12 + (0.5 + 0.75 * a.p) * k, 0.26 + 0.1 * w, k < 0 ? 0.25 - 1.55 * w * k : mix(0.25, 0.1, k)], open: [0.1, mix(0.24, 0.02, a.p) * (k < 0 ? 0.4 : 1), mix(0.5, 0.95, a.p), 0.45], arm: [0.45 * w * (k < 0 ? 1 : 1 - 1.4 * k), -0.35 * w * (k < 0 ? -k : -k), 0.35, 0.5], twist: k * -0.34 * w, lean: k > 0 ? mix(0.12, -0.1, k * a.p) : 0.16, roll: -0.1 * w, lift: -0.02 };
    if (a.left) q = flip(q);
  } else if (a.k === "take") {                                                                           // 공이 오는 쪽으로 발을 내밀고, 닿는 순간 살짝 물러나며 죽인다
    const soft = t < 0 ? 1 : 1 - ez(t / 0.22); u = swell(t, -0.34, -0.1, 0.06, 0.42) * 0.92 * a.p; q = { leg: [-0.08, 0.2 + 0.5 * soft, 0.34, 0.2 + 0.3 * (1 - soft)], open: [0.08, 0.16, 0.55, 0.5], arm: [0.25, -0.15, 0.55, 0.6], lean: -0.03, twist: 0.1, lift: -0.035 }; if (a.left) q = flip(q);
  } else if (a.k === "tackle") {                                                                         // 서서 뺏기 — 한 발을 깊이 넣는다
    u = swell(t, -0.34, -0.06, 0.12, 0.5); q = { leg: [-0.5, 0.95, 0.85, 0.32], open: [0.1, 0.16, 0.75, 0.7], arm: [0.5, -0.35, 0.5, 0.55], lean: 0.26, twist: -0.2, roll: 0.06, lift: -0.17 }; if (a.left) q = flip(q);
  } else if (a.k === "slide") {                                                                          // 미끄러지며 뺏기 — 뒤로 눕고 한 다리를 뻗는다
    u = swell(t, -0.42, -0.1, 0.55, 1.15); q = { tip: -1.12, leg: [0.75, 0.28, 1.75, 0.08], open: [0.25, 0.1, 0.65, 0.35], arm: [-0.75, 0.55, 0.25, 0.6], lean: 0.42, twist: -0.25, roll: 0, head: 0, lift: -0.2 }; if (a.left) q = flip(q);
  } else if (a.k === "stumble") { u = swell(t, -0.02, 0.14, 0.22, 0.62) * a.p; q = { lean: 0.5, arm: [0.75, 0.35, 0.5, 0.45], open: [0.12, 0.12, 0.8, 0.75], roll: a.left ? -0.2 : 0.2, lift: -0.05 }; }
  else if (a.k === "fall") {                                                                             // 걸려 넘어졌다가 일어난다
    u = swell(t, 0, 0.42, 1.15, 1.9); q = { tip: 1.36, leg: [0.12, -0.12, 0.35, 0.7], arm: [1.7, 1.55, 0.9, 1], open: [0.12, 0.16, 0.35, 0.4], lean: -0.12, twist: 0.12, roll: 0, head: 0, lift: -0.15 };
  } else if (a.k === "head" || a.k === "jump") {                                                         // 무릎을 굽혀 모았다가 뜬다. 머리로 맞히는 순간이 가장 높다
    const h = a.k === "head" ? 0.36 : 0.32, w = cl(1 - (t / h) ** 2); z = (a.k === "head" ? 0.6 : 0.44) * a.p * w; p = blend(p, { leg: [0.55, 0.45, 1.05, 0.95], arm: [-0.6, -0.6, 0.5, 0.5], lean: 0.3, lift: -0.13 }, swell(t, -h - 0.26, -h - 0.06, -h - 0.02, -h + 0.14)); u = swell(t, -h - 0.02, -h * 0.4, h * 0.6, h + 0.22); const nod = ez((t + 0.12) / 0.2); q = { leg: [-0.25 + 0.3 * nod, -0.1 + 0.25 * nod, 0.85, 1], arm: [0.75, 0.6, 1, 1.05], open: [0.08, 0.1, 0.8, 0.75], lean: a.k === "head" ? mix(-0.24, 0.34, nod) : 0.04, head: 0, twist: 0 };
  } else if (a.k === "feint") { u = swell(t, -0.42, -0.2, 0.12, 0.5); const w = Math.sin(cl((t + 0.42) / 0.92) * 6.2832) * (a.left ? -1 : 1); q = { roll: 0.36 * w, twist: -0.3 * w, lean: 0.2, open: [0.2, 0.2, 0.62, 0.62], lift: -0.06 }; u *= 0.9; }
  else if (a.k === "lunge") { u = swell(t, -0.3, 0.02, 0.2, 0.7); q = { leg: [-0.42, 0.8, 0.7, 0.5], arm: [0.5, -0.3, 0.5, 0.5], open: [0.16, 0.3, 0.8, 0.7], lean: 0.34, roll: a.left ? -0.24 : 0.24, lift: -0.13 }; if (a.left) q = flip(q); }
  else if (a.k === "catch") { const high = a.p > 0.5; if (high) z = 0.42 * cl(1 - (t / 0.34) ** 2); u = swell(t, -0.34, -0.06, 0.5, 1.1); const w = ez((t - 0.05) / 0.32), up = high ? 2.75 : 1.05, el = high ? 0.2 : 0.7; q = { arm: [mix(up, 0.95, w), mix(up, 0.95, w), mix(el, 1.55, w), mix(el, 1.55, w)], open: [0.1, 0.1, mix(0.02, -0.1, w), mix(0.02, -0.1, w)], lean: mix(high ? -0.06 : 0.3, 0.14, w) }; }
  else if (a.k === "throw") { const k = ez((t + 0.16) / 0.2); u = swell(t, -0.7, -0.45, 0.12, 0.5); q = { arm: [mix(3.05, 1.7, k), mix(3.05, 1.7, k), mix(1.75, 0.12, k), mix(1.75, 0.12, k)], open: [0.08, 0.08, 0.06, 0.06], lean: mix(-0.3, 0.3, k), leg: [0.32, -0.3, 0.25, 0.3], twist: 0 }; }
  else if (a.k === "shield") { u = a.p; const r = a.left ? -1 : 1; q = { roll: 0.17 * r, open: [p.open[0] + 0.06, p.open[1] + 0.06, a.left ? 1 : 0.4, a.left ? 0.4 : 1], lean: p.lean + 0.1, lift: p.lift - 0.03 }; }
  return [blend(p, q, u), z];
}
/** 그 일을 하는 동안 몸이 향해야 할 쪽(없으면 null). */
export const faces = (a: Act): boolean => (a.k === "kick" && a.t > -0.34 && a.t < 0.2) || (a.k === "take" && a.t > -0.4 && a.t < 0.04) || ((a.k === "tackle" || a.k === "slide" || a.k === "lunge") && a.t > -0.4 && a.t < 0.35) || ((a.k === "head" || a.k === "throw" || a.k === "catch") && a.t > -0.6 && a.t < 0.2);

/** 드리블 — 걸음에 맞춰 공을 툭 친다. 치는 순간 앞으로 튀어 나갔다가 따라잡힌다. 돌려주는 값 = 몸에서 공까지 [앞, 오른쪽](m). */
export function dribble(b: Body, scale: number): [number, number] {
  const v = b.sp, n = v > 5.2 ? 2 : 1, c = (((b.ph - 4.712) / 6.2832) % n + n) % n / n, reach = 0.36 + 0.05 * scale + 0.06 * cl(v / 4), far = v < 0.7 ? 0 : cl(0.1 + 0.115 * v * n * 0.75, 0, 1.25); return [reach * (0.55 + scale * 0.45) + far * 4 * c * (1 - c), 0.1 * scale];
}
/** 몸집 — 보기 위한 값(실제 키 자료가 아니다). 자리마다 흔한 체격에서 조금씩 다르게. [키, 굵기] */
export function build(role: string, seed: number): [number, number] {
  const r = ((seed * 2654435761) >>> 0) / 4294967296, q = ((seed * 1597334677) >>> 0) / 4294967296, tall = role === "GK" ? 1.045 : role === "CB" ? 1.035 : role === "ST" ? 1.02 : role === "DM" ? 1.005 : role === "CM" ? 0.99 : 0.97; return [tall + (r - 0.5) * 0.055, (role === "CB" || role === "GK" || role === "ST" ? 1.04 : 0.98) + (q - 0.5) * 0.1];
}
