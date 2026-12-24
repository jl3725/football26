"use client";
import { useContext, useId, type ReactNode } from "react";
import { surname } from "@/lib/names";
import { Blend, V2, usePhoto } from "./v2/Photo";

// NETWORK 탭 공통 — 선 색·영입 방식 색, SVG 안 선수 사진 원형 아바타.
export const LINE_COLOR: Record<string, string> = { GK: "#f4cf5e", DEF: "#6aa6e0", MID: "#4fc27f", ATT: "#e0707a" };
export const LINE_KO: Record<string, string> = { GK: "GK", DEF: "수비", MID: "미드", ATT: "공격" };
export const ACQ: Record<string, { c: string; en: string; ko: string }> = {
  academy: { c: "#4fc27f", en: "ACADEMY", ko: "유스" },
  transfer: { c: "#6aa6e0", en: "TRANSFER", ko: "이적" },
  loan: { c: "#f4cf5e", en: "LOAN", ko: "임대" },
  free: { c: "#c792ea", en: "FREE", ko: "자유계약" },
  return: { c: "#7fd1d8", en: "RETURN", ko: "임대 복귀" },
  signed: { c: "#8a94a8", en: "SIGNED", ko: "영입(이전)" },
  unknown: { c: "#5d6676", en: "N/A", ko: "미상" },
};

export const initials = (n: string) => n.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
export const lastName = surname;   // 짧은 이름 한 곳(lib/names) — 'van Dijk'·'Mac Allister'

export function SvgAvatar({ x, y, r, photo: raw, name, ring, ringW = 2, dim = false, fit = "face", onClick, onEnter, onLeave, children, mono }: {
  x: number; y: number; r: number; photo?: string; name: string; ring: string; ringW?: number; dim?: boolean;
  fit?: "face" | "cover" | "logo"; mono?: boolean;   // mono = 새 모양에서 늘 흑백(출처가 섞인 감독 사진)
  onClick?: (e: React.MouseEvent) => void; onEnter?: () => void; onLeave?: () => void; children?: ReactNode;
}) {
  const v2 = useContext(V2), id = "a" + useId().replace(/[^a-zA-Z0-9]/g, ""), { src: photo, kind, onError } = usePhoto(raw, fit === "face");
  const blend = useContext(Blend);
  if (blend) {                                                                 // 2.0 — 문장은 바탕 없이 크게, 얼굴은 원 위로 살짝 나온다
    const quiet = ring.startsWith("rgba"), crest = fit === "logo" && !!photo;
    return (
      <g transform={`translate(${x},${y})`} className="net-node" style={{ cursor: onClick ? "pointer" : "default", opacity: dim ? 0.22 : 1 }} onClick={onClick} onMouseEnter={onEnter} onMouseLeave={onLeave}>
        <title>{name}</title>
        <defs><clipPath id={id}>{kind === "cut" ? <path d={`M${-r},${-r * 1.4}H${r}V0A${r},${r} 0 0 1 ${-r},0Z`} /> : <circle r={r} />}</clipPath><linearGradient id={`${id}g`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={quiet || fit !== "face" ? "#78828c" : ring} stopOpacity={fit === "logo" ? 0.35 : 0.95} /><stop offset="1" stopColor="#141a22" /></linearGradient></defs>
        {crest ? !quiet && <circle r={r * 1.12} fill={ring} fillOpacity={0.16} stroke={ring} strokeWidth={ringW} /> : <circle r={r} fill={`url(#${id}g)`} />}
        {!photo ? <text textAnchor="middle" dy="0.35em" fontSize={r * 0.72} fill="#c9d1dd" fontWeight={700}>{initials(name)}</text>
          : crest ? <image href={photo} x={-r * 0.86} y={-r * 0.86} width={r * 1.72} height={r * 1.72} preserveAspectRatio="xMidYMid meet" style={{ filter: "url(#crest)" }} />
          : <image href={photo} x={kind === "cut" ? -r * 1.14 : -r} y={kind === "cut" ? -r * 1.28 : -r} width={r * (kind === "cut" ? 2.28 : 2)} height={r * (kind === "cut" ? 2.28 : fit === "face" ? 2.3 : 2)} clipPath={`url(#${id})`} preserveAspectRatio={fit === "face" && kind !== "cut" ? "xMidYMin slice" : "xMidYMid slice"} onError={onError} />}
        {!crest && (!quiet || fit === "cover" || kind !== "cut") && <path d={kind === "cut" ? `M${-r},0A${r},${r} 0 0 0 ${r},0` : `M${-r},0A${r},${r} 0 1 0 ${r},0A${r},${r} 0 1 0 ${-r},0`} fill="none" stroke={ring} strokeWidth={ringW} />}
        {children}
      </g>
    );
  }
  return (
    <g transform={`translate(${x},${y})`} className="net-node" style={{ cursor: onClick ? "pointer" : "default", opacity: dim ? 0.22 : 1 }}
      onClick={onClick} onMouseEnter={onEnter} onMouseLeave={onLeave}>
      <title>{name}</title>
      <defs><clipPath id={id}><circle r={r} /></clipPath></defs>
      <circle r={r} fill={kind ? "#39413c" : v2 ? "#262c27" : "#18202c"} />
      {photo
        ? fit === "logo"
          ? <image href={photo} x={-r * 0.68} y={-r * 0.68} width={r * 1.36} height={r * 1.36} preserveAspectRatio="xMidYMid meet" style={v2 ? { filter: "url(#crest)" } : undefined} />
          : kind === "cut" ? <image href={photo} x={-r} y={-r * 0.94} width={r * 2} height={r * 2} clipPath={`url(#${id})`} style={v2 && mono ? { filter: "grayscale(1)" } : undefined} onError={onError} />
          : <image href={photo} style={kind === "raw" ? { filter: "grayscale(1)" } : undefined} x={-r} y={-r} width={r * 2} height={fit === "face" ? r * 2.3 : r * 2} clipPath={`url(#${id})`}
              preserveAspectRatio={fit === "face" ? "xMidYMin slice" : "xMidYMid slice"} />
        : <text textAnchor="middle" dy="0.35em" fontSize={r * 0.72} fill="#c9d1dd" fontWeight={700}>{initials(name)}</text>}
      <circle r={r} fill="none" stroke={ring} strokeWidth={ringW} />
      {children}
    </g>
  );
}
