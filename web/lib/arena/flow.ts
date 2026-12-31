import type { Chance } from "./engine";
import { toAttack, type Move, type XY } from "./play";
import { holder, index, logged, RATE, shown, span, type Beat, type Cut, type Index } from "./reel";
import { KIND } from "./sim";
import type { Tape } from "./v3";

// 대목 하나의 움직임 — 기록에는 사건이 일어난 순간의 자리만 있다. 그 사이를 22명이 어떻게 이어 달리나를 대목이 시작할 때 한 번에 만든다(초당 20장).
//   ① 받는 선수는 공이 닿을 때까지 움직이다가 받고, 다음 동작 쪽으로 공을 끌고 나가며 찬다. 기록된 자리는 그 한가운데 있다(앞뒤로 3m 안쪽). 슛 · 태클 · 파울 · 돌파 · 멈춘 공은 기록된 자리 그대로.
//   ② 공이 없는 선수는 사건마다 멈췄다 꺾지 않게 앞뒤 시간을 섞어 둥글리고, 저마다 조금씩 이르거나 늦는다. 공 가진 선수를 누르던 상대는 그 선수가 움직인 만큼 함께 움직인다.
//   ③ 아무도 초속 8.8m 를 넘지 않는다 — 늦으면 늦은 만큼 더 뛴다.
// 새로 정하는 결과는 없다. 화면도 재는 스크립트(arena-pace)도 이 표만 읽는다.
export const HZ = 20, TOP = 8.8;
/** lead = 멈춘 공 앞에서 자리를 잡는 화면 시간. sa·sb·P·Q 는 대목 안의 사건(j0 부터)마다 화면의 시작 · 끝, 공이 떠나는 자리 · 닿는 자리. pos = 장마다 22명의 [X, Y]. */
export type Flow = { a: number; b: number; dur: number; lead: number; j0: number; j1: number; sa: number[]; sb: number[]; P: XY[]; Q: XY[]; n: number; pos: Float32Array; /** 화면 시계의 시작 */ g0: number; /** 달려와 차는 멈춘 공인가 */ still: boolean; /** 그 일 뒤에 공이 밖으로 나갔나 */ outs: (XY | null)[]; /** 공을 잡고 있는 토막 [선수, 부터, 까지] */ own: [number, number, number][]; x: Index };
type Node_ = { t: number; x: number; y: number; vx: number; vy: number };
const N = 11, M = 16, R = 7, cl = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v), ez = (u: number) => { const x = cl(u, 0, 1); return x * x * (3 - 2 * x); }, DEAD = new Set<number>([KIND.corner, KIND.free, KIND.throw, KIND.goalkick, KIND.kick, KIND.pen]), WON = new Set<number>([KIND.loose, KIND.cut]), HARD = new Set<number>([KIND.take, KIND.foul, KIND.tackle, KIND.shot, KIND.pen, KIND.offside]);
const unit = (x: number, y: number): XY => { const d = Math.hypot(x, y); return d < 1e-6 ? [0, 0] : [x / d, y / d]; }, inside = (p: XY): XY => [cl(p[0], 0.6, 104.4), cl(p[1], 0.6, 67.4)];

/** 공이 밖으로 나가는 자리 — 다음이 던지기면 옆줄 밖까지, 코너킥이면 골라인 밖까지 굴러 나간다. 없으면 null. */
export function outTo(l: Beat[], j: number): XY | null {
  const e = l[j], n = l[j + 1]; if (!n || holder(e) >= 0 && e.k !== KIND.take && e.k !== KIND.tackle) return null;
  if (n.k === KIND.throw) { const y = n.p[1] > 34 ? 69.6 : -1.6, d = Math.hypot(n.p[0] - e.q[0], y - e.q[1]); return d < 17 ? [n.p[0], y] : null; }
  if (n.k === KIND.corner && !e.chance) { const x = n.p[0] > 52 ? 106.6 : -1.6; return Math.abs(x - e.q[0]) < 26 ? [x, cl(e.q[1] + (n.p[1] > 34 ? 9 : -9), 3, 65)] : null; } return null;
}

