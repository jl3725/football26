import type { Role } from "../xi";
import type { Man, Side } from "./engine";
import { rng } from "./rng";
import type { Dna, Style } from "./types";

// ARENA 전술 — 다이얼 네 개(압박 · 수비 라인 · 템포 · 공격 방향)와 선수 능력 여섯 가지로 '어느 길로 공격하고 어디서 막히는가'를 잰다.
// 데이터에서 온 값: 선수 능력(같은 포지션 안 백분위, src/arena_pool.abilities) · 구단 성향(리그 안 순위, src/arena_pool.dna).
// 게임 규칙: 아래 K 의 크기 전부(상성이 얼마나 센가). 실제 경기로 잰 효과가 아니다 — 화면 ⓘ 에 그렇게 적는다.

/** 능력 여섯 가지 — 카드의 ab 배열 순서(서버 ABIL 과 같다). 값 = OVR 에서 벗어난 정도. */
export const AB = [{ k: "PAS", ko: "배급" }, { k: "CRE", ko: "창조" }, { k: "DRI", ko: "운반" }, { k: "DEF", ko: "수비" }, { k: "PHY", ko: "경합" }, { k: "FIN", ko: "결정력" }] as const;
const PAS = 0, CRE = 1, DRI = 2, DEF = 3, PHY = 4, FIN = 5;
/** 다이얼 — [압박, 수비 라인, 템포, 공격 방향] 각 0 · 1 · 2. */
export type Tac = [number, number, number, number];
export const DIALS = [
  { key: "press", en: "PRESSING", ko: "압박", steps: ["낮게", "보통", "강하게"] }, { key: "line", en: "DEFENSIVE LINE", ko: "수비 라인", steps: ["내려서기", "보통", "올리기"] },
  { key: "tempo", en: "TEMPO", ko: "템포", steps: ["짧게 풀기", "보통", "빠르게 직접"] }, { key: "width", en: "ATTACK FOCUS", ko: "공격 방향", steps: ["중앙", "고르게", "측면"] }] as const;
/** 네 가지 기본 전술 = 다이얼 묶음. 옛 저장본의 style 은 이 표로 읽는다. */
export const PRESET: Record<Style, Tac> = { press: [2, 2, 2, 1], possession: [1, 2, 0, 1], counter: [0, 0, 2, 1], balanced: [1, 1, 1, 1] };
export const okTac = (t: unknown): t is Tac => Array.isArray(t) && t.length === 4 && t.every((v) => v === 0 || v === 1 || v === 2);
export const tacOf = (s: { style: Style; tac?: Tac }): Tac => (okTac(s.tac) ? s.tac : PRESET[s.style] ?? PRESET.balanced);
const far = (a: Tac, b: Tac) => a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0);
/** 다이얼의 이름표 — 그 전술을 그 전술답게 하는 다이얼로 가른다(거리만 재면 '내려서서 짧게 푸는 팀'이 역습이 된다):
 *  압박 강하게 + 라인·템포가 낮지 않으면 전방 압박 · 템포 짧게 풀기면 점유 · 빠르게 직접(또는 낮은 압박에 내려서기)이면 역습 · 나머지 균형. 기본 전술과 똑같지 않으면 exact = false. */
export function styleOf(t: Tac): { style: Style; exact: boolean } {
  const [p, l, m] = t, style: Style = p === 2 && l >= 1 && m >= 1 ? "press" : m === 0 ? "possession" : (m === 2 && l <= 1 && p <= 1) || (l === 0 && p === 0) ? "counter" : "balanced";
  return { style, exact: far(PRESET[style], t) === 0 };
}

