"use client";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { getLineup, getThisWeek, type Fixture, type FixtureSide, type Lineup, type Overview, type ThisWeek, type WeekAbsence } from "@/lib/api";
import { compLabel, ddayLabel, splitKst } from "@/lib/match";
import { liveLabel, useLive } from "@/lib/live";
import { useMatchPreview } from "@/lib/matchPreview";
import { surname } from "@/lib/names";
import { useLiveFixture } from "@/lib/standings";
import Info from "../Info";
import { usePeek } from "../PlayerPeek";
import p from "../player/player.module.css";
import { Badge, Face, Ovr } from "../v2/kit";
import { clubBg, inkOn } from "../player/format";
import Pitch from "./Pitch";
import s from "./team.module.css";

// 다음 경기(매치데이 패널) + 선발(원근 경기장). 선발 그림은 하나만 두고 예상·시즌·최근 5경기를 바꿔 본다.
const pc = (v: number) => `${Math.round(v * 100)}%`;
const until = (u: string) => (/^\d{4}-\d{2}-\d{2}$/.test(u) ? `~${u.slice(5).replace("-", ".")}` : u);

export function useWeek(team: string) {
  const [d, setD] = useState<ThisWeek | null | undefined>(undefined);
  useEffect(() => { let a = true; getThisWeek(team).then((x) => a && setD(x)).catch(() => a && setD(null)); return () => { a = false; }; }, [team]);
  return d;
}

/** 결장 — 얼굴 다섯까지. */
function Out({ xs, club, league, color, covered = true }: { xs: WeekAbsence[]; club: string; league?: string | null; color: string; covered?: boolean }) {
  const peek = usePeek();
  return (
    <div className={s.out}><h5>결장 {covered ? xs.length : "정보 없음"}</h5>
      <ul>{xs.slice(0, 4).map((a) => (
        <li key={a.player}><button type="button" onClick={(e) => peek(e, { name: a.player, club, hint: { photo: a.photo, ovr: a.ovr ?? undefined } })}>
          <Face club={club} league={league} name={a.player} color={color} size={34} /><span><b>{surname(a.player)}</b><small>{a.injury}{a.until ? ` ${until(a.until)}` : ""}</small></span></button></li>))}
        {xs.length > 4 && <li className={s.more}>외 {xs.length - 4}명</li>}</ul></div>
  );
}

const Side = ({ x, children }: { x: FixtureSide; children?: ReactNode }) => (
  <div className={s.side}>{x.logo && <img className={s.ghost} src={x.logo} alt="" />}<Badge src={x.logo} size={92} /><h4>{x.team}</h4>
    <p>{[x.rank ? `${x.rank}위` : "", x.ovr ? `OVR ${x.ovr}` : ""].filter(Boolean).join(" · ")}</p>
    {x.form.length > 0 && <ul className={s.dots} aria-label={`최근 ${x.form.join(" ")}`}>{x.form.map((r, i) => <li key={i} data-r={r} />)}</ul>}{children}</div>
);

/** 노랑·하늘색을 검정과 섞으면 탁해져 바깥 띠로만 쓴다. */
export const mix = (c: string) => (inkOn(c) === "#ffffff" ? "60%" : "7%");

/** 매치데이 패널 — 왼쪽 홈·오른쪽 원정, 가운데 확률. */
function Match({ m, d, team, onOpen }: { m: Fixture; d: ThisWeek; team: string; onOpen?: () => void }) {
  const live = useLive(m.event_id), home = m.home.team === team, { date, time } = splitKst(m.kst), on = live && live.state !== "pre";
  const pr = m.model ?? m.prob, w = pr ? (home ? pr.h : pr.a) : 0, l = pr ? (home ? pr.a : pr.h) : 0, fan = m.fans ? (home ? m.fans.h : m.fans.a) : null;
  const cut = [["승", w, "W"], ["무", pr?.d ?? 0, "D"], ["패", l, "L"]] as const, opp = d.opponent;
  const mine = (x: FixtureSide) => <Out xs={d.absences} club={x.team} color={x.color} />, his = (x: FixtureSide) => (opp ? <Out xs={opp.absences} club={x.team} league={opp.league ?? x.league} color={x.color} covered={opp.covered} /> : null);
  return (
    <div className={s.match} style={{ "--h": clubBg(m.home.color), "--a": clubBg(m.away.color), "--hm": mix(m.home.color), "--am": mix(m.away.color) } as CSSProperties}>
      <Side x={m.home}>{home ? mine(m.home) : his(m.home)}</Side>
      <div className={s.mid}>
        <small>{compLabel(m)} · {home ? "홈" : "원정"}</small>
        <strong>{on ? `${live.home.score}–${live.away.score}` : ddayLabel(m.d_day)}</strong>
        <p>{on ? (live.state === "in" ? `LIVE ${liveLabel(live)}` : "종료") : `${date} ${time}`}</p>
        {pr && <div className={s.odds}><ul>{cut.map(([k, v]) => <li key={k}><b>{Math.round(v * 100)}<i>%</i></b>{k}</li>)}</ul><p aria-hidden="true">{cut.map(([k, v, r]) => <u key={k} data-r={r} style={{ flexGrow: v }} />)}</p></div>}
        <p className={s.say}>{[`${team} 기준`, m.model?.score ? `예상 ${home ? m.model.score : m.model.score.split("-").reverse().join("-")}` : "", fan != null ? `팬 투표 승 ${pc(fan)}` : ""].filter(Boolean).join(" · ")}</p>
        {onOpen && <button type="button" className={s.go} onClick={onOpen}>경기 프리뷰</button>}
      </div>
      <Side x={m.away}>{home ? his(m.away) : mine(m.away)}</Side>
    </div>
  );
}

