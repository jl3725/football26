"use client";
import { useEffect, useRef, useState } from "react";
import { activeLeague, getSchedule, type Overview, type Schedule } from "@/lib/api";
import { nextIndex } from "@/lib/kst";
import { compEnKo } from "@/lib/match";
import { ppgMeaning } from "@/lib/meaning";
import Info from "../Info";
import IntlBreak from "../IntlBreak";
import { MeaningTag } from "../Meaning";
import { compColor, seasonLabel } from "../ScheduleTab";
import SectionHead from "../SectionHead";
import { SkelTab } from "../Skeleton";
import Calendar from "./schedule/Calendar";
import MatchPanel from "./schedule/MatchPanel";

// Schedule 2.0 — 시즌 전체를 한 장(달력)으로 보고, 경기를 누르면 바로 아래에 그 경기 전부. 긴 목록을 스크롤하지 않는다.
export default function Schedule2({ ov, accent }: { ov: Overview; accent: string }) {
  const [d, setD] = useState<Schedule | null>(null), [season, setSeason] = useState(""), [comp, setComp] = useState("전체"), [sel, setSel] = useState(-1), [fail, setFail] = useState(false), at = useRef<HTMLDivElement>(null);
  useEffect(() => { let a = true; setD(null); setFail(false); setComp("전체");
    getSchedule(ov.team, season).then((x) => { if (!a) return; setD(x); const done = x.matches.flatMap((m, i) => (m.status === "completed" ? [i] : [])); setSel(done.length ? done[done.length - 1] : x.matches.length ? 0 : -1); }).catch(() => a && setFail(true));
    return () => { a = false; }; }, [ov.team, season]);
  if (fail) return <p className="pv-empty">일정을 불러오지 못함</p>;
  if (!d) return <SkelTab />;
  const comps = Array.from(new Set(d.matches.map((m) => m.comp))), xs = d.matches.map((m, i) => ({ m, i })).filter((x) => comp === "전체" || x.m.comp === comp), next = nextIndex(d.matches);
  const done = xs.filter((x) => x.m.status === "completed").map((x) => x.m), n = (r: string) => done.filter((m) => m.result === r).length, w = n("W"), dr = n("D"), l = n("L"), ppg = done.length ? (w * 3 + dr) / done.length : null, gf = done.reduce((a, m) => a + (m.gf ?? 0), 0), ga = done.reduce((a, m) => a + (m.ga ?? 0), 0), lg = comp === "리그";
  const pick = (i: number) => { setSel(i); requestAnimationFrame(() => { const r = at.current?.getBoundingClientRect(); if (r && r.top > innerHeight * 0.75) at.current!.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }); };
  return (
    <div className="fade tb2">
      <section className="card sc2" aria-label="시즌 달력">
        <SectionHead title="SEASON CALENDAR" kr="시즌 달력" meta={`${xs.length}경기`} info={<><p>달마다 치른 순서. 아래 선 색 = 결과(초록 승 · 회색 무 · 빨강 패), 오른쪽 위 점 = 리그 밖 대회. 날짜는 한국 시간.</p><p>경기를 누르면 아래에 라인업·리뷰·다시보기.</p></>}
          right={d.seasons.length > 1 ? <div className="am-t" role="group" aria-label="시즌">{d.seasons.map((s) => <button key={s} type="button" aria-pressed={d.season === s} onClick={() => setSeason(s)}>{seasonLabel(s)}</button>)}</div> : null} />
        <div className="sc2-k">
          {done.length > 0 && <div className="sc2-w"><p>{([["W", w, "승"], ["D", dr, "무"], ["L", l, "패"]] as const).map(([k, v, ko]) => <span key={k} data-r={k}><b>{v}</b>{ko}</span>)}</p><i>{([["W", w], ["D", dr], ["L", l]] as const).map(([k, v]) => v > 0 && <i key={k} data-r={k} style={{ flexGrow: v }} />)}</i></div>}
          {done.length > 0 && <dl><div><dt>득점</dt><dd>{gf}</dd></div><div><dt>실점</dt><dd>{ga}</dd></div><div><dt>경기당 승점<Info label="경기당 승점 기준"><p>고른 대회의 끝난 경기 기준(0~3). 등급은 리그만 골랐을 때 표시.</p><p className="muted">38경기로 늘리면 2.2 ≈ 우승권 · 1.75 ≈ 유럽권 · 1.0 ≈ 강등권</p></Info></dt><dd style={lg && ppg != null ? { color: ppgMeaning(ppg).c } : undefined}>{ppg?.toFixed(2)}{lg && ppg != null && <MeaningTag sm m={ppgMeaning(ppg)} />}</dd></div><div><dt>남은 경기</dt><dd>{xs.length - done.length}</dd></div></dl>}
          <div className="sc2-c" role="group" aria-label="대회">{["전체", ...comps].map((c) => <button key={c} type="button" aria-pressed={comp === c} onClick={() => setComp(c)}>{c !== "전체" && <i style={{ background: compColor(c) }} />}{c === "전체" ? "ALL" : compEnKo(c, activeLeague())}<em>{c === "전체" ? d.matches.length : d.matches.filter((m) => m.comp === c).length}</em></button>)}</div>
        </div>
        <Calendar xs={xs} sel={sel} next={next} onPick={pick} />
      </section>
      <div ref={at} className="sc2-at">{sel >= 0 && d.matches[sel] && <MatchPanel ov={ov} m={d.matches[sel]} next={sel === next} all={d.matches} accent={accent} />}</div>
      {(!d.seasons.length || d.season === d.seasons[0]) && <IntlBreak team={ov.team} />}
    </div>
  );
}