export type Route = "central" | "wide" | "break" | "set";
export const ROUTES: { k: Route; en: string; ko: string }[] = [{ k: "central", en: "CENTRAL", ko: "중앙 전개" }, { k: "wide", en: "WIDE", ko: "측면 공격" }, { k: "break", en: "TRANSITION", ko: "전환·뒷공간" }, { k: "set", en: "SET PIECE", ko: "세트피스" }];
/** 게임 규칙의 크기 — 전부 여기. 능력 차이는 OVR 점수, 몫은 그 길로 가는 공격의 비중. */
export const K = {
  base: { central: 0.37, wide: 0.25, break: 0.14, set: 0.24 } as Record<Route, number>,
  focusC: [1.4, 1, 0.66], focusW: [0.5, 1, 1.55], focusS: [0.9, 1, 1.12],      // 공격 방향 → 중앙·측면·세트피스 몫
  tempoC: [1.12, 1, 0.88], tempoB: [0.6, 1, 1.5],                               // 템포 → 중앙·전환 몫
  lineB: [0.5, 1, 1.55], lowW: [1.2, 1, 1], lowS: [1.3, 1, 0.95],               // 상대 수비 라인 → 전환·측면·세트피스 몫
  pz: [3.8, 0, -4.6], press: [0, 0.5, 1], gap: 4, p1: 7, out: 5.5, lineP: [-1, 0, 1],   // 압박 ↔ 빌드업: 상대 압박 세기별 바탕(pz) + 빌드업이 gap 만큼 앞서면 +p1(뒤지면 −p1), 벗겨 내면 뒷공간 +out
  tp: 6.5,                                                                      // 템포 ↔ 압박: 짧게 풀기는 강한 압박에 걸리고 낮은 압박엔 통한다(직접은 반대)
  lb: 13, lc: 4.5, ld: 3.4, own: [-3.8, 0, 2],                                     // 수비 라인: 뒷공간 ±lb, 높은 라인의 촘촘함 −lc, 내려선 박스 앞 −ld, 내 라인 높이와 공격 거리
  ww: 5,                                                                      // 폭 ↔ 폭: 상대가 측면으로 벌리면 중앙이 비고, 중앙으로 모이면 측면이 빈다
  regain: 0.7,                                                                  // 강한 압박이 빌드업을 이길 때 늘어나는 전환 몫
  tire: [2.2, 3, 4.2],                                                          // 후반 체력 저하 — 압박 낮게 · 보통 · 강하게
  holdT: [5, 0, -5], holdP: [-2, 0, 2], holdL: [-1.5, 0, 1.5],                  // 점유율
};
/** 후반 체력 저하(OVR) — 압박 다이얼에 따라. 교체로 들어온 선수와 골키퍼는 빼고. */
export const tiredOf = (s: Side) => K.tire[tacOf(s)[0]];

type W = Partial<Record<Role, number>>;
export type Prof = { build: number; press: number; ctrl: number; centA: number; centD: number; wideA: number; wideD: number; runA: number; runD: number; airA: number; airD: number; gk: number; all: number };
/** 팀의 국면별 힘(OVR 눈금) — 그 국면에 관여하는 자리의, 그 국면에 쓰이는 능력 평균. 그 자리에 선 선수가 적으면 팀 평균 −5 쪽으로 당긴다(윙어 없는 팀의 측면). */
export function profile(s: Side, late = false): Prof {
  const tired = late ? tiredOf(s) : 0, base = (m: Man) => m.ovr + s.bonus - (m.sub || m.role === "GK" ? 0 : tired), all = s.xi.length ? s.xi.reduce((n, m) => n + base(m), 0) / s.xi.length : 60;
  const of = (w: W, mix: [number, number][]) => { let a = 0, b = 0; for (const m of s.xi) { const q = w[m.role]; if (q) { a += q * (base(m) + mix.reduce((n, [k, x]) => n + (m.ab?.[k] ?? 0) * x, 0)); b += q; } } return (a + 0.5 * (all - 5)) / (b + 0.5); };
  const gk = s.xi.find((m) => m.role === "GK");
  return { all, gk: gk ? base(gk) : all - 20,
    build: of({ GK: 0.3, CB: 1, LB: 0.7, RB: 0.7, DM: 1, CM: 0.3 }, [[PAS, 1]]), press: of({ ST: 1, LW: 1, RW: 1, AM: 1, CM: 1, DM: 0.6 }, [[DEF, 0.6], [PHY, 0.4]]),
    ctrl: of({ DM: 1, CM: 1, AM: 0.8, LB: 0.2, RB: 0.2 }, [[PAS, 0.5], [DEF, 0.25], [DRI, 0.25]]),
    centA: of({ ST: 1, AM: 1, CM: 0.5, LW: 0.4, RW: 0.4 }, [[CRE, 0.5], [FIN, 0.5]]), centD: of({ CB: 1, DM: 0.8, CM: 0.3 }, [[DEF, 0.8], [PHY, 0.2]]),
    wideA: of({ LW: 1, RW: 1, LB: 0.6, RB: 0.6, AM: 0.15 }, [[DRI, 0.5], [CRE, 0.5]]), wideD: of({ LB: 1, RB: 1, LW: 0.25, RW: 0.25, DM: 0.25, CB: 0.15 }, [[DEF, 1]]),
    runA: of({ ST: 1, LW: 1, RW: 1, AM: 0.5 }, [[DRI, 0.6], [FIN, 0.4]]), runD: of({ CB: 1, LB: 0.5, RB: 0.5, DM: 0.5 }, [[DEF, 0.7], [PHY, 0.3]]),
    airA: of({ ST: 1, CB: 0.8, DM: 0.4, CM: 0.3, AM: 0.2 }, [[PHY, 0.8], [FIN, 0.2]]), airD: of({ CB: 1, DM: 0.5, ST: 0.3, LB: 0.3, RB: 0.3, CM: 0.2 }, [[PHY, 1]]) };
}
const cl = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
/** 길마다 공격 힘 − 막는 힘(능력만, 전술 전). */
const edge = (x: Prof, y: Prof): Record<Route, number> => ({
  central: 0.55 * x.centA + 0.45 * x.ctrl - (0.5 * y.centD + 0.25 * y.ctrl + 0.25 * y.gk), wide: 0.6 * x.wideA + 0.2 * x.airA + 0.2 * x.ctrl - (0.5 * y.wideD + 0.25 * y.airD + 0.25 * y.gk),
  break: 0.7 * x.runA + 0.3 * x.ctrl - (0.75 * y.runD + 0.25 * y.gk), set: 0.75 * x.airA + 0.25 * x.ctrl - (0.7 * y.airD + 0.3 * y.gk) });
