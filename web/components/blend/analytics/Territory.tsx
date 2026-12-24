"use client";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { getHeatmaps, type HeatmapData, type Overview } from "@/lib/api";
import { useGoTab } from "@/lib/goTab";
import { surname } from "@/lib/names";
import { DEEP, shapeOf, SIDE, spreadOf, surface, teamSpread } from "@/lib/territory";
import { usePeek } from "../../PlayerPeek";
import SectionHead, { Chevron } from "../../SectionHead";
import { Skel } from "../../Skeleton";
import { Face, useWidth } from "../../v2/kit";
import { relax } from "../kit";
import Relief, { placeOf, RAMP_CSS, shotOf } from "./Relief";

// 활동 지도 — 이 팀은 경기장 어디서 경기를 하나. HEAT = 오래 머문 곳(지형)과 공격 방향, SHAPE = 평균 대형, 선수를 고르면 그 선수의 지형.
const LINE: Record<string, string> = { GK: "#f4cf5e", DEF: "#6aa6e0", MID: "#4fc27f", ATT: "#ff7285" }, ORDER = ["GK", "DEF", "MID", "ATT"], WHERE = (d: number, s: number) => `${DEEP[d]} ${SIDE[s]}`;

export default function Territory({ ov }: { ov: Overview }) {
  const [d, setD] = useState<HeatmapData | null | undefined>(undefined), [mode, setMode] = useState<"heat" | "shape">("heat"), [sel, setSel] = useState(""), [zone, setZone] = useState<[number, number] | null>(null), [box, w] = useWidth<HTMLDivElement>(1000), peek = usePeek(), go = useGoTab();
  useEffect(() => { let a = true; setD(undefined); setSel(""); setZone(null); getHeatmaps(ov.team).then((x) => a && setD(x.available && x.players.length ? x : null)).catch(() => a && setD(null)); return () => { a = false; }; }, [ov.team]);
  const tall = w < 560, H = Math.round(tall ? w * 1.42 : w * (w < 700 ? 0.68 : 0.71));
  const base = useMemo(() => d && { team: teamSpread(d), shape: shapeOf(d), roster: ORDER.flatMap((k) => d.players.filter((p) => p.line === k).sort((a, b) => b.minutes - a.minutes)) }, [d]);
  const me = d ? d.players.find((p) => p.player === sel) ?? null : null, cur = useMemo(() => (d && base ? (me ? spreadOf(me.grid, d.gw, d.gh) : base.team) : null), [d, base, me]), face = useMemo(() => (d && cur ? surface(cur.cells, d.gw, d.gh) : null), [d, cur]);
  const shape = mode === "shape" && !me, size = tall ? 34 : w < 700 ? 40 : 48, drop = (size + 22) * 0.44;
  const shot = useMemo(() => { const m = shape && base ? base.shape.men : []; return shotOf(w, H, tall, m.length > 3 ? { l: [Math.min(...m.map((o) => o.l)) - 0.02, Math.max(...m.map((o) => o.l)) + 0.03], t: [Math.min(...m.map((o) => o.t)), Math.max(...m.map((o) => o.t))], top: size + (tall ? 58 : 66), side: size * 0.95 } : undefined); }, [shape, base, w, H, tall, size]), at = useMemo(() => placeOf(shot, w, H, tall), [shot, w, H, tall]);
  const men = useMemo(() => (!base ? [] : relax(base.shape.men.map((m) => { const [gx, gy] = at(m.l, m.t); return { ...m, gx, gy, x: gx, y: gy - drop - 9 }; }), size + (tall ? 20 : 22), size + 27, { l: size * 0.7, r: w - size * 0.7, t: size * 0.8, b: H - size * 0.7 })), [base, at, size, drop, tall, w, H]);
  const units = useMemo(() => (shape && base ? (["DEF", "MID", "ATT"] as const).map((k) => ({ color: LINE[k], pts: base.shape.men.filter((m) => m.p.line === k).sort((a, b) => a.t - b.t).map((m): [number, number] => [m.l, m.t]) })).filter((u) => u.pts.length > 1) : []), [shape, base]);
  const lanes = useMemo(() => (shape || !cur || (me && cur.deep[2] < 12) ? null : cur.final), [shape, cur, me]);
  if (d === null) return null;
  const cells = [0, 1, 2].flatMap((a) => [0, 1, 2].map((b) => [a, b] as [number, number])), peak = cur ? [...cells].sort((a, b) => cur.zone[b[0]][b[1]] - cur.zone[a[0]][a[1]])[0] : null, most = cur ? Math.max(...cells.map(([a, b]) => cur.zone[a][b])) : 1, lane = cur ? cur.final.indexOf(Math.max(...cur.final)) : 0;
  const poly = ([a, b]: [number, number]) => ([[a, b], [a + 1, b], [a + 1, b + 1], [a, b + 1]] as const).map(([l, t]) => at(l / 3, t / 3).slice(0, 2).map((n) => n.toFixed(1)).join(",")).join(" "), same = (z: [number, number]) => !!zone && zone[0] === z[0] && zone[1] === z[1];
  const near = me ? (d?.links ?? []).filter((e) => e.a === sel || e.b === sel).sort((a, b) => b.minutes - a.minutes).slice(0, 4).map((e) => ({ n: e.a === sel ? e.b : e.a, m: e.minutes })) : [], sh = base?.shape, grid = tall ? [2, 1, 0].flatMap((a) => [0, 1, 2].map((b) => [a, b] as [number, number])) : [0, 1, 2].flatMap((b) => [0, 1, 2].map((a) => [a, b] as [number, number]));
  return (
    <section className="card ty" id="an-territory" aria-label="팀 활동 지도">
      <SectionHead title="TERRITORY" kr="팀 활동 지도" meta="시즌 활동 구역" info={<><p>기둥이 높고 밝을수록 오래 머문 곳. 팀 지도 = 필드 플레이어의 활동 구역을 출전 시간만큼 더한 값.</p><p>상대 골문 쪽 % = 공격 지역(앞쪽 1/3) 활동이 왼쪽·중앙·오른쪽에 나뉜 비중.</p><p><b>평균 대형</b> — 출전이 많은 11명의 시즌 평균 자리. 바닥의 점이 실제 자리, 얼굴은 겹치지 않게 비켜 세운 것. 수비진 높이 = 자기 골라인에서 수비수 평균 자리까지, 팀 길이 = 수비진과 공격진 사이.</p><p className="muted">출처: Sofascore 시즌 히트맵</p></>}
        right={<div className="am-t" role="group" aria-label="보기">{([["heat", "HEAT", "활동량"], ["shape", "SHAPE", "평균 대형"]] as const).map(([v, en, ko]) => <button key={v} type="button" aria-pressed={!me && mode === v} onClick={() => { setMode(v); setSel(""); setZone(null); }}>{en}<em>{ko}</em></button>)}</div>} />
      <div className="ty-g">
        <div className="ty-f" ref={box} style={{ height: H }}>
          {!cur || !face ? <Skel h={H} r={14} /> : <>
            <Relief W={w} H={H} tall={tall} shot={shot} face={face} dim={shape ? 0.3 : 1} lines={units} zone={zone} />
            <svg viewBox={`0 0 ${w} ${H}`} aria-hidden="true">{cells.map((z) => <polygon key={z.join()} points={poly(z)} onPointerEnter={() => setZone(z)} onPointerLeave={() => setZone(null)} />)}</svg>
            {lanes && lanes.map((v, i) => { const [x, y] = at(tall ? 1.05 : 1.03, (i + 0.5) / 3, 1); return <span key={i} className="ty-l" data-top={i === lane ? "1" : undefined} style={{ left: Math.min(w - 32, x), top: y }}><b>{v}%</b>{SIDE[i]}</span>; })}
            {shape && <svg className="ty-pin" viewBox={`0 0 ${w} ${H}`} aria-hidden="true">{men.map((o) => <g key={o.p.player} stroke={LINE[o.p.line]}><line x1={o.gx} y1={o.gy} x2={o.x} y2={o.y + drop - 3} /><circle cx={o.gx} cy={o.gy} r={5} fill={LINE[o.p.line]} /></g>)}</svg>}
            {shape && men.map((o) => <button key={o.p.player} type="button" className="ty-m" onClick={() => setSel(o.p.player)} aria-label={`${o.p.player} 활동 구역`} style={{ left: o.x, top: o.y, zIndex: Math.round(o.y) + 5 }}><Face club={ov.team} league={ov.league} name={o.p.player} color={LINE[o.p.line]} size={size} /></button>)}
            {shape && men.map((o) => <span key={o.p.player} className="ty-mn" aria-hidden="true" style={{ left: o.x, top: o.y + drop - 12 }}>{surname(o.p.player)}</span>)}
            {zone && <span className="ty-z" style={{ left: at((zone[0] + 0.5) / 3, (zone[1] + 0.5) / 3, 6)[0], top: at((zone[0] + 0.5) / 3, (zone[1] + 0.5) / 3, 6)[1] }}><b>{cur.zone[zone[0]][zone[1]]}%</b>{WHERE(...zone)}</span>}
            <b className="ty-a">{lanes ? "공격 지역 좌우 비중" : "공격"} {tall ? "↑" : "→"}</b><p className="ty-k">{shape ? (["DEF", "MID", "ATT"] as const).map((k, i) => <span key={k}><s style={{ background: LINE[k] }} />{["수비진", "중원", "공격진"][i]}</span>) : <>적게<i style={{ background: RAMP_CSS }} />많이</>}</p></>}
        </div>
        <div className="ty-s" data-me={me ? "1" : undefined}>{cur && base && sh && peak && <>
          {me ? <button type="button" className="ty-w" onClick={(e) => peek(e, { name: me.player, club: ov.team, hint: { photo: me.photo, ovr: me.ovr, pos: me.pos } })}><Face club={ov.team} league={ov.league} name={me.player} color={LINE[me.line]} size={66} /><span><b>{surname(me.player)}</b><small>{me.pos} · {me.minutes.toLocaleString()}분</small></span></button>
            : <dl className="ty-n"><div><dt>수비진 높이</dt><dd>{sh.def === null ? "–" : Math.round(sh.def)}<i>m</i></dd></div><div><dt>팀 길이</dt><dd>{sh.len === null ? "–" : Math.round(sh.len)}<i>m</i></dd></div><div><dt>팀 폭</dt><dd>{sh.width === null ? "–" : Math.round(sh.width)}<i>m</i></dd></div></dl>}
          <div className="ty-q"><h4>ZONES <span>구역 비중 · 최다 {WHERE(...peak)}</span></h4>
          <div className="ty-x" data-tall={tall ? "1" : undefined} onPointerLeave={() => setZone(null)}>
            {grid.map((z) => { const v = cur.zone[z[0]][z[1]], q = v / most; return <button key={z.join()} type="button" aria-label={`${WHERE(...z)} ${v}%`} data-on={same(z) ? "1" : undefined} style={{ "--q": q.toFixed(2) } as CSSProperties} data-hi={q > 0.62 ? "1" : undefined} onPointerEnter={() => setZone(z)} onFocus={() => setZone(z)} onBlur={() => setZone(null)}>{v}<i>%</i></button>; })}
          </div></div>
          <div className="ty-r">{([["앞뒤", DEEP, cur.deep, base.team.deep], ["좌우", SIDE, cur.side, base.team.side]] as const).map(([h, ls, vs, ts]) => <ul key={h} aria-label={h}>{ls.map((l, i) => <li key={l}><span>{l}</span><i><u style={{ width: `${vs[i]}%` }} />{me && <s style={{ left: `${ts[i]}%` }} title={`팀 ${ts[i]}%`} />}</i><b>{vs[i]}%</b></li>)}</ul>)}</div>
          {me && <p className="ty-c"><s />팀 평균</p>}
          {me ? near.length > 0 && <div className="ty-p"><h4>PARTNERS <span>함께 오래 뛴 선수</span></h4><ul>{near.map((e) => <li key={e.n}><button type="button" onClick={() => setSel(e.n)}><Face club={ov.team} league={ov.league} name={e.n} size={34} /><span>{surname(e.n)}<small>{e.m.toLocaleString()}분</small></span></button></li>)}</ul></div>
            : go && <button type="button" className="sh-a" onClick={() => go("network")}>함께 뛴 관계 · NETWORK<Chevron /></button>}</>}
        </div>
      </div>
      {base && <div className="ty-t" role="group" aria-label="선수별 활동 구역"><button type="button" aria-pressed={!me} onClick={() => setSel("")}><b>TEAM</b><small>팀 전체</small></button>{base.roster.map((p) => <button key={p.player} type="button" aria-pressed={sel === p.player} onClick={() => { setSel(sel === p.player ? "" : p.player); setZone(null); }} title={`${p.player} · ${p.pos} · ${p.minutes.toLocaleString()}분`}><Face club={ov.team} league={ov.league} name={p.player} color={LINE[p.line]} size={40} /><small>{surname(p.player)}</small></button>)}</div>}
    </section>
  );
}
