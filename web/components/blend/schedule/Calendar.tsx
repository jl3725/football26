"use client";
import type { Match } from "@/lib/api";
import { activeLeague } from "@/lib/api";
import { noResult } from "@/lib/kst";
import { compEnKo } from "@/lib/match";
import { compColor } from "../../ScheduleTab";
import { Badge } from "../../v2/kit";

const day = (m: Match): [number, number] => { const k = m.kst?.match(/^(\d+)\/(\d+)/); return k ? [Number(k[1]), Number(k[2])] : [Number(m.date.slice(5, 7)), Number(m.date.slice(8, 10))]; };
type Cell = { m: Match; i: number };

/** 시즌 달력 — 달마다 한 줄(열), 경기마다 상대 문장. 아래 선 = 결과, 점 = 리그 밖 대회. */
export default function Calendar({ xs, sel, next, onPick }: { xs: Cell[]; sel: number; next: number; onPick: (i: number) => void }) {
  const months: { n: number; xs: Cell[] }[] = [];
  for (const x of xs) { const [n] = day(x.m), last = months[months.length - 1]; if (last?.n === n) last.xs.push(x); else months.push({ n, xs: [x] }); }
  const by = new Map<string, number>(); xs.forEach((x) => by.set(x.m.comp, (by.get(x.m.comp) ?? 0) + 1));
  const main = by.has("리그") ? "리그" : [...by].sort((a, b) => b[1] - a[1])[0]?.[0];           // 점은 리그 밖 대회에만
  return (
    <ol className="cal" data-many={months.length > 11 ? "1" : undefined}>{months.map((g, k) => { const c = (r: string) => g.xs.filter((x) => x.m.result === r).length, w = c("W"), d = c("D"), l = c("L"); return (
      <li key={k}><h4>{g.n}월{w + d + l > 0 && <span>{w}승 {d}무 {l}패</span>}</h4><div>{g.xs.map(({ m, i }) => { const done = m.status === "completed", lg = m.comp === main; return (
        <button key={i} type="button" aria-pressed={sel === i} data-r={done && "WDL".includes(m.result || "-") ? m.result : undefined} data-next={i === next ? "1" : undefined} onClick={() => onPick(i)} aria-label={`${m.kst ?? m.date} ${m.home_away === "H" ? "홈" : "원정"} ${m.opponent} ${done ? m.score : noResult(m) ? "결과 미수집" : "예정"} ${m.comp}`} title={`${noResult(m) ? "결과 미수집 · " : ""}${m.kst ?? m.date} ${m.home_away === "H" ? "vs" : "@"} ${m.opponent} · ${compEnKo(m.comp, activeLeague())}`}>
          {m.opp_logo ? <Badge src={m.opp_logo} size={28} /> : <b className="cal-x">{m.opponent.slice(0, 3).toUpperCase()}</b>}
          <span><b>{done ? m.score || "—" : i === next ? "NEXT" : `${day(m)[1]}일`}</b><small>{done || i === next ? `${day(m)[1]}일 ` : ""}{m.home_away}</small></span>
          {!lg && <i style={{ background: compColor(m.comp) }} />}</button>); })}</div></li>); })}</ol>
  );
}