/** 규칙 하나가 한쪽 공격에 준 영향 — v = 그 길의 몫 × 점수(전체 공격력으로 친 OVR 점수). */
export type Why = { k: "press" | "escape" | "tempo" | "space" | "compact" | "depth" | "gaps" | "regain"; v: number };
export type Attack = { share: Record<Route, number>; diff: Record<Route, number>; raw: Record<Route, number>; why: Why[]; /** 내 빌드업 − 상대 압박(−1~1) */ q: number };
/** x 가 y 를 공격할 때 — 길마다 몫과 (능력 차 + 전술 보정). */
export function attack(tx: Tac, ty: Tac, x: Prof, y: Prof): Attack {
  const [, lx, t, w] = tx, [p, l, , wy] = ty, [px] = tx, i = K.press[p], q = cl((x.build - x.all - (y.press - y.all + K.lineP[l])) / K.gap, -1, 1), back = cl((y.build - y.all - (x.press - x.all + K.lineP[lx])) / K.gap, -1, 1);      // 팀 수준은 빼고 견준다 — 전력 차는 길마다의 능력 차에 이미 들어 있다
  const s: Record<Route, number> = { central: K.base.central * K.focusC[w] * K.tempoC[t], wide: K.base.wide * K.focusW[w] * K.lowW[l], break: K.base.break * K.lineB[l] * K.tempoB[t] * (1 + K.regain * K.press[px] * Math.max(0, -back)), set: K.base.set * K.focusS[w] * K.lowS[l] };
  const sum = s.central + s.wide + s.break + s.set; (Object.keys(s) as Route[]).forEach((r) => { s[r] /= sum; });
  const raw = edge(x, y), why: Why[] = [], mod: Record<Route, number> = { central: 0, wide: 0, break: 0, set: 0 }, add = (k: Why["k"], v: number, rs: Route[]) => { if (!v) return; let n = 0; for (const r of rs) { mod[r] += v; n += s[r] * v; } why.push({ k, v: n }); };
  add("press", K.pz[p] + i * K.p1 * q, ["central", "wide"]); add("escape", i * K.out * Math.max(0, q), ["break"]);
  add("tempo", K.tp * (t - 1) * (p - 1), ["central", "wide"]);
  add("space", K.lb * (l - 1), ["break"]); add("compact", l === 2 ? -K.lc : l === 0 ? -K.ld : 0, ["central"]);
  add("depth", K.own[lx], ["central", "wide"]); if (wy !== 1) { const v = K.ww * (wy - 1); mod.central += v; mod.wide -= v; why.push({ k: "gaps", v: Math.max(s.central * v, -s.wide * v) }); }
  const rg = s.break - s.break / (1 + K.regain * K.press[px] * Math.max(0, -back)); if (rg > 1e-6) why.push({ k: "regain", v: rg * Math.max(0, raw.break + mod.break - (raw.central + mod.central)) });
  return { share: s, raw, why, q, diff: { central: raw.central + mod.central, wide: raw.wide + mod.wide, break: raw.break + mod.break, set: raw.set + mod.set } };
}
/** 공격 한쪽의 기대 득점 배수 — Σ 몫 × e^(B × 차 ÷ 10). */
export const power = (a: Attack, b: number) => (Object.keys(a.share) as Route[]).reduce((n, r) => n + a.share[r] * Math.exp((b * a.diff[r]) / 10), 0);
/** 두 팀의 득점 배수 [나, 상대] — 전술·능력의 맞물림은 '누가 더 많은 공격을 가져가나'를 정하고 경기 전체의 골 수는 늘리지 않는다:
 *  전력 차만 있을 때의 배수(e^(±B × 전력 차 ÷ 10))에 견줘 두 팀이 얻은 배수의 평균이 1 이 되게 나눈다(두 팀의 비는 그대로). */
