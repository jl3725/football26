"use client";
import type { Analytics, TeamSeason } from "@/lib/api";
import { ppgMeaning } from "@/lib/meaning";
import SectionHead from "../../SectionHead";
import { Badge, useWidth } from "../../v2/kit";

// 상황별 성적 — 리그 모든 팀을 경기당 승점 줄에 세우고, 홈·원정·상대 수준별 성적이 그 줄에서 몇 위에 해당하는지.
export default function Context({ c, season }: { c: Analytics["context"]; season: TeamSeason | null | undefined }) {
  const [box, w] = useWidth<HTMLDivElement>(900), table = (season?.table ?? []).filter((t) => t.played > 0).map((t) => ({ ...t, ppg: t.points / t.played })), side = w < 620 ? 84 : 128, end = w < 620 ? 76 : 132, lane = Math.max(80, w - side - end), MAX = 3, sz = w < 620 ? 15 : 24, x = (v: number) => (Math.min(MAX, v) / MAX) * lane;
  const rows = ([["홈", "HOME", c.home_ppg], ["원정", "AWAY", c.away_ppg], ["vs 상위권", "TOP", c.tier_ppg.top], ["vs 중위권", "MID", c.tier_ppg.mid], ["vs 하위권", "BOTTOM", c.tier_ppg.bottom]] as [string, string, number | null][]).filter((r) => r[2] != null);
  if (!rows.length) return null;
  const put: { x: number; y: number }[] = [], crest = [...table].sort((a, b) => b.ppg - a.ppg).map((t) => { let y = 0; const cx = x(t.ppg); while (put.some((p) => p.y === y && Math.abs(p.x - cx) < sz + 1)) y++; put.push({ x: cx, y }); return { t, cx, y }; }), high = Math.max(0, ...put.map((p) => p.y)) + 1, me = table.find((t) => t.team === season?.team);
  return (
    <section className="card cx" id="an-context" aria-label="상황별 성적">
      <SectionHead title="CONTEXT" kr="상황별 성적" meta="리그 경기당 승점(0~3)" info={<><p>위 = 리그 모든 팀의 경기당 승점. 아래 막대 = 이 팀의 상황별 경기당 승점, 오른쪽 = 리그 순위로 치면 몇 위 수준인지.</p><p className="muted">38경기로 늘리면 2.2 ≈ 84점(우승권) · 1.75 ≈ 67점(유럽권) · 1.0 ≈ 38점(강등권)</p></>} />
      <div ref={box}>
        {crest.length > 0 && <div className="cx-t" style={{ marginLeft: side, width: lane, height: high * (sz + 2) + 6 }}>{crest.map(({ t, cx, y }) => <span key={t.team} data-me={t.team === season?.team ? "1" : undefined} style={{ left: cx, bottom: 6 + y * (sz + 2) }} title={`${t.rank}위 ${t.team} · 경기당 ${t.ppg.toFixed(2)}점`}><Badge src={t.logo} size={sz} /></span>)}</div>}
        <ul>{rows.map(([ko, en, v]) => { const m = ppgMeaning(v), rk = table.length ? table.filter((t) => t.ppg > v!).length + 1 : null; return (
          <li key={en}><span style={{ width: side }}><b>{en}</b><small>{ko}</small></span><div style={{ width: lane }}>{[1, 2].map((n) => <u key={n} style={{ left: x(n) }} />)}{me && <s style={{ left: x(me.ppg) }} />}<i style={{ width: Math.max(4, x(v!)), background: m.bar }} /><strong style={{ left: Math.max(4, x(v!)) + 7, color: m.c }}>{v!.toFixed(2)}</strong></div><em style={{ width: end, color: m.c }}>{rk ? <><b>{Math.min(rk, table.length)}위</b> 수준</> : m.label}</em></li>); })}</ul>
        {me && <p className="cx-m" style={{ marginLeft: side }}><i />시즌 전체 {me.ppg.toFixed(2)}</p>}
      </div>
    </section>
  );
}
