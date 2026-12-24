"use client";
import type { PlayerDetail } from "@/lib/api";
import { pctMeaning } from "@/lib/meaning";
import { useWidth } from "../v2/kit";
import { lineInk, metricName, rawText } from "./format";
import s from "./player.module.css";

// 레이더 — 어떤 선수인지 '모양'으로 먼저. 점선 고리 = 같은 포지션 중간(50), 점 색 = 뜻. 정확한 값은 아래 '세부 지표'.
export default function Shape({ d, color }: { d: PlayerDetail; color: string }) {
  const [box, w] = useWidth<HTMLDivElement>(480);
  const xs = d.categories.flatMap((c) => c.metrics).slice(0, 12), n = xs.length, ink = lineInk(color);
  if (n < 3) return null;
  const W = Math.min(w, 560), narrow = W < 420, far = n > 9 ? 20 : 0, H = (narrow ? 340 : 440) + far * 2, R = narrow ? Math.min(98, W * 0.25) : Math.min(154, W * 0.285), cx = W / 2, cy = H / 2 + 4;
  const at = (i: number, r: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const; };
  const ring = (q: number) => xs.map((_, i) => at(i, R * q).map((v) => v.toFixed(1)).join(",")).join(" ");
  return (
    <div ref={box} className={s.shape}>
      <svg width={W} height={H} role="img" aria-label={`같은 포지션 안 백분위 — ${xs.map((m) => `${metricName(m.label)} ${m.low ? "표본 부족" : m.pct}`).join(", ")}`}>
        <polygon points={ring(1)} className={s.web} /><polygon points={ring(0.5)} className={s.mid} />
        {xs.map((_, i) => { const [x, y] = at(i, R); return <line key={i} x1={cx} y1={cy} x2={x} y2={y} className={s.web} />; })}
        <polygon points={xs.map((m, i) => at(i, R * Math.max(0.04, m.pct / 100)).map((v) => v.toFixed(1)).join(",")).join(" ")} fill={ink} fillOpacity=".3" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
        {xs.map((m, i) => {
          const [x, y] = at(i, R * Math.max(0.04, m.pct / 100)), [lx, ly] = at(i, R + (narrow ? 24 : 30)), c = Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / n), t = m.low ? "avg" : pctMeaning(m.pct).tone;
          const a = Math.abs(c) < 0.2 ? "middle" : c > 0 ? "start" : "end", name = metricName(m.label);
          // 이름이 그림 밖으로 나가지 않게(폰의 '파이널서드 패스'), 축이 많으면 맨 위·아래 이름은 옆 이름과 안 겹치게 더 멀리
          const tw = [...name].reduce((q, ch) => q + (ch > "ᄀ" ? 12.6 : 7.6), 0), raw = lx - (a === "start" ? 14 : a === "end" ? -14 : 0);
          const hx = a === "end" ? Math.max(tw + 2, raw) : a === "start" ? Math.min(W - tw - 2, raw) : raw, hy = ly + (a === "middle" ? Math.sign(ly - cy) * far : 0);
          return (
            <g key={m.label} data-tone={t}><title>{m.low ? `${metricName(m.label)} — 시도 ${m.att ?? 0}회, 표본 부족` : `${metricName(m.label)} ${rawText(m.label, m.raw)} · ${pctMeaning(m.pct).label}`}</title>
              <circle cx={x} cy={y} r="6" /><text x={hx} y={hy - 4} textAnchor={a}>{name}</text>
              <text x={hx} y={hy + 16} textAnchor={a} className={s.val}>{m.low ? "—" : m.pct}</text></g>
          );
        })}
      </svg>
    </div>
  );
}
