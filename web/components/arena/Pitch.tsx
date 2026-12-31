"use client";
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import type { Chance, Ev, Side } from "@/lib/arena/engine";
import { flat, lens, world, type Trail } from "@/lib/arena/ground";
import { human, numbers, tags as badges } from "@/lib/arena/human";
import { light, whistle, type Kit } from "@/lib/arena/kit";
import { blend, body, build, cheer, dive, dribble, faces, follow, gait, look, low, perform, ready, type Act as Do, type Body, type Pose } from "@/lib/arena/motion";
import { ledText, stage3, type Eye3, type Fig, type Scene } from "@/lib/arena/pitch3d";
import { attacking, datesOf, defending, endOf, lineOf, moveOf, PL, PW, setPlaces, toAttack, toField, verdict, type Date_, type Move, type XY } from "@/lib/arena/play";
import { flowOf, retime, seatAt, secAt, turnAt, type Flow } from "@/lib/arena/flow";
import { actsAt, beatsOf, DIP, holder, index, logged, NEXT, reel, SHIFT, shown, solo, stepActs, WHISTLE, type Beat, type Cut } from "@/lib/arena/reel";
import { hash, rng, weighted } from "@/lib/arena/rng";
import { play as play_ } from "@/lib/arena/sfx";
import { tacOf } from "@/lib/arena/tactics";
import { toneOf, TONE, type Tone } from "@/lib/arena/tone";
import { BLOW, crew, guide, LAST, signal, type Call, type Ref } from "@/lib/arena/refs";
import { camera, ease, type Cam } from "@/lib/cam";
import { KIND } from "@/lib/arena/sim";
import { moveFrom, type Tape } from "@/lib/arena/v3";
import { surname } from "@/lib/names";
import { LINE } from "@/lib/xi";
import { inkOn } from "../player/format";
import { spread } from "../v2/field";
import { Face } from "../v2/kit";
import m from "./match.module.css";

