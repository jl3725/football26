"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { still } from "@/lib/motion";
import a from "./arena.module.css";

// ARENA 공용 부품 — 코인·구단 문장·전체 화면 창. 선수 카드는 card.tsx
export { Crests, Marks, PCard, Prints, useCrest, type Mark } from "./card";
export const Coin = ({ n, big, plus }: { n: number; big?: boolean; plus?: boolean }) => <span className={a.coin} data-big={big ? "1" : undefined}><i aria-hidden="true" /><b>{plus && n > 0 ? "+" : ""}{Number.isFinite(n) ? n.toLocaleString() : "∞"}</b><span className={a.sr}>코인</span></span>;
export const Crest = ({ src, name, size = 40, color }: { src?: string; name: string; size?: number; color?: string }) => (src ? <img className={a.crest} src={src} alt="" width={size} height={size} style={{ width: size, height: size }} /> : <span className={a.star} style={{ width: size, height: size, "--c": color ?? "#4a5a78" } as CSSProperties} aria-hidden="true">{name.slice(0, 3).toUpperCase()}</span>);

/** 카드 뒷면 — glow = 등급(재질 색 빛으로 먼저 암시), kind = 특별판 뒷면(form·month). */
export const Back = ({ glow, kind }: { glow?: string; kind?: string }) => <span className={a.back} data-glow={glow} data-kind={kind}><b>ARENA</b><i>SCOUT.AI</i></span>;

/** 0 에서 n 까지 올라가는 숫자. */
export function Up({ n, ms = 900 }: { n: number; ms?: number }) {
  const [v, setV] = useState(n), did = useRef(false);
  useEffect(() => { if (did.current || still()) { setV(n); return; } did.current = true; let raf = 0; const t0 = performance.now(), f = (t: number) => { const k = Math.min(1, (t - t0) / ms); setV(Math.round(n * (1 - (1 - k) ** 3))); if (k < 1) raf = requestAnimationFrame(f); }; setV(0); raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf); }, [n, ms]);
  return <>{v.toLocaleString()}</>;
}
/** 가운데서 양쪽으로 — 이쪽과 저쪽의 값 하나. */
export function Versus({ label, l, r, max, fix = 0, unit = "" }: { label: string; l: number; r: number; max?: number; fix?: number; unit?: string }) {
  const m = max ?? Math.max(l, r, 0.0001), lead = Math.abs(l - r) < 10 ** -fix / 2 ? "" : l > r ? "l" : "r";
  return <div className={a.vs} data-lead={lead}><b>{l.toFixed(fix)}{unit}</b><span><i style={{ width: `${Math.min(100, (l / m) * 100)}%` }} /></span><em>{label}</em><span><i style={{ width: `${Math.min(100, (r / m) * 100)}%` }} /></span><b>{r.toFixed(fix)}{unit}</b></div>;
}
/** 전체 화면 창 — Esc 로 닫고, 열려 있는 동안 뒤 화면은 안 움직인다. */
export function Full({ label, onClose, children, className = "", style }: { label: string; onClose?: () => void; children: ReactNode; className?: string; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null), close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null, key = (e: KeyboardEvent) => { if (e.key === "Escape") close.current?.(); }, o = document.body.style.overflow;
    ref.current?.focus(); document.body.style.overflow = "hidden"; window.addEventListener("keydown", key); return () => { document.body.style.overflow = o; window.removeEventListener("keydown", key); was?.focus?.(); };
  }, []);
  return <div ref={ref} className={`${a.full} ${className}`} style={style} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>{children}</div>;
}
