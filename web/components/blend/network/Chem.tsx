"use client";
import { useMemo, useState } from "react";
import type { ChemCard, NetworkData } from "@/lib/api";
import { surname } from "@/lib/names";
import { LINE_COLOR } from "../../NetShared";
import { usePeek } from "../../PlayerPeek";
import SectionHead from "../../SectionHead";
import { FieldGround, TABTV, TALLTV, TV } from "../../v2/field";
import { Face, useWidth } from "../../v2/kit";
import { relax, Who } from "../kit";

// 함께 뛴 관계 — 각자 자리에 서고, 줄 = 함께 그라운드에 있던 시간. 어느 줄이 오래 맞췄고 어디가 처음 만난 사이인지.
const SPOT: Record<string, [number, number]> = { GK: [0.05, 0.5], LB: [0.24, 0.1], LWB: [0.34, 0.08], CB: [0.18, 0.5], RB: [0.24, 0.9], RWB: [0.34, 0.92], DM: [0.38, 0.5], CM: [0.5, 0.4], LM: [0.58, 0.12], RM: [0.58, 0.88], AM: [0.66, 0.5], LW: [0.76, 0.12], RW: [0.76, 0.88], SS: [0.8, 0.5], CF: [0.88, 0.5], ST: [0.9, 0.5] };
const LINE: Record<string, [number, number]> = { GK: SPOT.GK, DEF: SPOT.CB, MID: SPOT.CM, ATT: SPOT.ST };
const MODES = [["key", "핵심 연결"], ["300", "300분+"], ["150", "150분+"]] as const;

