"use client";
import { useMemo } from "react";
import { Badge, useWidth } from "../../v2/kit";
import { Floor, relax } from "../kit";

// 구단 궤도 — 가운데(문장·국기)를 중심으로 구단이 기울어진 고리 위에 선다. 가까울수록 관계가 많고, 줄 색 = 관계 종류, 굵기 = 건수.
export type Star = { key: string; name: string; logo?: string; w: number; tag?: string; mark?: boolean; strands: { c: string; n: number; dash?: string }[] };
const abbr = (s: string) => s.replace(/[^A-Za-zÀ-ž ]/g, "").split(/\s+/).map((x) => x[0]).join("").slice(0, 3).toUpperCase() || s.slice(0, 2);
/** 문장이 없는 구단은 머리글자 방패. */
export const Crest = ({ src, name, size }: { src?: string; name: string; size: number }) => (src ? <Badge src={src} size={size} /> : <span className="or2-x" style={{ width: size * 0.86, height: size, fontSize: Math.max(11, size * 0.3) }} aria-hidden="true">{abbr(name)}</span>);

export default function Orbit({ hub, stars, sel, onPick, color, label }: { hub: { src?: string; name: string; round?: boolean }; stars: Star[]; sel: string; onPick: (k: string) => void; color: string; label: string }) {
  const [box, w] = useWidth<HTMLDivElement>(780), tall = w < 560, H = tall ? Math.min(760, 330 + stars.length * 27) : Math.round(Math.min(600, Math.max(480, w * 0.66))), cx = w / 2, cy = H * 0.49, hs = tall ? 74 : 104;
  const top = Math.max(1, ...stars.map((s) => s.w)), RX = w * (tall ? 0.38 : 0.415), RY = H * (tall ? 0.42 : 0.385);
  const xs = useMemo(() => {
    const n = stars.length, out = [{ s: null as Star | null, x: cx, y: cy }, ...stars.map((s, i) => { const a = -Math.PI / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * ((2 * Math.PI) / n), q = i === 0 ? 0.72 : 1 - 0.3 * Math.sqrt(s.w / top) * (n > 9 ? 1.1 : 0.5) + (i % 2 ? 0.06 : 0); return { s, x: cx + RX * q * Math.cos(a), y: cy + RY * q * Math.sin(a) }; })];
    return relax(out, tall ? 92 : 122, tall ? 84 : 100, { l: tall ? 44 : 66, r: w - (tall ? 44 : 66), t: 48, b: H - 46 }, 1).slice(1).map((o) => ({ ...o, z: Math.round(((tall ? 32 : 38) + (tall ? 14 : 30) * Math.sqrt(o.s!.w / top)) * (0.88 + (0.22 * o.y) / H)) }));
  }, [stars, w, H]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="st2" ref={box} style={{ height: H }} role="group" aria-label={label}>
      <Floor W={w} H={H} rings={[[RX * 0.52, RY * 0.52], [RX * 1.04, RY * 1.02]]} color={color} y={0.49} />
      <svg className="or2-s" viewBox={`0 0 ${w} ${H}`} aria-hidden="true">{xs.map(({ s, x, y }) => s!.strands.map((t, i) => { const off = (i - (s!.strands.length - 1) / 2) * 20, dx = x - cx, dy = y - cy, L = Math.hypot(dx, dy) || 1, on = sel === s!.key; return <path key={s!.key + i} d={`M${cx},${cy} Q${(cx + x) / 2 - (dy / L) * off},${(cy + y) / 2 + (dx / L) * off} ${x},${y}`} fill="none" stroke={t.c} strokeOpacity={on ? 1 : 0.38} strokeWidth={(on ? 2.4 : 1.6) + t.n * 1.5} strokeDasharray={t.dash} strokeLinecap="round" />; }))}</svg>
      <span className="or2-h" style={{ left: cx, top: cy }}>{hub.round ? <img src={hub.src} alt="" style={{ width: hs * 0.86, height: hs * 0.86 }} /> : <Crest src={hub.src} name={hub.name} size={hs} />}</span>
      {xs.map(({ s, x, y, z }) => <button key={s!.key} type="button" className="st2-m or2-m" aria-pressed={sel === s!.key} onClick={() => onPick(s!.key)} style={{ left: x, top: y, zIndex: Math.round(y) }}><Crest src={s!.logo} name={s!.name} size={z} /><span className="st2-t" data-mark={s!.mark ? "1" : undefined}>{s!.name}{s!.tag && <b>{s!.tag}</b>}</span></button>)}
    </div>
  );
}