const LINES = [["attack", "공격"], ["midfield", "중원"], ["defense", "수비"]] as const;

export function XI({ d, ov }: { d: ThisWeek | null | undefined; ov: Overview }) {
  const [lu, setLu] = useState<Lineup | null>(null), [pick, setPick] = useState<"next" | "season" | "recent" | null>(null);
  const has = !!d?.xi.placements.length, tab = pick ?? (d === undefined || has ? "next" : "season");
  useEffect(() => {                                              // 시즌·최근 선발은 눌렀을 때만 받는다
    if (tab === "next" || lu) return;
    let a = true; getLineup(ov.team).then((x) => a && setLu(x)).catch(() => {});
    return () => { a = false; };
  }, [tab, lu, ov.team]);
  const xi = tab === "next" ? d?.xi : tab === "season" ? lu?.season : lu?.recent;
  const tabs = ([["next", "다음 경기"], ["season", "시즌"], ["recent", "최근 5경기"]] as const).filter(([k]) => k !== "next" || has);
  return (
    <section aria-labelledby="tm-xi">
      <div className={p.head}><h3 id="tm-xi">XI <span>선발 {xi?.formation ?? ""}</span></h3>
        <Info wide label="선발·전력 기준">
          {d?.xi.basis && <p><b>다음 경기</b> — {d.xi.basis}. 결장 자리는 같은 포지션 최고 OVR</p>}
          <p><b>공격·중원·수비</b> — 라인 상위 선수 OVR + 시즌 폼 + 최근 시즌 득점·실점 보정(±2.5). 부상자 포함</p>
        </Info>
        <div className={p.tabs} role="group" aria-label="선발 기준">{tabs.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setPick(k)}>{l}</button>)}</div></div>
      {xi?.placements.length ? <Pitch xs={xi.placements} club={ov.team} color={ov.color} /> : <div className={`${p.wait} ${s.pitchWait}`} />}
      <ul className={s.rail}>{LINES.map(([k, ko]) => { const r = ov.ovr.unit_rank?.[k]; return <li key={k}><span>{ko}{r && <small>리그 {r.rank}위</small>}</span><Ovr v={ov.ovr[k]} /></li>; })}</ul>
      {tab === "next" && !!d?.xi.changes.length && <p className={s.say}>{d.xi.changes.map((c) => `${surname(c.out)} → ${c.in ? surname(c.in) : "대체 없음"}`).join(" · ")}</p>}
    </section>
  );
}

export default function Next({ d, team }: { d: ThisWeek | null | undefined; team: string }) {
  const open = useMatchPreview(), m = useLiveFixture(d?.week[0]);
  if (d === undefined) return <div className={p.wait} style={{ height: 300 }} />;
  if (!d) return null;
  const rest = d.week.slice(1, 4);
  return (
    <section className={p.sec} aria-labelledby="tm-next">
      <div className={p.head}><h3 id="tm-next">NEXT <span>다음 경기</span></h3>
        <Info wide label="예측 기준"><p><b>승·무·패</b> — 최근 경기 xG·Elo·결장 손실을 넣은 예측 모델</p></Info></div>
      {m ? <Match m={m} d={d} team={team} onOpen={open ? () => open(m) : undefined} /> : <p className={p.note}>7일 안 경기 없음</p>}
      {rest.length > 0 && <ul className={s.rest}>{rest.map((x) => {
        const h = x.home.team === team, o = h ? x.away : x.home, k = splitKst(x.kst);
        return <li key={x.event_id ?? x.kickoff}><button type="button" disabled={!open} onClick={() => open?.(x)}><span>{k.date} {k.time}</span><Badge src={o.logo} size={20} /><b>{h ? "vs" : "@"} {o.team}</b><i>{compLabel(x)}{o.rank ? ` · ${o.rank}위` : ""}</i></button></li>;
      })}</ul>}
      {d.intl && <p className={p.note}>{d.intl.kind === "tournament" ? "대표팀 대회" : "A매치 기간"} D-{d.intl.days_to} · {d.intl.label} · 소집 {d.intl.n}명</p>}
    </section>
  );
}