// 경기 — 관절이 있는 선수 22명이 야간 경기장에서 뛴다(lib/arena/pitch3d). 시계가 흐르는 동안은 공을 따라가고, 기회가 나면 카메라가 들어가 전개부터 슛까지 이어 보여 준다. 골은 다른 자리에서 느리게 한 번 더.
// 기록(tape)이 있으면 한 반을 몇 개의 대목으로 보여 준다(lib/arena/reel). 대목은 킥오프 · 뺏은 공 · 멈춘 공에서 시작해 슛 · 휘슬 · 나간 공 · 뺏긴 공에서 끝나고, 그 안의 22명은 lib/arena/flow 가 만든 표를 읽는다. 골과 큰 기회는 대목의 끝에서 그대로 장면으로 이어진다(끊지 않는다).
// 대목과 대목 사이에는 시계가 흐르는 화면 전환이 들어간다(그동안 있었던 일 한 줄은 Play 가 적는다). 기록이 없으면 자리(공 위치와 전술에 따른 대형)로 걸어간다.
// 몸이 그 자리까지 어떻게 움직이나(관성 · 걸음 · 차기 · 태클 · 공 다루기)는 lib/arena/motion.
export type Say = { tag: string; ko: string; side: 0 | 1; step: number };
export type Ctl = { skip: boolean };
type Cb = { /** sec = 기록의 몇 초까지 보여 줬나(기록이 있을 때) */ onMin: (m: number, sec: number) => void; /** 시계가 건너뛰는 동안 — 기록의 a~b 초. null = 끝남 */ onGap: (g: { a: number; b: number } | null) => void; /** 전반 · 경기 종료 휘슬 */ onEnd: () => void; onAct: (m: Move | null) => void; onSay: (s: Say) => void; onHit: (c: Chance) => void; onReplay: (c: Chance | null) => void; onSeen: (n: number) => void; /** 휘슬 — 파울 · 오프사이드. null = 끝남 */ onCall: (e: Ev | null) => void; onDone: () => void };
type Touch = { t: number; side: 0 | 1; i: number; push: number; shot?: Chance; ev?: Ev };
type Dir = { x: number; y: number; z: number; w: number; el: number; az: number };          // 보는 곳 · 화면 너비에 담기는 거리(m) · 내려다보는 각 · 옆으로 돈 각
type Frame = { t: number; figs: Fig[]; crew: Fig[]; ball: Scene["ball"] };
const FACE = ["#b98a6a", "#8a5d43", "#d3a585"].map(light);
/** 멈춘 공으로 여는 대목의 첫 줄. */
const OPEN: Partial<Record<number, [string, string]>> = { [KIND.kick]: ["KICK OFF", "킥오프"], [KIND.corner]: ["CORNER", "코너킥"], [KIND.free]: ["FREE KICK", "프리킥"], [KIND.goalkick]: ["GOAL KICK", "골킥"], [KIND.throw]: ["THROW-IN", "스로인"], [KIND.pen]: ["PENALTY", "페널티킥"] };
const PACE = 3.3, BEAT = 3.9, NONE: Cut[] = [], cl = (v: number, p: number, q: number) => Math.max(p, Math.min(q, v)), mix = (a: number, b: number, u: number) => a + (b - a) * u, RAD = Math.PI / 180, turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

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
/** 킥오프 때 두 팀이 선 자리(경기장 m). */
function seats(xy: [[number, number][], [number, number][]]): XY[][] {
  return ([0, 1] as const).map((s) => { const by = new Map(spread(xy[s].map(([x, y], i) => ({ x, y, i })), 21).map((p) => [p.i, p])); return xy[s].map((_, i) => { const p = by.get(i) ?? { x: 50, y: 50 }, own = 3.7 + (Math.max(0, 87 - p.y) / 70) * 44.6; return toField(s, ((p.x - 50) / 50) * 32, PL - own); }); });
}
export type PitchProps = { sides: [Side, Side]; xy: [[number, number][], [number, number][]]; kits: [Kit, Kit]; colors: [string, string]; names: [string, string]; chances: Chance[]; evs: Ev[]; show: Set<Chance>; poss: number; /** 이 반이 시작할 때의 점수 */ score?: [number, number]; from: number; to: number; /** 이어 볼 분 */ start: number; seed: number; speed: number; /** 장면만 잇달아 */ only?: boolean; /** 엔진 v3 의 기록 — 있으면 자리와 전개를 전부 여기서 읽는다 */ tape?: Tape; ctl: MutableRefObject<Ctl>; bar: MutableRefObject<HTMLElement | null>; on: Cb };
export default function Pitch({ sides, cast = sides, xy, kits, colors, names, chances, evs, show, poss, score, from, to, start, seed, speed, only, tape, ctl, bar, on }: PitchProps & { /** 지금 뛰는 두 팀 — 교체가 있으면 이름과 피부색만 여기서 */ cast?: [Side, Side] }) {
  const men = useRef(cast); men.current = cast;
  const no = useMemo(() => sides.map((x) => numbers(x.xi.map((p) => p.role))), [sides]), shirts = useRef<() => void>(() => {});
  const box = useRef<HTMLDivElement>(null), host = useRef<HTMLDivElement>(null), tags = useRef<(HTMLSpanElement | null)[]>([]), map = useRef<HTMLCanvasElement>(null), cb = useRef(on), evr = useRef(evs), rate = useRef(1), tones = useRef<Tone[]>([]), begin0 = useRef(start), [size, setSize] = useState<[number, number]>([0, 0]); cb.current = on; evr.current = evs; rate.current = speed;
  const n0 = sides[0].xi.length, home = useMemo(() => seats(xy), [xy]), s0 = score?.[0] ?? 0, s1 = score?.[1] ?? 0, clips = useMemo(() => (!tape ? NONE : only ? solo(tape, chances) : reel(tape, chances, show, evs, from, [s0, s1])), [tape, only, chances, show, evs, from, s0, s1]), log = useMemo(() => tape ? [] : touches(sides, chances.filter((c) => !show.has(c)), evs, poss, from, to, seed), [sides, chances, evs, show, poss, from, to, seed, tape]);
  type Act = { m: Move & { t0?: number; rate?: number }; t: number; /** 대목 안에서 이 장면이 시작한 화면 시각(대목이 없으면 −1) */ T0: number; dates: Map<number, Date_[]>; set: ReturnType<typeof setPlaces> | null; /** 옆에서 올리는 프리킥을 막아선 둘 */ two: [number, XY][]; step: number; hit: boolean };
  const st = useRef<null | { P: XY[]; B: Body[]; clock: number; min: number; idx: number; k: number; held: number; who: number; ball: XY; z: number; roll2: number; fly: null | { a: XY; to: number; p: XY | null; t: number; dur: number; lift: number }; v: XY; act: null | Act; cam: Dir; over: number; trails: Trail[]; since: number; ball4: 0 | 1; off: number; wait: number; kk: { i: number; t: number; to: XY } | null; note: { e: Ev; i: number; t: number; p: XY; x: number } | null; film: Frame[]; rep: { t: number; ch: Chance; a: number; b: number; hit: number; side: 0 | 1; eye: number } | null; party: number; led: number; now: number; near: number[]; nearAt: number; /** 기록의 몇 초 · 지금 대목과 그 안의 화면 시각 · 다음 대목의 차례 · 대목 끝에서 이어질 장면 */ sec: number; f: Flow | null; cut: Cut | null; tv: number; at: number; next: { m: Act["m"]; at: number } | null; beat: number; /** 대목 사이 — go = 다음 대목을 여는 때, T = 전환이 끝나는 때 */ roll: { t: number; a: number; b: number; at: number; T: number; done: boolean; big: boolean; go: () => void } | null; /** 흔들림 — 공을 다룰 때는 0 */ sway: number[]; pose: (Pose | null)[]; /** 공 — 누구 것(100+ = 그 선수에게 가는 중) · 몸에서 떨어진 만큼 */ own: number; from: XY; mix: number; land: { to: number; u: number; end: XY; head: boolean } | null; still: boolean; hold: number; poss: 0 | 1; shot: { ch: Chance; side: 0 | 1; set: Move["set"]; t: number; dur: number } | null; tt: number; live: Omit<Frame, "t"> | null; refs: Ref[]; blown: boolean }>(null);
  useEffect(() => { const el = box.current; if (!el) return; const f = () => setSize((p) => (p[0] === el.clientWidth && p[1] === el.clientHeight ? p : [el.clientWidth, el.clientHeight])), ro = new ResizeObserver(f); f(); ro.observe(el); return () => ro.disconnect(); }, []);
  useEffect(() => { let on_ = true; tones.current = cast.flatMap((s) => s.xi.map(() => TONE)); cast.forEach((s, k) => s.xi.forEach((p, i) => void toneOf(p.photo).then((t) => { if (on_) tones.current[(k ? n0 : 0) + i] = t; }))); shirts.current(); return () => { on_ = false; }; }, [cast, n0]);
  useEffect(() => {
    const [W, H] = size, el = host.current, root = box.current; if (!W || !H || !el || !root) return;
    // 캔버스는 틀 때마다 새로 — 놓아 준 WebGL 은 같은 캔버스에서 다시 열 수 없다. WebGL2 가 없으면 위에서 본 그림으로
    const make = () => { const c = document.createElement("canvas"); el.replaceChildren(c); return c; };
    let cv = make(); const r = Math.min(W < 640 ? 2 : 1.75, window.devicePixelRatio || 1); const black = whistle(kits), g3_ = stage3(cv, kits, [light(colors[0]), light(colors[1])], black); let g3 = g3_, gone = false; if (!g3) cv = make(); const c2 = g3 ? null : cv.getContext("2d");
    const tall = W < H * 1.1, small = W < 640, calm = matchMedia("(prefers-reduced-motion: reduce)").matches, inks: [string, string] = [inkOn(colors[0]), inkOn(colors[1])], font = getComputedStyle(root).getPropertyValue("--font-display") || "sans-serif";
    if (g3) { g3.size(W, H, r); g3.board(ledText(names, colors, inks, font)); shirts.current = () => { if (!gone) g3_!.tags(badges(men.current.flatMap((x, k) => x.xi.map((p, i) => ({ no: no[k][i], name: surname(p.name) }))), font)); }; shirts.current(); void human().then((m_) => { if (!gone && !g3_!.lost()) g3_!.wear(m_); }); } else { cv.width = Math.round(W * r); cv.height = Math.round(H * r); }
    const tac = [tacOf(sides[0]), tacOf(sides[1])], wide: Dir = tall ? { x: PL / 2, y: PW / 2, z: 0, w: tape ? 35 : 50, el: tape ? 41 : 47, az: 90 } : { x: PL / 2, y: PW / 2 + 1, z: 0, w: tape ? 36 : 58, el: tape ? 18.5 : 33, az: 0 }, LENS = tall ? 1.35 : 2.1, beats: Beat[] = tape ? beatsOf(tape, chances) : [], when = new Map(beats.flatMap((e) => (e.chance ? [[e.chance, e.b] as const] : []))), staged = new Set(clips.map((c) => c.ch).filter(Boolean)), acts: Do[] = []; let raf = 0, last = performance.now(), lastBall: XY = [PL / 2, PW / 2], ballDir = 0, off: XY = [0, 0];
    const ix_ = tape ? index(tape, chances) : null!; const s = (st.current ??= { P: home.flat().map((p) => [...p] as XY), B: home.flat().map((p, i) => body(p[0], p[1], i < n0 ? 0 : Math.PI, hash(sides[i < n0 ? 0 : 1].xi[i < n0 ? i : i - n0].name))), clock: Math.max(from - 1, begin0.current), min: Math.max(from - 1, begin0.current), idx: chances.filter((c) => c.min < begin0.current).length, k: log.findLastIndex((x) => x.t <= begin0.current), held: 0, who: 0, ball: [PL / 2, PW / 2], z: 0, roll2: 0, fly: null, v: [0, 60], act: null, cam: { ...wide }, over: 0, trails: [], since: 0, ball4: 0, off: 0, wait: 0, kk: null, note: null, film: [], rep: null, party: 0, led: -1, now: 0, near: [], nearAt: 0, sec: 0, f: null, cut: null, tv: 0, at: 0, next: null, beat: -1, roll: null, sway: home.flat().map(() => 1), pose: home.flat().map(() => null), own: -1, from: [0, 0], mix: 9, land: null, still: false, hold: 0, poss: 0, shot: null, tt: 0, live: null, refs: crew(), blown: false });
    const roles = sides.flatMap((x) => x.xi.map((q) => q.role)), left = s.B.map((b, i) => (roles[i] === "LB" || roles[i] === "LW" ? b.seed % 10 < 7 : b.seed % 10 < 2)), sizes = s.B.map((b, i) => build(roles[i], b.seed)), hairs = s.B.map((b) => ({ vol: [0.0005, 0.004, 0.007, 0.011, 0.016][(b.seed >>> 6) % 5], stub: [0, 0, 0.18, 0.4, 0.62][(b.seed >>> 9) % 5] })), late_ = s.B.map((b) => ((b.seed >> 4) % 100) / 100 * 0.44 - 0.22), two: XY = [0, 0];
    /** 자리가 바뀐 뒤(장면이 넘어감) — 몸을 그 자리에 세운다. 대목의 표가 있으면 그때의 속력으로 이미 달리고 있게. */
    const plant = (f: Flow | null = null) => s.B.forEach((b, k) => { const p = s.P[k]; b.x = b.tx = p[0]; b.y = b.ty = p[1]; b.vx = b.vy = b.hv = b.ax = b.near = 0; if (f) { seatAt(f, s.tv + 0.1, k, two); b.vx = cl((two[0] - p[0]) / 0.1, -8, 8); b.vy = cl((two[1] - p[1]) / 0.1, -8, 8); } b.sp = Math.hypot(b.vx, b.vy); b.h = b.sp > 2.6 ? Math.atan2(b.vy, b.vx) : Math.atan2(s.ball[1] - p[1], s.ball[0] - p[0] || 1e-3); s.pose[k] = null; s.own = -1; s.from = [0, 0]; s.mix = 9; off = [0, 0]; if (k === s.B.length - 1) guide(s.refs, s.P, n0, s.ball, s.poss, null, -1); });
    if (begin0.current > from && s.idx) cb.current.onSeen(s.idx);
    const led = (k: number) => { if (s.led === k || !g3) return; s.led = k; g3.board(ledText(names, colors, inks, font, k < 0 ? undefined : (k as 0 | 1))); }; s.led = -1;
    const kick = (side: 0 | 1) => { s.P = home.flat().map((p) => [...p] as XY); const xi = sides[side].xi, i = Math.max(0, xi.findIndex((p) => p.role === "ST" || p.role === "AM")); s.P[(side ? n0 : 0) + i] = toField(side, 0, PL / 2 + 0.8); s.who = (side ? n0 : 0) + i; s.ball = [PL / 2, PW / 2]; s.fly = null; const nx = chances[s.idx]; s.held = Math.max(s.clock + 0.7, Math.min(s.clock + 3, (nx?.min ?? 99) - 1.8)); s.v = [0, 58]; s.land = null; s.shot = null; acts.length = 0; plant(); };
    const say = (x: Say) => cb.current.onSay(x), sideOf = (k: number): 0 | 1 => (k >= n0 ? 1 : 0), man = (k: number) => men.current[sideOf(k)].xi[k - (sideOf(k) ? n0 : 0)];
    const pass = (to_: number, p: XY | null = null, v = 24, lift = 0) => { const q = p ?? s.P[to_]; if (s.who >= 0) s.kk = { i: s.who, t: 0, to: [...q] as XY }; const far = Math.hypot(q[0] - s.ball[0], q[1] - s.ball[1]); s.fly = { a: [...s.ball] as XY, to: to_, p, t: 0, dur: cl(far / v, 0.26, 0.9), lift: lift || (far > 24 ? far * 0.055 : 0) }; };
    if (tape) {                                                                                         // 처음이면 첫 대목(이어 보기면 그 분 뒤의 대목), 교체로 기록이 새로 왔으면 지금 대목 다음부터 — 지금 대목은 지시가 들어간 시각보다 늘 앞이라 그대로 이어 간다
      if (s.cut) s.at = clips.findIndex((c) => c.a > s.cut!.a + 0.01); else if (begin0.current > from) s.at = clips.findIndex((c) => (c.ch ? c.ch.min >= begin0.current : c.b / 60 + 1 >= begin0.current)); if (s.at < 0) s.at = clips.length; if (s.roll) { s.roll = null; cb.current.onGap(null); } if (!s.act && !s.f) kick(beats[0]?.side ?? 0);
    } else if (s.k < 0 && !s.act) kick(log[0]?.side ?? 0); else if (begin0.current > from) { const x = log[Math.max(0, s.k)]; s.who = (x.side ? n0 : 0) + x.i; s.ball = [...s.P[s.who]] as XY; }

    /** 한 선수를 목표로 — 약속이 있으면 그 시각에 정확히, 없으면 대형의 자리로 걸어간다. */
    const walk = (k: number, target: XY, dt: number, top: number) => { const p = s.P[k], dx = target[0] - p[0], dy = target[1] - p[1], d = Math.hypot(dx, dy); if (d < 0.05) return; const v = Math.min(top, d * 2.6), u = Math.min(1, (v * dt) / d); p[0] += dx * u; p[1] += dy * u; };
    /** 22명을 대목의 표대로 — 공을 다루지 않는 선수만 제자리에서 조금씩 움직인다(가만히 서 있는 사람은 없다). skip 은 따로 움직이는 골키퍼. */
    const seat = (f: Flow, tv: number, dt: number, skip = -1) => { const e = 1 - Math.exp(-dt * 5); s.P.forEach((p, k) => { if (k === skip) return; seatAt(f, tv, k, p); const b = s.B[k], key = k === s.who || k === s.land?.to || acts.some((a) => a.i === k && Math.abs(a.t) < 0.6), w = (s.sway[k] += ((key ? 0 : roles[k] === "GK" ? 0.5 : 1) - s.sway[k]) * e); if (w < 0.01) return; p[0] += w * (0.28 * Math.sin(s.tt * 1.05 + b.seed) + 0.5 * b.near * Math.sin(s.tt * 2.5 + b.seed * 2)); p[1] += w * (0.28 * Math.cos(s.tt * 0.86 + b.seed * 3) + 0.5 * b.near * Math.cos(s.tt * 2.2 + b.seed)); }); };
    /** 슛 뒤의 공. */
    const spill = (side: 0 | 1, res: Chance["result"], gx: number, y: number, over: number): XY | null => (res === "save" ? (over < 0.7 ? toField(side, gx + Math.sign(gx || 1) * over * 3, 0.9 + over * 4.5) : toField(side, gx + Math.sign(gx || 1) * 2.1, 4)) : res === "post" ? toField(side, gx - Math.sign(gx) * over * 4, Math.min(13, over * 13)) : res === "block" ? toField(side, gx + over * 5, y + over * 5) : null);
    /** 이 슛의 전개 — 기록에서(못 찾으면 자리와 결과로 지어서). */
    const moveOn = (ch: Chance): Act["m"] => { const n3 = tape ? tape.shots.findIndex((x) => ch.rec.id === `${x.side}-${Math.round(x.t * 10)}`) : -1; return tape && n3 >= 0 ? moveFrom(tape, ch, n3, men.current, verdict(ch), endOf(ch)) : moveOf(ch, sides[ch.side], xy[ch.side], seed); };
    const flash = () => { root.dataset.cut = ""; void root.offsetWidth; root.dataset.cut = "1"; };
    /** 장면을 연다 — T0 이 있으면 지금 보던 대목에서 끊지 않고, 없으면(페널티 · 직접 프리킥 · 기록이 없는 경기) 자리를 잡은 데서. */
    const begin = (ch: Chance, mv = moveOn(ch), T0 = -1) => {
      const live3 = T0 >= 0, set = mv.set === "pen" || mv.set === "freekick" || (mv.set && mv.t0 == null) ? setPlaces(mv, sides[ch.side], sides[ch.side ? 0 : 1], xy[ch.side], xy[ch.side ? 0 : 1]) : null, dt_ = tac[ch.side ? 0 : 1];
      s.act = { m: mv, t: calm ? Math.max(0, mv.hit - 0.01) : live3 ? s.tv - T0 : 0, T0, dates: datesOf(mv, (by) => lineOf(by, dt_)), set, two: [], step: -1, hit: false }; if (!live3) { s.f = null; s.cut = null; } s.next = null; s.fly = null; s.shot = null; s.ball4 = mv.side; s.film = []; hush(); s.kk = null;
      const o = mv.side ? n0 : 0, d = mv.side ? 0 : n0, [bx, by] = mv.steps[0].b; s.v = [bx, by]; if (live3) {
        if (mv.set === "cross" && s.act.t < 0.2) { const G = toField(mv.side, Math.sign(bx) * 2.5, 0), u = [G[0] - s.ball[0], G[1] - s.ball[1]], l = Math.hypot(u[0], u[1]) || 1; s.act.two = sides[mv.side ? 0 : 1].xi.map((x, i) => ({ k: d + i, z: x.role === "GK" ? 1e9 : Math.hypot(s.P[d + i][0] - s.ball[0], s.P[d + i][1] - s.ball[1]) })).sort((p, q) => p.z - q.z).slice(0, 2).map(({ k }, i) => [k, [s.ball[0] + (u[0] * 9.15 - u[1] * (i - 0.5) * 0.9) / l, s.ball[1] + (u[1] * 9.15 + u[0] * (i - 0.5) * 0.9) / l]]); s.act.two.forEach(([k, p]) => { s.P[k] = [...p] as XY; }); plant(); }
        cb.current.onAct(mv); return;                                                                      // 기록된 그 순간의 자리에서 그대로
      }
      s.land = null; acts.length = 0; s.trails = [];
      if (set) { set.att.forEach((p, i) => { s.P[o + i] = toField(mv.side, ...p); }); set.def.forEach((p, i) => { s.P[d + i] = toField(mv.side, ...p); }); s.ball = toField(mv.side, ...mv.steps[0].b); s.P[o + mv.steps[0].who] = toField(mv.side, bx + (bx > 0 ? 1.4 : -1.4), by + 3); }                              // 멈춘 공은 자리를 잡은 데서 시작
      let cut = !!set; if (!cut) {                                                                                                   // 반대쪽에서 막 넘어온 공 — 대형이 너무 멀면 자리를 잡은 데서 시작한다(하이라이트가 넘어가듯)
        const goal: XY[] = s.P.map((_, k) => { const z = sideOf(k), i = k - (z ? n0 : 0); return toField(mv.side, ...(z === mv.side ? attacking : defending)(xy[z][i], sides[z].xi[i].role === "GK", bx, by, tac[z])); }), far = goal.map((g, k) => Math.hypot(g[0] - s.P[k][0], g[1] - s.P[k][1])).sort((p, q) => p - q)[Math.floor(goal.length * 0.6)];
        if (far > 7) { s.P = goal; s.P[o + mv.steps[0].who] = toField(mv.side, bx, by); s.ball = toField(mv.side, bx + (bx > 0 ? -7 : 7), by + 5); cut = true; }
      }
      root.dataset.cut = ""; if (cut) { flash(); s.cam = aim(); plant(); }
      cb.current.onAct(mv);
    };
    const leave = () => { const A = s.act; if (!A) return; s.shot = null; s.land = null; s.still = false; const ch = A.m.chance; if (!A.hit) { A.hit = true; cb.current.onHit(ch); } if (s.rep) cb.current.onReplay(null); s.rep = null; s.film = []; s.act = null; s.trails = []; s.idx += 1; s.party = 0; led(-1); root.dataset.cut = ""; const other = (ch.side ? 0 : 1) as 0 | 1;
      if (tape) { s.clock = Math.max(s.clock, clockAt(when.get(ch) ?? ch.min * 60)); if (s.cut && ch.result !== "goal") { s.tv = Math.max(s.tv, s.cut.len); if (s.f) s.beat = s.f.j0 + turnAt(s.f, s.tv); } else { s.f = null; s.cut = s.cut ?? null; } }
      if (ch.result === "goal") { kick(other); s.cam = { ...wide }; flash(); } else if (!tape) { const g = sides[other].xi.findIndex((p) => p.role === "GK"); s.who = -1; s.held = s.clock + 1.6; pass((other ? n0 : 0) + Math.max(0, g)); s.who = (other ? n0 : 0) + Math.max(0, g); }
      s.k = log.findLastIndex((x) => x.t <= s.clock); cb.current.onAct(null); cb.current.onSeen(s.idx); };

    /** 전개 — 토막마다 공을 옮기고, 약속이 없는 선수는 대형을 따라 움직인다. */
    const acting = (dt: number) => {
      const A = s.act!, mv = A.m, slow = A.t > mv.contact - 0.1 && A.t < mv.contact + 0.14 ? 0.45 : 1; A.t += dt * slow; const t = A.t, f = A.T0 >= 0 ? s.f : null; if (f) { s.tv = A.T0 + t; s.sec = Math.min(when.get(A.m.chance) ?? 1e9, secAt(f, s.tv)); s.clock = Math.max(s.clock, clockAt(s.sec)); minute(); } const side = mv.side, o = side ? n0 : 0, d = side ? 0 : n0, other = (side ? 0 : 1) as 0 | 1, def = sides[other].xi, rec = mv.chance.rec;
      const i = Math.max(0, mv.steps.findLastIndex((x) => t >= x.at)), q = mv.steps[i], u = cl((t - q.at) / q.dur, 0, 1), aim_ = i === mv.steps.length - 2 && rec.how === "header" ? 1.95 : 0; if (i !== A.step) { if (q.kind === "start" && !mv.set) s.fly = { a: [...s.ball] as XY, to: o + q.who, p: toField(side, ...q.b), t: 0, dur: q.dur, lift: 0 }; else if (q.kind !== "start") s.fly = null; A.step = i; say({ tag: q.tag, ko: q.ko, side, step: i }); }
      const w = q.kind === "pass" || q.kind === "shot" ? 1 - (1 - u) ** 1.35 : u, at: XY = [q.a[0] + (q.b[0] - q.a[0]) * w, q.a[1] + (q.b[1] - q.a[1]) * w], B = toField(side, ...at), endZ = mv.chance.result === "block" ? 0.4 : rec.end[1]; s.z = q.kind === "shot" ? mix(rec.how === "header" ? 1.95 : 0, endZ, w) + q.lift * 1.6 * w * (1 - w) : q.lift * 4 * w * (1 - w) + aim_ * w;
      if (q.kind === "start") { if (mv.set) s.ball = toField(side, ...q.b); else { const v = ease(u), f = s.fly?.a ?? s.ball, p = toField(side, ...q.b); s.ball = [f[0] + (p[0] - f[0]) * v, f[1] + (p[1] - f[1]) * v]; } } else s.ball = B;
      s.who = q.kind === "shot" ? -1 : q.kind === "pass" ? (u >= 1 ? o + (q.to ?? 0) : -1) : t < q.at + q.dur * 0.6 && q.kind === "start" && !mv.set && !tape ? -1 : o + q.who; s.poss = side; s.still = !!mv.set && t < mv.steps[0].dur; s.hold = 0;
      s.land = q.kind === "shot" && t < mv.hit ? { to: -1, u: w, end: B, head: false } : q.kind === "pass" && u < 1 && q.to != null ? { to: o + q.to, u: w, end: toField(side, ...q.b), head: aim_ > 0 } : null; if (f) actsAt(f, s.tv, left, acts, lastOf(f, mv.chance)); else stepActs(mv, t, o, left, acts); s.shot = t > mv.contact ? { ch: mv.chance, side, set: mv.set, t: t - mv.contact, dur: mv.hit - mv.contact } : null;
      s.trails = mv.steps.slice(0, i + 1).filter((x) => x.kind === "pass" || x.kind === "shot").map((x, k, l) => ({ a: toField(side, ...x.a), b: toField(side, ...x.b), u: k === l.length - 1 && x === q ? w : 1, lift: x.lift, tone: x.kind === "shot" ? "shot" : x === q ? "now" : "old" } as Trail)).slice(-2);
      const [bx, by] = q.kind === "start" ? q.b : at, e = 1 - Math.exp(-dt * 2.4); s.v = [s.v[0] + (bx - s.v[0]) * e, s.v[1] + (Math.max(4, by) - s.v[1]) * e];
      if (t >= mv.hit && !A.hit) { A.hit = true; s.since = 0; say({ ...mv.end, side, step: mv.steps.length }); cb.current.onHit(mv.chance); if (mv.chance.result === "goal") { s.party = 1; led(side); } }
      const over = t - mv.hit, res = mv.chance.result, shotOn = t > mv.contact, gx = mv.steps[mv.steps.length - 1].b[0];
      if (over > 0) { s.since = over; s.z = Math.max(0, endZ - 4.9 * over * over); s.ball = spill(side, res, gx, at[1], over) ?? s.ball; }
      const bp = s.ball, press = def.map((x, k) => ({ k, z: x.role === "GK" ? 1e9 : Math.hypot(s.P[d + k][0] - bp[0], s.P[d + k][1] - bp[1]) })).sort((p, q_) => p.z - q_.z).slice(0, tac[other][0] === 2 ? 2 : 1).map((x) => x.k), gapTo = [4.6, 3.1, 2.3][tac[other][0]];                // 강한 압박은 둘이, 낮은 압박은 떨어져서
      const live3 = f != null && (over < 0 || res !== "goal"); if (live3) {
        if (t < mv.contact) play(0); seat(f, s.tv, dt * slow, shotOn ? d + def.findIndex((x) => x.role === "GK") : -1); if (!shotOn) { if (s.who >= 0 && !s.still) s.ball = [...s.P[s.who]] as XY; for (const [k, w] of A.two) { const u = 1 - ease((t - mv.steps[0].dur) / 1.5), p = s.P[k]; p[0] = mix(p[0], w[0], u); p[1] = mix(p[1], w[1], u); } }
      }                                                                                                   // 22명 전부 대목의 표대로
      const run = () => { if (!f && s.still && mv.steps[1]) { const n = mv.steps[1], a = toField(side, ...n.a), z = toField(side, ...n.b), l = Math.hypot(z[0] - a[0], z[1] - a[1]) || 1, ux = (z[0] - a[0]) / l, uy = (z[1] - a[1]) / l, r_ = 0.42 + 3.1 * (1 - ease((t - mv.steps[0].dur + 0.95) / 0.95)); s.P[o + n.who] = [a[0] - ux * r_ - uy * r_ * 0.35, a[1] - uy * r_ + ux * r_ * 0.35]; } };                              // 멈춘 공은 몇 걸음 뒤에서 달려와 찬다
      sides[side].xi.forEach((x, k) => {
        if (live3) return; const l = A.dates.get(k)?.find((g) => g.t > t), p = s.P[o + k];
        if (l) { const g = toField(side, ...l.p), rem = l.t - t, far = Math.hypot(g[0] - p[0], g[1] - p[1]); if (rem < far / 7.4 + 0.3) { const z = Math.min(1, (dt * slow) / Math.max(rem, 0.001)); p[0] += (g[0] - p[0]) * z; p[1] += (g[1] - p[1]) * z; return; } }
        if (over > 0 && res === "goal" && x.role !== "GK") { const cx = (tall ? Math.sign(rec.shot[0] || 1) : Math.sign(toField(side, 1, 0)[1] - toField(side, 0, 0)[1])) * 27, S = s.P[o + mv.shooter], near = Math.hypot(p[0] - S[0], p[1] - S[1]), a = (k * 2.4) % 6.28; walk(o + k, k === mv.shooter ? toField(side, cx, 6) : near < 30 ? [S[0] + Math.cos(a) * 1.7, S[1] + Math.sin(a) * 1.7] : toField(side, ...attacking(xy[side][k], false, 0, 40, tac[side])), dt, k === mv.shooter ? 5.8 : 6.6); return; }
        const fixed = A.set && t < mv.steps[0].dur + 1.6 ? A.set.att.get(k) : null; if (k === mv.shooter && shotOn) return; walk(o + k, toField(side, ...(fixed ?? attacking(xy[side][k], x.role === "GK", s.v[0], s.v[1], tac[side]))), dt, 6.4);
      });
      def.forEach((x, k) => {
        const p = d + k; if (live3 && !(x.role === "GK" && shotOn)) return; if (x.role === "GK") {
          const at_: XY = shotOn ? (res === "save" ? [gx * 0.72, 0.8] : res === "goal" ? [mv.set === "pen" ? -gx * 0.6 : gx * 0.42, 0.7] : [gx * 0.5, 0.8]) : A.set?.def.get(k) && t < mv.contact ? A.set.def.get(k)! : defending(xy[other][k], true, bx, by), g = toField(side, ...at_), rem = shotOn ? Math.max(0.02, mv.hit - t) : 9; if (shotOn && over < 0) { const z = Math.min(1, (dt * slow) / rem); s.P[p][0] += (g[0] - s.P[p][0]) * z; s.P[p][1] += (g[1] - s.P[p][1]) * z; } else if (over < 0) walk(p, g, dt, 5); return; }
        if (res === "block" && k === press[0] && shotOn) { walk(p, bp, dt, 12); return; }
        const fixed = A.set && t < mv.steps[0].dur + 0.5 ? A.set.def.get(k) : null, base = fixed ?? defending(xy[other][k], false, s.v[0], s.v[1], tac[other]), j = press.indexOf(k), chase = !A.set && j >= 0 && s.who >= 0 && !shotOn; let g = toField(side, ...base); if (chase) { const z = toAttack(side, bp[0], bp[1]); g = toField(side, z[0] * 0.94 + (j ? (z[0] > 0 ? -3.2 : 3.2) : 0), Math.max(2, z[1] - gapTo - j)); } walk(p, g, dt, over > 0 ? 2.2 : rec.start === "break" ? 5.6 : chase ? 6.2 : 5.9);
      });
      if (!live3) run(); if (over > 0 && res === "goal") s.who = -1; if (bar.current) bar.current.style.setProperty("--p", String(cl(t / mv.hit, 0, 1)));
      if (t >= mv.total) { if (res === "goal" && !calm && g3 && s.film.length > 20) { const h = hash(rec.id); s.rep = { t: Math.max(s.film[0].t, mv.contact - 1.25), ch: mv.chance, a: Math.max(s.film[0].t, mv.contact - 1.25), b: mv.hit + 0.75, hit: mv.hit, side, eye: mv.set === "pen" ? 0 : h % 2 }; root.dataset.cut = ""; void root.offsetWidth; root.dataset.cut = "1"; cb.current.onReplay(mv.chance); } else leave(); }
    };
    const clockAt = (sec: number) => cl(sec / 60 + 1, from - 1, to), logAt = () => (s.f && !s.roll ? s.sec : (s.clock - 1) * 60), tick_ = () => cb.current.onMin(s.min, logAt());
    /** 시계 — 분이 바뀌면 알리고, 지나간 슛을 본 것으로 적는다(장면으로 보여 줄 슛은 장면이 적는다). */
    const minute = () => { const m_ = Math.floor(s.clock + 1e-6); if (m_ !== s.min) { s.min = m_; tick_(); } const now_ = logAt(); let i = s.idx; while (chances[i] && !staged.has(chances[i]) && chances[i] !== s.act?.m.chance && (when.get(chances[i]) ?? 1e9) <= now_) i++; if (i !== s.idx) { s.idx = i; cb.current.onSeen(i); } };
    const lastOf = (f: Flow, c: Chance) => { let j = f.j1; while (j > f.j0 && f.x.beats[j].chance !== c) j--; return j; };
    const hush = () => { if (s.note) { if (s.note.e.kind !== "regain") cb.current.onCall(null); s.note = null; } s.blown = false; };
    /** 대목을 연다 — 22명의 표를 한 번에 만들고, 끝에 장면이 있으면 그 토막들의 시각을 표에 맞춘다. */
    const enter = (c: Cut) => {
      s.at = clips.indexOf(c) + 1; s.cut = c; hush(); if (c.ch && (c.ch.rec.start === "pen" || c.ch.rec.start === "freekick")) { const j = chances.indexOf(c.ch); if (j > s.idx) { s.idx = j; cb.current.onSeen(j); } const mv = moveOn(c.ch), up = c.lead - mv.steps[0].dur; mv.steps[0].dur = c.lead; mv.steps.forEach((x, i) => { if (i) x.at += up; }); mv.contact += up; mv.hit += up; mv.total += up; begin(c.ch, mv); s.cut = c; return; }
      const f = (s.f = flowOf(tape!, chances, c.a, c.ch ? c.b + 2 : logged(ix_, shown(ix_, c.b) + Math.max(1.4, c.rest) + 0.6), c.lead, c.ch ? c.b + 2 : c.b)); s.tv = 0; s.sec = c.a; s.shot = null; s.beat = -1; s.trails = []; s.sway.fill(0); s.clock = Math.max(s.clock, clockAt(c.a)); s.next = null;
      if (c.ch) { const j = chances.indexOf(c.ch), mv = moveOn(c.ch), at0 = mv.t0 == null ? 0 : Math.max(0, f.lead + shown(f.x, mv.t0 + mv.steps[0].dur * mv.rate!) - f.g0 - mv.steps[0].dur); if (j > s.idx) { s.idx = j; cb.current.onSeen(j); } retime(mv, f, at0); s.next = { m: mv, at: at0 }; }
      s.P.forEach((p, k) => seatAt(f, 0, k, p)); play(0); plant(f); flash(); s.cam = aim(); tick_(); { const e = f.x.beats[f.j0], y = toAttack(e.side, ...e.p)[1], d = c.lead ? OPEN[e.k] : null; if (d || f.sa[0] > 0.05) say({ tag: d ? d[0] : y > 68 ? "BUILD UP" : y > 36 ? "MIDFIELD" : "FINAL THIRD", ko: `${d ? `${d[1]} · ` : ""}${surname(man(e.who)?.name ?? "")}`, side: e.side, step: -1 }); }                        // 앞 대목의 글이 남지 않게
    };
    /** 다음에 볼 것 — 다음 대목, 대목에 들지 못한 장면(기록에서 찾지 못한 슛), 없으면 끝. */
    const next = (): { sec: number; go: () => void } => {
      const c = clips[s.at], j = chances.findIndex((x, i) => i >= s.idx && show.has(x) && !staged.has(x) && !when.has(x)), ch = chances[j]; if (ch && (!c || ch.min * 60 - 30 < c.a)) return { sec: ch.min * 60 - 30, go: () => { if (s.idx !== j) { s.idx = j; cb.current.onSeen(j); } begin(ch); } }; if (c) return { sec: c.a, go: () => enter(c) }; return { sec: to * 60, go: () => { s.over = 0.001; } };
    };
    /** 대목의 한 순간 — 공이 누구 발에 있나, 날아가는 중인가. */
    const play = (dt: number) => {
      const f = s.f!; if (!s.act) { s.tv = Math.min(f.dur + 6, s.tv + dt); s.sec = secAt(f, Math.min(s.tv, f.dur)); } const l = f.x.beats, i = turnAt(f, s.tv), j = f.j0 + i, e = l[j], n = l[j + 1], t = s.tv - f.sa[i], over = s.tv - f.sb[i], p = f.P[i], q = f.Q[i]; if (!s.act) { actsAt(f, s.tv, left, acts); if (j !== s.beat && t >= -0.01) { s.beat = j; tell(e); } }
      s.hold = 0; s.still = f.still && s.tv < f.lead; s.poss = e.side; s.land = null; s.z = 0; if (!s.act) { s.trails = []; s.shot = null; }
      if (e.fly && over < 0) { const u = cl(t / Math.max(1e-3, f.sb[i] - f.sa[i]), 0, 1), w = e.lift > 1 || e.chance ? u : 1 - (1 - u) ** 1.35; s.who = -1; s.ball = [mix(p[0], q[0], w), mix(p[1], q[1], w)]; s.z = mix(e.z0, e.z1, w) + e.lift * 4 * w * (1 - w); s.land = { to: e.chance || !e.ok || e.k === KIND.clear ? -1 : e.to, u: w, end: q, head: e.z1 > 1 }; if (!s.act) s.trails = [{ a: p, b: q, u: w, lift: e.lift, tone: e.chance ? "shot" : "now" }]; }
      else { const out = f.outs[i], h = out && over > 0 ? -1 : e.k === KIND.offside ? -1 : holder(e); s.who = h; if (h < 0) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, r_ = e.fly && !e.chance ? 1.6 * (1 - Math.exp(-over * 1.6)) : 0, z = out && !e.fly ? 1 - Math.exp(-over * 1.5) : 0; s.ball = (e.chance && spill(e.side, e.chance.result, toAttack(e.side, ...e.q)[0], toAttack(e.side, ...e.p)[1], over)) || (z ? [mix(q[0], out![0], z), mix(q[1], out![1], z)] : [q[0] + ((q[0] - p[0]) / d) * r_, q[1] + ((q[1] - p[1]) / d) * r_]); if (e.chance) { s.z = Math.max(0, e.z1 - 4.9 * over * over); if (e.chance.result === "wide") { const m_ = 4.5 * (1 - Math.exp(-over * 1.6)); s.ball = [q[0] + ((q[0] - p[0]) / d) * m_, q[1] + ((q[1] - p[1]) / d) * m_]; } } if (e.fly && e.lift > 1 && !e.chance && over < 0.9) s.z = 1.1 * Math.abs(Math.sin((over / 0.45) * Math.PI)) * (over < 0.45 ? 1 : 0.35); }
        if (e.k === KIND.claim) s.hold = 1; else if (n?.by === "hand" && h === n.who) s.hold = 1 + ease((s.tv - (f.sa[i + 1] ?? 1e9) + 0.6) / 0.3); }
      if (s.act) return; if (e.chance) { s.shot = { ch: e.chance, side: e.side, set: null, t, dur: f.sb[i] - f.sa[i] }; if (over >= 0 && over - dt < 0) say({ ...verdict(e.chance), side: e.side, step: -1 }); }
      seat(f, s.tv, dt); if (e.chance) { const g = (e.side ? 0 : n0) + sides[e.side ? 0 : 1].xi.findIndex((x) => x.role === "GK"), P = s.P[g], z = toField(e.side, toAttack(e.side, ...e.q)[0] * (e.chance.result === "save" ? 0.72 : 0.45), 0.9), u = ease(t / Math.max(0.2, s.shot!.dur)); if (P) { P[0] = mix(P[0], z[0], u); P[1] = mix(P[1], z[1], u); } } if (s.still) s.ball = [...f.P[0]] as XY; else if (s.who >= 0) s.ball = [...s.P[s.who]] as XY;
    };
    /** 그 순간의 한 줄 — 탈취 · 파울 · 오프사이드는 경기장 위에 표시로. */
    const tell = (e: Beat) => {
      const v = evr.current.find((x) => x.id === `${from === 1 ? 1 : 2}${e.side}${e.i}` && x.kind !== "corner"), w = surname(man(e.who)?.name ?? ""), y = toAttack(e.side, ...e.p)[1], far = Math.hypot(e.q[0] - e.p[0], e.q[1] - e.p[1]), t = (tag: string, ko: string) => { say({ tag, ko, side: e.side, step: -1 }); tick_(); };
      if (v) { const o = e.side ? 0 : n0, S_ = tape!.snap[e.i], ys = sides[e.side ? 0 : 1].xi.map((p, i) => ({ p, y: Math.min(PL / 2, toAttack(e.side, S_[(o + i) * 2], S_[(o + i) * 2 + 1] + 34)[1]) })).filter((z) => z.p.role !== "GK").map((z) => z.y).sort((p, q) => p - q); s.note = { e: v, i: e.who, t: 0, p: e.k === KIND.offside ? e.q : e.p, x: toField(e.side, 0, ys[0] ?? 20)[0] }; if (v.kind !== "regain") cb.current.onCall(v); tick_(); return; }
      if (e.chance) t("SHOT", `${w} ${e.by === "head" ? "헤더" : "슛"}`); else if (e.k === KIND.through) t("THROUGH BALL", `${w} 침투 패스`); else if (e.k === KIND.cross) t("CROSS", `${w} 크로스`); else if (e.k === KIND.take && e.ok) t("DRIBBLE", `${w} 돌파`); else if (e.k === KIND.carry && far > 9) t("CARRY", `${w} 전진`); else if (e.k === KIND.tackle) t("TACKLE", `${w} 태클`); else if (e.k === KIND.cut) t("INTERCEPTION", `${w} 가로채기`); else if (e.k === KIND.claim) t("KEEPER", `${w} 처리`); else if (e.k === KIND.pass) t(far > 31 ? "LONG BALL" : y > 68 ? "BUILD UP" : y > 36 ? "MIDFIELD" : "FINAL THIRD", w);
    };
    /** 기록이 있는 경기 — 대목을 틀고, 끝나면 시계를 넘기고, 다음 대목을 연다. 마지막 대목 뒤에는 주심의 휘슬로 끝난다. */
    const live = (dt: number) => {
      if (s.over > 0) { const was = s.over; s.over += dt; if (only) { if (s.over > 0.5) { s.over = -99; cb.current.onDone(); } return; } if (s.f) play(dt * (1 - ease((s.over - 0.3) / 0.9))); if (was < BLOW.time && s.over >= BLOW.time) cb.current.onEnd(); s.clock = mix(s.clock, to, ease(s.over / 1.1)); minute(); if (s.over > WHISTLE) { s.over = -99; cb.current.onDone(); } return; }
      if (s.note && (s.note.t += dt) > (s.note.e.kind === "foul" ? (s.note.e.card ? LAST.card : LAST.foul) + 0.4 : s.note.e.kind === "offside" ? LAST.offside + 0.4 : 2.2)) hush();
      if (s.f) play(dt); if (s.next && s.tv >= s.next.at && s.f) { const x = s.next; begin(x.m.chance, x.m, x.at); return; }
      if (!s.roll && (!s.f || (s.cut && s.tv >= s.cut.len))) {                                                         // 대목이 끝났다 — 바로 이어지는 자리면 짧게 넘기고, 멀면 시계가 흐르는 전환
        const n = next(), was = s.cut ? s.cut.b : (s.clock - 1) * 60, c = clips[s.at], fresh = !s.cut && !s.f; if (n.sec >= to * 60 || fresh || only) { n.go(); return; } const big = !c || c.a - was >= NEXT; s.roll = { t: 0, a: s.clock, b: Math.max(s.clock, clockAt(n.sec)), at: big ? SHIFT : DIP, T: big ? SHIFT + 0.85 : DIP + 0.05, done: false, big, go: n.go }; if (big) cb.current.onGap({ a: was, b: n.sec });
      }
      const r_ = s.roll; if (!r_) { s.clock = Math.max(s.clock, clockAt(s.sec)); minute(); return; }
      if (r_.done) return; r_.t += dt; s.clock = mix(r_.a, r_.b, ease((r_.t - 0.1) / (r_.at - 0.1))); minute(); if (r_.t >= r_.at) { r_.done = true; r_.go(); }
    };
    /** 장면 사이(기록이 없을 때) — 시계가 흐른다. */
    const idle = (dt: number) => {
      const soon = chances[s.idx], near = soon && !show.has(soon) && soon.min > s.clock && soon.min - s.clock < 2.4, gun = near ? (soon.side ? n0 : 0) + (soon.slot ?? sides[soon.side].xi.indexOf(soon.shooter)) : -1;
      const late = near && soon.min - s.clock < 0.25 && s.wait < 1.4 && toAttack(soon.side, ...s.P[gun])[1] > soon.rec.shot[1] + 5; s.wait = late ? s.wait + dt : near ? s.wait : 0; s.clock = Math.min(to, s.clock + (late ? 0 : dt * PACE * (near ? 0.55 : s.note && s.note.t < 1.3 ? 0.5 : 1))); if (only) s.clock = Math.max(s.clock, chances[s.idx]?.min ?? to); const nx = chances[s.idx]; if (nx && show.has(nx) && s.clock >= nx.min) { s.clock = nx.min; s.min = nx.min; cb.current.onMin(nx.min, nx.min * 60); begin(nx); return; }
      if (nx && !show.has(nx) && s.clock >= Math.min(to, nx.min + 0.6)) { s.idx += 1; cb.current.onSeen(s.idx); }
      if (Math.floor(s.clock) !== s.min) { s.min = Math.floor(s.clock); cb.current.onMin(s.min, s.clock * 60); }
      const k = log.findLastIndex((x) => x.t <= s.clock); if (k > s.k && s.clock > s.held) { s.k = k; const x = log[k], to_ = (x.side ? n0 : 0) + x.i; pass(to_); s.who = to_; const y = toAttack(x.side, ...s.P[s.who])[1];
        if (x.ev) { const e = x.ev, dside = (e.side ? 0 : 1) as 0 | 1, ds = sides[dside].xi.map((p, i) => ({ p, y: toAttack(e.side, ...s.P[(dside ? n0 : 0) + i])[1] })).filter((z) => z.p.role !== "GK").map((z) => z.y).sort((p, q) => p - q); s.note = { e, i: s.who, t: 0, p: [...s.P[s.who]] as XY, x: toField(e.side, 0, ds[0] ?? 20)[0] }; }
        else say({ tag: y > 68 ? "BUILD UP" : y > 36 ? "MIDFIELD" : "FINAL THIRD", ko: surname(man(s.who).name), side: x.side, step: -1 }); }
      if (s.note && (s.note.t += dt) > 2.2) s.note = null;
      const cur = log[Math.max(0, s.k)]; if (cur?.shot && s.who >= 0 && s.clock > cur.shot.min && s.clock < cur.shot.min + 0.7 && !s.fly) { const end = toField(cur.side, ...endOf(cur.shot)); s.kk = { i: s.who, t: 0, to: end }; s.fly = { a: [...s.ball] as XY, to: -1, p: end, t: 0, dur: 0.46, lift: 0 }; s.who = -1; say({ tag: "SHOT", ko: `${surname(cur.shot.shooter.name)} ${cur.shot.rec.how === "header" ? "헤더" : "슛"}`, side: cur.side, step: -1 }); }
      s.z = 0; if (s.fly) { const f = s.fly; f.t += dt; const u = cl(f.t / f.dur, 0, 1), g = f.p ?? s.P[f.to]; s.ball = [f.a[0] + (g[0] - f.a[0]) * u, f.a[1] + (g[1] - f.a[1]) * u]; s.z = f.to < 0 && cur?.shot ? u * Math.min(2.8, cur.shot.rec.end[1]) : f.lift * 4 * u * (1 - u); s.trails = [{ a: f.a, b: g, u, lift: f.lift, tone: f.to < 0 ? "shot" : "now" }]; if (u >= 1) { s.fly = null; if (f.to < 0 && cur?.shot) say({ ...verdict(cur.shot), side: cur.side, step: -1 }); } } else { s.trails = []; if (s.who >= 0) s.ball = [...s.P[s.who]] as XY; }
      const side = cur && s.clock > s.held ? cur.side : s.who >= 0 ? sideOf(s.who) : 0, by = s.clock <= s.held ? 58 : [66, 57, 47, 38, 27, 21][cur?.push ?? 1], bx = toAttack(side, s.ball[0], s.ball[1])[0], e = 1 - Math.exp(-dt * 1.2); if (side !== s.ball4) { s.v = [-s.v[0], PL - s.v[1]]; s.ball4 = side; } s.v = [s.v[0] + (bx - s.v[0]) * e, s.v[1] + (by - s.v[1]) * e];
      const foe = side ? 0 : n0, chase = s.who >= 0 && s.clock > s.held ? sides[side ? 0 : 1].xi.map((x, j) => ({ j, z: x.role === "GK" ? 1e9 : Math.hypot(s.P[foe + j][0] - s.ball[0], s.P[foe + j][1] - s.ball[1]) })).sort((p, q) => p.z - q.z).slice(0, [0, 1, 2][tac[side ? 0 : 1][0]]).map((x) => x.j) : [];
      ([0, 1] as const).forEach((z) => sides[z].xi.forEach((x, j) => { const key = (z ? n0 : 0) + j, still = s.clock <= s.held && s.held - s.clock > 0.8 && s.k < 0, g = still ? home[z][j] : toField(side, ...(z === side ? attacking : defending)(xy[z][j], x.role === "GK", s.v[0], s.v[1], tac[z])), ph = (hash(x.name) % 628) / 100; if (still && key === s.who) return; if (key === gun) { walk(key, toField(soon.side, ...soon.rec.shot), dt, 14); return; }
        if (z !== side && chase.includes(j)) { const q = toAttack(side, s.ball[0], s.ball[1]); walk(key, toField(side, q[0] * 0.95 + (chase.indexOf(j) ? 3 : 0), Math.max(2, q[1] - 2.6)), dt, 7.4); return; } walk(key, [g[0] + Math.sin(s.clock * 0.3 + ph) * 1.1, g[1] + Math.cos(s.clock * 0.26 + ph * 2) * 1.2], dt, 7.2); }));
      acts.length = 0; s.land = s.fly ? { to: s.fly.to, u: cl(s.fly.t / s.fly.dur, 0, 1), end: s.fly.p ?? s.P[Math.max(0, s.fly.to)], head: false } : null; s.poss = side; s.still = s.clock <= s.held && s.k < 0; s.shot = null; if (s.kk) acts.push({ i: s.kk.i, k: "kick", t: s.kk.t, p: 0.4, x: s.kk.to[0], y: s.kk.to[1], left: left[s.kk.i] }); if (s.fly && s.fly.to >= 0) acts.push({ i: s.fly.to, k: "take", t: s.fly.t - s.fly.dur, p: 1, x: s.fly.a[0], y: s.fly.a[1] }); if (s.kk && (s.kk.t += dt) > 0.6) s.kk = null;
      if (s.clock >= to && !chances[s.idx]) { s.over += dt; if (s.over > 0.5) { s.over = -99; cb.current.onDone(); } }
    };

    /** 몸 — 자리를 따라 움직이고(관성 · 걸음), 지금 하는 일(차기 · 받기 · 태클 · 몸 날리기 · 세리머니)을 얹는다. 공은 발에 맞춰 놓는다. */
    const bodies = (dt: number, scale: number): Omit<Frame, "t"> => {
      const A = s.act, Q = s.P.map((p) => [...p] as XY), need = 0.6 * scale, key = (i: number) => i === s.who || i === s.land?.to || acts.some((a) => a.i === i && Math.abs(a.t) < 0.5), keys = Q.map((_, i) => key(i)), K = s.shot, won = A && A.m.chance.result === "goal" ? A.t - A.m.hit : -1; s.tt += dt;
      for (let z = 0; z < 2; z++) for (let i = 0; i < Q.length; i++) for (let j = i + 1; j < Q.length; j++) { const dx = Q[j][0] - Q[i][0], dy = Q[j][1] - Q[i][1], d = Math.hypot(dx, dy); if (d >= need) continue; const g = need - d, ux = d < 0.01 ? 0 : dx / d, uy = d < 0.01 ? 1 : dy / d, wi = keys[i] ? (keys[j] ? 0.5 : 0) : keys[j] ? 1 : 0.5; Q[i][0] -= ux * g * wi; Q[i][1] -= uy * g * wi; Q[j][0] += ux * g * (1 - wi); Q[j][1] += uy * g * (1 - wi); }          // 서로 겹치지 않게
      const figs = Q.map((p, i): Fig => {
        const b = s.B[i], sd = sideOf(i), gk = roles[i] === "GK", own = i === s.who, saver = K && gk && sd !== K.side; let lock: number | null = null, rx = lastBall[0], ry = lastBall[1], z = 0; follow(b, p[0], p[1], dt, saver ? 16 : keys[i] ? 11 : 7.5);
        if (own) { const a = acts.find((x) => x.i === i && x.k === "kick" && x.t < 0); if (a && !s.still) { rx = a.x; ry = a.y; } else if (!s.still) { rx = b.x + b.vx * 1.4 + (sd ? -4 : 4); ry = b.y + b.vy * 1.4; } } for (const a of acts) if (a.i === i && faces(a)) lock = Math.atan2(a.y - b.y, a.x - b.x);
        if (saver) lock = Math.atan2(toField(K.side, ...K.ch.rec.shot)[1] - b.y, toField(K.side, ...K.ch.rec.shot)[0] - b.x); else if (gk && lock == null && b.sp < 4.4) lock = Math.atan2(ry - b.y, rx - b.x); look(b, rx, ry, dt, lock);
        let pose = gait(b, dt, scale, rx, ry, s.tt); const d = Math.hypot(lastBall[0] - b.x, lastBall[1] - b.y), near = !gk && !own && d < 17 && b.sp < 5.2 && won < 0 ? (1 - d / 18) * (sd !== s.poss ? 1 : 0.4) : 0, area = !gk && !own && won < 0 && b.sp < 4 && Math.abs(b.x - (s.poss ? 0 : PL)) < 19 && Math.abs(lastBall[0] - (s.poss ? 0 : PL)) < 30 ? 0.7 : 0; b.near += (Math.max(near, area) - b.near) * (1 - Math.exp(-dt * 7)); if (gk) pose = ready(pose, (d < 42 ? 0.8 : 0.3) * (1 - ease(b.sp / 5.5))); else if (b.near > 0.02) pose = low(pose, b.near);
        if (own && b.sp > 0.6) { const f = figsNear(i, 1.7); if (f) pose = perform(pose, { i, k: "shield", t: 0, p: 0.75, x: 0, y: 0, left: f < 0 })[0]; }
        if (A?.set?.wall.length && A.set.wall.includes(i - (A.m.side ? 0 : n0)) && sd !== A.m.side) { const jump = A.t - A.m.contact; if (jump < 1.2) { pose = blend(pose, { arm: [0.42, 0.42, 0.95, 0.95], open: [0.05, 0.05, -0.3, -0.3], lean: 0.04 }, 1 - ease(jump / 0.5)); const [q, up] = perform(pose, { i, k: "jump", t: jump - 0.2, p: 0.62, x: 0, y: 0 }); pose = q; z += up * scale; } }
        for (const a of acts) if (a.i === i) { if (a.k === "take") a.p *= 1 - 0.8 * ease((b.sp - 3) / 3); const [q, up] = perform(pose, a); pose = q; z += up * scale; }
        if (saver && K.t > 0) {                                                                       // 막는 골키퍼 — 공이 가는 쪽으로 몸을 날린다
          const res = K.ch.result, rec = K.ch.rec, E = toField(K.side, rec.end[0], 0.5), side_ = (E[0] - b.x) * -Math.sin(b.h) + (E[1] - b.y) * Math.cos(b.h), u = ease((K.t - 0.05) / Math.max(0.22, K.dur * 0.95)), over = Math.max(0, K.t - K.dur);
          if (res !== "block" && res !== "wide" && (Math.abs(rec.end[0]) > 0.9 || res === "goal")) { const dir = K.set === "pen" && res === "goal" ? -Math.sign(side_ || 1) : Math.sign(side_ || 1); pose = dive(dir, u); z = Math.max(0, u * cl(rec.end[1] - 0.35, 0, 1.15) - over ** 2 * 5); } else { const up = rec.end[1] > 1.4 ? 2.4 : 1.15; pose = blend(ready(pose, 1), { arm: [up, up, 0.35, 0.35] }, u); }
        }
        if (won > 0.2) { if (sd === A!.m.side && !gk) { const me = i === (sd ? n0 : 0) + A!.m.shooter, u = ease((won - 0.2) / 0.4) * (me ? 1 : 0.8); pose = cheer(pose, u, b.ph, me ? 1 + (b.seed % 2) : b.seed % 3); if (b.sp < 0.8) z = 0.16 * Math.abs(Math.sin(won * 7 + i)) * u; } else if (!gk) pose = blend(pose, { lean: 0.22, head: 0, arm: [pose.arm[0] * 0.3, pose.arm[1] * 0.3, 0.2, 0.1] }, ease((won - 0.2) / 0.6)); }
        const was = s.pose[i]; if (was && dt > 0) pose = blend(was, pose, 1 - Math.exp(-dt * 34)); s.pose[i] = pose; b.on += ((own ? 1 : 0) - b.on) * (1 - Math.exp(-dt * 10)); return { x: b.x, y: b.y, z, h: b.h, pose, side: sd, gk, skin: tones.current[i]?.skin ?? TONE.skin, hair: tones.current[i]?.hair ?? TONE.hair, on: b.on, scale: scale * sizes[i][0], girth: sizes[i][1], cell: i, vol: tones.current[i]?.vol ?? hairs[i].vol, stub: hairs[i].stub, odd: (b.seed >>> 3) % 1000 / 1000 };
      });
      // 공 — 다루는 동안은 발 앞(걸음에 맞춰 툭툭), 떠나 있으면 찬 발에서 받을 발까지
      const L = s.land, id = s.who >= 0 ? s.who : L ? 100 + L.to : -1; if (id !== s.own) { s.own = id; s.from = [...off] as XY; s.mix = 0; } s.mix += dt; const at = (k: number, end: XY, head: boolean): XY => { const b = s.B[k], [f, r_] = head ? [0.16 * scale, 0] : s.hold ? [(s.hold > 1 ? 0.36 - 0.42 * (s.hold - 1) : 0.36) * scale, 0] : dribble(b, scale), c = Math.cos(b.h), n = Math.sin(b.h); return [b.x + c * f - n * r_ - end[0], b.y + n * f + c * r_ - end[1]]; };
      if (s.still) off = [0, 0]; else if (s.who >= 0) { const q = at(s.who, s.ball, false), u = ease(s.mix / 0.16); off = [mix(s.from[0], q[0], u), mix(s.from[1], q[1], u)]; } else if (L && L.to >= 0) { const q = at(L.to, L.end, L.head); off = [mix(s.from[0], q[0], L.u), mix(s.from[1], q[1], L.u)]; } else { const u = 1 - ease(s.mix / 0.35); off = [s.from[0] * u, s.from[1] * u]; }
      const tall_ = 0.5 + scale * 0.5, bz = s.hold ? (s.hold > 1 ? mix(1.15, 2.1, s.hold - 1) : mix(Math.max(1.15, s.z), 1.15, 0.5)) * tall_ : s.z * (L?.head || A?.m.chance.rec.how === "header" ? tall_ : 1), bx = s.ball[0] + off[0], by = s.ball[1] + off[1], rr = 0.115 * (0.45 + scale * 0.75), moved = Math.hypot(bx - lastBall[0], by - lastBall[1]); if (moved < 4) s.roll2 += moved / rr; const dir = moved > 0.002 ? Math.atan2(by - lastBall[1], bx - lastBall[0]) : ballDir; ballDir = dir; lastBall = [bx, by];
      // 심판 셋
      const N = s.note, call: Call | null = s.over > 0 && tape && !only ? { kind: "time", side: 0, t: s.over, p: [PL / 2, PW / 2], x: 0, card: false } : N && (N.e.kind === "foul" || N.e.kind === "offside") ? { kind: N.e.kind, side: N.e.side, t: N.t, p: N.p, x: N.x, card: !!N.e.card } : null; if (call && call.kind !== "time" && !s.blown && call.t > BLOW[call.kind]) { s.blown = true; play_("peep"); } guide(s.refs, s.P, n0, [bx, by], s.poss, call, dt);
      const crew_ = signal(s.refs, [bx, by], call, dt, scale, s.tt).map((q, i): Fig => { const b = s.refs[i].b; return { x: b.x, y: b.y, z: 0, h: b.h, pose: q.pose, hold: q.hold, side: 0, gk: false, ref: true, skin: FACE[i], hair: TONE.hair, on: 0, scale: scale * 0.99, girth: 1, cell: 24, vol: [0.004, 0.0005, 0.007][i], stub: 0.15, odd: 0.45 }; });
      return { figs, crew: crew_, ball: { x: bx, y: by, z: bz, r: rr, spin: s.roll2, dir } };
    };
    /** 바로 옆의 상대 — 오른쪽이면 +, 왼쪽이면 −, 없으면 0. */
    const figsNear = (i: number, m_: number) => { const b = s.B[i], o = sideOf(i) ? 0 : n0; for (let k = o; k < o + (o ? s.B.length - n0 : n0); k++) { const x = s.B[k].x - b.x, y = s.B[k].y - b.y; if (Math.hypot(x, y) < m_) return -x * Math.sin(b.h) + y * Math.cos(b.h) || 1e-3; } return 0; };


    /** 카메라가 가야 할 곳 — 흐름은 넓게 공을 따라, 전개는 골문 쪽으로 돌며 다가간다. 끝 휘슬에는 주심에게. */
    function aim(): Dir {
      const A = s.act, F = s.note; if (s.over > 0.1 && tape && !only) { const p = s.refs[0].b, x = mix(s.ball[0], p.x, 0.62), y = mix(s.ball[1], p.y, 0.62); return tall ? { x: x - 3, y, z: 0.6, w: 24, el: 33, az: 90 } : { x, y, z: 0.7, w: 29, el: 15, az: 0 }; } if (!A && F?.e.kind === "foul" && F.t > 0.5) { const p = s.refs[0].b, x = mix(F.p[0], p.x, 0.4), y = mix(F.p[1], p.y, 0.4); return tall ? { x: x - 3, y, z: 0.6, w: 19, el: 32, az: 90 } : { x, y, z: 0.7, w: 23, el: 14, az: 0 }; } if (!A && tall && F?.e.kind === "offside" && F.t > 0.45 && F.t < 1.95) { const p = s.P[F.i]; return { x: mix(F.x, p[0], 0.5) - 2, y: p[1], z: 0.8, w: 26, el: 34, az: 90 }; } if (!A && F?.e.kind === "offside" && F.t > 1.15) { const p = s.refs[F.e.side ? 2 : 1].b, near = F.e.side === 0; return tall ? { x: p.x - 3, y: mix(p.y, PW / 2, 0.24), z: 0.8, w: 22, el: 30, az: 90 } : { x: p.x, y: near ? PW - 5 : 4.5, z: 0.9, w: near ? 23 : 25, el: near ? 15 : 11, az: 0 }; } if (!A) { const L = tape && s.land ? 0.55 * (1 - s.land.u) : 0, X = mix(s.ball[0], s.land?.end[0] ?? 0, L), Y = mix(s.ball[1], s.land?.end[1] ?? 0, L), side_ = tape ? 11 : 25, x = cl(X, tall ? 14 : side_, tall ? PL - (tape ? 9 : 24) : PL - side_); return { ...wide, x: mix(PL / 2, x, tape ? 0.97 : tall ? 0.95 : 0.86) - (tall ? (tape ? 1 : 4) : 0), y: PW / 2 + (Y - PW / 2) * (tape ? 0.72 : tall ? 0.45 : 0.42) + (tall ? 0 : 1.5) }; }
      const mv = A.m, goal = mv.side ? 0 : PL, q = mv.steps[Math.max(0, A.step)], ahead = mv.set && A.step < 1 && mv.steps[1] ? toField(mv.side, ...mv.steps[1].b) : q.kind === "pass" ? toField(mv.side, ...q.b) : s.ball, shot = A.t > mv.contact - 1.1, over = A.t - mv.hit, won = over > 0.35 && mv.chance.result === "goal", S = s.P[(mv.side ? n0 : 0) + mv.shooter];
      if (won) return tall ? { x: S[0] - 2, y: S[1], z: 1, w: 15, el: 26, az: 90 } : { x: S[0], y: S[1], z: 0.6, w: 19, el: 12, az: mv.side ? -34 : 34 };
      const near = mv.set ? 0.5 : shot ? 0.46 : 0.26, x = s.ball[0] + (goal - s.ball[0]) * near, y = s.ball[1] + (ahead[1] - s.ball[1]) * 0.45;
      if (tall) { const w = mv.set === "pen" ? 26 : mv.set ? cl(Math.abs(y - PW / 2) + 24, 30, 46) : shot ? 31 : 40; return { x: mv.side ? Math.max(9, x - 3) : Math.min(PL - 8, x - 2), y: PW / 2 + (y - PW / 2) * 0.62, z: 0, w, el: shot ? 36 : 42, az: 90 }; }
      const w = mv.set === "pen" ? 32 : mv.set ? 44 : shot ? 36 : 48; return { x: mv.side ? Math.max(w * 0.36, x) : Math.min(PL - w * 0.36, x), y: PW / 2 + (y - PW / 2) * 0.55 + 1, z: 0, w, el: shot ? 16 : 19, az: (mv.side ? -1 : 1) * (mv.set === "pen" ? 46 : shot ? 27 : 14) };
    }
    const eyeOf = (c: Dir): Eye3 => { const zoom = LENS, d = zoom * c.w, a = c.el * RAD, b = c.az * RAD; return { eye: [c.x - Math.sin(b) * Math.cos(a) * d, c.y + Math.cos(b) * Math.cos(a) * d, c.z + Math.sin(a) * d], look: [c.x, c.y, c.z], zoom }; };
    const move = (dt: number) => { const g = aim(); if (calm) { s.cam = g; return; } const A = s.act, e = 1 - Math.exp(-dt * (A ? (A.hit && A.m.chance.result === "goal" ? 2 : 2.5) : tape ? 2.3 : 1.5)), c = s.cam; (Object.keys(g) as (keyof Dir)[]).forEach((k) => { c[k] += (g[k] - c[k]) * e; }); };
    /** 골 다시 보기 — 슛한 선수 등 뒤에서, 또는 골문 뒤에서. */
    const replayEye = (R: NonNullable<typeof s.rep>, f: Frame): Eye3 => {
      const P = toField(R.side, ...R.ch.rec.shot), G = toField(R.side, 0, 0), d = [G[0] - P[0], G[1] - P[1]], l = Math.hypot(d[0], d[1]) || 1, ux = d[0] / l, uy = d[1] / l, u = cl((R.t - R.a) / (R.b - R.a), 0, 1), z = tall ? 0.92 : 1.2;
      if (R.eye) { const k = tall ? 9 : 7.5, o = R.ch.rec.end[0] > 0 ? 1 : -1, back = toField(R.side, -o * (tall ? 3.2 : 4.6), -k - 1); return { eye: [back[0], back[1], 3.4 + u * 0.7], look: [mix(P[0], f.ball.x, 0.35), mix(P[1], f.ball.y, 0.35), 1.1 + f.ball.z * 0.3], zoom: z }; }
      const back = 6.4 - u * 1.2, sx = (R.ch.rec.shot[0] > 0 ? -1 : 1) * (tall ? 1.4 : 2.2); return { eye: [P[0] - ux * back - uy * sx, P[1] - uy * back + ux * sx, 2.5 + u * 0.4], look: [mix(P[0], G[0], 0.55), mix(P[1], G[1], 0.55), 1.2], zoom: z };
    };
    const labels = (cam: Cam, figs: Fig[], rep: boolean) => {
      const A = s.act, act = new Set<number>(), keep = A && A.t > A.m.contact - 0.6 && !(A.m.chance.result === "goal" && A.hit) ? (A.m.side ? 0 : n0) + sides[A.m.side ? 0 : 1].xi.findIndex((p) => p.role === "GK") : -1; if (!rep) { if (A) { const o = A.m.side ? n0 : 0, q = A.m.steps[Math.max(0, A.step)]; if (A.hit) act.add(o + A.m.shooter); else { act.add(o + q.who); if (q.to != null) act.add(o + q.to); } } else if (s.note?.e.kind === "offside") act.add(s.note.i); else if (s.who >= 0) act.add(s.who); else if (s.land && s.land.to >= 0) act.add(s.land.to); }
      s.now += 1; if (s.now > s.nearAt) { s.nearAt = s.now + 14; s.near = rep || (A && A.t > A.m.contact) ? [] : figs.map((f, i) => ({ i, d: Math.hypot(f.x - s.ball[0], f.y - s.ball[1]) })).filter((x) => x.d < 15 && !act.has(x.i)).sort((p, q) => p.d - q.d).slice(0, small ? 2 : 4).map((x) => x.i); }
      const put: [number, number][] = [], seen = new Map<number, string>(), pos = figs.map((f) => cam.at(f.x, f.y, f.z + 2.02 * f.scale)); for (const [ids, lv] of [[[...act], "2"], [keep >= 0 ? [keep] : [], "1"], [s.near, "1"]] as [number[], string][]) for (const i of ids) { if (!pos[i]) continue; const [x, y] = pos[i]; if (seen.has(i) || (lv === "1" && put.some(([a, b]) => Math.abs(a - x) < 92 && Math.abs(b - y) < 26))) continue; put.push([x, y]); seen.set(i, lv); }
      pos.forEach(([x, y, k], i) => { const e = tags.current[i]; if (!e) return; const lv = k && x > 10 && x < W - 10 && y > 8 && y < H ? seen.get(i) ?? "" : ""; if (e.dataset.nm !== lv) e.dataset.nm = lv; if (lv || e.dataset.was) { e.style.transform = `translate3d(${cl(x, 46, W - 46).toFixed(1)}px,${Math.max(34, y).toFixed(1)}px,0)`; e.style.zIndex = String(lv === "2" ? 900 : 800); } });
    };
    /** 작은 지도 — 22명의 대형과 두 팀의 수비 라인. 점이 작아 세 프레임에 한 번이면 충분하다(이 화면에서 가장 비싼 그림이었다). */
    const radar = (figs: Fig[], ball: Scene["ball"]) => {
      const el_ = map.current, c = el_?.getContext("2d"); if (!el_ || !c) return; const w = el_.clientWidth, h = el_.clientHeight; if (!w) return; if (el_.width !== Math.round(w * r)) { el_.width = Math.round(w * r); el_.height = Math.round(h * r); } c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, w, h); const P = 5, X = (x: number) => P + (x / PL) * (w - P * 2), Y = (y: number) => P + (y / PW) * (h - P * 2);
      c.strokeStyle = "rgb(255 255 255 / .34)"; c.lineWidth = 1; c.strokeRect(X(0), Y(0), X(PL) - X(0), Y(PW) - Y(0)); c.beginPath(); c.moveTo(X(PL / 2), Y(0)); c.lineTo(X(PL / 2), Y(PW)); c.stroke(); c.beginPath(); c.arc(X(PL / 2), Y(PW / 2), X(9.15) - X(0), 0, 7); c.stroke(); for (const x of [0, PL - 16.5]) c.strokeRect(X(x), Y(13.8), X(16.5) - X(0), Y(54.2) - Y(13.8));
      for (const k of [0, 1] as const) { const b = figs.filter((f) => f.side === k && !f.gk).map((f) => f.x).sort((p, q) => (k ? q - p : p - q)).slice(0, 4); const x = b.reduce((n, v) => n + v, 0) / (b.length || 1); c.globalAlpha = 0.5; c.fillStyle = colors[k]; c.fillRect(X(x) - 0.75, Y(4), 1.5, Y(PW - 4) - Y(4)); c.globalAlpha = 1; }
      for (const f of figs) { c.beginPath(); c.arc(X(f.x), Y(f.y), f.on > 0.4 ? 3.6 : 2.7, 0, 7); c.fillStyle = colors[f.side]; c.fill(); c.lineWidth = 0.8; c.strokeStyle = f.on > 0.4 ? "#fff" : "rgb(0 0 0 / .6)"; c.stroke(); } c.beginPath(); c.arc(X(ball.x), Y(ball.y), 2.1, 0, 7); c.fillStyle = "#fff"; c.fill(); c.strokeStyle = "#000"; c.stroke();
    };
    const tween = (A: Fig[], B: Fig[], u: number) => B.map((f, k) => { const g = A[k]; return { ...f, x: mix(g.x, f.x, u), y: mix(g.y, f.y, u), z: mix(g.z, f.z, u), h: g.h + turn(f.h - g.h) * u, pose: blend(g.pose, f.pose, u), scale: 1.08 * (f.ref ? 1 : sizes[k][0]), on: 0 }; });
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);          // 다음 장면부터 예약 — 한 장면에서 오류가 나도 경기가 멈춰 서지 않는다
      const dt = Math.min(0.05, (now - last) / 1000) * rate.current; last = now; let rep: Frame | null = null, dir: Eye3 | null = null;
      if (s.over > -9) {
        if (ctl.current.skip) { ctl.current.skip = false; if (s.act) leave(); else if (s.f && s.cut && !s.roll) { hush(); if (s.next) begin(s.next.m.chance, s.next.m, s.next.at), leave(); else s.tv = Math.max(s.tv, s.cut.len); } }
        else if (s.rep) { const R = s.rep, c0 = s.act!.m.contact; R.t += dt * (R.t > c0 - 0.12 && R.t < R.hit + 0.1 ? 0.26 : R.t > R.hit ? 0.5 : 0.62); if (R.t >= R.b) leave(); else { const i = s.film.findIndex((f) => f.t >= R.t), b = s.film[Math.max(1, i)] ?? s.film[s.film.length - 1], a = s.film[Math.max(0, i - 1)], u = cl((R.t - a.t) / Math.max(1e-4, b.t - a.t), 0, 1); rep = { t: R.t, ball: { ...b.ball, x: mix(a.ball.x, b.ball.x, u), y: mix(a.ball.y, b.ball.y, u), z: mix(a.ball.z, b.ball.z, u), r: 0.13 }, figs: tween(a.figs, b.figs, u), crew: tween(a.crew, b.crew, u) }; dir = replayEye(R, rep); } }
        else { const o = s.roll; if (o?.done && (o.t += dt) >= o.T) { s.roll = null; if (o.big) cb.current.onGap(null); } if (s.act) acting(dt); else if (tape) live(dt); else idle(dt); move(dt); }
      }
      s.party = Math.max(0, s.party - dt * 0.16); dir ??= eyeOf(s.cam); const k = (dir.zoom * W) / Math.max(1, Math.hypot(...dir.eye.map((v, i) => v - dir!.look[i]))), scale = cl((small ? 31 : 43) / (k * 1.83), 1.12, small ? 2.1 : 1.75), now0 = rep && s.live ? s.live : (s.live = bodies(dt, scale)); if (s.act && !s.rep && dt > 0) s.film.push({ t: s.act.t, ...now0 }); const now_ = rep ?? { t: 0, ...now0 };
      const A = s.act, gold: [number, number, number] = [1, 0.84, 0.42], white: [number, number, number] = [1, 1, 1], rings = [] as Scene["rings"]; if (A?.hit && !rep) for (const d of [0, 0.22, 0.44]) { const u = (s.since * (A.m.chance.result === "goal" ? 0.8 : 1.6) - d) / 1.1; if (u > 0 && u < 1) rings.push({ p: A.m.chance.result === "goal" ? toField(A.m.side, A.m.steps[A.m.steps.length - 1].b[0], -0.4) : s.trails[s.trails.length - 1]?.b ?? s.ball, r: 0.8 + u * 8, k: (1 - u) * 0.8, c: A.m.chance.result === "goal" ? gold : white }); }
      const N = s.note; if (N && N.e.kind === "regain") for (const d of [0, 0.3]) { const u = (N.t - d) / 1.1; if (u > 0 && u < 1) rings.push({ p: N.p, r: 0.8 + u * 7, k: (1 - u) * 0.9, c: kits[N.e.side].glow }); }
      const scene: Scene = { figs: now_.figs, crew: now_.crew, ball: now_.ball, t: now / 1000, party: s.party, side: N ? N.e.side : 0, rings, line: N && N.e.kind === "offside" ? { x: N.x, k: ease((N.t - 0.35) / 0.3) * (1 - ease((N.t - LAST.offside + 0.2) / 0.5)), c: [0.55, 0.85, 1] } : null,
        ribbons: rep ? [] : s.trails.map((t) => ({ a: t.a, b: t.b, u: t.u, lift: t.lift, w: (t.tone === "shot" ? 0.2 : 0.13) * scale, c: t.tone === "shot" ? gold : white, k: t.tone === "old" ? 0.16 : t.tone === "shot" ? 0.85 : 0.5 })) };
      const cam = camera(dir, W, H); if (g3?.lost()) { g3 = null; cancelAnimationFrame(raf); setTimeout(() => setSize(([a, b]) => [a, b]), 60); return; }
      if (g3) { g3.draw(scene, dir); labels(cam, now_.figs, !!rep); } else if (c2) { const e = { x: PL / 2, y: PW / 2, w: tall ? Math.max(75, (W / H) * 112) : Math.max(100, (W / H) * 57) }, k2 = lens(tall, e, W, H); flat(c2, k2, tall, r, colors, s.trails, now_.figs, now_.ball); labels({ ...k2, at: (x, y, z) => k2.at(...world(tall, x, y), z) }, now_.figs, false); }
      if (s.now % 3 < 1) radar(now_.figs, now_.ball);
    };
    raf = requestAnimationFrame(tick); return () => { gone = true; cancelAnimationFrame(raf); g3_?.free(); };
  }, [size, sides, xy, kits, colors, names, chances, show, home, log, clips, from, to, seed, n0, only, tape, ctl, bar]);
  return (
    <div className={m.pitch} ref={box}>
      <div ref={host} className={m.field} aria-hidden="true" />
      {cast.flatMap((s, k) => s.xi.map((p, i) => <span key={`${k}${i}${p.name}`} className={m.who} data-side={k} ref={(e) => { tags.current[(k ? n0 : 0) + i] = e; }}><span><Face club={p.club} league={p.league} name={p.name} color={colors[k]} size={26} /><b>{surname(p.name)}</b></span></span>))}
      <canvas ref={map} className={m.radar} aria-hidden="true" />
    </div>
  );
}
