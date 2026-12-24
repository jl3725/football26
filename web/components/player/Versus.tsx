"use client";
import { useState, type CSSProperties, type ReactNode } from "react";
import { fmtEur, type PlayerDetail } from "@/lib/api";
import { useCutouts } from "@/lib/cutouts";
import { surname } from "@/lib/names";
import { ageText } from "@/lib/ui";
import { Face, useWidth } from "../v2/kit";
import { clubBg, glyphs, inkOn, lineInk } from "./format";
import s from "./player.module.css";

export type Pair = { label: string; a: number; b: number; ra?: string; rb?: string };

const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
/** 두 선수 색 — 구단 색 그대로, 서로 비슷하면(같은 구단·빨강 대 빨강) 오른쪽은 흰색. */
export function duoInk(a: string, b: string): [string, string] {
  const x = lineInk(a), y = lineInk(b), p = rgb(x), q = rgb(y), near = Math.hypot(...p.map((v, i) => v - q[i])) < 130;
  return [x, !near ? y : x === "#eef1eb" ? "#8d97a8" : "#eef1eb"];
}

function Half({ d, side, meta, full }: { d: PlayerDetail; side: "l" | "r"; meta: string; full: boolean }) {
  const cut = useCutouts(d.league)(d.team, d.player), [bad, setBad] = useState(""), bust = full && cut?.full && cut.full !== bad ? cut.full : "", head = !bust && cut?.head && cut.head !== bad ? cut.head : "", last = surname(d.player);
  return (
    <div className={s.half} data-side={side} style={{ "--club": clubBg(d.color), "--on": inkOn(d.color), "--n": glyphs(last) } as CSSProperties}>
      {bust ? <img src={bust} alt="" onError={() => setBad(bust)} /> : head ? <img data-head src={head} alt="" onError={() => setBad(head)} /> : cut !== undefined && <span className={s.halfDisc}><Face club={d.team} league={d.league} name={d.player} size={168} /></span>}
      <div><b>{d.ovr}</b><h2>{last}</h2><p>{meta}</p><p>{fmtEur(d.value_eur)}</p></div>
    </div>
  );
}

/** 맞대결 포스터 — 비교하는 동안 맨 위 띠를 대신한다. */
export default function Versus({ a, b, children }: { a: PlayerDetail; b: PlayerDetail; children?: ReactNode }) {
  const meta = (d: PlayerDetail) => [d.pos, ageText(d.age), a.team !== b.team ? d.team : ""].filter(Boolean).join(" · ");
  const ca = useCutouts(a.league)(a.team, a.player), cb = useCutouts(b.league)(b.team, b.player), full = !!ca?.full && !!cb?.full;      // 상반신은 둘 다 있을 때만 — 섞으면 한쪽이 작아 보인다
  return (
    <header className={s.versus} data-same={a.team === b.team ? "1" : undefined} aria-label={`${a.player} · ${b.player} 비교`}>
      <Half d={a} side="l" full={full} meta={meta(a)} /><em>VS</em><Half d={b} side="r" full={full} meta={meta(b)} />
      <div className={s.acts}>{children}</div>
    </header>
  );
}

/** 겹친 레이더 — 두 선수의 모양 차이를 먼저. 정확한 차이는 아래 막대. */
export function Overlay({ rows, ink }: { rows: Pair[]; ink: [string, string] }) {
  const [box, w] = useWidth<HTMLDivElement>(480), xs = rows.slice(0, 12), n = xs.length;
  if (n < 3) return null;
  const W = Math.min(w, 520), narrow = W < 420, far = n > 9 ? 16 : 0, R = narrow ? 104 : 150, H = R * 2 + (narrow ? 112 : 104) + far * 2, cx = W / 2, cy = H / 2 + 4;
  const at = (i: number, r: number) => { const t = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [cx + r * Math.cos(t), cy + r * Math.sin(t)] as const; };
  const poly = (f: (r: Pair) => number) => xs.map((r, i) => at(i, R * Math.max(0.04, f(r) / 100)).map((v) => v.toFixed(1)).join(",")).join(" ");
  return (
    <div ref={box} className={s.shape}>
      <svg width={W} height={H} role="img" aria-label={xs.map((r) => `${r.label} ${r.a} 대 ${r.b}`).join(", ")}>
        <polygon points={poly(() => 100)} className={s.web} /><polygon points={poly(() => 50)} className={s.mid} />
        {xs.map((r, i) => { const [x, y] = at(i, R); return <line key={r.label} x1={cx} y1={cy} x2={x} y2={y} className={s.web} />; })}
        {([[(r: Pair) => r.b, ink[1]], [(r: Pair) => r.a, ink[0]]] as const).map(([f, c], k) => <polygon key={k} points={poly(f)} fill={c} fillOpacity={k ? 0.3 : 0.16} stroke={c} strokeWidth="2.5" strokeLinejoin="round" />)}
        {xs.map((r, i) => {
          const c = Math.cos(-Math.PI / 2 + (i * 2 * Math.PI) / n), anchor = Math.abs(c) < 0.2 ? "middle" : c > 0 ? "start" : "end", [lx, ly] = at(i, R + (narrow ? 22 : 26));
          const tw = [...r.label].reduce((q, ch) => q + (ch > "ᄀ" ? 12.6 : 7.6), 0), raw = lx - (anchor === "start" ? 12 : anchor === "end" ? -12 : 0);
          const x = anchor === "end" ? Math.max(tw + 2, raw) : anchor === "start" ? Math.min(W - tw - 2, raw) : raw, y = ly + (anchor === "middle" ? Math.sign(ly - cy) * far : 0);
          return <g key={r.label}><text x={x} y={y - 3} textAnchor={anchor}>{r.label}</text>
            <text x={x} y={y + 15} textAnchor={anchor} className={s.two}><tspan fill={ink[0]} opacity={r.a >= r.b ? 1 : 0.6}>{r.a}</tspan><tspan dx="7" fill={ink[1]} opacity={r.b >= r.a ? 1 : 0.6}>{r.b}</tspan></text></g>;
        })}
      </svg>
    </div>
  );
}
