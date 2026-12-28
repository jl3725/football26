"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { blend, camera, ease, seg, trace, type Cam, type V3 } from "@/lib/cam";
import { shotAt, shots, startsOf } from "@/lib/goalCam";
import { chain, legAt, metres, sceneOf, type GoalRec, type Leg, type Scene } from "@/lib/goalScene";
import { surname } from "@/lib/names";
import { luminance } from "../player/format";
import { Face } from "../v2/kit";
import g from "./goalScene.module.css";

// 골 장면 — 공격하는 쪽 뒤에서 골문을 보는 카메라. 공은 기록된 자리(코너 깃발·슛 위치·골문 지점)를 지나고, 기록에 없는 구간은 점선.
export type Club = { team: string; league: string | null; color: string };
const D = 68 / 2, ARC = Math.acos(5.5 / 9.15), AFTER = 1.9, SHORT = 1.15, circle = (x: number, y: number, r: number, a: number, b: number, n = 28): V3[] => Array.from({ length: n + 1 }, (_, i) => { const t = a + ((b - a) * i) / n; return [x + r * Math.cos(t), y + r * Math.sin(t), 0]; });
const box = (w: number, d: number): V3[] => [...seg([-w, 0, 0], [-w, d, 0], 6), ...seg([-w, d, 0], [w, d, 0], 8), ...seg([w, d, 0], [w, 0, 0], 6)];
const LINES: V3[][] = [seg([-D, 0, 0], [D, 0, 0]), seg([-D, 0, 0], [-D, 105, 0], 40), seg([D, 0, 0], [D, 105, 0], 40), box(20.16, 16.5), box(9.16, 5.5), circle(0, 11, 9.15, Math.PI / 2 - ARC, Math.PI / 2 + ARC),
  circle(-D, 0, 1, 0, Math.PI / 2, 8), circle(D, 0, 1, Math.PI / 2, Math.PI, 8), seg([-D, 52.5, 0], [D, 52.5, 0]), circle(0, 52.5, 9.15, 0, 2 * Math.PI, 48)];