/** till = 이 초 뒤에 시작하는 일은 넣지 않는다 — 대목이 끝난 뒤의 여운에서 패스가 새로 나가다 얼어붙지 않게. */
export function flowOf(t: Tape, cs: Chance[], a: number, b: number, lead = 0, till = b): Flow {
  const x = index(t, cs), l = x.beats, G0 = shown(x, a), dur = lead + shown(x, b) - G0, n = Math.ceil(dur * HZ) + 1, W = n + M * 2, [lo] = span(t, a + 0.01);
  let j0 = 0; for (let i = 0, h = l.length - 1; i <= h; ) { const m = (i + h) >> 1; if (l[m].a < a - 1e-6) { j0 = m; i = m + 1; } else h = m - 1; } if (l[j0].a < a - 1e-6 && (l[j0].b <= a + 1e-6 || lead > 0)) j0 = Math.min(l.length - 1, j0 + 1); let j1 = j0; while (j1 + 1 < l.length && l[j1 + 1].a <= till + 1e-6) j1++;
  const K = j1 - j0 + 1, sa: number[] = [], sb: number[] = [], P: XY[] = [], Q: XY[] = []; for (let j = j0; j <= j1; j++) { sa.push(x.sa[j] - G0 + lead); sb.push(x.sb[j] - G0 + lead); P.push([...l[j].p] as XY); Q.push([...l[j].q] as XY); }
  const first = l[j0], still = lead > 0 && DEAD.has(first.k) && first.k !== KIND.throw;

  // 1) 기록된 자리 — 앞뒤로 M 장씩 넉넉히. 경기가 멈춘 사이는 다음 자리로 천천히 걸어간다
  const raw = new Float64Array(W * 44), { gt, ga, gb } = x, NG = gt.length; let g = 0; { const s0 = Math.max(0, logged(x, G0 - M / HZ)); let i = 0, h = NG - 1; while (i < h) { const m = (i + h + 1) >> 1; if (gt[m] <= s0) i = m; else h = m - 1; } g = i; }
  const g1 = (() => { let i = 0, h = NG - 1; while (i < h) { const m = (i + h + 1) >> 1; if (gt[m] <= a + 1e-6) i = m; else h = m - 1; } return i; })();
  for (let i = 0; i < W; i++) {
    const tv = (i - M) / HZ, sec = lead && tv <= lead ? a : Math.max(lead ? a : lo - 3, logged(x, G0 + tv - lead)); while (g + 1 < NG && gt[g + 1] <= sec + 1e-9) g++; while (g > 0 && gt[g] > sec + 1e-6) g--;
    const p = t.snap[gb[g]], q = t.snap[g + 1 < NG ? ga[g + 1] : gb[g]], d = g + 1 < NG ? gt[g + 1] - gt[g] : 0, fast = d > 0.01 && d < 6.7, u = fast ? cl((sec - gt[g]) / d, 0, 1) : 0, o = i * 44, back = lead && tv < lead && g1 > 0 && first.k !== KIND.kick ? t.snap[gb[g1 - 1]] : null, w = back ? cl((lead - tv) / lead, 0, 1.6) ** 1.5 : 0;
    for (let k = 0; k < 44; k += 2) {
      let px = p[k], py = p[k + 1]; const dx = q[k] - px, dy = q[k + 1] - py; if (fast) { px += dx * u; py += dy * u; } else if (d > 0) { const f = Math.hypot(dx, dy), m = Math.min(f, (sec - gt[g]) * Math.min(3, f / (d * 0.55))); if (f > 0.05) { px += (dx / f) * m; py += (dy / f) * m; } }
      if (back) { const ex = p[k] - back[k], ey = p[k + 1] - back[k + 1], f = Math.hypot(ex, ey), m = Math.min(f, 2.8) * w; if (f > 0.3) { px -= (ex / f) * m; py -= (ey / f) * m; } }                       // 멈춘 공 — 자리로 걸어 들어오는 마지막 몇 걸음
      raw[o + k] = px; raw[o + k + 1] = py + 34;
    }
  }
  const idx = (tv: number) => cl(Math.round(tv * HZ) + M, 0, W - 1), lag = (k: number) => (k % N === 0 ? 0 : ((k * 37) % 7) - 3);

  // 2) 공을 다루는 선수의 약속 — 언제 어디에 얼마나 빠르게
  const node: Node_[][] = Array.from({ length: 22 }, () => []), own: Flow["own"] = [], add = (k: number, tv: number, p: XY, v: XY) => { const L = node[k], z = L[L.length - 1]; if (z && tv - z.t < 0.03) { z.x = p[0]; z.y = p[1]; if (v[0] || v[1]) { z.vx = v[0]; z.vy = v[1]; } return; } L.push({ t: tv, x: p[0], y: p[1], vx: v[0], vy: v[1] }); };
  const snapAt = (e: Beat, k: number): XY => { const s = t.snap[e.i]; return [s[k * 2], s[k * 2 + 1] + 34]; };
  const foes = (e: Beat, k: number, p: XY) => { const o = k < N ? N : 0, s = t.snap[e.i], out: { k: number; d: number; x: number; y: number }[] = []; for (let j = o; j < o + N; j++) { const dx = s[j * 2] - p[0], dy = s[j * 2 + 1] + 34 - p[1], d = Math.hypot(dx, dy); if (d < 8) out.push({ k: j, d, x: dx / (d || 1), y: dy / (d || 1) }); } return out.sort((p_, q_) => p_.d - q_.d).slice(0, 3); };
  /** 잡고 있는 동안 어느 쪽으로 나가나 — 다음 동작 쪽, 앞쪽, 가까운 상대의 반대쪽. */
  const way = (e: Beat, h: number, nx: Beat, near: ReturnType<typeof foes>, on: XY): XY => {
    const f = h < N ? 1 : -1, n0 = nx.k === KIND.cross ? unit(f, nx.p[1] > 34 ? 0.2 : -0.2) : unit(nx.q[0] - nx.p[0], nx.q[1] - nx.p[1]), ahead = n0[0] * f; let best = -1e9, out: XY = [f, 0]; for (let i = 0; i < 16; i++) { const c = Math.cos((i * Math.PI) / 8), s = Math.sin((i * Math.PI) / 8); let v = (c * n0[0] + s * n0[1]) * (nx.k === KIND.carry ? 3 : ahead > -0.2 ? 1.1 : 0.5) + c * f * 0.55 + (c * on[0] + s * on[1]) * 0.22; for (const z of near) v -= Math.max(0, 1 - z.d / 6) * 1.5 * (c * z.x + s * z.y); const y = e.q[1] + s * 3, x_ = e.q[0] + c * 3; if (y < 2 || y > 66 || x_ < 2 || x_ > 103) v -= 2.5; v += (((e.i * 31 + i * 17) % 13) / 13) * 0.25; if (v > best) { best = v; out = [c, s]; } } return out;
  };
  for (let j = j0; j <= j1; j++) {
    const i = j - j0, e = l[j], nx = l[j + 1], h = holder(e), dead = DEAD.has(e.k) && !e.chance, was = node[e.who]; if (i && WON.has(e.k) && was.length) { const z = was[was.length - 1], dt = sa[i] - z.t, d = Math.hypot(P[i][0] - z.x, P[i][1] - z.y); if (dt > 0.05 && d > dt * 8) { const u = (dt * 8) / d; Q[i - 1] = P[i] = Q[i] = [z.x + (P[i][0] - z.x) * u, z.y + (P[i][1] - z.y) * u]; if (nx?.who === e.who && i + 1 < K && sa[i + 1] - sa[i] < 0.03 && !HARD.has(nx.k)) P[i + 1] = [...P[i]] as XY; } }                       // 자기가 걷어낸 공을 자기가 다시 — 뛰어서 닿을 수 있는 데서 줍는다
    if (e.fly || e.k === KIND.carry || e.k === KIND.take) { const z = was[was.length - 1]; if (!(z && Math.abs(z.t - sa[i]) < 0.03)) add(e.who, sa[i], P[i], [0, 0]); } else if (!dead || !still) add(e.who, sa[i], P[i], [0, 0]);
    if (e.k === KIND.offside) { was.pop(); const r = snapAt(e, e.who), v = unit(Q[i][0] - r[0], Q[i][1] - r[1]); add(e.who, sa[i], r, [v[0] * 5, v[1] * 5]); add(e.who, sb[i], Q[i], [v[0] * 4, v[1] * 4]); if (e.to >= 0) add(e.to, sa[i], P[i], [0, 0]); const o = e.side ? 0 : N; for (let k = o + 1; k < o + N; k++) { const s = snapAt(e, k), z = node[k][node[k].length - 1]; if (!z || Math.hypot(s[0] - z.x, s[1] - z.y) < (sa[i] - z.t) * TOP * 0.8) add(k, sa[i], s, [0, 0]); } }                       // 오프사이드 선은 그 순간의 수비 자리 그대로
    if ((e.k === KIND.tackle || e.k === KIND.foul || (e.k === KIND.take && e.ok)) && e.to >= 0) { const s = snapAt(e, e.to), z = node[e.to][node[e.to].length - 1]; if (!(z && Math.abs(z.t - sa[i]) < 0.03)) add(e.to, sa[i], e.k === KIND.take ? s : Math.hypot(s[0] - P[i][0], s[1] - P[i][1]) > 2 ? [P[i][0] + 0.7, P[i][1]] : s, [0, 0]); }
    if (still && j === j0) { const z = l[j + 1], u = z ? unit(z.q[0] - z.p[0], z.q[1] - z.p[1]) : [1, 0], back = 2.9, p0: XY = [P[0][0] - u[0] * back + u[1] * back * 0.35, P[0][1] - u[1] * back - u[0] * back * 0.35], run = first.k === KIND.goalkick ? 1.05 : first.k === KIND.kick ? 0.6 : 0.95; if (first.k !== KIND.kick) { add(e.who, -0.6, p0, [0, 0]); add(e.who, Math.max(0.02, lead - run), p0, [0, 0]); } else add(e.who, Math.max(0.02, lead - run), [P[0][0] - u[0] * 0.9, P[0][1] - u[1] * 0.9 + 0.3], [0, 0]); add(e.who, lead, [P[0][0] - u[0] * 0.35, P[0][1] - u[1] * 0.35], [u[0] * 3, u[1] * 3]); }
    if (h < 0 || dead) { const o = outTo(l, j); if (o && e.fly) { const d0 = Math.hypot(Q[i][0] - P[i][0], Q[i][1] - P[i][1]) || 1, d1 = Math.hypot(o[0] - P[i][0], o[1] - P[i][1]); if (!e.ok || e.k === KIND.clear) { Q[i] = o; sb[i] = Math.min(sa[i] + 2.6, sa[i] + (sb[i] - sa[i]) * cl(d1 / d0, 0.8, 2.2)); } } continue; }
    // 받는 순간 — 오던 쪽에서 들어오며. 거의 서 있던 선수는 공 쪽으로 마중 나온다
    let A: XY = [...Q[i]] as XY, va: XY = [0, 0]; const T = (nx && j < j1 ? sa[i + 1] : dur) - sb[i], go = nx && (nx.who === h || nx.to === h) && nx.a - e.b < 6.7 ? nx : null, hard = !go || HARD.has(go.k) || go.chance != null, near = go && T > 0.3 ? foes(go, h, Q[i]) : [];
    if (e.fly && T > 0.25) {
      let gp = 0; { let p_ = 0, q_ = NG - 1; while (p_ < q_) { const m = (p_ + q_ + 1) >> 1; if (gt[m] < e.a - 1e-6) p_ = m; else q_ = m - 1; } gp = p_; } const t0 = Math.max(sa[i] - 1.7, lead ? lead - 0.4 : -M / HZ, shown(x, gt[gp]) - G0 + lead), i0 = idx(t0), i1 = idx(sb[i]), o0 = i0 * 44 + h * 2, D: XY = [Q[i][0] - raw[o0], Q[i][1] - raw[o0 + 1]], far = Math.hypot(D[0], D[1]), v = far / Math.max(0.3, sb[i] - t0), toBall = unit(P[i][0] - Q[i][0], P[i][1] - Q[i][1]);
      const nd = go ? unit(go.q[0] - go.p[0], go.q[1] - go.p[1]) : ([h < N ? 1 : -1, 0] as XY), exact = e.k === KIND.through || e.k === KIND.cross || e.z1 > 1, run = unit(D[0], D[1]), in_: XY = far < 1.6 ? unit(-toBall[0] * 0.2 + nd[0] * 0.8, -toBall[1] * 0.2 + nd[1] * 0.8) : hard && go ? unit(run[0] * 0.4 + nd[0], run[1] * 0.4 + nd[1]) : run, r_ = exact ? 0 : hard && go ? Math.min(4.2, 2.6 * T) : cl(Math.max(v * 0.45, T * 1.15), 1, 2.4); A = inside([Q[i][0] - in_[0] * r_, Q[i][1] - in_[1] * r_]); { const w = cl(v * 0.85, hard && go ? 2.8 : 2.2, 4.8); va = [in_[0] * w, in_[1] * w]; }
      for (let f = i0 + 1; f <= i1; f++) { const u = (f - i0) / Math.max(1, i1 - i0), o = f * 44 + h * 2; raw[o] = raw[o0] + (A[0] - raw[o0]) * u; raw[o + 1] = raw[o0 + 1] + (A[1] - raw[o0 + 1]) * u; }                                                                                  // 기록은 차는 순간 이미 도착해 있다 — 도착을 공이 닿는 때로 늦춰 달려오며 받게
    } else if (e.k === KIND.carry || e.k === KIND.take) { const u = unit(Q[i][0] - P[i][0], Q[i][1] - P[i][1]), v = Math.min(7, Math.hypot(Q[i][0] - P[i][0], Q[i][1] - P[i][1]) / Math.max(0.2, sb[i] - sa[i])); va = [u[0] * v * 0.75, u[1] * v * 0.75]; }
    else if (hard && go && T > 0.45 && WON.has(e.k) && l[j - 1]?.fly) { const u = unit(go.q[0] - go.p[0], go.q[1] - go.p[1]), f = h < N ? 1 : -1, w = unit(u[0] + f * 0.3, u[1]), r_ = Math.min(2.6, 2 * T); A = inside([Q[i][0] - w[0] * r_, Q[i][1] - w[1] * r_]); va = [w[0] * 2.8, w[1] * 2.8]; P[i] = A; if (i) Q[i - 1] = A; const z = was[was.length - 1]; if (z && Math.abs(z.t - sa[i]) < 0.03) { z.x = A[0]; z.y = A[1]; } }                                    // 떨어진 공을 주워 바로 돌파 · 슛 — 달려들며 줍는다
    Q[i] = A; add(h, sb[i], A, va); own.push([h, sb[i], sb[i] + T]); if (T < 0.2) continue;
    // 다음 동작 — 끌고 나가며. 슛 · 태클 · 파울 · 돌파는 기록된 자리에서
    const E = go ? sa[i + 1] ?? dur : sb[i] + T; if (hard && go) { const u = unit(go.q[0] - go.p[0], go.q[1] - go.p[1]), v = go.k === KIND.take ? 3.2 : go.chance ? 2.6 : 1.6; if (go.who === h && i + 1 < K) add(h, E, P[i + 1], [u[0] * v, u[1] * v]); else add(h, E, [...e.q] as XY, [u[0] * v, u[1] * v]); }
    else { const z = go ?? { ...e, k: KIND.carry, p: e.q, q: [e.q[0] + (h < N ? 12 : -12), e.q[1]] as XY }, held = e.k === KIND.claim, u: XY = held ? unit(h < N ? 1 : -1, (34 - e.q[1]) * 0.04) : way(e, h, z, near, va), gk = h % N ? 1 : held ? 1 : 0.55, open = near[0]?.d ?? 8, v = held ? 2.3 : (2.5 + 0.4 * Math.min(5, open)) * gk, r_ = held ? Math.min(4.5, v * T * 0.9) : j === j1 ? cl(v * T * 0.85, 0.6, 9) : cl(v * T * 0.74, 0.6, 3.7) * (go ? 1 : 1.2), B = inside([e.q[0] + u[0] * r_, e.q[1] + u[1] * r_]), w = go?.k === KIND.carry ? 4.6 : Math.max(1.6, v * 0.95); if (go && go.who === h && i + 1 < K) P[i + 1] = B; add(h, E, B, [u[0] * w, u[1] * w]); }
  }

  // 3) 둥글리기 — 0.75초 폭으로 두 번. 저마다 조금씩 이르거나 늦게
  const tmp = new Float64Array(W), sum = new Float64Array(W + 1), sm = new Float64Array(W * 44); for (let c = 0; c < 44; c++) {
    const d = lag(c >> 1); for (let i = 0; i < W; i++) tmp[i] = raw[cl(i + d, 0, W - 1) * 44 + c]; for (let r_ = 0; r_ < 2; r_++) { sum[0] = 0; for (let i = 0; i < W; i++) sum[i + 1] = sum[i] + tmp[i]; for (let i = 0; i < W; i++) { const p = Math.max(0, i - R), q = Math.min(W - 1, i + R), k = Math.min(i - p, q - i); tmp[i] = (sum[i + k + 1] - sum[i - k]) / (2 * k + 1); } } for (let i = 0; i < W; i++) sm[i * 44 + c] = tmp[i];
  }
  // 같은 편끼리 겹쳐 서 있지 않게 — 0.2초마다 재서 부드럽게 벌린다(공을 다루는 동안은 아래의 약속이 이긴다)
  { const gap = new Float64Array(44); for (let i = 0; i < W; i += 4) { const o = i * 44; for (let k = 0; k < 22; k++) { if (k % N === 0) continue; let gx = 0, gy = 0; const e = k < N ? 0 : N; for (let j = e; j < e + N; j++) { if (j === k) continue; const dx = sm[o + k * 2] - sm[o + j * 2], dy = sm[o + k * 2 + 1] - sm[o + j * 2 + 1], d = Math.hypot(dx, dy); if (d < 3.6) { const u = ((3.6 - d) * 0.6) / (d || 1); gx += d > 0.05 ? dx * u : k > j ? 1.8 : -1.8; gy += dy * u; } } const m = Math.max(1, Math.hypot(gx, gy) / 2.4), nx_ = gap[k * 2] + (gx / m - gap[k * 2]) * 0.3, ny = gap[k * 2 + 1] + (gy / m - gap[k * 2 + 1]) * 0.3; for (let f = 0; f < 4 && i + f < W; f++) { const u = f / 4, q = (i + f) * 44 + k * 2; tmp[0] = gap[k * 2] + (nx_ - gap[k * 2]) * u; tmp[1] = gap[k * 2 + 1] + (ny - gap[k * 2 + 1]) * u; raw[q] = tmp[0]; raw[q + 1] = tmp[1]; } gap[k * 2] = nx_; gap[k * 2 + 1] = ny; } } for (let i = 0; i < W; i++) for (let k = 0; k < 22; k++) if (k % N) { const q = i * 44 + k * 2; sm[q] += raw[q]; sm[q + 1] += raw[q + 1]; } }

  // 4) 약속을 잇는다 — 약속 사이가 짧으면 곧장, 길면 앞뒤 1~2.6초에 걸쳐 둥글린 자리와 이어 붙인다
  const base = (k: number, tv: number): Node_ => { const i = idx(tv), p = Math.max(0, i - 1), q = Math.min(W - 1, i + 1), o = k * 2; return { t: tv, x: sm[i * 44 + o], y: sm[i * 44 + o + 1], vx: ((sm[q * 44 + o] - sm[p * 44 + o]) * HZ) / (q - p), vy: ((sm[q * 44 + o + 1] - sm[p * 44 + o + 1]) * HZ) / (q - p) }; }, trail: Float64Array[] = [];
  for (let k = 0; k < 22; k++) {
    const L = node[k], tr = new Float64Array(W * 2); trail.push(tr); for (let i = 0; i < W; i++) { tr[i * 2] = sm[i * 44 + k * 2]; tr[i * 2 + 1] = sm[i * 44 + k * 2 + 1]; } if (!L.length) continue;
    const join = (p: Node_, q: Node_) => { const D = q.t - p.t; if (D < 1e-3) return; const f = (v: number) => cl(v, -1, 1), len = Math.hypot(q.x - p.x, q.y - p.y) / D, cap = (z: Node_) => { const v = Math.hypot(z.vx, z.vy), m = Math.max(2.6, len * 2.4), s = v > m ? m / v : 1; return [z.vx * s * D, z.vy * s * D]; }, [ax, ay] = cap(p), [bx, by] = cap(q); void f; for (let i = Math.max(0, Math.ceil(p.t * HZ) + M); i < W && i <= q.t * HZ + M; i++) { const u = ((i - M) / HZ - p.t) / D, u2 = u * u, u3 = u2 * u, h0 = 2 * u3 - 3 * u2 + 1, h1 = u3 - 2 * u2 + u, h2 = -2 * u3 + 3 * u2, h3 = u3 - u2; tr[i * 2] = h0 * p.x + h1 * ax + h2 * q.x + h3 * bx; tr[i * 2 + 1] = h0 * p.y + h1 * ay + h2 * q.y + h3 * by; } };
    L.forEach((z, i) => { if (!z.vx && !z.vy) { const p = L[i - 1], q = L[i + 1], c = base(k, z.t); z.vx = p && q && q.t - p.t < 3 ? (q.x - p.x) / Math.max(0.3, q.t - p.t) : c.vx * 0.7; z.vy = p && q && q.t - p.t < 3 ? (q.y - p.y) / Math.max(0.3, q.t - p.t) : c.vy * 0.7; } });
    const off = (z: Node_, d: number) => { const c = base(k, z.t + d * 0.95); return cl(Math.hypot(c.x - z.x, c.y - z.y) / 5.2, 0.95, 2.6); }; L.forEach((z, i) => { const p = L[i - 1], w = off(z, -1); if (!p) join(base(k, z.t - w), z); else { const v = off(p, 1); if (z.t - p.t < v + w + 0.5) join(p, z); else { join(p, base(k, p.t + v)); join(base(k, z.t - w), z); } } if (i === L.length - 1) join(z, base(k, z.t + off(z, 1))); });                       // 멀리 벌어졌을수록 오래 걸려 합친다
  }
  // 누르던 상대는 공 가진 선수가 움직인 만큼 함께
  own.forEach(([h, p, q]) => { const e = l.find((z, i) => i >= j0 && i <= j1 && Math.abs(sb[i - j0] - p) < 1e-6 && holder(z) === h); if (!e || q - p < 0.3) return; const s = l[Math.min(l.length - 1, l.indexOf(e) + 1)]; for (const z of foes(s, h, e.q)) { if (z.d > 4.5 || node[z.k].some((v) => v.t > p - 0.5 && v.t < q + 0.45 && Math.abs(v.t - q) > 0.04)) continue; const w = 0.85 * Math.exp(-((z.d / 3.2) ** 2)), tr = trail[z.k], c = trail[h]; for (let i = idx(p - 0.4); i <= idx(q + 0.6); i++) { const tv = (i - M) / HZ, u = w * ez((tv - p + 0.4) / 0.5) * (1 - ez((tv - q) / 0.6)); tr[i * 2] += (c[i * 2] - e.q[0]) * u; tr[i * 2 + 1] += (c[i * 2 + 1] - e.q[1]) * u; } } });

  // 5) 빠르기 — 아무도 TOP 을 넘지 않는다. 약속한 자리에서 앞뒤로 따라가며 잰다
  const V = TOP / HZ, pos = new Float32Array(n * 44), F = new Float64Array(W * 2), B = new Float64Array(W * 2); for (let k = 0; k < 22; k++) {
    const tr = trail[k]; let over = false; for (let i = 1; i < W && !over; i++) over = Math.hypot(tr[i * 2] - tr[i * 2 - 2], tr[i * 2 + 1] - tr[i * 2 - 1]) > V; if (over) {
      const fix = [...new Set(node[k].map((z) => idx(z.t)))], step = (o: Float64Array, i: number, from: number) => { const dx = tr[i * 2] - o[from * 2], dy = tr[i * 2 + 1] - o[from * 2 + 1], d = Math.hypot(dx, dy), u = d > V ? V / d : 1; o[i * 2] = o[from * 2] + dx * u; o[i * 2 + 1] = o[from * 2 + 1] + dy * u; }, ends = [-1, ...fix, W];
      for (let c = 0; c + 1 < ends.length; c++) { const p = ends[c], q = ends[c + 1], p0 = Math.max(0, p), q0 = Math.min(W - 1, q); if (q0 < p0) continue; F[p0 * 2] = tr[p0 * 2]; F[p0 * 2 + 1] = tr[p0 * 2 + 1]; for (let i = p0 + 1; i <= q0; i++) step(F, i, i - 1); B[q0 * 2] = tr[q0 * 2]; B[q0 * 2 + 1] = tr[q0 * 2 + 1]; for (let i = q0 - 1; i >= p0; i--) step(B, i, i + 1); for (let i = p0; i <= q0; i++) { const u = p < 0 ? 1 : q >= W ? 0 : ez((i - p0) / Math.max(1, q0 - p0)); tr[i * 2] = F[i * 2] + (B[i * 2] - F[i * 2]) * u; tr[i * 2 + 1] = F[i * 2 + 1] + (B[i * 2 + 1] - F[i * 2 + 1]) * u; } }
    }
    for (let i = 0; i < n; i++) { pos[i * 44 + k * 2] = tr[(i + M) * 2]; pos[i * 44 + k * 2 + 1] = tr[(i + M) * 2 + 1]; }
  }
  return { a, b, dur, lead, j0, j1, sa, sb, P, Q, n, pos, g0: G0, still, outs: sa.map((_, i) => outTo(l, j0 + i)), own, x };
}
/** 화면이 여는 그대로의 대목 — 끝난 뒤의 여운까지(그동안 새로 나가는 패스는 없다). 재는 스크립트도 이것을 읽는다. */
export function viewOf(t: Tape, cs: Chance[], c: Cut): Flow { const x = index(t, cs); return flowOf(t, cs, c.a, c.ch ? c.b + 2 : logged(x, shown(x, c.b) + Math.max(1.4, c.rest) + 0.6), c.lead, c.ch ? c.b + 2 : c.b); }
/** 화면의 그 순간 한 선수의 자리. */
export function seatAt(f: Flow, tv: number, k: number, out: XY) { const u = cl(tv * HZ, 0, f.n - 1), i = Math.min(f.n - 2, Math.floor(u)), w = u - i, o = Math.max(0, i) * 44 + k * 2, q = f.pos; if (f.n < 2) { out[0] = q[k * 2]; out[1] = q[k * 2 + 1]; return; } out[0] = q[o] + (q[o + 44] - q[o]) * w; out[1] = q[o + 1] + (q[o + 45] - q[o + 1]) * w; }
/** 화면의 그 순간 진행 중인 사건(대목 안의 차례) · 기록의 몇 초. */
export function turnAt(f: Flow, tv: number): number { let i = f.sa.length - 1; while (i > 0 && f.sa[i] > tv) i--; return i; }
export const secAt = (f: Flow, tv: number): number => (tv <= f.lead ? f.a : logged(f.x, f.g0 + tv - f.lead));

