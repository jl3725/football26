"use client";
import { useEffect, useRef, useState } from "react";
import type { TeamTrends, TrendMatch } from "@/lib/api";
import { isLeagueCode } from "@/lib/leagues";
import { liftHex } from "@/lib/match";
import Info from "../../Info";
import SectionHead from "../../SectionHead";
import { Badge } from "../../v2/kit";

// 경기 흐름 — 위 = 이 팀, 아래 = 상대. 막대(기대 득점·슈팅) 위에 실제 골을 공으로 얹어 '기회만큼 넣었나'가 보인다. 경기를 누르면 그 경기 숫자.
const COMP: Record<string, string> = { "uefa.champions": "UCL", "uefa.europa": "UEL", "uefa.europa.conf": "UECL" }, sum = (a: (number | null)[]) => a.reduce<number>((x, y) => x + (y ?? 0), 0);

export default function MatchFlow({ d, color }: { d: TeamTrends; color: string }) {
  const [mode, setMode] = useState<"xg" | "shots">("xg"), xg = d.has_xg && mode === "xg", val = (m: TrendMatch, me: boolean) => (xg ? (me ? m.xg : m.xga) : me ? m.shots : m.opp_shots);
  const ms = d.matches.filter((m) => val(m, true) != null && val(m, false) != null), [id, setId] = useState(""), cur = ms.find((m) => m.event_id === id) ?? ms[ms.length - 1], strip = useRef<HTMLDivElement>(null), c = liftHex(color);
  useEffect(() => { if (strip.current) strip.current.scrollLeft = strip.current.scrollWidth; }, [ms.length, mode]);
  if (ms.length < 2) return null;
  const mx = Math.max(xg ? 2.5 : 15, ...ms.flatMap((m) => [val(m, true)!, val(m, false)!, ...(xg ? [m.gf, m.ga] : [])])), pct = (v: number) => (v / mx) * 100, gap = sum(ms.map((m) => m.gf)) - sum(ms.map((m) => m.xg)), gap2 = sum(ms.map((m) => m.ga)) - sum(ms.map((m) => m.xga));
  const roll = (me: boolean, k: number) => sum(ms.slice(Math.max(0, k - 5), k).map((m) => val(m, me))) / Math.min(5, k), n = ms.length, now = [roll(true, n), roll(false, n)], was = n > 5 ? [roll(true, n - 5), roll(false, n - 5)] : null, fx = (v: number) => v.toFixed(xg ? 2 : 1);
  const facts: [string, string | null, string | null][] = [["xG", cur.xg?.toFixed(2) ?? null, cur.xga?.toFixed(2) ?? null], ["슈팅", cur.shots?.toFixed(0) ?? null, cur.opp_shots?.toFixed(0) ?? null], ["유효 슈팅", cur.sot?.toFixed(0) ?? null, cur.opp_sot?.toFixed(0) ?? null], ["점유율", cur.poss != null ? `${Math.round(cur.poss)}%` : null, cur.poss != null ? `${100 - Math.round(cur.poss)}%` : null]];
  return (
    <section className="card mf" id="an-flow" aria-label="경기별 흐름">
      <SectionHead title="MATCH FLOW" kr="경기별 흐름" meta={`${n}경기 · ${xg ? "기대 득점(xG)" : "슈팅"}`} info={<><p>위 = 이 팀, 아래 = 상대. 막대 = {xg ? "기대 득점(xG)" : "슈팅"}{xg && ", 공 = 실제 골"}.</p><p>경기를 누르면 아래에 그 경기 숫자.</p></>}
        right={d.has_xg ? <div className="am-t" role="group" aria-label="지표">{(["xg", "shots"] as const).map((k) => <button key={k} type="button" aria-pressed={mode === k} onClick={() => setMode(k)}>{k === "xg" ? "xG" : "SHOTS"}</button>)}</div> : null} />
      <dl className="mf-k">
        <div><dt>LAST 5<span>{xg ? "기대 득점" : "슈팅"}</span></dt><dd>{fx(now[0])}{was && <em data-up={now[0] >= was[0] ? "1" : "0"}>{now[0] >= was[0] ? "▲" : "▼"}{fx(Math.abs(now[0] - was[0]))}</em>}</dd></div>
        <div><dt>LAST 5<span>{xg ? "기대 실점" : "허용 슈팅"}</span></dt><dd>{fx(now[1])}{was && <em data-up={now[1] <= was[1] ? "1" : "0"}>{now[1] >= was[1] ? "▲" : "▼"}{fx(Math.abs(now[1] - was[1]))}</em>}</dd></div>
        {xg && <div><dt>득점 − xG<Info label="득점−xG 기준"><p>실제 득점 합 − 기대 득점 합. +2 이상 = 기대보다 많이 넣는 중, −2 이하 = 기회 대비 득점이 적음.</p></Info></dt><dd data-up={gap >= 0 ? "1" : "0"}>{gap >= 0 ? "+" : "−"}{Math.abs(gap).toFixed(1)}</dd></div>}
        {xg && <div><dt>실점 − xGA</dt><dd data-up={gap2 <= 0 ? "1" : "0"}>{gap2 >= 0 ? "+" : "−"}{Math.abs(gap2).toFixed(1)}</dd></div>}
      </dl>
      <div className="mf-s" ref={strip}><ol style={{ "--c": c } as React.CSSProperties}>{ms.map((m) => (
        <li key={m.event_id}><button type="button" aria-pressed={m.event_id === cur.event_id} onClick={() => setId(m.event_id)} aria-label={`${m.date} ${m.opponent} ${m.gf}-${m.ga}`}>
          <span className="mf-u"><i style={{ height: `${pct(val(m, true)!)}%` }} />{xg && Array.from({ length: m.gf }, (_, i) => <u key={i} style={{ bottom: `calc(${pct(i + 1)}% - 6px)` }} />)}</span>
          <span className="mf-r" data-r={m.result}>{m.gf}-{m.ga}</span>
          <span className="mf-d"><i style={{ height: `${pct(val(m, false)!)}%` }} />{xg && Array.from({ length: m.ga }, (_, i) => <u key={i} style={{ top: `calc(${pct(i + 1)}% - 6px)` }} />)}</span>
          {m.opp_logo ? <Badge src={m.opp_logo} size={22} /> : <b className="mf-x">{m.opponent.replace(/^(FC|AFC|AS|SC|SK|RB|FK) /, "").slice(0, 3).toUpperCase()}</b>}<small>{isLeagueCode(m.comp_code) ? (m.home_away === "H" ? "H" : "A") : COMP[m.comp_code] ?? "CUP"}</small>
        </button></li>))}</ol></div>
      <div className="mf-b"><p>{cur.opp_logo && <Badge src={cur.opp_logo} size={34} />}<b>{cur.home_away === "H" ? "vs" : "@"} {cur.opponent}<small>{cur.date.slice(5).replace("-", "/")} · {isLeagueCode(cur.comp_code) ? "리그" : COMP[cur.comp_code] ?? "컵"}</small></b><strong data-r={cur.result}>{cur.gf}-{cur.ga}</strong></p>
        <ul>{facts.filter(([, a, b]) => a && b).map(([l, a, b]) => { const x = parseFloat(a!), y = parseFloat(b!), t = x + y || 1; return <li key={l}><b>{a}</b><span>{l}<i><i style={{ width: `${(x / t) * 100}%`, background: c }} /></i></span><b>{b}</b></li>; })}</ul></div>
    </section>
  );
}