const rnd = (n: number) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const ROWS = 15, SEATS = Array.from({ length: ROWS * 104 }, (_, i) => ({ r: Math.floor(i / 104), x: ((i % 104) - 51.5) * 1.18 + (rnd(i) - 0.5) * 0.5, t: rnd(i + 9000), p: rnd(i + 5000) * 6.28 }));
/** 광고판 글자 — 그 자리의 원근대로 눕힌다. */
function board(c: CanvasRenderingContext2D, cam: Cam, text: string, r: number, ink: string) {
  c.save(); c.fillStyle = ink; c.font = "800 100px 'Barlow Condensed', 'Arial Narrow', sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; const w = Math.max(6, c.measureText(text).width / 115 + 2.2);
  for (let x = -w * Math.floor(44 / w); x <= 44; x += w) { const [ax, ay, k] = cam.at(x, -7, 0.56), [bx, by] = cam.at(x + 1, -7, 0.56), [zx, zy] = cam.at(x, -7, 1.56); if (!k || ax < -200 || ax > cam.W + 200) continue; const q = r / 115; c.setTransform((bx - ax) * q, (by - ay) * q, (ax - zx) * q, (ay - zy) * q, ax * r, ay * r); c.fillText(text, 0, 4); }
  c.restore();
}
/** 잔디·선·광고판·골대. hit = 공이 그물에 닿은 뒤 지난 시간(초) — 그물이 그만큼 출렁인다. */
function ground(c: CanvasRenderingContext2D, cam: Cam, color: string, s: Scene, hit: number, r = 1, name = "", ink = "#fff") {
  const { W, H } = cam, sky = c.createLinearGradient(0, 0, 0, H * 0.5); sky.addColorStop(0, "#04070b"); sky.addColorStop(1, "#0c1520"); c.fillStyle = sky; c.fillRect(0, 0, W, H);
  const poly = (p: V3[], fill: string | CanvasGradient) => { trace(c, cam, p, true); c.fillStyle = fill; c.fill(); };
  poly([[-75, -9, 0], [75, -9, 0], [75, -9 - ROWS * 0.95, 1 + ROWS * 0.62], [-75, -9 - ROWS * 0.95, 1 + ROWS * 0.62]], "#0a1018");                                                        // 관중석 — 골이 들어가면 들썩인다
  const wave = hit >= 0 ? Math.exp(-hit * 0.5) : 0, tone = ["#8fa0b5", "#5d6c80", color, "#c9d3de", color];
  for (const q of SEATS) { const [x, y, k] = cam.at(q.x, -9 - q.r * 0.95, 1.2 + q.r * 0.62 + wave * 0.32 * Math.abs(Math.sin(hit * 9 + q.p))); if (!k || x < -9 || x > W + 9 || y < -9) continue; const d = k * 0.23; c.globalAlpha = (0.2 + q.t * 0.34) * (1 - (q.r / ROWS) * 0.55) * (1 + wave * 0.7); c.fillStyle = tone[Math.floor(q.t * 4.99)]; c.beginPath(); c.arc(x, y, d, 0, 7); c.fill(); c.globalAlpha *= 0.6; c.fillRect(x - d * 1.25, y + d * 0.9, d * 2.5, d * 1.6); }
  c.globalAlpha = 1;
  for (let i = -2; i < 20; i++) poly([[-60, i * 5.5, 0], [60, i * 5.5, 0], [60, (i + 1) * 5.5, 0], [-60, (i + 1) * 5.5, 0]], i % 2 ? "#1a5c39" : "#134a2d");
  const far = cam.at(0, -7)[1], lamp = c.createRadialGradient(W / 2, far, 0, W / 2, far, W * 0.75); lamp.addColorStop(0, "rgb(225 255 235 / .16)"); lamp.addColorStop(1, "rgb(225 255 235 / 0)"); c.fillStyle = lamp; c.fillRect(0, 0, W, H);
  poly([[-46, -7, 0], [46, -7, 0], [46, -7, 1.15], [-46, -7, 1.15]], "#090d12"); c.globalAlpha = hit >= 0 ? 0.55 + 0.45 * Math.abs(Math.sin(hit * 9)) : 0.5; poly([[-46, -7, 0.12], [46, -7, 0.12], [46, -7, 1.03], [-46, -7, 1.03]], color); c.globalAlpha = 1; if (name) board(c, cam, hit >= 0 ? "GOAL" : name, r, ink);
  c.lineJoin = "round"; c.strokeStyle = "rgb(240 255 246 / .72)"; for (const l of LINES) { trace(c, cam, l); c.lineWidth = Math.max(1, Math.min(3.2, cam.at(l[0][0] * 0.5, 8)[2] * 0.12)); c.stroke(); }
  for (const x of [-D, D]) { trace(c, cam, [[x, 0, 0], [x, 0, 1.6]]); c.strokeStyle = "#f3f6f4"; c.lineWidth = 2; c.stroke(); poly([[x, 0, 1.6], [x + (x < 0 ? 0.85 : -0.85), 0, 1.35], [x, 0, 1.05]], color); }
  const amp = hit < 0 ? 0 : Math.exp(-hit * 2.1) * Math.cos(hit * 11) * 0.5 + (hit < 2.5 ? 0.35 : 0.1), push = (x: number, z: number) => amp * Math.exp(-((x - s.net[0]) ** 2 + (z - s.net[2]) ** 2) / 1.3) * 1.5, by = -2.1;
  c.strokeStyle = "rgb(236 244 250 / .3)"; c.lineWidth = 0.9;
  for (let i = 0; i <= 18; i++) { const x = -3.66 + (i * 7.32) / 18; trace(c, cam, Array.from({ length: 11 }, (_, k): V3 => { const z = (k * 2.44) / 10; return [x, by - push(x, z), z]; })); c.stroke(); if (i % 2 === 0) { trace(c, cam, [[x, 0, 2.44], [x, by, 2.44]]); c.stroke(); } }
  for (let k = 0; k <= 7; k++) { const z = (k * 2.44) / 7; trace(c, cam, Array.from({ length: 25 }, (_, i): V3 => { const x = -3.66 + (i * 7.32) / 24; return [x, by - push(x, z), z]; })); c.stroke(); for (const x of [-3.66, 3.66]) { trace(c, cam, [[x, 0, z], [x, by, z]]); c.stroke(); } }
  trace(c, cam, [[-3.66, 0, 0], [-3.66, 0, 2.44], [3.66, 0, 2.44], [3.66, 0, 0]]); c.strokeStyle = "#fff"; c.lineWidth = Math.max(2.4, cam.at(0, 0)[2] * 0.16); c.lineCap = "round"; c.stroke(); c.lineCap = "butt";
  const edge = c.createRadialGradient(W / 2, H * 0.5, H * 0.35, W / 2, H * 0.5, Math.max(W, H) * 0.72); edge.addColorStop(0, "rgb(3 7 10 / 0)"); edge.addColorStop(1, "rgb(3 7 10 / .72)"); c.fillStyle = edge; c.fillRect(0, 0, W, H);
}
/** 공이 지나온 길 — 기록 구간은 굵은 실선, 추정 구간은 점선. 바닥엔 그림자. */
function path(c: CanvasRenderingContext2D, cam: Cam, legs: Leg[], upto: number[], color: string) {
  legs.forEach((l, i) => {
    const u = upto[i]; if (u <= 0) return; const p = Array.from({ length: 37 }, (_, k) => legAt(l, (u * k) / 36)), shot = i === legs.length - 1;
    c.setLineDash([]); trace(c, cam, p.map(([x, y]): V3 => [x, y, 0.02])); c.strokeStyle = "rgb(0 0 0 / .34)"; c.lineWidth = 3; c.stroke();
    c.setLineDash(l.est ? [3, 8] : []); c.lineCap = "round"; trace(c, cam, p); c.strokeStyle = shot ? color : "#fff"; c.globalAlpha = 0.28; if (!l.est) { c.lineWidth = 11; c.stroke(); } c.globalAlpha = l.est ? 0.8 : 1; c.strokeStyle = shot ? "#ffe27a" : "#fff"; c.lineWidth = l.est ? 3 : 3.6; c.stroke(); c.globalAlpha = 1; c.setLineDash([]); c.lineCap = "butt";
  });
}
function ball(c: CanvasRenderingContext2D, cam: Cam, p: V3, spin: number) {
  const [gx, gy, gk] = cam.at(p[0], p[1], 0.02), [x, y, k] = cam.at(...p); if (!k || !gk) return; const r = Math.max(5, k * 0.26);
  c.fillStyle = "rgb(0 0 0 / .42)"; c.beginPath(); c.ellipse(gx, gy, r * 1.05, r * 0.36, 0, 0, 7); c.fill();
  c.save(); c.translate(x, y); c.fillStyle = "#fff"; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill(); c.clip(); c.rotate(spin); c.fillStyle = "#14191f"; for (let i = 0; i < 5; i++) { const a = (i * 2 * Math.PI) / 5; c.beginPath(); c.arc(Math.cos(a) * r * 0.95, Math.sin(a) * r * 0.95, r * 0.3, 0, 7); c.fill(); } c.beginPath(); c.arc(0, 0, r * 0.34, 0, 7); c.fill(); c.restore();
}

