"use client";
import type { TrendPct } from "@/lib/api";
import { rankMeaning } from "@/lib/meaning";
import SectionHead from "../../SectionHead";
import { RankLadder } from "../kit";

// 리그 순위 — 열두 기록을 공격·운영·수비로 묶고 각각 순위 자 위에. 값과 리그 평균은 그 아래.
const GROUP: [string, string, string[]][] = [["ATTACK", "공격", ["gf", "xg", "shots", "sot", "deep", "corners"]], ["POSSESSION", "운영", ["poss", "pass_pct", "ppda"]], ["DEFENCE", "수비", ["ga", "xga", "opp_shots"]]];
const show = (p: TrendPct, v: number) => (p.fmt === "pct" ? `${v.toFixed(1)}%` : v.toFixed(p.fmt === "f1" ? 1 : 2));

export default function LeagueRanks({ ps, games }: { ps: TrendPct[]; games: number }) {
  if (!ps.length) return null;
  const known = new Set(GROUP.flatMap((g) => g[2])), rest = ps.filter((p) => !known.has(p.key));
  return (
    <section className="card lr" id="an-ranks" aria-label="리그 순위">
      <SectionHead title="LEAGUE RANKS" kr="기록별 리그 순위" meta={`리그 ${games}경기`} info={<p>리그 경기의 경기당 평균. 자의 왼쪽 끝 = 1위(좋은 쪽), 실점·허용·압박 강도는 낮을수록 위.</p>} />
      <div className="lr-g">{GROUP.map(([en, ko, keys], g) => { const xs = [...keys.flatMap((k) => ps.find((p) => p.key === k) ?? []), ...(g === 0 ? rest : [])]; return xs.length > 0 && (
        <section key={en} data-wide={g === 0 ? "1" : undefined}><h4>{en} <span>{ko}</span></h4><ul>{xs.map((p) => <li key={p.key}><p><b>{p.kr.replace("경기당 ", "").replace("(낮을수록 강함)", "")}</b><strong style={{ color: rankMeaning(p.rank, p.n).c }}>{show(p, p.value)}</strong></p><RankLadder rank={p.rank} n={p.n} /><small>{p.en} · 리그 평균 {show(p, p.league_avg)}</small></li>)}</ul></section>); })}</div>
    </section>
  );
}
