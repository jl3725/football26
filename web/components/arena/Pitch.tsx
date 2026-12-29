"use client";
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import type { Chance, Side } from "@/lib/arena/engine";
import { lens, paint, world, type Eye, type Trail } from "@/lib/arena/ground";
import { attacking, datesOf, defending, endOf, lineOf, moveOf, PL, PW, setPlaces, toAttack, toField, verdict, type Date_, type Move, type XY } from "@/lib/arena/play";
import { hash, rng, weighted } from "@/lib/arena/rng";
import { ease, type Cam } from "@/lib/cam";
import { surname } from "@/lib/names";
import { LINE } from "@/lib/xi";
import { spread } from "../v2/field";
import { Face } from "../v2/kit";
import a from "./arena.module.css";

// 2D 경기 — 얼굴을 넣은 바둑알 22개. 시계가 흐르는 동안은 전체 경기장에서 공을 돌리고, 기회가 나는 분에 카메라가 그 진영으로 따라 들어가 전개부터 슛까지 이어서 보여 준다.
// 화면이 끊기지 않게 선수는 늘 같은 규칙으로 움직인다: 자리(공 위치에 따른 대형)로 걸어가되, 패스를 받거나 찰 선수는 그 시각에 그 자리에 가 있는다.
export type Say = { tag: string; ko: string; side: 0 | 1; step: number };
export type Ctl = { skip: boolean };
type Cb = { onMin: (m: number) => void; onAct: (m: Move | null) => void; onSay: (s: Say) => void; onHit: (c: Chance) => void; onLeave: (c: Chance) => void; onSeen: (n: number) => void; onDone: () => void };
type Touch = { t: number; side: 0 | 1; i: number; push: number; shot?: Chance };
const PACE = 3.7, BEAT = 2.7, SIZE = 44, cl = (v: number, p: number, q: number) => Math.max(p, Math.min(q, v));

/** 장면과 장면 사이 — 점유율대로 공을 돌린다. 그림으로 안 보여 주는 슛(막히거나 멀리서 찬 것)은 그 분에 그 선수가 짧게 찬다. */
function touches(sides: [Side, Side], quiet: Chance[], poss: number, from: number, to: number, seed: number): Touch[] {
  const r = rng(seed + from), out: Touch[] = []; let side: 0 | 1 = r() < poss / 100 ? 0 : 1, n = 0, left = 3, t = from;
  const man = (s: 0 | 1, k: number) => { const xi = sides[s].xi; return xi.indexOf(weighted(xi, (m) => { const l = LINE[m.role]; return l === "GK" ? (k ? 0.02 : 0.5) : k < 2 ? (l === "DEF" ? 3 : l === "MID" ? 1.4 : 0.1) : l === "DEF" ? 0.5 : l === "MID" ? 2.2 : 1.4; }, r)); };
  while (t < to) {
    const c = quiet.find((x) => x.min >= t && x.min < t + BEAT * 1.15);
    if (c) {                                                                                            // 슛한 선수가 앞에 가 있게 두 토막 전부터 올라간다
      const last = out[out.length - 1], h = c.helper ? sides[c.side].xi.indexOf(c.helper) : -1; if (last && last.t > c.min - 2.4 && last.side !== c.side) out.pop();
      out.push({ t: Math.max(t - 1, c.min - 2.4), side: c.side, i: h >= 0 ? h : Math.max(0, man(c.side, 3)), push: 4 }, { t: c.min - 1, side: c.side, i: Math.max(0, sides[c.side].xi.indexOf(c.shooter)), push: 5, shot: c });
      side = c.side ? 0 : 1; n = 1; left = 2 + Math.floor(r() * 3); out.push({ t: c.min + 0.8, side, i: Math.max(0, sides[side].xi.findIndex((m) => m.role === "GK")), push: 1 }); t = c.min + 0.8 + BEAT * 0.55; continue;
    }
    if (left-- <= 0) { side = r() < poss / 100 ? 0 : 1; n = 0; left = 2 + Math.floor(r() * 4); }
    out.push({ t, side, i: Math.max(0, man(side, n)), push: Math.min(4, n) }); n++; t += BEAT * (0.8 + r() * 0.5);
  }
  return out;
}
/** 킥오프 때 두 팀이 선 자리(경기장 m). */
function seats(xy: [[number, number][], [number, number][]]): XY[][] {
  return ([0, 1] as const).map((s) => { const by = new Map(spread(xy[s].map(([x, y], i) => ({ x, y, i })), 21).map((p) => [p.i, p])); return xy[s].map((_, i) => { const p = by.get(i) ?? { x: 50, y: 50 }, own = 3.7 + (Math.max(0, 87 - p.y) / 70) * 44.6; return toField(s, ((p.x - 50) / 50) * 32, PL - own); }); });
}