export function rates(c: { x: Prof; y: Prof; mine: Attack; theirs: Attack }, b: number): [number, number] { const pa = power(c.mine, b), pb = power(c.theirs, b), lv = Math.exp((b * (c.x.all - c.y.all)) / 10), n = (pa / lv + pb * lv) / 2; return [pa / n, pb / n]; }
/** 두 팀의 국면 계산 한 번 — [내 공격, 상대 공격]과 두 팀의 힘. */
export function clash(a: Side, b: Side, late = false) { const x = profile(a, late), y = profile(b, late), ta = tacOf(a), tb = tacOf(b); return { x, y, mine: attack(ta, tb, x, y), theirs: attack(tb, ta, y, x) }; }
/** 점유율에 주는 영향(%p) — 짧게 풀수록, 압박이 강할수록, 라인이 높을수록 공을 오래 가진다. */
export const hold = (t: Tac) => K.holdT[t[2]] + K.holdP[t[0]] + K.holdL[t[1]];

export type Cuts = Partial<Record<keyof Dna, [number, number]>>;
const step = (v: number | undefined, c: [number, number] = [34, 66]) => (v == null ? null : v > c[1] ? 2 : v < c[0] ? 0 : 1), tri = (v: number, lim: number) => (v >= lim ? 2 : v <= -lim ? 0 : 1);
/** 구단 성향(리그 안 순위) → 다이얼. 재료가 없는 축(라이트 리그의 측면 · 국가 올스타 전부)은 선발 11명의 능력 분포에서 — 이름으로 정하지 않는다. */
export function tacFrom(dna: Dna | undefined, s: Side, cut: Cuts = {}): Tac {
  const p = profile({ ...s, tac: undefined }), d = dna ?? {};
  return [step(d.press, cut.press) ?? tri(p.press - p.all + 0.76, 0.7), step(d.line, cut.line) ?? tri(p.runD - p.all + 0.41, 0.7), step(d.direct, cut.direct) ?? tri(p.runA - p.build + 0.56, 1.1), step(d.wide, cut.wide) ?? tri(p.wideA - p.centA + 0.87, 1.1)];
}
/** 상대로 나오는 구단끼리 견준 경계(아래 3분의 1 · 위 3분의 1) — 강팀만 모여 있어 리그 순위 그대로 쓰면 '강한 압박'이 절반을 넘는다(2026-12-29: 84곳 중 47곳). */
export function cutsOf(clubs: { dna?: Dna }[]): Cuts {
  const out: Cuts = {}; for (const k of ["poss", "press", "line", "direct", "wide", "set"] as const) { const v = clubs.flatMap((c) => (c.dna?.[k] == null ? [] : [c.dna[k]!])).sort((a, b) => a - b); if (v.length >= 9) out[k] = [v[Math.floor(v.length / 3)], v[Math.ceil((v.length * 2) / 3) - 1]]; }
  return out;
}

