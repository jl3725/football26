"use client";
import { useEffect, useMemo, useState } from "react";
import { getHeatmaps, type HeatmapData, type HeatmapPlayer, type Overview } from "@/lib/api";
import { surname } from "@/lib/names";
import Info from "../../Info";
import { usePeek } from "../../PlayerPeek";
import SectionHead from "../../SectionHead";
import { Skel } from "../../Skeleton";
import { FieldGround, TABTV, TALLTV, TV } from "../../v2/field";
import { Face, useWidth } from "../../v2/kit";

// 활동 지도 — 주전 11명이 평균적으로 서 있는 자리와 함께 뛴 연결, 바닥은 팀이 머문 구역. 선수를 누르면 그 선수의 활동 구역만 남는다.
const LINE: Record<string, string> = { GK: "#f4cf5e", DEF: "#6aa6e0", MID: "#4fc27f", ATT: "#ff7285" }, DEEP = ["수비 지역", "중원", "공격 지역"], SIDE = ["왼쪽", "중앙", "오른쪽"];
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0), hot = (v: number) => `rgb(255 ${Math.round(226 - 1.3 * v)} ${Math.round(110 - 0.7 * v)})`;

export default function Territory({ ov }: { ov: Overview }) {
  const [d, setD] = useState<HeatmapData | null | undefined>(undefined), [view, setView] = useState<"shape" | "zone">("shape"), [all, setAll] = useState(false), [sel, setSel] = useState(""), [box, w] = useWidth<HTMLDivElement>(1000), peek = usePeek();
  useEffect(() => { let a = true; setD(undefined); setSel(""); getHeatmaps(ov.team).then((x) => a && setD(x.available && x.players.length ? x : null)).catch(() => a && setD(null)); return () => { a = false; }; }, [ov.team]);
  const f = w < 560 ? TALLTV : w < 820 ? TABTV : TV, k = w / f.W, size = w < 560 ? 40 : w < 820 ? 46 : 58;
  const m = useMemo(() => {
    if (!d) return null;
    const { gw, gh } = d, by = [...d.players].sort((a, b) => b.minutes - a.minutes), team = Array.from({ length: gw * gh }, (_, i) => sum(by.slice(0, 14).map((p) => p.grid[i] ?? 0))), tot = sum(team) || 1;
    const third = (key: (i: number) => number) => [0, 1, 2].map((n) => Math.round((sum(team.filter((_, i) => key(i) === n)) / tot) * 100)), deep = third((i) => Math.min(2, Math.floor(((i % gw) / gw) * 3))), side = third((i) => Math.min(2, Math.floor((Math.floor(i / gw) / gh) * 3)));
    const men = by.slice(0, 11).flatMap((p) => { const s = sum(p.grid); if (!s) return []; const l = sum(p.grid.map((v, i) => ((i % gw) + 0.5) * v)) / s / gw, t = sum(p.grid.map((v, i) => (Math.floor(i / gw) + 0.5) * v)) / s / gh, [x, y] = f.at(l, t); return [{ p, x: x * k, y: y * k }]; });
    const nx = size + 30, ny = size + 40;                                          // 얼굴 + 이름표가 서로 가리지 않을 만큼만 밀어낸다
    for (let n = 0; n < 60; n++) { for (let i = 0; i < men.length; i++) for (let j = i + 1; j < men.length; j++) { const a = men[i], b = men[j], dx = (b.x - a.x) / nx || 0.01, dy = (b.y - a.y) / ny || 0.01, q = Math.hypot(dx, dy); if (q < 1) { const g = (1 - q) / 2 / q; a.x -= dx * g * nx; b.x += dx * g * nx; a.y -= dy * g * ny; b.y += dy * g * ny; } }
      for (const o of men) { o.x = Math.max(size * 0.7, Math.min(w - size * 0.7, o.x)); o.y = Math.max((f.top + 26) * k, Math.min((f.H - 40) * k - 14, o.y)); } }
    return { gw, gh, team, deep, side, men, links: (d.links ?? []).filter((e) => men.some((o) => o.p.player === e.a) && men.some((o) => o.p.player === e.b)) };
  }, [d, f, k, size, w]);
  if (d === null) return null;
  const at = (n: string) => m!.men.find((o) => o.p.player === n)!, mates = (n: string) => m!.links.filter((e) => e.a === n || e.b === n).sort((a, b) => b.minutes - a.minutes), on = sel && m?.men.some((o) => o.p.player === sel) ? sel : "";
  const keep = new Set(m?.men.flatMap((o) => mates(o.p.player).slice(0, 2).map((e) => e.a + e.b)) ?? []), show = m?.links.filter((e) => (on ? e.a === on || e.b === on : all ? e.minutes >= 180 : keep.has(e.a + e.b))) ?? [], top = Math.max(1, ...(m?.links ?? []).map((e) => e.minutes)), grid = m ? (on ? at(on).p.grid : m.team) : [], gm = Math.max(1, ...grid);
  const cell = (i: number) => { const c = i % m!.gw, r = Math.floor(i / m!.gw); return ([[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]] as const).map(([a, b]) => f.at(a / m!.gw, b / m!.gh).map((n) => n.toFixed(1)).join(",")).join(" "); };
  const near = on ? mates(on).slice(0, 4) : [], me: HeatmapPlayer | null = on ? at(on).p : null, pal = (e: { a: string; b: string }) => (e.a === on ? e.b : e.a);
  return (
    <section className="card tr2" id="an-territory" aria-label="팀 활동 지도">
      <SectionHead title="TERRITORY" kr="팀 활동 지도" meta="평균 위치 · 연결 · 활동 구역" info={<><p>자리 = 시즌 활동 구역의 평균, 바탕 색 = 오래 머문 구역(주전 14명 합산). 선 = 함께 그라운드에 있던 시간(패스 아님), 굵을수록 김.</p><p><b>핵심 연결</b> = 선수마다 가장 오래 함께 뛴 2명. 선수를 누르면 그 선수의 활동 구역과 짝만 표시.</p><p className="muted">출처: Sofascore 시즌 히트맵</p></>}
        right={<div className="am-t" role="group" aria-label="보기">{([["shape", "SHAPE", "위치·연결"], ["zone", "ZONES", "구역 비중"]] as const).map(([v, en, ko]) => <button key={v} type="button" aria-pressed={view === v} onClick={() => { setView(v); setSel(""); }}>{en}<em>{ko}</em></button>)}</div>} />
      <div className="tr2-f" ref={box} style={{ aspectRatio: `${f.W} / ${f.H}` }}>
        {!m ? <Skel h={360} r={14} /> : <><FieldGround f={f} />
          <svg viewBox={`0 0 ${f.W} ${f.H}`} aria-hidden="true"><defs><filter id="tr2-b" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation={f.tall ? 12 : 15} /></filter></defs>
            <g filter="url(#tr2-b)">{grid.map((v, i) => { const q = (v / gm) * 100; return q < 10 ? null : <polygon key={i} points={cell(i)} fill={hot(q)} fillOpacity={(q / 100) * (view === "zone" || on ? 0.8 : 0.5)} />; })}</g>
            {view === "zone" && [1 / 3, 2 / 3].map((v) => <g key={v} className="tr2-z"><polyline points={[f.at(v, 0), f.at(v, 1)].map((p) => p.join(",")).join(" ")} /><polyline points={[f.at(0, v), f.at(1, v)].map((p) => p.join(",")).join(" ")} /></g>)}
            {view === "shape" && show.map((e) => { const a = at(e.a), b = at(e.b), q = e.minutes / top; return <line key={e.a + e.b} x1={a.x / k} y1={a.y / k} x2={b.x / k} y2={b.y / k} stroke="#fff" strokeOpacity={on ? 0.85 : 0.14 + q * 0.4} strokeWidth={(1 + q * 4) / Math.max(0.45, k)} strokeLinecap="round" />; })}</svg>
          <b className="tr2-a">공격 {f.tall ? "↑" : "→"}</b>
          {view === "zone" ? <>{m.deep.map((v, i) => { const [x, y] = f.at((i + 0.5) / 3, 0.5); return <span key={i} className="tr2-n" style={{ left: `${(x / f.W) * 100}%`, top: `${(y / f.H) * 100}%` }}><b>{v}%</b>{DEEP[i]}</span>; })}{m.side.map((v, i) => { const [x, y] = f.at(f.tall ? 0.5 : 0.985, (i + 0.5) / 3); return !f.tall && <span key={`s${i}`} className="tr2-n" data-s="1" style={{ left: `${(x / f.W) * 100}%`, top: `${(y / f.H) * 100}%` }}><b>{v}%</b>{SIDE[i]}</span>; })}</>
            : m.men.map((o) => { const dim = on && on !== o.p.player && !near.some((e) => pal(e) === o.p.player); return <button key={o.p.player} type="button" className="tr2-m" data-dim={dim ? "1" : undefined} aria-pressed={on === o.p.player} aria-label={`${o.p.player} 활동 구역`} onClick={() => setSel(on === o.p.player ? "" : o.p.player)} style={{ left: o.x, top: o.y, zIndex: Math.round(o.y) }}><Face club={ov.team} league={ov.league} name={o.p.player} size={size} color={LINE[o.p.line]} /><span><em style={{ color: LINE[o.p.line] }}>{o.p.pos.slice(0, 3)}</em>{surname(o.p.player)}</span></button>; })}</>}
      </div>
      {m && (view === "zone" ? <div className="tr2-r">{([["앞뒤", DEEP, m.deep], ["좌우", SIDE, m.side]] as const).map(([h, ls, vs]) => <p key={h}><b>{h}</b><span>{ls.map((l, i) => <i key={l} style={{ flexGrow: vs[i], opacity: 0.4 + (vs[i] / Math.max(...vs)) * 0.6 }}><em>{l} {vs[i]}%</em></i>)}</span></p>)}</div>
        : <div className="tr2-p">{me ? <><button type="button" className="tr2-w" onClick={(e) => peek(e, { name: me.player, club: ov.team, hint: { photo: me.photo, ovr: me.ovr, pos: me.pos } })}><Face club={ov.team} league={ov.league} name={me.player} size={42} /><span><b>{surname(me.player)}</b><small>{me.pos} · {me.minutes.toLocaleString()}분</small></span></button><p>함께 오래 뛴 선수</p><ul>{near.map((e) => <li key={pal(e)}><button type="button" onClick={() => setSel(pal(e))}><Face club={ov.team} league={ov.league} name={pal(e)} size={30} /><span>{surname(pal(e))}<small>{e.minutes.toLocaleString()}분</small></span></button></li>)}</ul></>
          : <><p>선수를 누르면 개인 활동 구역</p><div className="am-t" role="group" aria-label="연결 범위">{([[false, "핵심 연결"], [true, "전체 180분+"]] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={all === v} onClick={() => setAll(v)}>{l}</button>)}</div><Info label="연결 기준"><p>연결 {show.length}개 · 함께 그라운드에 있던 시간 기준</p></Info></>}</div>)}
    </section>
  );
}