/** 장면(moveFrom)의 토막들을 이 대목의 화면 시간과 자리로 — 글과 진행 막대가 화면과 함께 간다. at0 = 장면이 시작하는 화면 시각. */
export function retime(m: Move & { t0?: number; rate?: number }, f: Flow, at0: number): void {
  const l = f.x.beats, o = m.side * N, T0 = m.t0! , rate = m.rate ?? RATE; let from = f.j0; m.steps.forEach((s, i) => {
    if (!i) return; const sec = T0 + s.at * rate; let hit = -1; for (let j = from; j <= f.j1; j++) { const e = l[j]; if (e.a > sec + 2.2) break; if (e.who === o + s.who && e.a > sec - 0.06 && (s.kind === "shot" ? e.chance != null : s.kind === "pass" ? e.fly && !e.chance : s.kind === "run" ? e.k === KIND.carry || e.k === KIND.take : !e.fly)) { hit = j; break; } } if (hit < 0) return; from = hit; const j = hit - f.j0; s.at = f.sa[j] - at0; if (s.kind !== "shot" && s.kind !== "start") { s.dur = Math.max(0.2, f.sb[j] - f.sa[j]); s.b = toAttack(m.side, ...f.Q[j]); } if (s.kind !== "start") s.a = toAttack(m.side, ...f.P[j]);
  });
  for (let i = 1; i < m.steps.length; i++) m.steps[i].at = Math.max(m.steps[i].at, m.steps[i - 1].at + 0.02); const s0 = m.steps[0], s1 = m.steps[1]; if (s1) { s0.dur = Math.max(0.2, Math.min(s0.dur, s1.at)); s0.a = s0.b = s1.a; } const z = m.steps[m.steps.length - 1], tail = m.total - m.hit; m.contact = z.at; m.hit = z.at + z.dur; m.total = m.hit + tail;
}
