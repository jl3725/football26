"use client";
import { useId } from "react";
import { BEASTS } from "@/lib/arena/beasts";
import { COLORS, initials, MARKS, PATTERNS, rankOf, SHAPES, type Badge } from "@/lib/arena/club";
import l from "./lobby.module.css";

// 내 구단 문장 — 금속 테두리 안에 수놓은 천. 바탕·무늬·표식마다 실의 결이 다르고, 가장자리는 바늘땀. 그림 파일도 필터도 없이 선과 무늬만으로 그린다(작은 단추 수십 개에도 가볍게).
const STAR = "M0 -5L1.5 -1.6L5 -1.5L2.3 .8L3.2 4.3L0 2.3L-3.2 4.3L-2.3 .8L-5 -1.5L-1.5 -1.6Z", CROWN = "M-15 6L-17.5 -7L-8.5 0L0 -11L8.5 0L17.5 -7L15 6ZM-15 8.4H15V12H-15Z";
// 월계 한 가지(왼쪽) — 아래 가운데에서 옆을 타고 위로. 마디마다 안쪽·바깥쪽 잎 한 장씩, 위로 갈수록 작게
const SPRIG = Array.from({ length: 8 }, (_, i) => { const a = 118 + i * 13.5, t = (a * Math.PI) / 180, k = 1.12 - i * .055; return `<g transform="translate(${(50 + 57 * Math.cos(t)).toFixed(1)} ${(50 + 57 * Math.sin(t)).toFixed(1)}) rotate(${(a + 90).toFixed(0)}) scale(${k.toFixed(2)})"><path d="M-2 0Q2 -7.5 11 -7.5Q8 .5 -2 0Z"/><path d="M-2 0Q3 5.5 11 3.5Q7 -2 -2 0Z"/></g>`; }).join("");
const lum = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255); return .3 * r + .59 * g + .11 * b; };