export default function Pitch({ sides, xy, colors, chances, show, poss, from, to, seed, fast, paused, ctl, bar, on }: { sides: [Side, Side]; xy: [[number, number][], [number, number][]]; colors: [string, string]; chances: Chance[]; show: Set<Chance>; poss: number; from: number; to: number; seed: number; fast: boolean; paused: boolean; ctl: MutableRefObject<Ctl>; bar: MutableRefObject<HTMLElement | null>; on: Cb }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), men = useRef<(HTMLSpanElement | null)[]>([]), ball = useRef<HTMLSpanElement>(null), cb = useRef(on), hold = useRef(paused), rate = useRef(1), [size, setSize] = useState<[number, number]>([0, 0]); cb.current = on; hold.current = paused; rate.current = fast ? 2 : 1;
  const n0 = sides[0].xi.length, home = useMemo(() => seats(xy), [xy]), log = useMemo(() => touches(sides, chances.filter((c) => !show.has(c)), poss, from, to, seed), [sides, chances, show, poss, from, to, seed]);
  const st = useRef<null | { P: XY[]; clock: number; min: number; idx: number; k: number; held: number; who: number; ball: XY; z: number; fly: null | { a: XY; to: number; p: XY | null; t: number; dur: number; lift: number }; v: XY; act: null | { m: Move; t: number; dates: Map<number, Date_[]>; set: ReturnType<typeof setPlaces> | null; step: number; hit: boolean }; eye: Eye; over: number; trails: Trail[]; since: number; ball4: 0 | 1; off: number; wait: number }>(null);
  useEffect(() => { const el = box.current; if (!el) return; const f = () => setSize([el.clientWidth, el.clientHeight]), ro = new ResizeObserver(f); f(); ro.observe(el); return () => ro.disconnect(); }, []);
  useEffect(() => {
    const [W, H] = size, el = cv.current, c = el?.getContext("2d"), root = box.current; if (!W || !H || !el || !c || !root) return;
    const tall = W < H * 1.1, small = W < 640, r = Math.min(2, window.devicePixelRatio || 1), calm = matchMedia("(prefers-reduced-motion: reduce)").matches, wide: Eye = { x: PL / 2, y: PW / 2 + (tall ? 0 : 1), w: tall ? Math.max(75, (W / H) * 112) : Math.max(100, (W / H) * 57) };
    el.width = Math.round(W * r); el.height = Math.round(H * r); let raf = 0, last = performance.now();
    const s = (st.current ??= { P: home.flat().map((p) => [...p] as XY), clock: from - 1, min: from - 1, idx: 0, k: -1, held: 0, who: 0, ball: [PL / 2, PW / 2], z: 0, fly: null, v: [0, 60], act: null, eye: { ...wide }, over: 0, trails: [], since: 0, ball4: 0, off: 0, wait: 0 });
    const kick = (side: 0 | 1) => { s.P = home.flat().map((p) => [...p] as XY); const xi = sides[side].xi, i = Math.max(0, xi.findIndex((m) => m.role === "ST" || m.role === "AM")); s.P[(side ? n0 : 0) + i] = toField(side, 0, PL / 2 + 0.8); s.who = (side ? n0 : 0) + i; s.ball = [PL / 2, PW / 2]; s.fly = null; const nx = chances[s.idx]; s.held = Math.max(s.clock + 0.7, Math.min(s.clock + 3, (nx?.min ?? 99) - 1.8)); s.v = [0, 58]; };
    const say = (x: Say) => cb.current.onSay(x), sideOf = (k: number): 0 | 1 => (k >= n0 ? 1 : 0), man = (k: number) => sides[sideOf(k)].xi[k - (sideOf(k) ? n0 : 0)];
    const pass = (to: number, p: XY | null = null, speed = 24, lift = 0) => { const q = p ?? s.P[to]; s.fly = { a: [...s.ball] as XY, to, p, t: 0, dur: cl(Math.hypot(q[0] - s.ball[0], q[1] - s.ball[1]) / speed, 0.26, 0.85), lift }; };
    if (s.k < 0 && !s.act) kick(log[0]?.side ?? 0);

    /** 한 선수를 목표로 — 약속이 있으면 그 시각에 정확히, 없으면 대형의 자리로 걸어간다. */
    const walk = (k: number, target: XY, dt: number, top: number) => { const p = s.P[k], dx = target[0] - p[0], dy = target[1] - p[1], d = Math.hypot(dx, dy); if (d < 0.05) return; const v = Math.min(top, d * 2.6), u = Math.min(1, (v * dt) / d); p[0] += dx * u; p[1] += dy * u; };
    const begin = (ch: Chance) => {
      const m = moveOf(ch, sides[ch.side], xy[ch.side], seed), set = m.set ? setPlaces(m, sides[ch.side], sides[ch.side ? 0 : 1], xy[ch.side], xy[ch.side ? 0 : 1]) : null;
      s.act = { m, t: calm ? Math.max(0, m.hit - 0.01) : 0, dates: datesOf(m, lineOf), set, step: -1, hit: false }; s.fly = null; s.trails = []; s.ball4 = m.side;
      const o = m.side ? n0 : 0, d = m.side ? 0 : n0, [bx, by] = m.steps[0].b; s.v = [bx, by];
      if (set) { set.att.forEach((p, i) => { s.P[o + i] = toField(m.side, ...p); }); set.def.forEach((p, i) => { s.P[d + i] = toField(m.side, ...p); }); s.ball = toField(m.side, ...m.steps[0].b); s.P[o + m.steps[0].who] = toField(m.side, bx + (bx > 0 ? 1.4 : -1.4), by + 3); }                              // 멈춘 공은 자리를 잡은 데서 시작
      let cut = !!set; if (!set) {                                                                                                   // 반대쪽에서 막 넘어온 공 — 대형이 너무 멀면 자리를 잡은 데서 시작한다(하이라이트가 넘어가듯)
        const goal: XY[] = s.P.map((_, k) => { const z = sideOf(k), i = k - (z ? n0 : 0); return toField(m.side, ...(z === m.side ? attacking : defending)(xy[z][i], sides[z].xi[i].role === "GK", bx, by)); }), far = goal.map((g, k) => Math.hypot(g[0] - s.P[k][0], g[1] - s.P[k][1])).sort((p, q) => p - q)[Math.floor(goal.length * 0.6)];
        if (far > 7) { s.P = goal; s.P[o + m.steps[0].who] = toField(m.side, bx, by); s.ball = toField(m.side, bx + (bx > 0 ? -7 : 7), by + 5); cut = true; const [X, Y] = toField(m.side, bx * 0.4, Math.max(26, by * 0.62)); s.eye = { x: X, y: Y, w: tall ? 56 : 76 }; }
      }
      root.dataset.cut = ""; if (cut) { void root.offsetWidth; root.dataset.cut = "1"; } if (set) { const [X, Y] = toField(m.side, bx * 0.4, 12); s.eye = { x: m.side ? Math.max(X, tall ? 30 : 26) : Math.min(X, PL - (tall ? 30 : 26)), y: Y, w: tall ? cl(Math.abs(bx) + 26, 42, 62) : 66 }; }
      cb.current.onAct(m);
    };
    const leave = () => { const A = s.act; if (!A) return; const ch = A.m.chance; if (!A.hit) { A.hit = true; cb.current.onHit(ch); } s.act = null; s.trails = []; s.idx += 1; root.dataset.cut = ""; const other = (ch.side ? 0 : 1) as 0 | 1;
      if (ch.result === "goal") { kick(other); s.eye = { ...wide }; } else { const g = sides[other].xi.findIndex((m) => m.role === "GK"); s.who = (other ? n0 : 0) + Math.max(0, g); s.held = s.clock + 1.6; pass(s.who); }
      s.k = log.findLastIndex((x) => x.t <= s.clock); cb.current.onAct(null); cb.current.onSeen(s.idx); cb.current.onLeave(ch); };

    /** 전개 — 토막마다 공을 옮기고, 약속이 없는 선수는 대형을 따라 움직인다. */
    const acting = (dt: number) => {
      const A = s.act!, m = A.m, slow = A.t > m.contact - 0.1 && A.t < m.contact + 0.14 ? 0.45 : 1; A.t += dt * slow; const t = A.t, side = m.side, o = side ? n0 : 0, d = side ? 0 : n0, other = (side ? 0 : 1) as 0 | 1, def = sides[other].xi;
      const i = Math.max(0, m.steps.findLastIndex((x) => t >= x.at)), q = m.steps[i], u = cl((t - q.at) / q.dur, 0, 1); if (i !== A.step) { if (q.kind === "start" && !m.set) s.fly = { a: [...s.ball] as XY, to: o + q.who, p: toField(side, ...q.b), t: 0, dur: q.dur, lift: 0 }; else if (q.kind !== "start") s.fly = null; A.step = i; say({ tag: q.tag, ko: q.ko, side, step: i }); }
      const w = q.kind === "pass" || q.kind === "shot" ? 1 - (1 - u) ** 1.35 : u, at: XY = [q.a[0] + (q.b[0] - q.a[0]) * w, q.a[1] + (q.b[1] - q.a[1]) * w], B = toField(side, ...at); s.z = q.lift * 4 * w * (1 - w);
      if (q.kind === "start") { if (m.set) s.ball = toField(side, ...q.b); else { const v = ease(u), f = s.fly?.a ?? s.ball, p = toField(side, ...q.b); s.ball = [f[0] + (p[0] - f[0]) * v, f[1] + (p[1] - f[1]) * v]; } } else s.ball = B;
      s.who = q.kind === "shot" ? -1 : q.kind === "pass" ? (u >= 1 ? o + (q.to ?? 0) : -1) : t < q.at + q.dur * 0.6 && q.kind === "start" && !m.set ? -1 : o + q.who;
      s.trails = m.steps.slice(0, i + 1).filter((x) => x.kind !== "start").map((x, k, l) => ({ a: toField(side, ...x.a), b: toField(side, ...x.b), u: k === l.length - 1 && x === q ? w : 1, lift: x.lift, tone: x.kind === "shot" ? "shot" : x === q ? "now" : "old" } as Trail));
      const [bx, by] = q.kind === "start" ? q.b : at, e = 1 - Math.exp(-dt * 2.4); s.v = [s.v[0] + (bx - s.v[0]) * e, s.v[1] + (Math.max(4, by) - s.v[1]) * e];
      if (t >= m.hit && !A.hit) { A.hit = true; s.since = 0; say({ ...m.end, side, step: m.steps.length }); cb.current.onHit(m.chance); }
      const over = t - m.hit, res = m.chance.result, shotOn = t > m.contact, gx = m.steps[m.steps.length - 1].b[0];
      if (over > 0) { s.since = over; if (res === "save") { const p = toField(side, gx + Math.sign(gx || 1) * over * 3, 0.9 + over * 4.5); s.ball = over < 0.7 ? p : toField(side, gx + Math.sign(gx || 1) * 2.1, 4); } else if (res === "post") s.ball = toField(side, gx - Math.sign(gx) * over * 4, Math.min(13, over * 13)); else if (res === "block") s.ball = toField(side, gx + over * 5, at[1] + over * 5); }
      let press = -1, pd = 1e9; const bp = s.ball; def.forEach((x, k) => { if (x.role === "GK") return; const p = s.P[d + k], z = Math.hypot(p[0] - bp[0], p[1] - bp[1]); if (z < pd) { pd = z; press = k; } });
      sides[side].xi.forEach((x, k) => {
        const l = A.dates.get(k)?.find((g) => g.t > t), p = s.P[o + k];
        if (l) { const g = toField(side, ...l.p), rem = l.t - t, far = Math.hypot(g[0] - p[0], g[1] - p[1]); if (rem < far / 7.4 + 0.3) { const z = Math.min(1, (dt * slow) / Math.max(rem, 0.001)); p[0] += (g[0] - p[0]) * z; p[1] += (g[1] - p[1]) * z; return; } }
        if (over > 0 && res === "goal" && x.role !== "GK") { const cx = Math.sign(m.chance.rec.shot[0] || 1) * 27; const near = Math.hypot(p[0] - s.P[o + m.shooter][0], p[1] - s.P[o + m.shooter][1]); walk(o + k, k === m.shooter ? toField(side, cx, 5) : near < 26 ? [s.P[o + m.shooter][0] + (k % 3) * 1.8 - 1.8, s.P[o + m.shooter][1] + ((k % 4) - 1.5) * 2] : toField(side, ...attacking(xy[side][k], false, 0, 40)), dt, k === m.shooter ? 7 : 5.6); return; }
        const fixed = A.set && t < m.steps[0].dur + 1.6 ? A.set.att.get(k) : null; if (k === m.shooter && shotOn) return; walk(o + k, toField(side, ...(fixed ?? attacking(xy[side][k], x.role === "GK", s.v[0], s.v[1]))), dt, 6.4);
      });
      def.forEach((x, k) => {
        const p = d + k; if (x.role === "GK") {
          const at_: XY = shotOn ? (res === "save" ? [gx, 0.8] : res === "goal" ? [m.set === "pen" ? -gx * 0.7 : gx * 0.5, 0.7] : [gx * 0.55, 0.8]) : A.set?.def.get(k) && t < m.contact ? A.set.def.get(k)! : defending(xy[other][k], true, bx, by), g = toField(side, ...at_), rem = shotOn ? Math.max(0.02, m.hit - t) : 9; if (shotOn && over < 0) { const z = Math.min(1, (dt * slow) / rem); s.P[p][0] += (g[0] - s.P[p][0]) * z; s.P[p][1] += (g[1] - s.P[p][1]) * z; } else walk(p, g, dt, 5); return; }
        if (res === "block" && k === press && shotOn) { walk(p, bp, dt, 12); return; }
        const fixed = A.set && t < m.steps[0].dur + 0.5 ? A.set.def.get(k) : null, base = fixed ?? defending(xy[other][k], false, s.v[0], s.v[1]), chase = !A.set && k === press && s.who >= 0 && !shotOn; let g = toField(side, ...base); if (chase) { const z = toAttack(side, bp[0], bp[1]); g = toField(side, z[0] * 0.94, Math.max(2, z[1] - 3.1)); } walk(p, g, dt, over > 0 ? 2.2 : m.chance.rec.start === "break" ? 5.6 : chase ? 6.2 : 5.9);
      });
      if (over > 0 && res === "goal") s.who = o + m.shooter; if (bar.current) bar.current.style.setProperty("--p", String(cl(t / m.hit, 0, 1)));
      if (t >= m.total) leave();
    };
    /** 장면 사이 — 시계가 흐른다. */
    const idle = (dt: number) => {
      const soon = chances[s.idx], near = soon && !show.has(soon) && soon.min > s.clock && soon.min - s.clock < 2.4, gun = near ? (soon.side ? n0 : 0) + sides[soon.side].xi.indexOf(soon.shooter) : -1;
      const late = near && soon.min - s.clock < 0.25 && s.wait < 1.4 && toAttack(soon.side, ...s.P[gun])[1] > soon.rec.shot[1] + 5; s.wait = late ? s.wait + dt : near ? s.wait : 0; s.clock = Math.min(to, s.clock + (late ? 0 : dt * PACE * (near ? 0.55 : 1))); const nx = chances[s.idx]; if (nx && show.has(nx) && s.clock >= nx.min) { s.clock = nx.min; s.min = nx.min; cb.current.onMin(nx.min); begin(nx); return; }
      if (nx && !show.has(nx) && s.clock >= nx.min + 0.6) { s.idx += 1; cb.current.onSeen(s.idx); }
      if (Math.floor(s.clock) !== s.min) { s.min = Math.floor(s.clock); cb.current.onMin(s.min); }
      const k = log.findLastIndex((x) => x.t <= s.clock); if (k > s.k && s.clock > s.held) { s.k = k; const x = log[k]; s.who = (x.side ? n0 : 0) + x.i; pass(s.who); const y = toAttack(x.side, ...s.P[s.who])[1]; say({ tag: y > 68 ? "BUILD UP" : y > 36 ? "MIDFIELD" : "FINAL THIRD", ko: surname(man(s.who).name), side: x.side, step: -1 }); }
      const cur = log[Math.max(0, s.k)]; if (cur?.shot && s.who >= 0 && s.clock > cur.shot.min && s.clock < cur.shot.min + 0.7 && !s.fly) { s.fly = { a: [...s.ball] as XY, to: -1, p: toField(cur.side, ...endOf(cur.shot)), t: 0, dur: 0.42, lift: 0 }; s.who = -1; say({ tag: "SHOT", ko: `${surname(cur.shot.shooter.name)} ${cur.shot.rec.how === "header" ? "헤더" : "슛"}`, side: cur.side, step: -1 }); }
      if (s.fly) { const f = s.fly; f.t += dt; const u = cl(f.t / f.dur, 0, 1), g = f.p ?? s.P[f.to]; s.ball = [f.a[0] + (g[0] - f.a[0]) * u, f.a[1] + (g[1] - f.a[1]) * u]; s.trails = f.to < 0 ? [{ a: f.a, b: g, u, lift: 0, tone: "shot" }] : []; if (u >= 1) { s.fly = null; if (f.to < 0 && cur?.shot) say({ ...verdict(cur.shot), side: cur.side, step: -1 }); } } else if (s.who >= 0) s.ball = [...s.P[s.who]] as XY;
      s.z = 0; const side = cur && s.clock > s.held ? cur.side : s.who >= 0 ? sideOf(s.who) : 0, by = s.clock <= s.held ? 58 : [66, 57, 47, 38, 27, 21][cur?.push ?? 1], bx = toAttack(side, s.ball[0], s.ball[1])[0], e = 1 - Math.exp(-dt * 1.7); if (side !== s.ball4) { s.v = [-s.v[0], PL - s.v[1]]; s.ball4 = side; } s.v = [s.v[0] + (bx - s.v[0]) * e, s.v[1] + (by - s.v[1]) * e];
      ([0, 1] as const).forEach((z) => sides[z].xi.forEach((x, j) => { const key = (z ? n0 : 0) + j, still = s.clock <= s.held && s.held - s.clock > 0.8 && s.k < 0, g = still ? home[z][j] : toField(side, ...(z === side ? attacking : defending)(xy[z][j], x.role === "GK", s.v[0], s.v[1])), ph = (hash(x.name) % 628) / 100; if (still && key === s.who) return; if (key === gun) { walk(key, toField(soon.side, ...soon.rec.shot), dt, 18); return; } walk(key, [g[0] + Math.sin(s.clock * 0.5 + ph) * 1.1, g[1] + Math.cos(s.clock * 0.42 + ph * 2) * 1.2], dt, 15); }));
      if (s.clock >= to && !chances[s.idx]) { s.over += dt; if (s.over > 0.5) { s.over = -99; cb.current.onDone(); } }
    };
    const draw = (cam: Cam) => {
      const A = s.act, ring = A && A.hit ? { p: A.m.chance.result === "goal" ? toField(A.m.side, A.m.steps[A.m.steps.length - 1].b[0], -0.6) : s.trails[s.trails.length - 1]?.b ?? s.ball, t: s.since * (A.m.chance.result === "goal" ? 0.8 : 1.6), c: A.m.chance.result === "goal" ? "#ffe27a" : "#dbe6f2" } : null;
      paint(c, cam, tall, r, colors, s.trails, ring);
      const k = cam.at(...([...world(tall, s.eye.x, s.eye.y), 0] as [number, number, number]))[2], px = cl(k * (tall ? 3.3 : 2.75), small ? 23 : 27, small ? 40 : 50), need = (px * 1.04) / k, Q = s.P.map((p) => [...p] as XY), act = new Set<number>(); if (A) { const o = A.m.side ? n0 : 0, q = A.m.steps[Math.max(0, A.step)]; act.add(o + q.who); if (q.to != null) act.add(o + q.to); }
      for (let z = 0; z < 2; z++) for (let i = 0; i < Q.length; i++) for (let j = i + 1; j < Q.length; j++) { const dx = Q[j][0] - Q[i][0], dy = Q[j][1] - Q[i][1], d = Math.hypot(dx, dy); if (d >= need) continue; const g = need - d, ux = d < 0.01 ? 0 : dx / d, uy = d < 0.01 ? 1 : dy / d, fi = act.has(i), fj = act.has(j), wi = fi ? (fj ? 0.5 : 0) : fj ? 1 : 0.5; Q[i][0] -= ux * g * wi; Q[i][1] -= uy * g * wi; Q[j][0] += ux * g * (1 - wi); Q[j][1] += uy * g * (1 - wi); }          // 바둑알끼리 겹치지 않게
      root.style.setProperty("--dz", (px / SIZE).toFixed(3)); const poss_ = A ? A.m.side : s.who >= 0 ? sideOf(s.who) : -1, keep = A ? (A.m.side ? 0 : n0) + sides[A.m.side ? 0 : 1].xi.findIndex((m) => m.role === "GK") : -1;
      Q.forEach((p, i) => { const e = men.current[i]; if (!e) return; const [wx, wy] = world(tall, p[0], p[1]), [x, y, m] = cam.at(wx, wy); e.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`; e.style.visibility = m ? "visible" : "hidden"; e.style.zIndex = String(cl(Math.round(y), 0, 899) + (act.has(i) ? 40 : 0)); const has = i === s.who ? "1" : ""; if (e.dataset.has !== has) e.dataset.has = has; const nm = act.has(i) || i === s.who || i === keep ? "2" : !small && sideOf(i) === poss_ ? "1" : ""; if (e.dataset.nm !== nm) e.dataset.nm = nm; });
      const b = ball.current; if (b) { const [wx, wy] = world(tall, s.ball[0], s.ball[1]), [x, y, m] = cam.at(wx, wy, s.z); const own = s.who >= 0 && !s.fly && !(A && A.m.set && A.t < A.m.steps[0].dur) && !(A?.hit), sd = A ? A.m.side : s.who >= 0 ? sideOf(s.who) : s.ball4, off = (s.off += ((own ? px / 2 + 5 : 0) - s.off) * 0.3); b.style.transform = `translate3d(${(x + (tall ? off * 0.7 : off * (sd ? -1 : 1))).toFixed(1)}px,${(y + (tall ? off * (sd ? 0.75 : -0.75) : 0)).toFixed(1)}px,0) scale(${cl(m / 14, 0.72, 1.2).toFixed(2)})`; }
    };
    const look = (dt: number) => {
      const A = s.act; let g = wide; if (A) { const m = A.m, goal = m.side ? 0 : PL, step = m.steps[Math.max(0, A.step)], ahead = step.kind === "pass" ? toField(m.side, ...step.b) : s.ball, side_ = s.ball[1] + (ahead[1] - s.ball[1]) * 0.45, near = m.set ? 0.55 : A.t > m.contact - 1 ? 0.5 : 0.36, x = s.ball[0] + (goal - s.ball[0]) * near, off = Math.max(Math.abs(side_ - PW / 2), Math.abs(ahead[1] - PW / 2) * 0.8), w = tall ? cl(off + 24, m.set === "pen" ? 36 : 42, 62) : m.set === "pen" ? 50 : A.t > m.contact - 1.2 ? 60 : 68, lim = (tall ? ((H / W) * w) / 1.74 : w / 2) - (tall ? 9 : 8); g = { x: m.side ? Math.max(lim, x) : Math.min(PL - lim, x), y: PW / 2 + (side_ - PW / 2) * (tall ? 0.56 : 0.45), w }; } else g = { ...wide, x: wide.x + (s.ball[0] - PL / 2) * (tall ? 0.05 : 0.2) };
      if (calm) { s.eye = A ? { ...g } : { ...wide }; return; } const e = 1 - Math.exp(-dt * (A ? 2.6 : 2)); s.eye = { x: s.eye.x + (g.x - s.eye.x) * e, y: s.eye.y + (g.y - s.eye.y) * e, w: s.eye.w + (g.w - s.eye.w) * e };
    };
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000) * rate.current; last = now;
      if (!hold.current && s.over > -9) { if (ctl.current.skip) { ctl.current.skip = false; if (s.act) leave(); } else if (s.act) acting(dt); else idle(dt); look(dt); }
      draw(lens(tall, s.eye, W, H)); raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [size, sides, xy, colors, chances, show, home, log, from, to, seed, n0, ctl, bar]);
  return (
    <div className={a.pitch2} ref={box}>
      <canvas ref={cv} aria-hidden="true" />
      {sides.flatMap((s, k) => s.xi.map((m, i) => <span key={`${k}${i}${m.name}`} className={a.disc} data-side={k} data-gk={m.role === "GK" ? "1" : undefined} ref={(e) => { men.current[(k ? n0 : 0) + i] = e; }}><span><Face club={m.club} league={m.league} name={m.name} color={colors[k]} size={SIZE - 6} /></span><i>{surname(m.name)}</i></span>))}
      <span className={a.orb} ref={ball} aria-hidden="true" />
    </div>
  );
}