/** 상대 감독이 읽은 것 — dial 을 from → to 로. why = 무엇을 보고. */
export type Read = { dial: number; from: number; to: number; why: "build" | "escape" | "flank" | "middle" | "behind" | "pace" | "slow" | "pressed"; v: number };
/** 난이도별 — 읽는 약점 수와 실제로 손대는 확률. 숨은 OVR 보너스는 없다. */
export const READS = [{ n: 0, p: 0 }, { n: 1, p: 0.75 }, { n: 2, p: 0.9 }] as const;
/** 경기 전 상대 감독 — 자기 성향을 바탕으로, 내 선발 11명의 약한 국면을 난이도만큼만 읽어 다이얼을 한 칸씩 옮긴다(내 다이얼은 모른다). */
export function manage(foe: Side, me: Side, level: number, seed: number): { side: Side; reads: Read[] } {
  const L = READS[cl(level, 0, 2)], t0 = tacOf(foe), f = profile(foe), m = profile(me), r = rng(seed ^ 0x5eed), c: Read[] = [];
  const put = (dial: number, dir: number, why: Read["why"], v: number) => { const to = t0[dial] + dir; if (v > 0 && to >= 0 && to <= 2) c.push({ dial, from: t0[dial], to, why, v }); };
  const rel = (a: number, pa: Prof, b: number, pb: Prof) => a - pa.all - (b - pb.all);                                          // 팀 수준을 뺀 차 — 강한 팀이라고 모든 약점을 읽지는 않는다
  put(0, 1, "build", rel(f.press, f, m.build, m) - 0.6); put(0, -1, "escape", rel(m.build, m, f.press, f) - 1.6);
  const flank = rel(f.wideA, f, m.wideD, m) - rel(f.centA, f, m.centD, m); put(3, 1, "flank", flank - 0.9); put(3, -1, "middle", -flank - 0.9);
  put(1, -1, "pace", rel(m.runA, m, f.runD, f) - 1); put(1, 1, "slow", rel(f.runD, f, m.runA, m) - 1.6);
  put(2, 1, "behind", rel(f.runA, f, m.runD, m) - 1); put(2, 1, "pressed", rel(m.press, m, f.build, f) - 1.2);
  c.sort((a, b) => b.v - a.v); const t = [...t0] as Tac, reads: Read[] = [];
  for (const x of c) { if (reads.length >= L.n) break; if (reads.some((y) => y.dial === x.dial)) continue; if (r() < L.p) { t[x.dial] = x.to; reads.push(x); } }
  return { side: reads.length ? { ...foe, tac: t } : foe, reads };
}

