"use client";
import { useEffect, useMemo, useRef, type MutableRefObject } from "react";
import type { Chance, Side } from "@/lib/arena/engine";
import { hash, rng, weighted } from "@/lib/arena/rng";
import { ease } from "@/lib/cam";
import { surname } from "@/lib/names";
import { LINE } from "@/lib/xi";
import { FieldGround, MIDTV, seat, spread, TALLTV, TV } from "../v2/field";
import { Face, useWidth } from "../v2/kit";
import a from "./arena.module.css";

// 장면과 장면 사이의 경기장 — 두 팀이 대형을 지키며 공을 돌린다. 공의 주인은 점유율로 고르고, 기회가 난 분에는 그 슛을 쏜 선수에게 가 있다.
type Touch = { t: number; side: 0 | 1; i: number };
const GAP = 0.85;                                                                                    // 패스 사이(분)
function touches(sides: [Side, Side], chances: Chance[], poss: number, from: number, to: number, seed: number): Touch[] {
  const r = rng(seed + from), out: Touch[] = []; let side: 0 | 1 = r() < poss / 100 ? 0 : 1, left = 3, i = 5;
  const at = (s: 0 | 1, step: number) => { const xi = sides[s].xi; return xi.indexOf(weighted(xi, (m) => { const l = LINE[m.role]; return l === "GK" ? 0.12 : step < 2 ? (l === "DEF" ? 3 : l === "MID" ? 1.6 : 0.2) : l === "DEF" ? 0.6 : l === "MID" ? 2.2 : 1.6; }, r)); };
  for (let t = from; t < to; t += GAP * (0.75 + r() * 0.6)) {
    const c = chances.find((x) => x.min >= t && x.min - t < GAP * 3.2);                                  // 곧 기회 — 그 팀이 공을 잡고 올라간다
    if (c) { side = c.side; const xi = sides[side].xi, s = xi.indexOf(c.shooter), h = c.helper ? xi.indexOf(c.helper) : -1; i = c.min - t < GAP * 1.3 ? s : h >= 0 && c.min - t < GAP * 2.3 ? h : at(side, 2); left = 0; }
    else { if (left-- <= 0) { side = r() < poss / 100 ? 0 : 1; left = 2 + Math.floor(r() * 5); } i = at(side, 4 - left); }
    if (i < 0) i = 5; out.push({ t, side, i });
  }
  return out;
}
export default function Field({ sides, xy, colors, chances, poss, from, to, seed, clock, hot }: { sides: [Side, Side]; xy: [[number, number][], [number, number][]]; colors: [string, string]; chances: Chance[]; poss: number; from: number; to: number; seed: number; clock: MutableRefObject<number>; hot?: { side: 0 | 1; name: string } | null }) {
  const [box, w] = useWidth<HTMLDivElement>(960), f = w < 460 ? TALLTV : w < 640 ? MIDTV : TV, men = useRef<(HTMLSpanElement | null)[]>([]), ball = useRef<HTMLSpanElement>(null);
  const spots = useMemo(() => ([0, 1] as const).flatMap((s) => { const sp = spread(xy[s].map(([x, y], i) => ({ x, y, i })), 21), by = new Map(sp.map((p) => [p.i, p])); return sides[s].xi.map((_, i) => { const p = by.get(i) ?? { x: 50, y: 50 }; return seat(f, s === 0, p.x, p.y); }); }), [xy, sides, f]);
  const log = useMemo(() => touches(sides, chances, poss, from, to, seed), [sides, chances, poss, from, to, seed]);
  useEffect(() => {
    let raf = 0; const n0 = sides[0].xi.length;
    const draw = () => {
      raf = requestAnimationFrame(draw); const t = clock.current, W = f.W, H = f.H; let k = log.findIndex((x) => x.t > t); k = k < 0 ? log.length - 1 : Math.max(0, k - 1); if (!log.length) return;
      const A = log[k], B = log[Math.min(log.length - 1, k + 1)], u = B.t > A.t ? ease(Math.min(1, Math.max(0, (t - A.t) / (B.t - A.t)) * 1.35)) : 0, push = (s: 0 | 1) => (s === A.side ? 1 : -1) * 0.5 + (s === B.side ? 1 : -1) * 0.5 * 1;
      const here = (s: 0 | 1, i: number): [number, number] => {
        const p = spots[(s ? n0 : 0) + i], m = sides[s].xi[i], gk = m?.role === "GK", dir = s ? -1 : 1, ph = (hash(m?.name ?? "") % 628) / 100, go = gk ? 0.01 : LINE[m?.role ?? "CM"] === "DEF" ? 0.07 : 0.11;
        return [p.l + dir * go * (push(s) * 0.5 + 0.25) + (gk ? 0 : Math.sin(t * 0.9 + ph) * 0.011), Math.max(0.05, Math.min(0.95, p.t + (gk ? 0 : Math.cos(t * 0.7 + ph * 2) * 0.017)))]; };
      const place = (e: HTMLElement | null, l: number, q: number, lift = 0) => { if (!e) return; const [x, y] = f.at(l, q); e.style.left = `${((x / W) * 100).toFixed(2)}%`; e.style.top = `${(((y - lift) / H) * 100).toFixed(2)}%`; e.style.zIndex = String(Math.round(y / 2) + 2); };
      const now = ([0, 1] as const).map((s) => sides[s].xi.map((_, i) => here(s, i)));
      for (const p of now[0]) for (const q of now[1]) { const dt = q[1] - p[1]; if (Math.abs(p[0] - q[0]) < 0.055 && Math.abs(dt) < 0.115) { const m = (0.115 - Math.abs(dt)) / 2, g = dt < 0 ? -1 : 1; p[1] -= m * g; q[1] += m * g; } }          // 마주 선 두 선수의 이름이 겹치지 않게
      ([0, 1] as const).forEach((s) => sides[s].xi.forEach((_, i) => { const e = men.current[(s ? n0 : 0) + i], [l, q] = now[s][i]; place(e, l, q); if (e) e.dataset.has = s === A.side && i === A.i && u < 0.5 ? "1" : ""; }));
      const [al, at] = now[A.side][A.i], [bl, bt] = now[B.side][B.i], far = Math.hypot(bl - al, (bt - at) * 0.65); place(ball.current, al + (bl - al) * u, at + (bt - at) * u, far > 0.28 ? Math.sin(u * Math.PI) * far * W * 0.14 : 0); if (ball.current) ball.current.style.zIndex = "900";
    };
    draw(); return () => cancelAnimationFrame(raf);
  }, [spots, log, f, sides, clock]);
  return (
    <div className={a.field} ref={box} data-tall={f.tall ? "1" : undefined} data-hot={hot ? "1" : undefined}>
      <FieldGround f={f} />
      {sides.flatMap((s, k) => s.xi.map((m, i) => <span key={`${k}${i}${m.name}`} className={a.man} data-side={k} data-lit={hot && hot.side === k && hot.name === m.name ? "1" : undefined} ref={(e) => { men.current[(k ? sides[0].xi.length : 0) + i] = e; }}><Face club={m.club} league={m.league} name={m.name} color={colors[k]} size={f.tall ? 31 : 36} /><i>{surname(m.name)}</i></span>))}
      <span className={a.ball} ref={ball} aria-hidden="true" />
    </div>
  );
}
