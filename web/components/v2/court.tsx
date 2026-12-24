"use client";
import { useId } from "react";
import k from "./kit.module.css";

// 원근 경기장 — 관중석에서 본 각도. 선과 잔디 줄을 같은 투영식으로 그려 선수 표식이 그 위에 정확히 선다.
export const W = 600;
const NEAR = 610, TOP = 34, pen = Math.acos(5.5 / 9.15), HALF = Math.PI / 2;
export type P = [number, number];
/** 높이 H·원근 세기 A 의 경기장. at = (u 왼→오, v 상대 골문→우리 골문) → 화면, vAt = 화면 높이 → v. */
export function court(H: number, A: number) {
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
export type Court = ReturnType<typeof court>;

/** 잔디·조명·선 — 그 위에 선수 표식을 at() 좌표로 얹는다. */
export function Ground({ c }: { c: Court }) {
  const id = useId().replace(/:/g, "");
  return (
      <svg className={k.court} viewBox={`0 0 ${W} ${c.H}`} aria-hidden="true">
        <defs>
          <radialGradient id={`l${id}`} cx=".5" cy=".45" r=".5"><stop offset="0" stopColor="#dfffd8" stopOpacity=".16" /><stop offset="1" stopColor="#dfffd8" stopOpacity="0" /></radialGradient>
          <radialGradient id={`v${id}`} cx=".5" cy=".5" r=".75"><stop offset=".5" stopColor="#06100a" stopOpacity="0" /><stop offset="1" stopColor="#06100a" stopOpacity=".7" /></radialGradient>
          <linearGradient id={`f${id}`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#000" stopOpacity=".55" /><stop offset=".22" stopColor="#000" stopOpacity="0" /></linearGradient>
        </defs>
        {c.grass.map((g, i) => <polygon key={i} points={g} className={i % 2 ? k.grassB : k.grassA} />)}
        {["l", "v", "f"].map((q) => <rect key={q} width={W} height={c.H} fill={`url(#${q}${id})`} />)}
        <g className={k.chalk}>{c.lines.map((l, i) => (i ? <polyline key={i} points={l} /> : <polygon key={i} points={l} />))}</g>
      </svg>
  );
}