/** 경기 전 분석 한 줄 — pct = 기대 득점이 바뀌는 비율(통하는 점: 이쪽 득점 + 또는 상대 득점 −). 공격 한쪽의 배수를 두 팀 평균으로 나누므로(rates) 배수가 v 만큼 커지면 기대 득점은 그 절반만큼 바뀐다. src: rule = 전술 보정(게임 규칙), data = 능력 차(카드 세부 기록). */
export type Point = { key: string; /** 누구의 기대 득점인가 */ mine: boolean; pct: number; title: string; note: string; src: "rule" | "data" };
const LANE: Record<Route, [string, string]> = { central: ["중앙 전개", "중앙 수비"], wide: ["측면 공격", "측면 수비"], break: ["전환 속도", "뒷공간 수비"], set: ["세트피스 공중전", "세트피스 수비"] };
/** 이 경기에서 통하는 점 · 위험한 점 — 경기 계산(clash)에 실제로 들어간 항만, 큰 순서로. */
export function explain(me: Side, opp: Side, b = 0.6, top = 3): { works: Point[]; risks: Point[] } {
  const c = clash(me, opp), tm = tacOf(me), to = tacOf(opp), works: Point[] = [], risks: Point[] = [], pct = (v: number) => Math.round((Math.exp((b * v) / 20) - 1) * 100), lv = (d: number, v: number) => `${DIALS[d].ko} ${DIALS[d].steps[v]}`;
  const say = (k: Why["k"], v: number, mine: boolean): [string, string] => {
    const a = mine ? tm : to, d = mine ? to : tm, A = mine ? "이쪽" : "상대", D = mine ? "상대" : "이쪽";
    switch (k) {
      case "press": return v < 0 ? [`${D} 압박에 ${A} 빌드업 차단`, `${D} ${lv(0, d[0])} · ${A} 후방 배급 열세`] : d[0] === 0 ? [`${D} 낮은 압박, ${A} 빌드업 여유`, `${D} ${lv(0, 0)}`] : [`${A} 빌드업이 ${D} 압박보다 우위`, `${A} 후방 배급 우위 · ${D} ${lv(0, d[0])}`];
      case "escape": return [`압박을 벗겨 낸 ${A}의 전진 공간`, `${A} 후방 배급 우위 · ${D} ${lv(0, d[0])}`];
      case "tempo": return v > 0 ? (a[2] === 2 ? [`${A} 직접 전개, ${D} 강한 압박 건너뛰기`, `${A} ${lv(2, 2)} · ${D} ${lv(0, 2)}`] : [`${D} 낮은 압박 앞 ${A} 짧은 전개`, `${A} ${lv(2, 0)} · ${D} ${lv(0, 0)}`]) : a[2] === 0 ? [`${A} 짧은 전개, ${D} 강한 압박에 노출`, `${A} ${lv(2, 0)} · ${D} ${lv(0, 2)}`] : [`${D} 낮은 압박 앞 ${A} 급한 전개`, `${A} ${lv(2, 2)} · ${D} ${lv(0, 0)}`];
      case "space": return v > 0 ? [`${D} 높은 라인 뒤 공간`, `${D} ${lv(1, 2)}`] : [`${D} 낮은 라인, 뒷공간 없음`, `${D} ${lv(1, 0)}`];
      case "compact": return d[1] === 2 ? [`${D} 높은 라인의 좁은 간격, ${A} 중앙 막힘`, `${D} ${lv(1, 2)}`] : [`${D} 박스 앞 밀집, ${A} 중앙 막힘`, `${D} ${lv(1, 0)}`];
      case "depth": return v > 0 ? [`${A} 높은 라인, 가까운 공격 거리`, `${A} ${lv(1, 2)}`] : [`${A} 낮은 라인, 먼 공격 거리`, `${A} ${lv(1, 0)}`];
      case "gaps": return d[3] === 2 ? (v > 0 ? [`측면으로 벌린 ${D}의 빈 중앙`, `${D} ${lv(3, 2)}`] : [`측면을 지키는 ${D}, ${A} 측면 막힘`, `${D} ${lv(3, 2)}`]) : v > 0 ? [`중앙에 모인 ${D}의 빈 측면`, `${D} ${lv(3, 0)}`] : [`중앙에 모인 ${D}, ${A} 중앙 막힘`, `${D} ${lv(3, 0)}`];
      default: return [`${A} 전방 탈취 뒤 짧은 역습`, `${A} ${lv(0, a[0])} · ${D} 후방 배급 열세`];
    }
  };
  ([[c.mine, true], [c.theirs, false]] as const).forEach(([at, mine]) => {
    const A = mine ? "이쪽" : "상대", D = mine ? "상대" : "이쪽", lvl = mine ? c.x.all - c.y.all : c.y.all - c.x.all, put = (p: Point, good: boolean) => { if (Math.abs(p.pct) >= 2) (good ? works : risks).push(p); };
    for (const w of at.why) { const [title, note] = say(w.k, w.v, mine); put({ key: `${mine ? "m" : "o"}-${w.k}`, mine, pct: pct(w.v), title, note, src: "rule" }, mine === w.v > 0); }
    if (at.why.some((w) => w.k === "gaps") && tacOf(mine ? opp : me)[3] !== 1) { const d = tacOf(mine ? opp : me)[3], v = K.ww * (d - 1), ce = at.share.central * v, wi = -at.share.wide * v, [bt, bn] = say("gaps", -1, mine); put({ key: `${mine ? "m" : "o"}-gaps-`, mine, pct: pct(Math.min(ce, wi)), title: bt, note: bn, src: "rule" }, !mine); }
    for (const r of Object.keys(at.share) as Route[]) { const raw = at.raw[r], rel = raw - lvl; if (Math.abs(rel) < 1) continue; const same = raw > 0 === rel > 0, n = (v: number) => `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;   // 우위·열세는 실제 능력 차의 부호가 같을 때만 — 아니면 팀 전력 차에 견준 말로
      put({ key: `${mine ? "m" : "o"}-${r}`, mine, pct: pct(at.share[r] * rel), title: same ? `${A} ${LANE[r][0]} ${rel > 0 ? "우위" : "열세"}` : `${A} ${LANE[r][0]} — 전력 차보다 작은 ${raw > 0 ? "우위" : "열세"}`, note: same ? `${D} ${LANE[r][1]} 대비 ${n(raw)}` : `${D} ${LANE[r][1]} 대비 ${n(raw)} · 팀 전력 차 ${n(lvl)}`, src: "data" }, mine === rel > 0); }
  });
  const by = (xs: Point[]) => xs.sort((p, q) => Math.abs(q.pct) - Math.abs(p.pct)).slice(0, top);
  return { works: by(works), risks: by(risks) };
}