/** rich = 큰 자리(로비·편집 미리보기) — 창단 연도 리본과 격(별·월계수·왕관)까지. lv = 구단 레벨(테두리 금속). */
export default function ClubBadge({ b, name = "", lv = 1, year, rich, className = "" }: { b: Badge; name?: string; lv?: number; year?: number; rich?: boolean; className?: string }) {
  const id = `b${useId().replace(/:/g, "")}`, s = SHAPES[b.s], pat = PATTERNS[b.p], m = MARKS[b.m], t = m.text ? initials(name) : "", R = rankOf(lv), A = COLORS[b.a][1], B = COLORS[b.b][1], u = (k: string) => `url(#${id}${k})`;
  const pale = lum(A) > .6, ink = !pat.d && Math.abs(lum(A) - lum(B)) > .3 ? B : pale ? "#141a28" : "#f8f2e4", edge = lum(ink) > .5 ? "#0b0f18" : "#fbf6ea", inner = (k: number) => `translate(${50 - 50 * k} ${50 - 50 * k}) scale(${k})`;
  const thread = (k: string, a: number, w: number) => <pattern id={`${id}${k}`} width={w} height={w} patternUnits="userSpaceOnUse" patternTransform={`rotate(${a})`}><path d={`M0 ${w * .25}H${w}`} stroke="#fff" strokeOpacity=".2" strokeWidth={w * .3} /><path d={`M0 ${w * .75}H${w}`} stroke="#000" strokeOpacity=".26" strokeWidth={w * .34} /></pattern>;
  const mark = (fill: string, over?: boolean) => { const line = over ? {} : { stroke: edge, strokeWidth: 3, strokeLinejoin: "round" as const, paintOrder: "stroke" };
    if (m.beast) return <path d={BEASTS[m.beast]} transform="translate(-26 -26) scale(.1016)" fill={fill} {...(over ? {} : { ...line, strokeWidth: 30 })} />;
    if (t && m.text === 2) { const [p, q] = [...Array.from(t), ...Array.from(t)]; return <g className={l.ini} data-n="1" fontSize="40"><text x="-7" y="-4" textAnchor="middle" dominantBaseline="central" fill={fill} {...line}>{p}</text><text x="8" y="7" textAnchor="middle" dominantBaseline="central" fill={fill} {...line}>{q}</text></g>; }
    return <>{m.line && <path d={m.line} fill="none" stroke={over ? fill : edge} strokeWidth={over ? 3 : 6} strokeLinecap="round" />}{m.line && !over && <path d={m.line} fill="none" stroke={fill} strokeWidth="3" strokeLinecap="round" />}{m.fill && <path d={m.fill} transform="scale(1.14)" fill={fill} {...line} />}{t && <text className={l.ini} data-n={Array.from(t).length} y="1" textAnchor="middle" dominantBaseline="central" fill={fill} {...line}>{t}</text>}</>; };
  return (
    <svg className={`${l.badge} ${className}`} viewBox={rich ? "-12 -20 124 134" : "0 0 100 100"} aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={`${id}c`}><path d={s.d} transform={inner(.87)} /></clipPath>
        <linearGradient id={`${id}m`} x1=".1" y1="0" x2=".9" y2="1">{R.rim.map((c, i) => <stop key={i} offset={[0, .36, .62, 1][i]} stopColor={c} />)}</linearGradient>
        <linearGradient id={`${id}n`} x1=".9" y1="1" x2=".1" y2="0">{R.rim.map((c, i) => <stop key={i} offset={[0, .36, .62, 1][i]} stopColor={c} />)}</linearGradient>
        <radialGradient id={`${id}l`} cx=".32" cy=".2" r=".95"><stop offset="0" stopColor="#fff" stopOpacity=".34" /><stop offset=".42" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".5" /></radialGradient>
        {thread("t", 34, 2.1)}{thread("v", -38, 2.1)}{thread("k", 78, 1.9)}
      </defs>
      {rich && "laurel" in R && <g fill={u("m")} stroke="#1a1206" strokeWidth=".7"><g dangerouslySetInnerHTML={{ __html: SPRIG }} /><g transform="matrix(-1 0 0 1 100 0)" dangerouslySetInnerHTML={{ __html: SPRIG }} /></g>}
      <path d={s.d} fill={u("m")} stroke="#0a0d14" strokeWidth="1.4" strokeLinejoin="round" /><path d={s.d} transform={inner(.945)} fill={u("n")} /><path d={s.d} transform={inner(.905)} fill="#080b12" />
      <g clipPath={u("c")}>
        <rect width="100" height="100" fill={A} /><rect width="100" height="100" fill={u("t")} />
        {pat.d && <><path d={pat.d} fill={B} stroke="#000" strokeOpacity=".34" strokeWidth="1.6" /><path d={pat.d} fill={u("v")} /><path d={pat.d} fill="none" stroke="#fff" strokeOpacity=".34" strokeWidth=".9" strokeDasharray="1.7 1.3" /></>}
        <path d={s.d} transform={inner(.79)} fill="none" stroke={pale ? "#000" : "#fff"} strokeOpacity=".5" strokeWidth="1.3" strokeDasharray="3 2" />
        <rect width="100" height="100" fill={u("l")} />
      </g>
      {(m.fill || m.line || m.beast || t) && <g transform={`translate(50 ${s.cy - (rich && year ? 3 : 0)})`}><g transform="translate(.9 2.2)" opacity=".5">{mark("#000", true)}</g>{mark(ink)}<g opacity=".8">{mark(u("k"), true)}</g></g>}
      {rich && year && <g><path d="M4 87L15 85V99L4 101L9 94ZM96 87L85 85V99L96 101L91 94Z" fill={B} stroke="#0a0d14" strokeWidth="1" /><path d="M4 87L15 85V99L4 101L9 94ZM96 87L85 85V99L96 101L91 94Z" fill="#000" fillOpacity=".36" /><path d="M12 84Q50 98 88 84V98Q50 112 12 98Z" fill={u("m")} stroke="#0a0d14" strokeWidth="1.1" /><path id={`${id}r`} d="M12 95.2Q50 109.2 88 95.2" fill="none" /><text className={l.yr}><textPath href={`#${id}r`} startOffset="50%" textAnchor="middle">EST {year}</textPath></text></g>}
      {rich && R.stars > 0 && <g fill={u("m")} stroke="#0a0d14" strokeWidth=".8" transform={`translate(50 ${"crown" in R ? -3 : -6})`}>{"crown" in R ? <path d={CROWN} transform="translate(0 -3)" /> : Array.from({ length: R.stars }, (_, i) => { const k = i - (R.stars - 1) / 2; return <path key={i} d={STAR} transform={`translate(${k * 13} ${Math.abs(k) * 2.4}) scale(${k === 0 || R.stars === 2 ? 1.25 : 1.05})`} />; })}</g>}
    </svg>
  );
}
