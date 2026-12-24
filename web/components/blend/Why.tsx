"use client";
import { useMemo, useState, type CSSProperties } from "react";
import type { Overview, TeamSeason } from "@/lib/api";
import { liftHex } from "@/lib/match";
import { seen } from "@/lib/motion";
import type { Leak, TeamStory } from "@/lib/story";
import SectionHead from "../SectionHead";
import { useWidth } from "../v2/kit";

const nth = (r: number) => `${r}${r % 100 > 10 && r % 100 < 14 ? "TH" : (["TH", "ST", "ND", "RD"][r % 10] ?? "TH")}`;

/** 왜 이 순위인가 — 전력부터 순위까지 다섯 단계의 리그 순위를 한 줄로 잇고, 가장 크게 새거나 버틴 곳 셋을 옆에 둔다. */
export default function Why({ ov, season, story, next }: { ov: Overview; season: TeamSeason; story: TeamStory; next?: string }) {
  const [box, w] = useWidth<HTMLDivElement>(680), [vs, setVs] = useState(""), [hover, setHover] = useState("");
  const { n, stages } = story, narrow = w < 520, H = narrow ? 300 : 336, L = narrow ? 26 : 52, T = 26, B = 40, me = ov.team, color = liftHex(ov.color);
  const x = (i: number) => L + (i * (w - L * 2)) / (stages.length - 1), y = (r: number) => T + ((r - 1) / (n - 1)) * (H - T - B);
  const path = (rs: number[]) => rs.map((r, i) => { if (!i) return `M${x(0)},${y(r)}`; const m = (x(i) - x(i - 1)) * 0.45; return `C${x(i - 1) + m},${y(rs[i - 1])} ${x(i) - m},${y(r)} ${x(i)},${y(r)}`; }).join(" ");
  const table = season.table ?? [], line = (team: string) => stages.map((s) => (team === me ? s.mine : s.ranks[team])), mine = line(me);
  const others = useMemo(() => table.filter((r) => r.team !== me && stages.every((s) => s.ranks[r.team])), [table, stages, me]);
  const lead = table.find((r) => r.rank === 1 && r.team !== me)?.team, hot = hover || vs, rival = others.find((r) => r.team === hot);
  const near = table.find((r) => r.rank === (mine[mine.length - 1] === n ? n - 1 : mine[mine.length - 1] + 1))?.team;
  const chips = [...new Map([[lead, "1위"], [next, "다음 상대"], [near, "바로 옆 순위"]].filter(([t]) => t && others.some((r) => r.team === t)) as [string, string][]).entries()];
  const jumps = mine.slice(1).map((r, i) => r - mine[i]), worst = jumps.reduce((b, v, i) => (Math.abs(v) > Math.abs(jumps[b]) ? i : b), 0);
  return (
    <section className="card why" aria-labelledby="why-h">
      <SectionHead title={`WHY ${nth(mine[mine.length - 1])}`} kr="전력에서 순위까지" meta={`리그 ${n}팀 · ${story.played}경기`}
        info={<><p>다섯 단계의 <b>리그 순위</b>. 선이 내려가면 그 단계에서 순위를 잃는 중, 올라가면 버는 중.</p>
          <p>전력 = 팀 OVR · 찬스 = 경기당 xG · 득점·수비 = 경기당 골·실점 · 순위 = 현재 리그 표</p><p className="muted">흐린 선은 같은 리그 다른 팀 — 올리거나 누르면 비교</p></>} />
      <div className="why-g">
        <div className="why-c" ref={box}>
          <ol className="why-k">{stages.map((s) => <li key={s.key}><b>{s.en}</b><span>{s.ko}</span></li>)}</ol>
          <svg width={w} height={H} viewBox={`0 0 ${w} ${H}`} role="img" aria-label={`${me}: ${stages.map((s) => `${s.ko} ${s.mine}위`).join(", ")}`} ref={seen} onPointerLeave={() => setHover("")}>
            <defs><linearGradient id="why-l" gradientUnits="userSpaceOnUse" x1={L} x2={w - L} y1="0" y2="0">{mine.map((r, i) => <stop key={i} offset={i / (mine.length - 1)} stopColor={r <= n * 0.3 ? "#68e0a5" : r <= n * 0.65 ? "#e9c46a" : "#ff7285"} />)}</linearGradient></defs>
            {!narrow && [1, n].map((r) => <text key={r} className="why-t" x={L - 30} y={y(r) + 4}>{r}위</text>)}
            {stages.map((s, i) => <line key={s.key} className="why-ax" x1={x(i)} x2={x(i)} y1={T - 12} y2={H - B + 12} />)}
            {others.map((r) => <path key={r.team} className="why-o" data-on={hot === r.team ? "1" : undefined} d={path(line(r.team))} />)}
            {!narrow && others.map((r) => <path key={r.team} className="why-hit" d={path(line(r.team))} onPointerEnter={(e) => e.pointerType === "mouse" && setHover(r.team)} onClick={() => setVs(vs === r.team ? "" : r.team)} />)}
            <path className="why-glow" d={path(mine)} pathLength={1} /><path className="why-me" d={path(mine)} pathLength={1} />
            {rival && line(rival.team).map((r, i) => <g key={i} className="why-r"><circle cx={x(i)} cy={y(r)} r={11} /><text x={x(i)} y={y(r) + 4}>{r}</text></g>)}
            {Math.abs(jumps[worst]) >= Math.max(5, n * 0.25) && (() => { const a = mine[worst], b = mine[worst + 1], cx = (x(worst) + x(worst + 1)) / 2, cy = (y(a) + y(b)) / 2, bad = b > a; return (
              <g className="why-j" data-bad={bad ? "1" : undefined}><rect x={cx - 27} y={cy - 13} width={54} height={26} rx={13} /><text x={cx} y={cy + 5}>{bad ? "▼" : "▲"} {Math.abs(b - a)}</text></g>); })()}
            {mine.map((r, i) => <g key={i} className="why-n" style={{ "--i": i } as CSSProperties}><circle cx={x(i)} cy={y(r)} r={narrow ? 15 : 18} style={{ stroke: r <= n * 0.3 ? "#68e0a5" : r <= n * 0.65 ? "#e9c46a" : "#ff7285" }} /><text x={x(i)} y={y(r) + (narrow ? 6 : 7)}>{r}</text></g>)}
          </svg>
          <ol className="why-v">{stages.map((s) => <li key={s.key}>{s.value}</li>)}</ol>
          <div className="why-vs"><span>비교</span>
            {chips.map(([t, l]) => <button key={t} type="button" aria-pressed={vs === t} onClick={() => setVs(vs === t ? "" : t)}><i>{l}</i>{t}</button>)}
            <p aria-live="polite">{rival ? <><b>{rival.team}</b> {stages.map((s) => `${s.ko} ${s.ranks[rival.team]}`).join(" · ")}</> : null}</p></div>
        </div>
        <ul className="why-w">{story.leaks.map((x) => <LeakCard key={x.key} x={x} color={color} />)}</ul>
      </div>
    </section>
  );
}

function LeakCard({ x, color }: { x: Leak; color: string }) {
  const max = x.scale ?? Math.max(...x.bars.map((b) => b.v), 0.01), col = x.bars.length > 2;
  return (
    <li data-good={x.good ? "1" : undefined}>
      <p><b>{x.en}</b><span>{x.ko}</span></p>
      <strong>{x.big}<small>{x.unit}</small></strong><em>{x.note}</em>
      <div className={col ? "why-cols" : "why-bars"} ref={seen} style={{ "--c": color } as CSSProperties}>
        {x.bars.map((b) => <div key={b.label} data-on={b.on ? "1" : undefined} title={b.sub ? `${b.label} · ${b.text} · 리그 ${b.sub}` : undefined}>
          {col ? <><u>{b.text}</u><i style={{ height: `${Math.max(6, (b.v / max) * 100)}%` }} /><span>{b.label}</span></> : <><span>{b.label}</span><i><s style={{ width: `${Math.max(2, (b.v / max) * 100)}%` }} /></i><u>{b.text}</u></>}</div>)}
      </div>
    </li>
  );
}
