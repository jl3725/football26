"use client";
import { useEffect, useState } from "react";
import { getIdentity, type Analytics, type Identity, type Overview } from "@/lib/api";
import { IDX_NOTE, idxMeaning } from "@/lib/meaning";
import { AXIS_KO, TAG_KO } from "../../IdentityCard";
import SectionHead from "../../SectionHead";
import { FieldGround, TV } from "../../v2/field";

// 전술 — 왼쪽은 실제로 쓴 포메이션(감독이 바뀐 팀은 직전 감독 것도), 오른쪽은 전술 지수 여섯 축(점선 = 리그 평균).
const MON = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
/** '18 November 2026'·'Jul 2024' → 2026.11.18 · 2024.7 */
const when = (s: string) => { const y = s.match(/\d{4}/)?.[0], m = MON.findIndex((x) => s.includes(x)) + 1, d = s.match(/^(\d{1,2})\s/)?.[1]; return y && m ? `${y}.${m}${d ? `.${d}` : ""}` : s; };
const EN: Record<string, string> = { pressing: "PRESS", control: "CONTROL", creativity: "CREATE", attack_output: "ATTACK", aerial: "AERIAL", disruption: "DISRUPT" };
function Shape({ f, now, head, sub }: { f: string; now?: boolean; head: string; sub: string }) {
  const rows = f.split("-").map(Number).filter((n) => n > 0); if (rows.length < 2) return null;
  const men = [[0.05, 0.5], ...rows.flatMap((n, i) => Array.from({ length: n }, (_, k) => [0.24 + (i / (rows.length - 1)) * 0.6, n === 1 ? 0.5 : 0.5 + (k / (n - 1) - 0.5) * Math.min(0.84, 0.27 * n)]))] as [number, number][];
  return (
    <figure className="tc-f" data-now={now ? "1" : undefined}><FieldGround f={TV} />
      <svg viewBox={`0 0 ${TV.W} ${TV.H}`} aria-hidden="true">{rows.map((n, i) => { const a = men.slice(1 + rows.slice(0, i).reduce((x, y) => x + y, 0)).slice(0, n); return n > 1 && <polyline key={i} points={a.map(([l, t]) => TV.at(l, t).map((v) => v.toFixed(1)).join(",")).join(" ")} />; })}{men.map(([l, t], i) => { const [x, y] = TV.at(l, t), r = 17 * TV.sc(l, t); return <g key={i}><ellipse cx={x} cy={y + r * 0.9} rx={r} ry={r * 0.34} /><circle cx={x} cy={y} r={r} /></g>; })}</svg>
      <figcaption><b>{f}</b><span>{head}<small>{sub}</small></span></figcaption></figure>
  );
}

export default function Tactics({ ov, evo }: { ov: Overview; evo: Analytics["manager_evo"] | undefined }) {
  const [d, setD] = useState<Identity["tactics"] | null>(null), m = ov.manager;
  useEffect(() => { let a = true; setD(null); getIdentity(ov.team, ov.league).then((x) => a && setD(x.tactics)).catch(() => {}); return () => { a = false; }; }, [ov.team, ov.league]);
  const f = d?.formation || m?.formation, used = m?.formation_used, was = evo?.previous?.formation && evo.previous.name !== "Vacant" ? evo.previous : null, ax = Object.entries(d?.vector ?? {}).slice(0, 6);
  if (!f && !ax.length) return null;
  const R = 92, C = 150, pt = (i: number, v: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / ax.length; return [C + Math.cos(a) * R * (v / 100), C - 6 + Math.sin(a) * R * (v / 100)]; }, ring = (v: number) => ax.map((_, i) => pt(i, v).map((n) => n.toFixed(1)).join(",")).join(" ");
  const tags = (xs: string[]) => xs.map((t) => TAG_KO[t] || t).join(" · ");
  return (
    <section className="card tc" id="an-tactics" aria-label="전술">
      <SectionHead title="TACTICS" kr="전술" meta={d?.manager || m?.name} info={<><p><b>전술 지수</b> = 리그 안 상대값, 점선 = 리그 평균(50). {IDX_NOTE}</p>{d && <p>이번 시즌 경기 지표 {Math.round(d.tenure.w_current * 100)}% + 감독 장기 성향 {Math.round(d.tenure.w_tendency * 100)}%. 재임이 짧을수록 감독 성향 비중이 큼.</p>}<p><b>경기 지표</b> = 이번 시즌 기록에서 나온 성향, <b>감독 성향</b> = 감독 커리어 성향.</p></>} />
      <div className="tc-g" data-two={was ? "1" : undefined}>
        <div className="tc-p">{f && <Shape now f={f} head={d?.manager || m?.name || ""} sub={used?.n && used.formation === f ? `${used.n} / ${used.total}경기` : "주 포메이션"} />}{was && <Shape f={was.formation} head={was.name} sub="직전 감독" />}</div>
        {ax.length > 2 && <svg className="tc-r" viewBox="0 0 300 288" role="img" aria-label={ax.map(([k, v]) => `${AXIS_KO[k] || k} ${Math.round(v)}`).join(", ")}>
          {[25, 75, 100].map((v) => <polygon key={v} points={ring(v)} className="tc-o" />)}{ax.map(([k], i) => { const [x, y] = pt(i, 100); return <line key={k} x1={C} y1={C - 6} x2={x} y2={y} className="tc-o" />; })}<polygon points={ring(50)} className="tc-a" /><polygon points={ax.map(([, v], i) => pt(i, v).map((n) => n.toFixed(1)).join(",")).join(" ")} className="tc-v" />
          {ax.map(([k, v], i) => { const [x, y] = pt(i, v), [lx, ly] = pt(i, 124), an = Math.abs(lx - C) < 8 ? "middle" : lx > C ? "start" : "end", px = an === "middle" ? lx : lx + (an === "start" ? -12 : 12); return <g key={k}><circle cx={x} cy={y} r="4.5" /><text x={px} y={ly - 2} textAnchor={an} style={{ fill: idxMeaning(v).c }} className="tc-n">{Math.round(v)}</text><text x={px} y={ly + 13} textAnchor={an}>{EN[k] ?? k}</text></g>; })}</svg>}
        {d && <dl className="tc-d">{d.current_tags.length > 0 && <div><dt>경기 지표</dt><dd>{tags(d.current_tags)}</dd></div>}{d.tendency_tags.length > 0 && <div><dt>감독 성향</dt><dd>{tags(d.tendency_tags)}</dd></div>}<div><dt>재임</dt><dd>{d.tenure.appointed ? when(d.tenure.appointed) : "—"}{d.tenure.months != null && ` · ${d.tenure.months}개월`}{d.tenure.is_new && " · 새 부임"}</dd></div>
          <div className="tc-w"><dt>지수 구성</dt><dd><i><i style={{ width: `${d.tenure.w_current * 100}%` }} /></i><span>경기 지표 {Math.round(d.tenure.w_current * 100)}%</span><span>감독 성향 {Math.round(d.tenure.w_tendency * 100)}%</span></dd></div></dl>}
      </div>
    </section>
  );
}