/** 골이 아닌 슛(ARENA)이 끝난 뒤의 공 — 막히면 앞으로 튀고, 골대에 맞으면 되돌아 나오고, 빗나가면 뒤로 흘러간다. */
function after(miss: NonNullable<GoalRec["miss"]>, b: V3, o: number): V3 {
  const s = b[0] < 0 ? -1 : 1, drop = (v: number) => Math.max(0.14, b[2] + v * o - 4.9 * o * o);
  return miss === "save" ? [b[0] + s * o * 7, 0.9 + o * 6.5, drop(2.2)] : miss === "post" ? [b[0] - s * o * 3.5, 0.3 + o * 12, drop(1.2)] : [b[0] * (1 + o * 0.35), -Math.min(6.4, o * 24), drop(b[2] > 2.6 ? 3.4 : 0.4)];
}

/** 카드에 쓰는 멈춘 그림 — 같은 카메라·같은 길. */
export function GoalStill({ rec, wing, color }: { rec: GoalRec; wing: number; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null), s = useMemo(() => sceneOf(rec, wing), [rec, wing]);
  useEffect(() => {
    const el = ref.current, c = el?.getContext("2d"); if (!el || !c) return; const W = 300, H = 168, r = Math.min(2, window.devicePixelRatio || 1); el.width = W * r; el.height = H * r; c.setTransform(r, 0, 0, r, 0, 0);
    const cam = camera(shots(s, W, H).still, W, H); ground(c, cam, color, s, 3); path(c, cam, s.legs, s.legs.map(() => 1), color); ball(c, cam, s.net, 0.5);
    for (const [p, f] of [[s.assist?.at, "#fff"], [s.scorer.at, "#ffe27a"]] as const) { if (!p) continue; const [x, y, k] = cam.at(p[0], p[1]); if (!k) continue; c.beginPath(); c.arc(x, y, 5, 0, 7); c.fillStyle = f; c.fill(); c.strokeStyle = "#06090c"; c.lineWidth = 2; c.stroke(); }
  }, [s, color]);
  return <canvas ref={ref} className={g.still} aria-hidden="true" />;
}

