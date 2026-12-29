"use client";
import { createContext, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useCutouts } from "@/lib/cutouts";
import { still } from "@/lib/motion";
import { surname } from "@/lib/names";
import { futTier } from "@/lib/ui";
import type { Grade } from "@/lib/arena/tonight";
import type { Card } from "@/lib/arena/types";
import a from "./arena.module.css";

// ARENA 공용 부품 — 카드·코인·구단 문장. 카드 재질(홀로그램·금속)은 사이트의 app/holo.css 그대로.
export const Crests = createContext<Record<string, [string, string]>>({});
export const useCrest = (club: string): [string, string] => useContext(Crests)[club] ?? ["", "#4a5a78"];
export const Coin = ({ n, big, plus }: { n: number; big?: boolean; plus?: boolean }) => <span className={a.coin} data-big={big ? "1" : undefined}><i aria-hidden="true" /><b>{plus && n > 0 ? "+" : ""}{Number.isFinite(n) ? n.toLocaleString() : "∞"}</b><span className={a.sr}>코인</span></span>;
export const Crest = ({ src, name, size = 40, color }: { src?: string; name: string; size?: number; color?: string }) => (src ? <img className={a.crest} src={src} alt="" width={size} height={size} style={{ width: size, height: size }} /> : <span className={a.star} style={{ width: size, height: size, "--c": color ?? "#4a5a78" } as CSSProperties} aria-hidden="true">{name.slice(0, 3).toUpperCase()}</span>);

/** 카드마다 받은 등급(TONIGHT PACK) — 스쿼드·보유 카드 어디서나 같은 모습. */
export type Mark = Grade | "sealed";
export const Marks = createContext<Map<string, { g: Mark; r?: number }>>(new Map());

/** 선수 카드 한 장 — 폭(--cw)만 정하면 안쪽이 같이 커진다. v = 그 자리에서의 OVR(없으면 카드 OVR), role = 서 있는 자리. */
export function PCard({ c, v, role, off, tag, quiet, g, r }: { c: Card; v?: number; role?: string; off?: boolean; tag?: ReactNode; quiet?: boolean; /** 등급 — 안 주면 보유 카드의 등급, null 이면 없음 */ g?: Mark | null; r?: number }) {
  const cut = useCutouts(c.lg)(c.club, c.name), [bad, setBad] = useState<string[]>([]), [crest] = useCrest(c.club), n = v ?? c.ovr;
  const head = cut?.head && !bad.includes(cut.head) ? cut.head : "", src = head || (cut !== undefined && c.photo && !bad.includes(c.photo) ? c.photo : ""), nm = surname(c.name), had = useContext(Marks).get(c.id), mk = off || g === null ? undefined : g ?? had?.g, rt = g ? r : had?.r;
  return (
    <span data-g={mk} className={`${a.card} fut ${futTier(c.ovr)}`} data-t={c.ovr >= 82 && c.ovr < 86 ? "star" : undefined} data-holo={quiet ? undefined : ""} data-off={off ? "1" : undefined}>
      {crest && <img className={`lf-ph ${a.wm}`} src={crest} alt="" loading="lazy" />}
      {src ? <img key={src} className={`lf-ph ${head ? a.cut : a.pic}`} src={src} alt="" loading="lazy" onError={() => setBad((x) => [...x, src])} /> : <em className={a.ini} aria-hidden="true">{nm.slice(0, 2)}</em>}
      <span className={a.no}><b data-down={v != null && v < c.ovr ? "1" : undefined}>{n}</b><i>{role ?? c.pos}</i></span>
      <span className={a.nm} data-long={nm.length > 10 ? "1" : undefined}>{nm}</span>
      <span className={a.ft}>{crest && <img className="lf-ph" src={crest} alt="" loading="lazy" />}<i>{c.nat}</i></span>
      {mk && (mk === "sealed" || rt != null) && <span className={a.mk}>{mk === "sealed" ? "SEALED" : rt != null ? rt.toFixed(1) : ""}</span>}
      {tag && <span className={a.tag}>{tag}</span>}
      <i className="hl" aria-hidden />
    </span>
  );
}
export const Back = ({ glow }: { glow?: string }) => <span className={a.back} data-glow={glow}><b>ARENA</b><i>SCOUT.AI</i></span>;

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
