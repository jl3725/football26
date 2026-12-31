"use client";
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import type { Chance, Ev, Side } from "@/lib/arena/engine";
import { cheer, dive, kicking, ready, running, type Pose } from "@/lib/arena/figure";
import { flat, lens, world, type Trail } from "@/lib/arena/ground";
import { light, type Kit } from "@/lib/arena/kit";
import { ledText, stage3, type Eye3, type Fig, type Scene } from "@/lib/arena/pitch3d";
import { attacking, datesOf, defending, endOf, lineOf, moveOf, PL, PW, setPlaces, toAttack, toField, verdict, type Date_, type Move, type XY } from "@/lib/arena/play";
import { hash, rng, weighted } from "@/lib/arena/rng";
import { tacOf } from "@/lib/arena/tactics";
import { toneOf, TONE, type Tone } from "@/lib/arena/tone";
import { camera, ease, type Cam } from "@/lib/cam";
import { KIND } from "@/lib/arena/sim";
import { moveFrom, placesAt, type Tape } from "@/lib/arena/v3";
import { surname } from "@/lib/names";
import { LINE } from "@/lib/xi";
import { inkOn } from "../player/format";
import { spread } from "../v2/field";
import { Face } from "../v2/kit";
import m from "./match.module.css";

// 경기 — 관절이 있는 선수 22명이 야간 경기장에서 뛴다(lib/arena/pitch3d). 시계가 흐르는 동안은 공을 따라가고, 기회가 나면 카메라가 들어가 전개부터 슛까지 이어 보여 준다. 골은 다른 자리에서 느리게 한 번 더.
// 화면이 끊기지 않게 선수는 늘 같은 규칙으로 움직인다: 자리(공 위치와 전술에 따른 대형)로 걸어가되, 패스를 받거나 찰 선수는 그 시각에 그 자리에 가 있는다.
export type Say = { tag: string; ko: string; side: 0 | 1; step: number };
export type Ctl = { skip: boolean };
type Cb = { onMin: (m: number) => void; onAct: (m: Move | null) => void; onSay: (s: Say) => void; onHit: (c: Chance) => void; onReplay: (c: Chance | null) => void; onSeen: (n: number) => void; onDone: () => void };
type Touch = { t: number; side: 0 | 1; i: number; push: number; shot?: Chance; ev?: Ev; /** 그때 공이 있던 자리(엔진 v3 기록) */ p?: XY };
type Dir = { x: number; y: number; z: number; w: number; el: number; az: number };          // 보는 곳 · 화면 너비에 담기는 거리(m) · 내려다보는 각 · 옆으로 돈 각
type Frame = { t: number; figs: Fig[]; ball: Scene["ball"] };
const PACE = 3.3, BEAT = 2.7, cl = (v: number, p: number, q: number) => Math.max(p, Math.min(q, v)), mix = (a: number, b: number, u: number) => a + (b - a) * u, RAD = Math.PI / 180, turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** 장면과 장면 사이 — 점유율대로 공을 돌린다. 막히거나 멀리서 찬 슛은 그 분에 그 선수가 짧게 차고, 탈취·오프사이드·파울은 그 분에 그 선수에게서 일어난다. */
function touches(sides: [Side, Side], quiet: Chance[], evs: Ev[], poss: number, from: number, to: number, seed: number): Touch[] {
  const r = rng(seed + from), out: Touch[] = [], used = new Set<Ev>(); let side: 0 | 1 = r() < poss / 100 ? 0 : 1, n = 0, left = 3, t = from;
  const man = (s: 0 | 1, k: number) => { const xi = sides[s].xi; return xi.indexOf(weighted(xi, (p) => { const l = LINE[p.role]; return l === "GK" ? (k ? 0.02 : 0.5) : k < 2 ? (l === "DEF" ? 3 : l === "MID" ? 1.4 : 0.1) : l === "DEF" ? 0.5 : l === "MID" ? 2.2 : 1.4; }, r)); };
  while (t < to) {
    const c = quiet.find((x) => x.min >= t && x.min < t + BEAT * 1.15);
    if (c) {                                                                                            // 슛한 선수가 앞에 가 있게 두 토막 전부터 올라간다
      const last = out[out.length - 1], h = c.helper ? sides[c.side].xi.indexOf(c.helper) : -1; if (last && last.t > c.min - 2.4 && last.side !== c.side) out.pop();
      out.push({ t: Math.max(t - 1, c.min - 2.4), side: c.side, i: h >= 0 ? h : Math.max(0, man(c.side, 3)), push: 4 }, { t: c.min - 1, side: c.side, i: Math.max(0, sides[c.side].xi.indexOf(c.shooter)), push: 5, shot: c });
      side = c.side ? 0 : 1; n = 1; left = 2 + Math.floor(r() * 3); out.push({ t: c.min + 0.8, side, i: Math.max(0, sides[side].xi.findIndex((p) => p.role === "GK")), push: 1 }); t = c.min + 0.8 + BEAT * 0.55; continue;
    }
    const e = evs.find((x) => !used.has(x) && x.kind !== "corner" && x.min >= t && x.min < t + BEAT * 0.9), who = e ? sides[e.side].xi.findIndex((p) => p.name === e.who) : -1;
    if (e && who >= 0) {
      used.add(e); const o = (e.side ? 0 : 1) as 0 | 1;
      if (e.kind === "regain") { side = e.side; out.push({ t: e.min, side, i: who, push: 3, ev: e }); n = 3; left = 2; } else if (e.kind === "offside") { out.push({ t: e.min, side: e.side, i: who, push: 5, ev: e }); side = o; n = 0; left = 3; } else { out.push({ t: e.min, side: o, i: Math.max(0, man(o, 2)), push: 2, ev: e }); side = o; n = 3; left = 2; }
      t = e.min + BEAT * 0.8; continue;
    }
    if (left-- <= 0) { side = r() < poss / 100 ? 0 : 1; n = 0; left = 2 + Math.floor(r() * 4); }
    out.push({ t, side, i: Math.max(0, man(side, n)), push: Math.min(4, n) }); n++; t += BEAT * (0.8 + r() * 0.5) * [1.12, 1, 0.84][tacOf(sides[side])[2]];                          // 빠르게 직접 = 한 번에 더 빨리
  }
  return out.sort((a, b) => a.t - b.t);
}
/** 엔진 v3 — 지어내지 않고 기록에서 고른다: 약 2분마다 그 시각의 실제 패스·돌파, 그리고 탈취·오프사이드·파울과 장면으로 보여 주지 않는 슛은 전부. */
function taped(t: Tape, cs: Chance[], show: Set<Chance>, evs: Ev[], sides: [Side, Side], from: number): Touch[] {
  const out: Touch[] = []; let next = 0;
  t.log.forEach((e, i) => {
    if (e.who < 0 || e.k === KIND.sub || e.k === KIND.kick) return; const min = Math.max(from - 1, e.t / 60), own = e.side ? PL - e.x : e.x, push = own > 82 ? 5 : own > 66 ? 4 : own > 50 ? 3 : own > 34 ? 2 : 1, p: XY = [e.x, e.y + PW / 2], s = e.k === KIND.shot || e.k === KIND.pen ? t.shots.findIndex((x) => x.ev === i) : -1, c = s >= 0 ? cs.find((x) => x.rec.id === `${e.side}-${Math.round(t.shots[s].t * 10)}`) : undefined;
    if (c) { if (!show.has(c)) { out.push({ t: min, side: e.side, i: e.who, push: 5, p, shot: c }); next = min + 0.7; } return; }
    const v = evs.find((x) => x.id === `${from === 1 ? 1 : 2}${e.side}${i}` && x.kind !== "corner"); if (v) { out.push({ t: min, side: v.kind === "foul" ? (e.side ? 0 : 1) : e.side, i: v.kind === "foul" ? Math.max(0, e.to) : e.who, push, p, ev: v }); next = min + 1.4; return; }
    if (min >= next && (e.k === KIND.pass || e.k === KIND.take || e.k === KIND.carry || e.k === KIND.through || e.k === KIND.throw)) { out.push({ t: min, side: e.side, i: e.who, push, p }); next = min + 1.7; }
  });
  return out;
}
/** 킥오프 때 두 팀이 선 자리(경기장 m). */
function seats(xy: [[number, number][], [number, number][]]): XY[][] {
  return ([0, 1] as const).map((s) => { const by = new Map(spread(xy[s].map(([x, y], i) => ({ x, y, i })), 21).map((p) => [p.i, p])); return xy[s].map((_, i) => { const p = by.get(i) ?? { x: 50, y: 50 }, own = 3.7 + (Math.max(0, 87 - p.y) / 70) * 44.6; return toField(s, ((p.x - 50) / 50) * 32, PL - own); }); });
}
/** 차는 순간을 앞뒤로 — [−1 뒤로 뺌 → 0 맞음 → 1 뻗음, 섞는 정도]. */
const swing = (d: number): [number, number] => (d < -0.26 || d > 0.42 ? [0, 0] : d < -0.09 ? [-ease((d + 0.26) / 0.17), ease((d + 0.26) / 0.12)] : d < 0 ? [-ease(-d / 0.09), 1] : d < 0.15 ? [ease(d / 0.15), 1] : [1, 1 - ease((d - 0.15) / 0.27)]);