export default function Chem({ d }: { d: NetworkData }) {
  const [box, w] = useWidth<HTMLDivElement>(780), peek = usePeek(), f = w < 560 ? TALLTV : w < 780 ? TABTV : TV, k = w / f.W, [mode, setMode] = useState<(typeof MODES)[number][0]>("key"), [sel, setSel] = useState("");
  const by = useMemo(() => Object.fromEntries(d.players.map((p) => [p.name, p])), [d]), E = useMemo(() => d.chemistry.edges.filter((e) => e.minutes >= 150), [d]);
  const linked = useMemo(() => new Set(E.flatMap((e) => [e.a, e.b])), [E]), nodes = useMemo(() => d.chemistry.nodes.filter((n) => n.minutes >= 90 && linked.has(n.name)), [d, linked]), loose = d.chemistry.nodes.filter((n) => n.minutes >= 90 && !linked.has(n.name));
  const most = Math.max(1, ...nodes.map((n) => n.minutes)), size = (m: number) => Math.round((w < 560 ? 30 : 36) + (w < 560 ? 12 : 22) * Math.sqrt(m / most));
  const men = useMemo(() => {
    const seen: Record<string, number> = {};
    const xs = [...nodes].sort((a, b) => b.minutes - a.minutes).map((n) => { const p = by[n.name], r = p?.pos && SPOT[p.pos] ? p.pos : p?.line ?? "MID", [l, t] = SPOT[r] ?? LINE[r] ?? SPOT.CM, i = (seen[r] = (seen[r] ?? -1) + 1), wide = t < 0.2 || t > 0.8, [x, y] = f.at(wide ? l - i * 0.09 : l, wide ? t : t + (i % 2 ? 1 : -1) * Math.ceil((i + (r === "CB" ? 1 : 0)) / 2) * 0.19); return { n, p, x: x * k, y: y * k }; });
    return relax(xs, w < 560 ? 74 : 92, w < 560 ? 70 : 88, { l: 40, r: w - 40, t: (f.top + 30) * k, b: (f.H - 34) * k });
  }, [nodes, by, f, k, w]);
  if (!nodes.length) return <p className="net-empty">함께 뛴 기록이 아직 부족함</p>;
  const at = Object.fromEntries(men.map((o) => [o.n.name, o])), of = (n: string) => E.filter((e) => e.a === n || e.b === n).sort((a, b) => b.minutes - a.minutes), pal = (e: { a: string; b: string }, n: string) => (e.a === n ? e.b : e.a), keep = new Set(nodes.flatMap((n) => of(n.name).slice(0, 2).map((e) => e.a + e.b))), top = Math.max(1, ...E.map((e) => e.minutes));
  const show = E.filter((e) => at[e.a] && at[e.b] && (sel ? e.a === sel || e.b === sel : mode === "key" ? keep.has(e.a + e.b) : e.minutes >= Number(mode))), mine = sel ? of(sel) : [], mates = new Set(mine.map((e) => pal(e, sel))), hubs = [...nodes].sort((a, b) => a.hub_rank - b.hub_rank).slice(0, 7), deg = Math.max(0.01, ...hubs.map((h) => h.degree)), long = (n: string) => d.chemistry.edges.filter((e) => e.minutes >= 300 && (e.a === n || e.b === n)).length, me = sel ? nodes.find((n) => n.name === sel) : null;
  const row = (name: string, v: number, max: number, text: string) => <li key={name}><button type="button" onClick={() => setSel(name)}><Face club={d.team} league={d.league} name={name} size={36} color={LINE_COLOR[by[name]?.line]} /><span>{surname(name)}<i><i style={{ width: `${(v / max) * 100}%` }} /></i></span><b>{text}</b></button></li>;
  const card = (xs: ChemCard[], min: number | undefined, sub: string, share: number) => <li key={xs.map((x) => x.name).join()}><span className="ch2-w">{xs.map((x) => <button key={x.name} type="button" aria-label={`${x.name} 요약 보기`} onClick={(e) => peek(e, { name: x.name, club: d.team, hint: { photo: x.photo, pos: x.pos } })}><Who club={d.team} league={d.league} name={x.name} photo={x.photo} size={xs.length > 2 ? 50 : 60} /></button>)}</span><p><b>{xs.map((x) => surname(x.name)).join(" · ")}</b><small>{sub}</small></p><strong>{(min ?? 0).toLocaleString()}<small>분</small></strong><i><i style={{ width: `${Math.min(100, share)}%` }} /></i></li>;
  return (
    <>
      <div className="ch2-h"><div className="am-t" role="group" aria-label="연결 범위">{MODES.map(([v, l]) => <button key={v} type="button" aria-pressed={!sel && mode === v} onClick={() => { setMode(v); setSel(""); }}>{l}</button>)}</div><span className="net-legend">{Object.entries({ GK: "GK", DEF: "수비", MID: "미드", ATT: "공격" }).map(([c, l]) => <span key={c}><i style={{ background: LINE_COLOR[c] }} />{l}</span>)}</span></div>
      <div className="nd-g">
        <div className="tr2-f" ref={box} style={{ aspectRatio: `${f.W} / ${f.H}` }}><FieldGround f={f} />
          <svg viewBox={`0 0 ${f.W} ${f.H}`} aria-hidden="true">{show.map((e) => { const a = at[e.a], b = at[e.b], q = e.minutes / top, x1 = a.x / k, y1 = a.y / k, x2 = b.x / k, y2 = b.y / k; return <path key={e.a + e.b} d={`M${x1},${y1} Q${(x1 + x2) / 2},${(y1 + y2) / 2 - Math.hypot(x2 - x1, y2 - y1) * 0.12} ${x2},${y2}`} fill="none" stroke={sel ? "#ffe08a" : "#fff"} strokeOpacity={sel ? 0.5 + q * 0.5 : 0.12 + q * q * 0.6} strokeWidth={(0.8 + q * q * 7) / Math.max(0.5, k)} strokeLinecap="round" />; })}</svg>
          {men.map(({ n, p, x, y }) => <button key={n.name} type="button" className="tr2-m" data-dim={sel && sel !== n.name && !mates.has(n.name) ? "1" : undefined} aria-pressed={sel === n.name} aria-label={`${n.name} 함께 뛴 선수`} onClick={() => setSel(sel === n.name ? "" : n.name)} style={{ left: x, top: y, zIndex: Math.round(y) }}><Face club={d.team} league={d.league} name={n.name} size={size(n.minutes)} color={LINE_COLOR[p?.line ?? "MID"]} /><span>{surname(n.name)}</span></button>)}
        </div>
        <section className="nd-p ch2-p" aria-live="polite">{me ? <><button type="button" className="if-h" onClick={(e) => peek(e, { name: me.name, club: d.team, hint: { photo: by[me.name]?.photo } })}><Face club={d.team} league={d.league} name={me.name} size={74} color={LINE_COLOR[by[me.name]?.line]} /><span><em>연결 {me.hub_rank}위</em><b>{surname(me.name)}</b><small>{by[me.name]?.pos} · {me.minutes.toLocaleString()}분</small></span></button><h4>PARTNERS <span>함께 뛴 시간</span></h4><ul>{mine.slice(0, 7).map((e) => row(pal(e, sel), e.minutes, mine[0].minutes, `${e.minutes.toLocaleString()}분`))}</ul></> : <><h4>HUBS <span>300분 넘게 함께 뛴 동료</span></h4><ul>{hubs.map((h) => row(h.name, h.degree, deg, `${long(h.name)}명`))}</ul></>}
          {loose.length > 0 && !me && <p className="ch2-l">연결 적음 · {loose.map((n) => surname(n.name)).join(", ")}</p>}</section>
      </div>
      {d.chemistry.duos.length > 0 && <><SectionHead title="PARTNERSHIPS" kr="가장 오래 함께 뛴 조합" meta={`${d.games}경기 라인업 기준`} info={<p>두 선수(세 선수)가 동시에 그라운드에 있던 시간. 막대 = 전체 경기 시간 대비 비중.</p>} /><ul className="ch2-c">{d.chemistry.duos.slice(0, 8).map((x) => card([x.a, x.b], x.minutes, `${x.matches}경기`, ((x.minutes ?? 0) / (d.games * 90)) * 100))}</ul><ul className="ch2-c" data-3="1">{d.chemistry.trios.slice(0, 4).map((x) => card(x.players, x.minutes, `${x.score}경기`, ((x.minutes ?? 0) / (d.games * 90)) * 100))}</ul></>}
    </>
  );
}
