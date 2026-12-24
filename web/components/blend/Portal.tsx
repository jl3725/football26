"use client";
import { fmtEur, type Overview, type TeamSeason, type ThisWeek } from "@/lib/api";
import { idxMeaning, ovrBand, rankMeaning } from "@/lib/meaning";
import { useGoTab } from "@/lib/goTab";
import Icon from "../Icon";
import SectionHead from "../SectionHead";
import type { TabKey } from "../TabBar";
import { Badge, Face } from "../v2/kit";
import type { ReactNode } from "react";

// 탭 입구 — 기능 하나에 집은 탭 하나. Overview 는 '지금 어떤 상태인가'만 보여 주고, 자세한 것은 그 탭에서 한 번만 그린다.
// 이미 받은 자료(ov·season·week)만 써서 요청을 늘리지 않는다.
export default function Portal({ ov, season, week }: { ov: Overview; season: TeamSeason | null | undefined; week: ThisWeek | null | undefined }) {
  const go = useGoTab(); if (!go) return null;
  const u = ov.ovr.unit_rank, lines = ([["ATT", "공격", ov.ovr.attack, u?.attack], ["MID", "중원", ov.ovr.midfield, u?.midfield], ["DEF", "수비", ov.ovr.defense, u?.defense]] as const).filter((x) => x[2] != null);
  const prof = season?.profile ?? [], t = ov.transfers, big = [...t.in].sort((a, b) => (b.fee_eur ?? 0) - (a.fee_eur ?? 0)).slice(0, 3), sum = (xs: { fee_eur?: number | null }[]) => xs.reduce((a, x) => a + (x.fee_eur ?? 0), 0);
  const past = [...(season?.recent ?? [])].slice(0, 4).reverse(), next = (week?.week ?? []).slice(0, 3);
  const tile = (k: TabKey, icon: string, en: string, ko: string, has: string, body: ReactNode) => (
    <li key={k}><button type="button" onClick={() => go(k)}>
      <p className="pt-h"><Icon name={icon} size={15} /><b>{en}</b><span>{ko}</span><i aria-hidden="true">›</i></p>
      <div className="pt-b">{body}</div><p className="pt-f">{has}</p>
    </button></li>);
  return (
    <section className="card pt" aria-label="탭별 상세">
      <SectionHead title="TEAM FILE" kr="탭별 상세" />
      <ul>
        {tile("squad", "users", "SQUAD", "선수단", "뎁스 · 포메이션 · 나이 · 부상 · 명단",
          <ul className="pt-l">{lines.map(([k, ko, v, r]) => <li key={k}><span>{ko}</span><i><i style={{ width: `${v}%`, background: ovrBand(v!).c }} /></i><b style={{ color: ovrBand(v!).c }}>{v}</b><em>{r ? `${r.rank}위` : ""}</em></li>)}</ul>)}
        {tile("analytics", "bars", "ANALYTICS", "분석", "경기 흐름 · 리그 순위 · 득점 유형 · 전술",
          prof.length ? <div className="pt-c">{prof.map((a) => { const m = idxMeaning(a.value); return <span key={a.key} title={`${a.kr} ${a.value} · ${a.rank}위`}><b style={{ color: m.c }}>{a.rank}</b><i style={{ height: `${Math.max(6, a.value ?? 0)}%`, background: m.bar.replace("90deg", "0deg") }} /><em>{a.kr.split(" ")[0]}</em></span>; })}</div> : null)}
        {tile("schedule", "calendar", "SCHEDULE", "일정", "시즌 달력 · 라인업 · 경기 리뷰 · 다시보기",
          <ol className="pt-m">{past.map((m) => { const home = m.home.team === ov.team, me = home ? m.home : m.away, o = home ? m.away : m.home, g = (me.goals ?? 0) - (o.goals ?? 0); return <li key={m.event_id} data-r={g > 0 ? "W" : g < 0 ? "L" : "D"}><Badge src={o.logo} size={24} /><em>{me.goals}-{o.goals}</em></li>; })}{next.map((m, i) => { const o = m.home.team === ov.team ? m.away : m.home; return <li key={m.event_id ?? i} data-next={i === 0 ? "1" : "0"}><Badge src={o.logo} size={24} /><em>{m.d_day === 0 ? "오늘" : `D-${m.d_day}`}</em></li>; })}</ol>)}
        {tile("transfer", "target", "RECRUIT", "영입", "보강 포지션 · 이적 흐름 · 영입 후보 · 예산",
          <div className="pt-r"><div>{big.map((x) => <Face key={x.player} club={ov.team} league={ov.league} name={x.player} size={34} />)}</div><dl><div><dt>IN {t.in.length}</dt><dd>{sum(t.in) ? fmtEur(sum(t.in)) : "—"}</dd></div><div><dt>OUT {t.out.length}</dt><dd>{sum(t.out) ? fmtEur(sum(t.out)) : "—"}</dd></div></dl></div>)}
      </ul>
    </section>
  );
}
