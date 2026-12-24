"use client";
import type { Placement } from "@/lib/api";
import { surname } from "@/lib/names";
import { usePeek } from "../PlayerPeek";
import { Face, Ovr, useWidth } from "../v2/kit";
import s from "./team.module.css";

// 원근 경기장 — 관중석에서 본 각도. 선과 잔디 줄을 같은 투영식으로 그려 선수 표식이 그 위에 정확히 선다.
const W = 600, NEAR = 610, TOP = 34, pen = Math.acos(5.5 / 9.15), HALF = Math.PI / 2;
type P = [number, number];
/** 높이 H·원근 세기 A 의 경기장. at = (u 왼→오, v 상대 골문→우리 골문) → 화면, vAt = 화면 높이 → v. */
function court(H: number, A: number) {
  const BOT = H - 18, sc = (v: number) => 1 / (1 + (1 - v) * A), far = sc(0);
  const at = (u: number, v: number): P => [W / 2 + (u - 0.5) * NEAR * sc(v), BOT - ((BOT - TOP) * (1 - sc(v))) / (1 - far)];
  const vAt = (y: number) => 1 - (1 / (1 - ((BOT - y) / (BOT - TOP)) * (1 - far)) - 1) / A;
  const pts = (xs: P[]) => xs.map(([u, v]) => at(u, v).map((n) => n.toFixed(1)).join(",")).join(" ");
  const box = (u0: number, v0: number, u1: number, v1: number) => pts([[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  const arc = (cv: number, a0: number, a1: number) => pts(Array.from({ length: 41 }, (_, i): P => { const a = a0 + ((a1 - a0) * i) / 40; return [0.5 + (9.15 / 68) * Math.cos(a), cv + (9.15 / 105) * Math.sin(a)]; }));
  const lines = [box(0, 0, 1, 1), pts([[0, 0.5], [1, 0.5]]), arc(0.5, 0, 2 * Math.PI), arc(0.105, HALF - pen, HALF + pen), arc(0.895, -HALF - pen, -HALF + pen),
    pts([[0.204, 0], [0.204, 0.157], [0.796, 0.157], [0.796, 0]]), pts([[0.204, 1], [0.204, 0.843], [0.796, 0.843], [0.796, 1]]),
    pts([[0.365, 0], [0.365, 0.052], [0.635, 0.052], [0.635, 0]]), pts([[0.365, 1], [0.365, 0.948], [0.635, 0.948], [0.635, 1]])];
  return { H, sc, at, vAt, lines, grass: Array.from({ length: 16 }, (_, i) => box(-0.6, (i - 2) / 12, 1.6, (i - 1) / 12)), first: 92, last: H - 48 };
}
const WIDE = { ...court(500, 0.5), gap: 0.23, step: 98, zig: 13, wing: 0 }, TALL = { ...court(690, 0.26), gap: 0.255, step: 132, zig: 20, wing: 18 };   // 휴대폰은 높고 원근이 약하게

/** 선수 자리 — 줄(수비·중원·공격)을 화면에서 같은 간격으로 두어 앞줄 얼굴이 뒷줄 이름을 덮지 않는다. */
function seats(xs: Placement[], c: typeof WIDE): P[] {
  const px = xs.map((a) => a.x / 100), py = xs.map(() => 0), rows: number[][] = [];
  xs.map((_, j) => j).sort((a, b) => xs[a].y - xs[b].y).forEach((j) => { const r = rows[rows.length - 1]; if (r && xs[j].y - xs[r[0]].y < 9) r.push(j); else rows.push([j]); });
  const n = rows.length - 1, step = Math.min(c.step, (c.last - c.first) / Math.max(1, n));
  rows.forEach((r, k) => {
    const mean = r.reduce((t, j) => t + xs[j].y, 0) / r.length;
    r.sort((a, b) => xs[a].x - xs[b].x).forEach((j) => { py[j] = c.last - (n - k) * step + (xs[j].y - mean) * 1.2; });
    // 이름판이 부딪히면 가운데 기준으로 넓히고, 다섯이면 고르게 펴서 높이를 엇갈린다
    if (r.length >= 5) { r.forEach((j, i) => { px[j] = 0.08 + (0.84 * i) / (r.length - 1); py[j] += i % 2 ? c.zig : -c.zig; }); return; }
    if (r.length === 4) r.forEach((j, i) => { py[j] += i % 3 ? c.wing : -c.wing; });      // 좁은 화면 — 양쪽 측면을 조금 앞으로
    const gap = Math.min(1, ...r.slice(1).map((j, i) => px[j] - px[r[i]]));
    if (gap < c.gap && r.length === 4) r.forEach((j, i) => { px[j] = 0.1 + 0.8 * (i / 3); });
    else if (gap > 0 && gap < c.gap) r.forEach((j) => { px[j] = Math.max(0.09, Math.min(0.91, 0.5 + (px[j] - 0.5) * (c.gap / gap))); });
  });
  return xs.map((_, j) => [px[j], c.vAt(py[j])]);
}

export default function Pitch({ xs, club, color }: { xs: Placement[]; club: string; color: string }) {
  const peek = usePeek(), [box, w] = useWidth<HTMLDivElement>(), c = w < 480 ? TALL : WIDE, uv = seats(xs, c);
  return (
    <div className={s.pitch} ref={box}>
      <svg viewBox={`0 0 ${W} ${c.H}`} aria-hidden="true">
        <defs>
          <radialGradient id="pl" cx=".5" cy=".45" r=".5"><stop offset="0" stopColor="#dfffd8" stopOpacity=".16" /><stop offset="1" stopColor="#dfffd8" stopOpacity="0" /></radialGradient>
          <radialGradient id="pv" cx=".5" cy=".5" r=".75"><stop offset=".5" stopColor="#06100a" stopOpacity="0" /><stop offset="1" stopColor="#06100a" stopOpacity=".7" /></radialGradient>
          <linearGradient id="pf" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity=".55" /><stop offset=".22" stopColor="#000" stopOpacity="0" /></linearGradient>
        </defs>
        {c.grass.map((g, i) => <polygon key={i} points={g} className={i % 2 ? s.grassB : s.grassA} />)}
        {["pl", "pv", "pf"].map((id) => <rect key={id} width={W} height={c.H} fill={`url(#${id})`} />)}
        <g className={s.chalk}>{c.lines.map((l, i) => (i ? <polyline key={i} points={l} /> : <polygon key={i} points={l} />))}</g>
      </svg>
      {xs.map((a, i) => {
        const real = !!a.player && a.player !== "—" && a.player !== "영입 필요", [u, v] = uv[i], [x, y] = c.at(u, v);
        return (
          <button key={a.slot + i} type="button" disabled={!real} data-out={a.injured ? "1" : undefined} style={{ left: `${(x / W) * 100}%`, top: `${(y / c.H) * 100}%`, zIndex: Math.round(v * 20) + 1 }}
            title={real ? `${a.player} · ${a.slot}${a.injured ? " · 결장 중" : ""}` : undefined} onClick={(e) => peek(e, { name: a.player, club, hint: { photo: a.photo, ovr: a.ovr ?? undefined } })}>
            <Face club={club} name={real ? a.player : "?"} color={color} size={Math.round(38 + 12 * c.sc(v))} />
            <span><Ovr v={a.ovr} />{real ? surname(a.player) : "공석"}</span>
          </button>
        );
      })}
    </div>
  );
}