export type PitchProps = { sides: [Side, Side]; xy: [[number, number][], [number, number][]]; kits: [Kit, Kit]; colors: [string, string]; names: [string, string]; chances: Chance[]; evs: Ev[]; show: Set<Chance>; poss: number; from: number; to: number; /** 이어 볼 분 */ start: number; seed: number; speed: number; /** 장면만 잇달아 */ only?: boolean; /** 엔진 v3 의 기록 — 있으면 자리와 전개를 전부 여기서 읽는다 */ tape?: Tape; ctl: MutableRefObject<Ctl>; bar: MutableRefObject<HTMLElement | null>; on: Cb };
export default function Pitch({ sides, cast = sides, xy, kits, colors, names, chances, evs, show, poss, from, to, start, seed, speed, only, tape, ctl, bar, on }: PitchProps & { /** 지금 뛰는 두 팀 — 교체가 있으면 이름과 피부색만 여기서 */ cast?: [Side, Side] }) {
  const men = useRef(cast); men.current = cast;
  const box = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null), tags = useRef<(HTMLSpanElement | null)[]>([]), map = useRef<HTMLCanvasElement>(null), cb = useRef(on), rate = useRef(1), tones = useRef<Tone[]>([]), begin0 = useRef(start), [size, setSize] = useState<[number, number]>([0, 0]); cb.current = on; rate.current = speed;
  const n0 = sides[0].xi.length, home = useMemo(() => seats(xy), [xy]), log = useMemo(() => tape ? taped(tape, chances, show, evs, sides, from) : touches(sides, chances.filter((c) => !show.has(c)), evs, poss, from, to, seed), [sides, chances, evs, show, poss, from, to, seed, tape]);
  type Act = { m: Move & { t0?: number; rate?: number }; t: number; dates: Map<number, Date_[]>; set: ReturnType<typeof setPlaces> | null; step: number; hit: boolean };
  type Body = { v: number; h: number; ph: number; on: number; x: number; y: number };
  const st = useRef<null | { P: XY[]; B: Body[]; clock: number; min: number; idx: number; k: number; held: number; who: number; ball: XY; z: number; roll: number; fly: null | { a: XY; to: number; p: XY | null; t: number; dur: number; lift: number }; v: XY; act: null | Act; cam: Dir; over: number; trails: Trail[]; since: number; ball4: 0 | 1; off: number; wait: number; kk: { i: number; t: number; to: XY } | null; note: { e: Ev; t: number; p: XY; x: number } | null; film: Frame[]; rep: { t: number; ch: Chance; a: number; b: number; hit: number; side: 0 | 1; eye: number } | null; party: number; led: number; now: number; near: number[]; nearAt: number }>(null);
  useEffect(() => { const el = box.current; if (!el) return; const f = () => setSize((p) => (p[0] === el.clientWidth && p[1] === el.clientHeight ? p : [el.clientWidth, el.clientHeight])), ro = new ResizeObserver(f); f(); ro.observe(el); return () => ro.disconnect(); }, []);
  useEffect(() => { let on_ = true; tones.current = cast.flatMap((s) => s.xi.map(() => TONE)); cast.forEach((s, k) => s.xi.forEach((p, i) => void toneOf(p.photo).then((t) => { if (on_) tones.current[(k ? n0 : 0) + i] = t; }))); return () => { on_ = false; }; }, [cast, n0]);
  useEffect(() => {
    const [W, H] = size, el = host.current, root = box.current; if (!W || !H || !el || !root) return;
    // 캔버스는 틀 때마다 새로 — 놓아 준 WebGL 은 같은 캔버스에서 다시 열 수 없다. WebGL2 가 없으면 위에서 본 그림으로
    const make = () => { const c = document.createElement("canvas"); el.replaceChildren(c); return c; };
    let cv = make(); const r = Math.min(W < 640 ? 2 : 1.75, window.devicePixelRatio || 1); let g3 = stage3(cv, kits, [light(colors[0]), light(colors[1])]); if (!g3) cv = make(); const c2 = g3 ? null : cv.getContext("2d");
    const tall = W < H * 1.1, small = W < 640, calm = matchMedia("(prefers-reduced-motion: reduce)").matches, inks: [string, string] = [inkOn(colors[0]), inkOn(colors[1])], font = getComputedStyle(root).getPropertyValue("--font-display") || "sans-serif";
    if (g3) { g3.size(W, H, r); g3.board(ledText(names, colors, inks, font)); } else { cv.width = Math.round(W * r); cv.height = Math.round(H * r); }
    const tac = [tacOf(sides[0]), tacOf(sides[1])], wide: Dir = tall ? { x: PL / 2, y: PW / 2, z: 0, w: 50, el: 47, az: 90 } : { x: PL / 2, y: PW / 2 + 1, z: 0, w: 58, el: 33, az: 0 }; let raf = 0, last = performance.now();
    const s = (st.current ??= { P: home.flat().map((p) => [...p] as XY), B: home.flat().map((p, i) => ({ v: 0, h: i < n0 ? 0 : Math.PI, ph: i * 1.7, on: 0, x: p[0], y: p[1] })), clock: Math.max(from - 1, begin0.current), min: Math.max(from - 1, begin0.current), idx: chances.filter((c) => c.min < begin0.current).length, k: log.findLastIndex((x) => x.t <= begin0.current), held: 0, who: 0, ball: [PL / 2, PW / 2], z: 0, roll: 0, fly: null, v: [0, 60], act: null, cam: { ...wide }, over: 0, trails: [], since: 0, ball4: 0, off: 0, wait: 0, kk: null, note: null, film: [], rep: null, party: 0, led: -1, now: 0, near: [], nearAt: 0 });
    if (begin0.current > from && s.idx) cb.current.onSeen(s.idx);
    const led = (k: number) => { if (s.led === k || !g3) return; s.led = k; g3.board(ledText(names, colors, inks, font, k < 0 ? undefined : (k as 0 | 1))); }; s.led = -1;
    const kick = (side: 0 | 1) => { s.P = home.flat().map((p) => [...p] as XY); const xi = sides[side].xi, i = Math.max(0, xi.findIndex((p) => p.role === "ST" || p.role === "AM")); s.P[(side ? n0 : 0) + i] = toField(side, 0, PL / 2 + 0.8); s.who = (side ? n0 : 0) + i; s.ball = [PL / 2, PW / 2]; s.fly = null; const nx = chances[s.idx]; s.held = Math.max(s.clock + 0.7, Math.min(s.clock + 3, (nx?.min ?? 99) - 1.8)); s.v = [0, 58]; };
    const say = (x: Say) => cb.current.onSay(x), sideOf = (k: number): 0 | 1 => (k >= n0 ? 1 : 0), man = (k: number) => men.current[sideOf(k)].xi[k - (sideOf(k) ? n0 : 0)];
    const pass = (to_: number, p: XY | null = null, v = 24, lift = 0) => { const q = p ?? s.P[to_]; if (s.who >= 0) s.kk = { i: s.who, t: 0, to: [...q] as XY }; const far = Math.hypot(q[0] - s.ball[0], q[1] - s.ball[1]); s.fly = { a: [...s.ball] as XY, to: to_, p, t: 0, dur: cl(far / v, 0.26, 0.9), lift: lift || (far > 24 ? far * 0.055 : 0) }; };
    if (s.k < 0 && !s.act) kick(log[0]?.side ?? 0); else if (begin0.current > from) { const x = log[Math.max(0, s.k)]; s.who = (x.side ? n0 : 0) + x.i; s.ball = [...s.P[s.who]] as XY; }

    /** 한 선수를 목표로 — 약속이 있으면 그 시각에 정확히, 없으면 대형의 자리로 걸어간다. */
    const walk = (k: number, target: XY, dt: number, top: number) => { const p = s.P[k], dx = target[0] - p[0], dy = target[1] - p[1], d = Math.hypot(dx, dy); if (d < 0.05) return; const v = Math.min(top, d * 2.6), u = Math.min(1, (v * dt) / d); p[0] += dx * u; p[1] += dy * u; };
    const spot: XY[] = [], begin = (ch: Chance) => {
      const n3 = tape ? tape.shots.findIndex((x) => ch.rec.id === `${x.side}-${Math.round(x.t * 10)}`) : -1, mv: Act["m"] = tape && n3 >= 0 ? moveFrom(tape, ch, n3, men.current, verdict(ch), endOf(ch)) : moveOf(ch, sides[ch.side], xy[ch.side], seed), set = mv.set && mv.t0 == null ? setPlaces(mv, sides[ch.side], sides[ch.side ? 0 : 1], xy[ch.side], xy[ch.side ? 0 : 1]) : null, dt_ = tac[ch.side ? 0 : 1];
      s.act = { m: mv, t: calm ? Math.max(0, mv.hit - 0.01) : 0, dates: datesOf(mv, (by) => lineOf(by, dt_)), set, step: -1, hit: false }; s.fly = null; s.trails = []; s.ball4 = mv.side; s.film = []; s.note = null; s.kk = null;
      const o = mv.side ? n0 : 0, d = mv.side ? 0 : n0, [bx, by] = mv.steps[0].b; s.v = [bx, by];
      if (set) { set.att.forEach((p, i) => { s.P[o + i] = toField(mv.side, ...p); }); set.def.forEach((p, i) => { s.P[d + i] = toField(mv.side, ...p); }); s.ball = toField(mv.side, ...mv.steps[0].b); s.P[o + mv.steps[0].who] = toField(mv.side, bx + (bx > 0 ? 1.4 : -1.4), by + 3); }                              // 멈춘 공은 자리를 잡은 데서 시작
      if (tape && mv.t0 != null) { placesAt(tape, Math.max(tape.from, mv.t0), spot); s.P = spot.map((p) => [...p] as XY); s.ball = toField(mv.side, ...mv.steps[0].b); }                                                                  // 기록된 그 순간의 자리에서
      let cut = !!set || mv.t0 != null; if (!cut) {                                                                                                   // 반대쪽에서 막 넘어온 공 — 대형이 너무 멀면 자리를 잡은 데서 시작한다(하이라이트가 넘어가듯)
        const goal: XY[] = s.P.map((_, k) => { const z = sideOf(k), i = k - (z ? n0 : 0); return toField(mv.side, ...(z === mv.side ? attacking : defending)(xy[z][i], sides[z].xi[i].role === "GK", bx, by, tac[z])); }), far = goal.map((g, k) => Math.hypot(g[0] - s.P[k][0], g[1] - s.P[k][1])).sort((p, q) => p - q)[Math.floor(goal.length * 0.6)];
        if (far > 7) { s.P = goal; s.P[o + mv.steps[0].who] = toField(mv.side, bx, by); s.ball = toField(mv.side, bx + (bx > 0 ? -7 : 7), by + 5); cut = true; }
      }
      root.dataset.cut = ""; if (cut) { void root.offsetWidth; root.dataset.cut = "1"; s.cam = aim(); }
      cb.current.onAct(mv);
    };
    const leave = () => { const A = s.act; if (!A) return; const ch = A.m.chance; if (!A.hit) { A.hit = true; cb.current.onHit(ch); } if (s.rep) cb.current.onReplay(null); s.rep = null; s.film = []; s.act = null; s.trails = []; s.idx += 1; s.party = 0; led(-1); root.dataset.cut = ""; const other = (ch.side ? 0 : 1) as 0 | 1;
      if (ch.result === "goal") { kick(other); s.cam = { ...wide }; void root.offsetWidth; root.dataset.cut = "1"; } else { const g = sides[other].xi.findIndex((p) => p.role === "GK"); s.who = -1; s.held = s.clock + 1.6; pass((other ? n0 : 0) + Math.max(0, g)); s.who = (other ? n0 : 0) + Math.max(0, g); }
      s.k = log.findLastIndex((x) => x.t <= s.clock); cb.current.onAct(null); cb.current.onSeen(s.idx); };

    /** 전개 — 토막마다 공을 옮기고, 약속이 없는 선수는 대형을 따라 움직인다. */
    const acting = (dt: number) => {
      const A = s.act!, mv = A.m, slow = A.t > mv.contact - 0.1 && A.t < mv.contact + 0.14 ? 0.45 : 1; A.t += dt * slow; const t = A.t, side = mv.side, o = side ? n0 : 0, d = side ? 0 : n0, other = (side ? 0 : 1) as 0 | 1, def = sides[other].xi, rec = mv.chance.rec;
      const i = Math.max(0, mv.steps.findLastIndex((x) => t >= x.at)), q = mv.steps[i], u = cl((t - q.at) / q.dur, 0, 1), aim_ = i === mv.steps.length - 2 && rec.how === "header" ? 1.95 : 0; if (i !== A.step) { if (q.kind === "start" && !mv.set) s.fly = { a: [...s.ball] as XY, to: o + q.who, p: toField(side, ...q.b), t: 0, dur: q.dur, lift: 0 }; else if (q.kind !== "start") s.fly = null; A.step = i; say({ tag: q.tag, ko: q.ko, side, step: i }); }
      const w = q.kind === "pass" || q.kind === "shot" ? 1 - (1 - u) ** 1.35 : u, at: XY = [q.a[0] + (q.b[0] - q.a[0]) * w, q.a[1] + (q.b[1] - q.a[1]) * w], B = toField(side, ...at), endZ = mv.chance.result === "block" ? 0.4 : rec.end[1]; s.z = q.kind === "shot" ? mix(rec.how === "header" ? 1.95 : 0, endZ, w) + q.lift * 1.6 * w * (1 - w) : q.lift * 4 * w * (1 - w) + aim_ * w;
      if (q.kind === "start") { if (mv.set) s.ball = toField(side, ...q.b); else { const v = ease(u), f = s.fly?.a ?? s.ball, p = toField(side, ...q.b); s.ball = [f[0] + (p[0] - f[0]) * v, f[1] + (p[1] - f[1]) * v]; } } else s.ball = B;
      s.who = q.kind === "shot" ? -1 : q.kind === "pass" ? (u >= 1 ? o + (q.to ?? 0) : -1) : t < q.at + q.dur * 0.6 && q.kind === "start" && !mv.set ? -1 : o + q.who;
      s.trails = mv.steps.slice(0, i + 1).filter((x) => x.kind === "pass" || x.kind === "shot").map((x, k, l) => ({ a: toField(side, ...x.a), b: toField(side, ...x.b), u: k === l.length - 1 && x === q ? w : 1, lift: x.lift, tone: x.kind === "shot" ? "shot" : x === q ? "now" : "old" } as Trail)).slice(-2);
      const [bx, by] = q.kind === "start" ? q.b : at, e = 1 - Math.exp(-dt * 2.4); s.v = [s.v[0] + (bx - s.v[0]) * e, s.v[1] + (Math.max(4, by) - s.v[1]) * e];
      if (t >= mv.hit && !A.hit) { A.hit = true; s.since = 0; say({ ...mv.end, side, step: mv.steps.length }); cb.current.onHit(mv.chance); if (mv.chance.result === "goal") { s.party = 1; led(side); } }
      const over = t - mv.hit, res = mv.chance.result, shotOn = t > mv.contact, gx = mv.steps[mv.steps.length - 1].b[0];
      if (over > 0) { s.since = over; s.z = Math.max(0, endZ - 4.9 * over * over); if (res === "save") { const p = toField(side, gx + Math.sign(gx || 1) * over * 3, 0.9 + over * 4.5); s.ball = over < 0.7 ? p : toField(side, gx + Math.sign(gx || 1) * 2.1, 4); } else if (res === "post") s.ball = toField(side, gx - Math.sign(gx) * over * 4, Math.min(13, over * 13)); else if (res === "block") s.ball = toField(side, gx + over * 5, at[1] + over * 5); }
      const bp = s.ball, press = def.map((x, k) => ({ k, z: x.role === "GK" ? 1e9 : Math.hypot(s.P[d + k][0] - bp[0], s.P[d + k][1] - bp[1]) })).sort((p, q_) => p.z - q_.z).slice(0, tac[other][0] === 2 ? 2 : 1).map((x) => x.k), gapTo = [4.6, 3.1, 2.3][tac[other][0]];                // 강한 압박은 둘이, 낮은 압박은 떨어져서
      const live3 = tape && mv.t0 != null && over < 0; if (live3) { placesAt(tape, Math.max(tape.from, mv.t0! + t * mv.rate!), spot); const e3 = 1 - Math.exp(-dt * slow * 9); s.P.forEach((p, k) => { if (def[k - d]?.role === "GK" && k >= d && k < d + def.length && shotOn) return; p[0] += (spot[k][0] - p[0]) * e3; p[1] += (spot[k][1] - p[1]) * e3; }); }                              // 22명 전부 기록된 자리로
      sides[side].xi.forEach((x, k) => {
        if (live3) return; const l = A.dates.get(k)?.find((g) => g.t > t), p = s.P[o + k];
        if (l) { const g = toField(side, ...l.p), rem = l.t - t, far = Math.hypot(g[0] - p[0], g[1] - p[1]); if (rem < far / 7.4 + 0.3) { const z = Math.min(1, (dt * slow) / Math.max(rem, 0.001)); p[0] += (g[0] - p[0]) * z; p[1] += (g[1] - p[1]) * z; return; } }
        if (over > 0 && res === "goal" && x.role !== "GK") { const cx = Math.sign(rec.shot[0] || 1) * 27, S = s.P[o + mv.shooter], near = Math.hypot(p[0] - S[0], p[1] - S[1]), a = (k * 2.4) % 6.28; walk(o + k, k === mv.shooter ? toField(side, cx, 6) : near < 30 ? [S[0] + Math.cos(a) * 1.7, S[1] + Math.sin(a) * 1.7] : toField(side, ...attacking(xy[side][k], false, 0, 40, tac[side])), dt, k === mv.shooter ? 5.8 : 6.6); return; }
        const fixed = A.set && t < mv.steps[0].dur + 1.6 ? A.set.att.get(k) : null; if (k === mv.shooter && shotOn) return; walk(o + k, toField(side, ...(fixed ?? attacking(xy[side][k], x.role === "GK", s.v[0], s.v[1], tac[side]))), dt, 6.4);
      });
      def.forEach((x, k) => {
        const p = d + k; if (live3 && !(x.role === "GK" && shotOn)) return; if (x.role === "GK") {
          const at_: XY = shotOn ? (res === "save" ? [gx * 0.72, 0.8] : res === "goal" ? [mv.set === "pen" ? -gx * 0.6 : gx * 0.42, 0.7] : [gx * 0.5, 0.8]) : A.set?.def.get(k) && t < mv.contact ? A.set.def.get(k)! : defending(xy[other][k], true, bx, by), g = toField(side, ...at_), rem = shotOn ? Math.max(0.02, mv.hit - t) : 9; if (shotOn && over < 0) { const z = Math.min(1, (dt * slow) / rem); s.P[p][0] += (g[0] - s.P[p][0]) * z; s.P[p][1] += (g[1] - s.P[p][1]) * z; } else if (over < 0) walk(p, g, dt, 5); return; }
        if (res === "block" && k === press[0] && shotOn) { walk(p, bp, dt, 12); return; }
        const fixed = A.set && t < mv.steps[0].dur + 0.5 ? A.set.def.get(k) : null, base = fixed ?? defending(xy[other][k], false, s.v[0], s.v[1], tac[other]), j = press.indexOf(k), chase = !A.set && j >= 0 && s.who >= 0 && !shotOn; let g = toField(side, ...base); if (chase) { const z = toAttack(side, bp[0], bp[1]); g = toField(side, z[0] * 0.94 + (j ? (z[0] > 0 ? -3.2 : 3.2) : 0), Math.max(2, z[1] - gapTo - j)); } walk(p, g, dt, over > 0 ? 2.2 : rec.start === "break" ? 5.6 : chase ? 6.2 : 5.9);
      });
      if (over > 0 && res === "goal") s.who = -1; if (bar.current) bar.current.style.setProperty("--p", String(cl(t / mv.hit, 0, 1)));
      if (t >= mv.total) { if (res === "goal" && !calm && g3 && s.film.length > 20) { const h = hash(rec.id); s.rep = { t: Math.max(s.film[0].t, mv.contact - 1.7), ch: mv.chance, a: Math.max(s.film[0].t, mv.contact - 1.7), b: mv.hit + 1, hit: mv.hit, side, eye: mv.set === "pen" ? 0 : h % 2 }; root.dataset.cut = ""; void root.offsetWidth; root.dataset.cut = "1"; cb.current.onReplay(mv.chance); } else leave(); }
    };
    /** 장면 사이 — 시계가 흐른다. */
    const idle = (dt: number) => {
      const soon = chances[s.idx], near = soon && !show.has(soon) && soon.min > s.clock && soon.min - s.clock < 2.4, gun = near ? (soon.side ? n0 : 0) + (soon.slot ?? sides[soon.side].xi.indexOf(soon.shooter)) : -1;
      const late = near && soon.min - s.clock < 0.25 && s.wait < 1.4 && toAttack(soon.side, ...s.P[gun])[1] > soon.rec.shot[1] + 5; s.wait = late ? s.wait + dt : near ? s.wait : 0; s.clock = Math.min(to, s.clock + (late ? 0 : dt * PACE * (near ? 0.55 : s.note && s.note.t < 1.3 ? 0.5 : 1))); if (only) s.clock = Math.max(s.clock, chances[s.idx]?.min ?? to); const nx = chances[s.idx]; if (nx && show.has(nx) && s.clock >= nx.min) { s.clock = nx.min; s.min = nx.min; cb.current.onMin(nx.min); begin(nx); return; }
      if (nx && !show.has(nx) && s.clock >= Math.min(to, nx.min + 0.6)) { s.idx += 1; cb.current.onSeen(s.idx); }
      if (Math.floor(s.clock) !== s.min) { s.min = Math.floor(s.clock); cb.current.onMin(s.min); }
      const k = log.findLastIndex((x) => x.t <= s.clock); if (k > s.k && s.clock > s.held) { s.k = k; const x = log[k], to_ = (x.side ? n0 : 0) + x.i; pass(to_, x.p ?? null); s.who = to_; const y = x.p ? toAttack(x.side, ...x.p)[1] : toAttack(x.side, ...s.P[s.who])[1];
        if (x.ev) { const e = x.ev, dside = (e.side ? 0 : 1) as 0 | 1, ds = sides[dside].xi.map((p, i) => ({ p, y: toAttack(e.side, ...s.P[(dside ? n0 : 0) + i])[1] })).filter((z) => z.p.role !== "GK").map((z) => z.y).sort((p, q) => p - q); s.note = { e, t: 0, p: [...s.P[s.who]] as XY, x: toField(e.side, 0, ds[0] ?? 20)[0] }; }
        else say({ tag: y > 68 ? "BUILD UP" : y > 36 ? "MIDFIELD" : "FINAL THIRD", ko: surname(man(s.who).name), side: x.side, step: -1 }); }
      if (s.note && (s.note.t += dt) > 2.2) s.note = null;
      const cur = log[Math.max(0, s.k)]; if (cur?.shot && s.who >= 0 && s.clock > cur.shot.min && s.clock < cur.shot.min + 0.7 && !s.fly) { const end = toField(cur.side, ...endOf(cur.shot)); s.kk = { i: s.who, t: 0, to: end }; s.fly = { a: [...s.ball] as XY, to: -1, p: end, t: 0, dur: 0.46, lift: 0 }; s.who = -1; say({ tag: "SHOT", ko: `${surname(cur.shot.shooter.name)} ${cur.shot.rec.how === "header" ? "헤더" : "슛"}`, side: cur.side, step: -1 }); }
      s.z = 0; if (s.fly) { const f = s.fly; f.t += dt; const u = cl(f.t / f.dur, 0, 1), g = f.p ?? s.P[f.to]; s.ball = [f.a[0] + (g[0] - f.a[0]) * u, f.a[1] + (g[1] - f.a[1]) * u]; s.z = f.to < 0 && cur?.shot ? u * Math.min(2.8, cur.shot.rec.end[1]) : f.lift * 4 * u * (1 - u); s.trails = [{ a: f.a, b: g, u, lift: f.lift, tone: f.to < 0 ? "shot" : "now" }]; if (u >= 1) { s.fly = null; if (f.to < 0 && cur?.shot) say({ ...verdict(cur.shot), side: cur.side, step: -1 }); } } else { s.trails = []; if (s.who >= 0) s.ball = [...s.P[s.who]] as XY; }
      const side = cur && s.clock > s.held ? cur.side : s.who >= 0 ? sideOf(s.who) : 0, by = s.clock <= s.held ? 58 : [66, 57, 47, 38, 27, 21][cur?.push ?? 1], bx = toAttack(side, s.ball[0], s.ball[1])[0], e = 1 - Math.exp(-dt * 1.7); if (side !== s.ball4) { s.v = [-s.v[0], PL - s.v[1]]; s.ball4 = side; } s.v = [s.v[0] + (bx - s.v[0]) * e, s.v[1] + (by - s.v[1]) * e];
      if (tape && s.clock > s.held && s.k >= 0) { placesAt(tape, s.clock * 60, spot); s.P.forEach((_, key) => { if (key !== gun) walk(key, key === s.who && cur?.p && s.clock - cur.t < 0.9 ? cur.p : spot[key], dt, 10.5); else walk(key, toField(soon.side, ...soon.rec.shot), dt, 14); }); if (s.clock >= to && !chances[s.idx]) { s.over += dt; if (s.over > 0.5) { s.over = -99; cb.current.onDone(); } } return; }
      const foe = side ? 0 : n0, chase = s.who >= 0 && s.clock > s.held ? sides[side ? 0 : 1].xi.map((x, j) => ({ j, z: x.role === "GK" ? 1e9 : Math.hypot(s.P[foe + j][0] - s.ball[0], s.P[foe + j][1] - s.ball[1]) })).sort((p, q) => p.z - q.z).slice(0, [0, 1, 2][tac[side ? 0 : 1][0]]).map((x) => x.j) : [];
      ([0, 1] as const).forEach((z) => sides[z].xi.forEach((x, j) => { const key = (z ? n0 : 0) + j, still = s.clock <= s.held && s.held - s.clock > 0.8 && s.k < 0, g = still ? home[z][j] : toField(side, ...(z === side ? attacking : defending)(xy[z][j], x.role === "GK", s.v[0], s.v[1], tac[z])), ph = (hash(x.name) % 628) / 100; if (still && key === s.who) return; if (key === gun) { walk(key, toField(soon.side, ...soon.rec.shot), dt, 14); return; }
        if (z !== side && chase.includes(j)) { const q = toAttack(side, s.ball[0], s.ball[1]); walk(key, toField(side, q[0] * 0.95 + (chase.indexOf(j) ? 3 : 0), Math.max(2, q[1] - 2.6)), dt, 9); return; } walk(key, [g[0] + Math.sin(s.clock * 0.5 + ph) * 1.1, g[1] + Math.cos(s.clock * 0.42 + ph * 2) * 1.2], dt, 10); }));
      if (s.clock >= to && !chances[s.idx]) { s.over += dt; if (s.over > 0.5) { s.over = -99; cb.current.onDone(); } }
    };

    /** 몸 — 자리의 변화에서 속력·방향·걸음을 얻고, 지금 하는 일(차기·머리·몸 날리기·세리머니)을 얹는다. */
    const bodies = (dt: number, scale: number): { figs: Fig[]; ball: Scene["ball"] } => {
      const A = s.act, act = new Set<number>(), Q = s.P.map((p) => [...p] as XY), need = 0.62 * scale; if (A) { const o = A.m.side ? n0 : 0, q = A.m.steps[Math.max(0, A.step)]; act.add(o + q.who); if (q.to != null) act.add(o + q.to); } else if (s.who >= 0) act.add(s.who);
      for (let z = 0; z < 2; z++) for (let i = 0; i < Q.length; i++) for (let j = i + 1; j < Q.length; j++) { const dx = Q[j][0] - Q[i][0], dy = Q[j][1] - Q[i][1], d = Math.hypot(dx, dy); if (d >= need) continue; const g = need - d, ux = d < 0.01 ? 0 : dx / d, uy = d < 0.01 ? 1 : dy / d, fi = act.has(i), fj = act.has(j), wi = fi ? (fj ? 0.5 : 0) : fj ? 1 : 0.5; Q[i][0] -= ux * g * wi; Q[i][1] -= uy * g * wi; Q[j][0] += ux * g * (1 - wi); Q[j][1] += uy * g * (1 - wi); }          // 서로 겹치지 않게
      const figs = Q.map((p, i): Fig => {
        const b = s.B[i], sd = sideOf(i), gk = man(i).role === "GK", dx = p[0] - b.x, dy = p[1] - b.y, d = Math.hypot(dx, dy), jump = d > 2.2; b.x = p[0]; b.y = p[1]; if (dt > 0) { if (!jump) b.v += (Math.min(9, d / dt) - b.v) * (1 - Math.exp(-dt * 8)); else b.v = 0; }
        let face = b.v > 0.7 && !gk && !jump && d > 1e-5 ? Math.atan2(dy, dx) : Math.atan2(s.ball[1] - p[1], s.ball[0] - p[0]), fast = 9, z = 0, pose: Pose; const q = cl(b.v / 6.6, 0, 1); b.ph += dt * Math.min(3.1, b.v / (mix(1.35, 3.5, q) * (0.5 + scale * 0.5))) * 6.2832; pose = running(b.v, b.ph); if (gk) pose = ready(pose, 0.55 * (1 - q * 0.6));
        const swingAt = (t: number, to_: XY) => { const [k, u] = swing(t); if (u > 0) { pose = kicking(pose, k, u); face = Math.atan2(to_[1] - p[1], to_[0] - p[0]); fast = 14; } };
        if (A) {
          const mv = A.m, o = mv.side ? n0 : 0, rec = mv.chance.rec, over = A.t - mv.hit; if (sd === mv.side) for (const x of mv.steps) if ((x.kind === "pass" || x.kind === "shot") && o + x.who === i) { const t = A.t - x.at; if (x.kind === "shot" && rec.how === "header") { if (t > -0.36 && t < 0.36) { z = 0.62 * (1 - (t / 0.36) ** 2); pose = { ...pose, lean: mix(-0.2, 0.34, ease((t + 0.12) / 0.24)), leg: [-0.3, -0.15, 0.8, 0.95], arm: [0.7, 0.5, 0.9, 0.6] }; face = Math.atan2(toField(mv.side, 0, 0)[1] - p[1], toField(mv.side, 0, 0)[0] - p[0]); } } else swingAt(t, toField(mv.side, ...x.b)); }
          if (sd !== mv.side && gk && A.t > mv.contact) { const h = Math.atan2(toField(mv.side, ...rec.shot)[1] - p[1], toField(mv.side, ...rec.shot)[0] - p[0]), E = toField(mv.side, rec.end[0], 0.5), side_ = (E[0] - p[0]) * -Math.sin(h) + (E[1] - p[1]) * Math.cos(h), miss = mv.chance.result === "block" || mv.chance.result === "wide", u = ease((A.t - mv.contact - 0.05) / Math.max(0.22, (mv.hit - mv.contact) * 0.95)); face = h; fast = 20;
            if (!miss && (Math.abs(rec.end[0]) > 0.9 || mv.chance.result === "goal")) { const dir = mv.set === "pen" && mv.chance.result === "goal" ? -Math.sign(side_ || 1) : Math.sign(side_ || 1); pose = dive(dir, u); z = Math.max(0, u * cl(rec.end[1] - 0.35, 0, 1.15) - Math.max(0, over) ** 2 * 5); } else pose = { ...ready(pose, 1), arm: [mix(0.45, rec.end[1] > 1.4 ? 2.4 : 1.1, u), mix(0.45, rec.end[1] > 1.4 ? 2.4 : 1.1, u), 0.5, 0.1] }; }
          if (over > 0.2 && mv.chance.result === "goal") { if (sd === mv.side && !gk) { const u = ease((over - 0.2) / 0.4) * (i === o + mv.shooter ? 1 : 0.8); pose = cheer(pose, u, b.ph); if (b.v < 0.8) z = 0.16 * Math.abs(Math.sin(over * 7 + i)) * u; } else if (!gk) pose = { ...pose, lean: 0.2, arm: [pose.arm[0] * 0.3, pose.arm[1] * 0.3, 0.2, 0.1] }; }
        } else if (s.kk && s.kk.i === i) swingAt(s.kk.t - 0.06, s.kk.to);
        b.h += turn(face - b.h) * (1 - Math.exp(-dt * fast)); b.on += ((i === s.who ? 1 : 0) - b.on) * (1 - Math.exp(-dt * 10)); return { x: p[0], y: p[1], z, h: b.h, pose, side: sd, gk, skin: tones.current[i]?.skin ?? TONE.skin, hair: tones.current[i]?.hair ?? TONE.hair, on: b.on, scale };
      }); if (s.kk && (s.kk.t += dt) > 0.6) s.kk = null;
      const own = s.who >= 0 && !s.fly && !(A?.hit) && !(A && A.m.set && A.t < A.m.steps[0].dur), k = Math.max(0, s.who), px = s.ball; s.off += ((own ? 1 : 0) - s.off) * (1 - Math.exp(-dt * 11)); const h = s.B[k]?.h ?? 0, f = s.off * 0.5 * scale, bx = px[0] + Math.cos(h) * f, by = px[1] + Math.sin(h) * f, rr = 0.115 * (0.45 + scale * 0.75), moved = Math.hypot(bx - lastBall[0], by - lastBall[1]); if (moved < 4) s.roll += moved / rr; const dir = moved > 0.002 ? Math.atan2(by - lastBall[1], bx - lastBall[0]) : ballDir; ballDir = dir; lastBall = [bx, by];
      return { figs, ball: { x: bx, y: by, z: s.z * (A?.m.chance.rec.how === "header" ? 0.5 + scale * 0.5 : 1), r: rr, spin: s.roll, dir } };
    };
    let lastBall: XY = [...s.ball] as XY, ballDir = 0;

    /** 카메라가 가야 할 곳 — 흐름은 넓게 공을 따라, 전개는 골문 쪽으로 돌며 다가간다. */
    function aim(): Dir {
      const A = s.act; if (!A) { const x = cl(s.ball[0], tall ? 14 : 25, tall ? PL - 24 : PL - 25); return { ...wide, x: mix(PL / 2, x, tall ? 0.95 : 0.86) - (tall ? 4 : 0), y: PW / 2 + (s.ball[1] - PW / 2) * (tall ? 0.45 : 0.42) + (tall ? 0 : 1.5) }; }
      const mv = A.m, goal = mv.side ? 0 : PL, q = mv.steps[Math.max(0, A.step)], ahead = mv.set && A.step < 1 && mv.steps[1] ? toField(mv.side, ...mv.steps[1].b) : q.kind === "pass" ? toField(mv.side, ...q.b) : s.ball, shot = A.t > mv.contact - 1.1, over = A.t - mv.hit, won = over > 0.35 && mv.chance.result === "goal", S = s.P[(mv.side ? n0 : 0) + mv.shooter];
      if (won) return tall ? { x: S[0] - 2, y: S[1], z: 1, w: 15, el: 26, az: 90 } : { x: S[0], y: S[1], z: 0.6, w: 21, el: 17, az: mv.side ? -34 : 34 };
      const near = mv.set ? 0.5 : shot ? 0.46 : 0.26, x = s.ball[0] + (goal - s.ball[0]) * near, y = s.ball[1] + (ahead[1] - s.ball[1]) * 0.45;
      if (tall) { const w = mv.set === "pen" ? 26 : mv.set ? cl(Math.abs(y - PW / 2) + 24, 30, 46) : shot ? 31 : 40; return { x: mv.side ? Math.max(9, x - 3) : Math.min(PL - 8, x - 2), y: PW / 2 + (y - PW / 2) * 0.62, z: 0, w, el: shot ? 36 : 42, az: 90 }; }
      const w = mv.set === "pen" ? 32 : mv.set ? 44 : shot ? 36 : 48; return { x: mv.side ? Math.max(w * 0.36, x) : Math.min(PL - w * 0.36, x), y: PW / 2 + (y - PW / 2) * 0.55 + 1, z: 0, w, el: shot ? 22 : 27, az: (mv.side ? -1 : 1) * (mv.set === "pen" ? 46 : shot ? 27 : 14) };
    }
    const eyeOf = (c: Dir): Eye3 => { const zoom = 1.35, d = zoom * c.w, a = c.el * RAD, b = c.az * RAD; return { eye: [c.x - Math.sin(b) * Math.cos(a) * d, c.y + Math.cos(b) * Math.cos(a) * d, c.z + Math.sin(a) * d], look: [c.x, c.y, c.z], zoom }; };
    const move = (dt: number) => { const g = aim(); if (calm) { s.cam = g; return; } const A = s.act, e = 1 - Math.exp(-dt * (A ? (A.hit && A.m.chance.result === "goal" ? 2 : 2.5) : 1.5)), c = s.cam; (Object.keys(g) as (keyof Dir)[]).forEach((k) => { c[k] += (g[k] - c[k]) * e; }); };
    /** 골 다시 보기 — 슛한 선수 등 뒤에서, 또는 골문 뒤에서. */
    const replayEye = (R: NonNullable<typeof s.rep>, f: Frame): Eye3 => {
      const P = toField(R.side, ...R.ch.rec.shot), G = toField(R.side, 0, 0), d = [G[0] - P[0], G[1] - P[1]], l = Math.hypot(d[0], d[1]) || 1, ux = d[0] / l, uy = d[1] / l, u = cl((R.t - R.a) / (R.b - R.a), 0, 1), z = tall ? 0.92 : 1.2;
      if (R.eye) { const k = tall ? 9 : 7.5, o = R.ch.rec.end[0] > 0 ? 1 : -1, back = toField(R.side, -o * (tall ? 3.2 : 4.6), -k - 1); return { eye: [back[0], back[1], 3.4 + u * 0.7], look: [mix(P[0], f.ball.x, 0.35), mix(P[1], f.ball.y, 0.35), 1.1 + f.ball.z * 0.3], zoom: z }; }
      const back = 6.4 - u * 1.2, sx = (R.ch.rec.shot[0] > 0 ? -1 : 1) * (tall ? 1.4 : 2.2); return { eye: [P[0] - ux * back - uy * sx, P[1] - uy * back + ux * sx, 2.5 + u * 0.4], look: [mix(P[0], G[0], 0.55), mix(P[1], G[1], 0.55), 1.2], zoom: z };
    };
    const labels = (cam: Cam, figs: Fig[], rep: boolean) => {
      const A = s.act, act = new Set<number>(), keep = A && A.t > A.m.contact - 0.6 && !(A.m.chance.result === "goal" && A.hit) ? (A.m.side ? 0 : n0) + sides[A.m.side ? 0 : 1].xi.findIndex((p) => p.role === "GK") : -1; if (!rep) { if (A) { const o = A.m.side ? n0 : 0, q = A.m.steps[Math.max(0, A.step)]; if (A.hit) act.add(o + A.m.shooter); else { act.add(o + q.who); if (q.to != null) act.add(o + q.to); } } else if (s.who >= 0) act.add(s.who); }
      s.now += 1; if (s.now > s.nearAt) { s.nearAt = s.now + 14; s.near = rep || (A && A.t > A.m.contact) ? [] : figs.map((f, i) => ({ i, d: Math.hypot(f.x - s.ball[0], f.y - s.ball[1]) })).filter((x) => x.d < 15 && !act.has(x.i)).sort((p, q) => p.d - q.d).slice(0, small ? 2 : 4).map((x) => x.i); }
      const put: [number, number][] = [], seen = new Map<number, string>(), pos = figs.map((f) => cam.at(f.x, f.y, f.z + 2.02 * f.scale)); for (const [ids, lv] of [[[...act], "2"], [keep >= 0 ? [keep] : [], "1"], [s.near, "1"]] as [number[], string][]) for (const i of ids) { const [x, y] = pos[i]; if (seen.has(i) || (lv === "1" && put.some(([a, b]) => Math.abs(a - x) < 92 && Math.abs(b - y) < 26))) continue; put.push([x, y]); seen.set(i, lv); }
      pos.forEach(([x, y, k], i) => { const e = tags.current[i]; if (!e) return; const lv = k && x > 10 && x < W - 10 && y > 8 && y < H ? seen.get(i) ?? "" : ""; if (e.dataset.nm !== lv) e.dataset.nm = lv; if (lv || e.dataset.was) { e.style.transform = `translate3d(${cl(x, 46, W - 46).toFixed(1)}px,${Math.max(34, y).toFixed(1)}px,0)`; e.style.zIndex = String(lv === "2" ? 900 : 800); } });
    };
    /** 작은 지도 — 22명의 대형과 두 팀의 수비 라인. */
    const radar = (figs: Fig[], ball: Scene["ball"]) => {
      const el_ = map.current, c = el_?.getContext("2d"); if (!el_ || !c) return; const w = el_.clientWidth, h = el_.clientHeight; if (!w) return; if (el_.width !== Math.round(w * r)) { el_.width = Math.round(w * r); el_.height = Math.round(h * r); } c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h); const P = 5, X = (x: number) => P + (x / PL) * (w - P * 2), Y = (y: number) => P + (y / PW) * (h - P * 2);
      c.strokeStyle = "rgb(255 255 255 / .34)"; c.lineWidth = 1; c.strokeRect(X(0), Y(0), X(PL) - X(0), Y(PW) - Y(0)); c.beginPath(); c.moveTo(X(PL / 2), Y(0)); c.lineTo(X(PL / 2), Y(PW)); c.stroke(); c.beginPath(); c.arc(X(PL / 2), Y(PW / 2), X(9.15) - X(0), 0, 7); c.stroke(); for (const x of [0, PL - 16.5]) c.strokeRect(X(x), Y(13.8), X(16.5) - X(0), Y(54.2) - Y(13.8));
      for (const k of [0, 1] as const) { const b = figs.filter((f) => f.side === k && !f.gk).map((f) => f.x).sort((p, q) => (k ? q - p : p - q)).slice(0, 4); const x = b.reduce((n, v) => n + v, 0) / (b.length || 1); c.globalAlpha = 0.5; c.fillStyle = colors[k]; c.fillRect(X(x) - 0.75, Y(4), 1.5, Y(PW - 4) - Y(4)); c.globalAlpha = 1; }
      for (const f of figs) { c.beginPath(); c.arc(X(f.x), Y(f.y), f.on > 0.4 ? 3.6 : 2.7, 0, 7); c.fillStyle = colors[f.side]; c.fill(); c.lineWidth = 0.8; c.strokeStyle = f.on > 0.4 ? "#fff" : "rgb(0 0 0 / .6)"; c.stroke(); } c.beginPath(); c.arc(X(ball.x), Y(ball.y), 2.1, 0, 7); c.fillStyle = "#fff"; c.fill(); c.strokeStyle = "#000"; c.stroke();
    };
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000) * rate.current; last = now; let rep: Frame | null = null, dir: Eye3 | null = null;
      if (s.over > -9) {
        if (ctl.current.skip) { ctl.current.skip = false; if (s.act) leave(); }
        else if (s.rep) { const R = s.rep, c0 = s.act!.m.contact; R.t += dt * (R.t > c0 - 0.12 && R.t < R.hit + 0.1 ? 0.26 : R.t > R.hit ? 0.5 : 0.62); if (R.t >= R.b) leave(); else { const i = s.film.findIndex((f) => f.t >= R.t), b = s.film[Math.max(1, i)] ?? s.film[s.film.length - 1], a = s.film[Math.max(0, i - 1)], u = cl((R.t - a.t) / Math.max(1e-4, b.t - a.t), 0, 1); rep = { t: R.t, ball: { ...b.ball, x: mix(a.ball.x, b.ball.x, u), y: mix(a.ball.y, b.ball.y, u), z: mix(a.ball.z, b.ball.z, u), r: 0.13 }, figs: b.figs.map((f, k) => ({ ...f, x: mix(a.figs[k].x, f.x, u), y: mix(a.figs[k].y, f.y, u), z: mix(a.figs[k].z, f.z, u), scale: 1.08, on: 0 })) }; dir = replayEye(R, rep); } }
        else { if (s.act) acting(dt); else idle(dt); move(dt); }
      }
      s.party = Math.max(0, s.party - dt * 0.16); dir ??= eyeOf(s.cam); const k = (1.35 * W) / Math.max(1, Math.hypot(...dir.eye.map((v, i) => v - dir!.look[i]))), scale = cl((small ? 31 : 43) / (k * 1.83), 1.12, small ? 2.1 : 1.75), live = bodies(rep ? 0 : dt, scale); if (s.act && !s.rep) s.film.push({ t: s.act.t, figs: live.figs, ball: live.ball }); const now_ = rep ?? { t: 0, ...live };
      const A = s.act, gold: [number, number, number] = [1, 0.84, 0.42], white: [number, number, number] = [1, 1, 1], rings = [] as Scene["rings"]; if (A?.hit && !rep) for (const d of [0, 0.22, 0.44]) { const u = (s.since * (A.m.chance.result === "goal" ? 0.8 : 1.6) - d) / 1.1; if (u > 0 && u < 1) rings.push({ p: A.m.chance.result === "goal" ? toField(A.m.side, A.m.steps[A.m.steps.length - 1].b[0], -0.4) : s.trails[s.trails.length - 1]?.b ?? s.ball, r: 0.8 + u * 8, k: (1 - u) * 0.8, c: A.m.chance.result === "goal" ? gold : white }); }
      const N = s.note; if (N && N.e.kind !== "offside") for (const d of [0, 0.3]) { const u = (N.t - d) / 1.1; if (u > 0 && u < 1) rings.push({ p: N.p, r: 0.8 + u * 7, k: (1 - u) * 0.9, c: N.e.kind === "foul" ? [1, 0.8, 0.3] : kits[N.e.side].glow }); }
      const scene: Scene = { figs: now_.figs, ball: now_.ball, t: now / 1000, party: s.party, side: N ? N.e.side : 0, rings, line: N && N.e.kind === "offside" ? { x: N.x, k: ease(N.t / 0.25) * (1 - ease((N.t - 1.7) / 0.5)), c: [0.55, 0.85, 1] } : null,
        ribbons: rep ? [] : s.trails.map((t) => ({ a: t.a, b: t.b, u: t.u, lift: t.lift, w: (t.tone === "shot" ? 0.2 : 0.13) * scale, c: t.tone === "shot" ? gold : white, k: t.tone === "old" ? 0.16 : t.tone === "shot" ? 0.85 : 0.5 })) };
      const cam = camera(dir, W, H); if (g3?.lost()) { g3 = null; cancelAnimationFrame(raf); setTimeout(() => setSize(([a, b]) => [a, b]), 60); return; }
      if (g3) { g3.draw(scene, dir); labels(cam, now_.figs, !!rep); } else if (c2) { const e = { x: PL / 2, y: PW / 2, w: tall ? Math.max(75, (W / H) * 112) : Math.max(100, (W / H) * 57) }, k2 = lens(tall, e, W, H); flat(c2, k2, tall, r, colors, s.trails, now_.figs, now_.ball); labels({ ...k2, at: (x, y, z) => k2.at(...world(tall, x, y), z) }, now_.figs, false); }
      radar(now_.figs, now_.ball); raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick); return () => { cancelAnimationFrame(raf); g3?.free(); };
  }, [size, sides, xy, kits, colors, names, chances, show, home, log, from, to, seed, n0, only, tape, ctl, bar]);
  return (
    <div className={m.pitch} ref={box}>
      <div ref={host} className={m.field} aria-hidden="true" />
      {cast.flatMap((s, k) => s.xi.map((p, i) => <span key={`${k}${i}${p.name}`} className={m.who} data-side={k} ref={(e) => { tags.current[(k ? n0 : 0) + i] = e; }}><span><Face club={p.club} league={p.league} name={p.name} color={colors[k]} size={26} /><b>{surname(p.name)}</b></span></span>))}
      <canvas ref={map} className={m.radar} aria-hidden="true" />
    </div>
  );
}