export default function GoalScene({ rec, wing, att, def, keeper, paused, men, onGoal, onEnd }: { rec: GoalRec; wing: number; att: Club; def: Club; keeper: string; paused: boolean; onGoal: () => void; onEnd: () => void;
  /** ARENA — 선수마다 실제 소속이 달라 얼굴을 그 구단에서 찾는다. 장면 전체가 계산으로 만든 것이라 기록·추정 구분도 없다. */ men?: Partial<Record<"s" | "a" | "k", { club: string; league: string }>> }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), who = useRef<Record<string, HTMLSpanElement | null>>({}), s = useMemo(() => sceneOf(rec, wing), [rec, wing]);
  const fire = useRef({ onGoal, onEnd }), hold = useRef(paused), [size, setSize] = useState<[number, number]>([0, 0]), [scored, setScored] = useState(false); fire.current = { onGoal, onEnd }; hold.current = paused;
  useEffect(() => { const el = box.current; if (!el) return; const f = () => setSize([el.clientWidth, el.clientHeight]), ro = new ResizeObserver(f); f(); ro.observe(el); return () => ro.disconnect(); }, []);
  const clock = useRef(0), done = useRef(0);
  useEffect(() => { clock.current = 0; done.current = 0; setScored(false); }, [s]);
  useEffect(() => {
    const [W, H] = size, el = cv.current, c = el?.getContext("2d"); if (!W || !H || !el || !c) return;
    const r = Math.min(2, window.devicePixelRatio || 1), v = shots(s, W, H), calm = matchMedia("(prefers-reduced-motion: reduce)").matches, starts = startsOf(s), lead = starts[0];
    el.width = Math.round(W * r); el.height = Math.round(H * r); let raf = 0, last = performance.now();
    const put = (k: string, x: number, y: number, z: number, cam: Cam, q: number) => { const e = who.current[k]; if (!e) return; const [px, py, m] = cam.at(x, y, z), [gx, gy] = cam.at(x, y); e.style.visibility = m ? "visible" : "hidden"; const f = Math.max(0.62, Math.min(1.35, m / 24)); e.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -100%) scale(${f.toFixed(3)})`; e.style.opacity = String(q); if (m) { c.fillStyle = `rgb(0 0 0 / ${0.4 * q})`; c.beginPath(); c.ellipse(gx, gy, 20 * f, 6.5 * f, 0, 0, 7); c.fill(); } };
    const draw = (t: number) => {
      const over = t - s.total, cam = camera(calm ? v.still : shotAt(s, v, t), W, H), u = s.legs.map((l, i) => Math.max(0, Math.min(1, (t - starts[i]) / l.dur))), li = Math.max(0, u.findLastIndex((x) => x > 0)), b = t < lead ? s.legs[0].a : legAt(s.legs[li], u[li]);
      c.setTransform(r, 0, 0, r, 0, 0); ground(c, cam, att.color, s, rec.miss ? -1 : over, r, att.team.toUpperCase(), 1.05 / (luminance(att.color) + 0.05) >= 2.6 ? "#fff" : "#0d1015"); path(c, cam, s.legs, u, att.color);
      const rush = ease((t - Math.max(0, s.contact - 1.5)) / Math.min(1.5, s.contact)), ox = s.scorer.from, solo = s.legs.length > 1 && s.legs[0].run && !s.assist, run = solo ? u[0] : rush, jump = rec.how === "header" ? Math.max(0, 1 - Math.abs(t - s.contact) / 0.34) * 0.75 : 0, dive = ease((t - s.contact) / Math.max(0.3, s.total - s.contact));
      const pen = rec.start === "pen", [sx, sy] = s.scorer.at, side = pen ? sx - 1.5 : sx, kx = rec.miss === "save" ? s.net[0] * dive : pen ? (s.net[0] > 0.6 ? -2.3 : 2.3) * dive : (Math.abs(s.net[0]) < 2.8 ? s.net[0] - (s.net[0] < 0 ? -1.7 : 1.7) : s.net[0] * 0.45) * dive; put("k", !pen && sy < 9 && Math.abs(kx - sx) < 2.6 ? sx + (sx >= 0 ? -2.6 : 2.6) : kx, 0.7,          // 골문 앞에선 득점자와 겹치지 않게 비켜 선다
        0.25 * dive * (s.net[2] > 1.4 ? 1 : 0), cam, 1);
      if (s.assist) { const f = s.legs[0], ahead = f.run && s.legs.length > 2 ? legAt(f, u[0]) : null; put("a", ahead ? ahead[0] : s.assist.at[0], ahead ? ahead[1] : s.assist.at[1], 0, cam, t > s.contact + 0.2 && over < 1 ? 0.65 : 1); }
      put("s", ox[0] + (side - ox[0]) * run, ox[1] + (sy - ox[1]) * run, jump, cam, 1); ball(c, cam, over > 0 && rec.miss ? after(rec.miss, b, over) : over > 0 ? [b[0], -0.9 * Math.min(1, over * 6), Math.max(0.14, b[2] - over * over * 3)] : b, t * 9);
    };
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now; if (!hold.current) clock.current += dt * (clock.current > s.contact - 0.12 && clock.current < s.contact + 0.06 ? 0.4 : 1);          // 차는 순간만 느리게
      if (calm) clock.current = Math.max(clock.current, s.total + 0.01); draw(calm ? s.total + 3 : clock.current);
      if (clock.current >= s.total && done.current < 1) { done.current = 1; setScored(!rec.miss); fire.current.onGoal(); }
      if (clock.current >= s.total + (rec.miss ? SHORT : AFTER) && done.current < 2) { done.current = 2; fire.current.onEnd(); return; }
      raf = requestAnimationFrame(tick);
    };
    if (done.current >= 2) draw(s.total + 3); else raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [size, s, rec.how, rec.miss, att.color]);
  const man = (k: string, name: string, c: Club, est = false) => name && <span key={k} ref={(e) => { who.current[k] = e; }} className={g.man} data-role={k}><Face club={men?.[k as "s"]?.club ?? c.team} league={men?.[k as "s"]?.league ?? c.league} name={name} color={c.color} size={56} /><b>{surname(name)}{est && !men && <small>추정</small>}</b></span>;
  return (
    <div className={g.scene} ref={box} data-goal={scored ? "1" : undefined} style={{ "--c": att.color } as CSSProperties} role="img" aria-label={`${rec.minute} ${rec.scorer} ${rec.miss ? "슛" : "득점"} 장면 — ${chain(rec).join(", ")}, 골문까지 ${metres(rec)}m${rec.place ? `, ${rec.place}` : ""}`}>
      <canvas ref={cv} />{man("k", rec.start === "own" && surname(keeper) === surname(rec.scorer) ? "" : keeper, def)}{s.assist && man("a", rec.assist, att, s.assist.est)}{man("s", rec.scorer, rec.start === "own" ? def : att)}
      <ol className={g.chain}>{chain(rec).map((x) => <li key={x}>{x}</li>)}<li>{metres(rec)}m</li>{rec.place && (!men || scored) && <li>{rec.place}</li>}</ol>
      {!men && s.legs.some((l) => l.est) && <p className={g.key}><i />기록<i data-est="1" />추정</p>}
    </div>
  );
}
