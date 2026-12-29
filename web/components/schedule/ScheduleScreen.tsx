"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { getMatch, getSchedule, getTeamFixtures, type Fixture, type Match, type MatchDetail, type Schedule } from "@/lib/api";
import { CutLeague } from "@/lib/cutouts";
import { nextIndex, noResult } from "@/lib/kst";
import { compEnKo, ddayLabel } from "@/lib/match";
import { useMatchPreview } from "@/lib/matchPreview";
import { ppgMeaning } from "@/lib/meaning";
import { surname } from "@/lib/names";
import Info from "../Info";
import IntlBreak from "../IntlBreak";
import { useReview } from "../MatchReview";
import { usePeek } from "../PlayerPeek";
import { clubBg, inkOn } from "../player/format";
import p from "../player/player.module.css";
import Pitch from "../team/Pitch";
import t from "../team/team.module.css";
import { Badge, Mean } from "../v2/kit";
import Replay, { clockOf } from "./Replay";
import Story, { events, Stats, Timeline } from "./Review";
import s from "./schedule.module.css";

// 일정(v2) — 시즌을 한 줄로(막대 = 득실차) 훑고, 고른 경기가 아래 점수판·선발·흐름으로 열린다. 전체 목록은 맨 아래.
const G = 17, CAP = 4, RES: Record<string, string> = { W: "승", D: "무", L: "패" };
const done = (m: Match) => m.status === "completed" && m.gf != null && m.ga != null;
const year = (x: string) => `${x.slice(2, 4)}/${x.slice(7, 9)}`;
const day = (m: Match) => (m.kst ?? m.date.slice(5).replace("-", "/")).split(" ");
const mix = (c: string) => (inkOn(c) === "#ffffff" ? "60%" : "7%");
type Row = { m: Match; i: number };

/** 시즌 한 줄 — 위 = 이긴 골 차, 아래 = 진 골 차. 아래 문장이 상대. */
function Run({ xs, sel, onSel }: { xs: Row[]; sel: number; onSel: (i: number) => void }) {
  const box = useRef<HTMLDivElement>(null), next = nextIndex(xs.map((x) => x.m));
  useEffect(() => {
    const b = box.current, el = b?.querySelector<HTMLElement>("[aria-pressed=true]"); if (!b || !el) return;
    const l = el.offsetLeft, r = l + el.offsetWidth;
    if (l < b.scrollLeft + 20 || r > b.scrollLeft + b.clientWidth - 20) b.scrollLeft = l - b.clientWidth * 0.7;
  }, [sel, xs]);
  const key = (e: KeyboardEvent) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key], k = xs.findIndex((x) => x.i === sel) + (d ?? 0);
    if (!d || !xs[k]) return;
    e.preventDefault(); onSel(xs[k].i); box.current?.querySelectorAll<HTMLButtonElement>("button")[k]?.focus();
  };
  const cut = next < 0 ? xs : xs.slice(0, next + 6);
  return (
    <div className={s.run} ref={box} onKeyDown={key} role="group" aria-label="시즌 경기">
      {cut.map(({ m, i }, k) => {
        const v = done(m) ? Math.max(-CAP, Math.min(CAP, m.gf! - m.ga!)) : 0, mon = k === 0 || m.date.slice(5, 7) !== cut[k - 1].m.date.slice(5, 7);
        return (
          <button key={i} type="button" aria-pressed={i === sel} tabIndex={i === sel ? 0 : -1} data-r={done(m) ? m.result : undefined} data-next={k === next ? "1" : undefined} onClick={() => onSel(i)}
            aria-label={`${day(m)[0]} ${m.home_away === "H" ? "홈" : "원정"} ${m.opponent} ${done(m) ? `${m.gf}–${m.ga} ${RES[m.result] ?? ""}` : "예정"}`}>
            <span>{done(m) && (v ? <i style={{ height: Math.abs(v) * G, [v > 0 ? "bottom" : "top"]: "50%" }} /> : <i data-even />)}</span>
            {m.opp_logo ? <Badge src={m.opp_logo} size={22} /> : <u>{m.opponent.slice(0, 2)}</u>}
            <small>{done(m) ? `${m.gf}–${m.ga}` : day(m)[0].replace(/\(.*/, "")}</small>{mon && <em>{Number(m.date.slice(5, 7))}월</em>}
          </button>
        );
      })}
    </div>
  );
}

type Team = { team: string; logo: string; color: string; line?: string };
const Side = ({ x, children }: { x: Team; children?: ReactNode }) => (
  <div className={t.side}>{x.logo && <img className={t.ghost} src={x.logo} alt="" />}<Badge src={x.logo} size={92} /><h4>{x.team}</h4>{x.line && <p>{x.line}</p>}{children}</div>);

/** 고른 경기 — 끝났으면 점수판·선발·흐름·기록, 남았으면 예측과 프리뷰. */
function Game({ team, logo, color, m, league, fx }: { team: string; logo: string; color: string; m: Match; league: string; fx?: Fixture }) {
  const over = done(m), home = m.home_away === "H", rv = useReview(over ? m.event_id : null, "", false), preview = useMatchPreview(), peek = usePeek();
  const [d, setD] = useState<MatchDetail | null | undefined>(undefined);
  useEffect(() => {
    if (!over || !m.event_id || !m.has_lineup) { setD(null); return; }
    let a = true; setD(undefined); getMatch(team, m.event_id).then((x) => a && setD(x)).catch(() => a && setD(null));
    return () => { a = false; };
  }, [team, m.event_id, m.has_lineup, over]);
  // 다시보기 — 상대도 다루는 구단이면 두 팀 선발을 함께 세운다
  const [od, setOd] = useState<MatchDetail | null>(null), [jump, setJump] = useState<{ at: number } | null>(null), foe = rv ? (home ? rv.away : rv.home) : null;
  useEffect(() => {
    setOd(null); setJump(null);
    if (!over || !m.event_id || !foe?.league) return;
    let a = true; getMatch(foe.team, m.event_id, foe.league).then((x) => a && setOd(x)).catch(() => {});
    return () => { a = false; };
  }, [over, m.event_id, foe?.team, foe?.league]);
  const both = rv && d && od && Math.min(d.placements.length, od.placements.length) > 9;
  const r = rv ?? undefined, them = r ? (home ? r.away : r.home) : fx ? (home ? fx.away : fx.home) : null;
  const me: Team = { team, logo, color, line: over ? m.formation ?? "" : "" }, opp: Team = { team: m.opponent, logo: m.opp_logo, color: them?.color || "#59635c" };
  const [h, a] = home ? [me, opp] : [opp, me], [gh, ga] = home ? [m.gf, m.ga] : [m.ga, m.gf], [dt, tm = ""] = day(m);
  const goals = (side: "home" | "away") => r && <ul className={s.goals}>{events(r).filter((e) => e.side === side && e.kind === "goal").map((e, i) => <li key={i}>{surname(e.who)} <b>{e.minute.replace(/'\+(\d+)'/, "+$1′").replace(/'/g, "′")}</b>{e.sub === "페널티킥" ? " (P)" : e.sub === "자책골" ? " (자책)" : ""}</li>)}</ul>;
  const pr = fx?.model ?? fx?.prob, odds = pr && ([["승", home ? pr.h : pr.a, "W"], ["무", pr.d, "D"], ["패", home ? pr.a : pr.h, "L"]] as const);
  return (
    <>
      <div className={`${t.match} ${s.board}`} style={{ "--h": clubBg(h.color), "--a": clubBg(a.color), "--hm": mix(h.color), "--am": mix(a.color) } as CSSProperties}>
        <Side x={h}>{goals("home")}</Side>
        <div className={t.mid}>
          <small>{compEnKo(m.comp, league)} · {home ? "홈" : "원정"}</small>
          <strong className={over ? s.score : undefined}>{over ? <>{gh}<i>–</i>{ga}</> : fx ? ddayLabel(fx.d_day) : dt.replace(/\(.*/, "")}</strong>
          <p>{over ? <span data-r={m.result} className={s.res}>{team} {RES[m.result]}</span> : `${dt} ${tm}`}</p>
          {over && <p className={t.say}>{[dt, r?.ht ? `전반 ${r.ht.home}–${r.ht.away}` : "", r?.venue, r?.attendance ? `${r.attendance.toLocaleString()}명` : ""].filter(Boolean).join(" · ")}</p>}
          {odds && <div className={t.odds}><ul>{odds.map(([k, v]) => <li key={k}><b>{Math.round(v * 100)}<i>%</i></b>{k}</li>)}</ul><p aria-hidden="true">{odds.map(([k, v, c]) => <u key={k} data-r={c} style={{ flexGrow: v }} />)}</p></div>}
          {!over && (fx && preview ? <button type="button" className={t.go} onClick={() => preview(fx)}>경기 프리뷰</button> : <p className={t.say}>프리뷰 1~2주 전 공개</p>)}
        </div>
        <Side x={a}>{goals("away")}</Side>
      </div>
      {over && (r === undefined && rv !== null ? <div className={p.wait} style={{ height: 420, margin: "28px 0 0" }} /> : (
        <>
        {both && <Replay rv={rv} home={home ? d : od} away={home ? od : d} jump={jump} />}
        <div className={s.after}>
          <div>
            {both ? <Story rv={rv} /> : d ? <Pitch xs={d.placements} club={team} color={color} /> : d === undefined ? <div className={`${p.wait} ${t.pitchWait}`} /> : <p className={p.note}>선발 기록 없음</p>}
            {!!d?.subs.length && <ul className={s.subs}>{d.subs.map((x, i) => <li key={i}><time>{x.minute.replace(/'/g, "′")}</time><button type="button" onClick={(e) => peek(e, { name: x.player_in, club: team })}>{surname(x.player_in)}</button><i>{surname(x.player_out)}</i></li>)}</ul>}
          </div>
          <div>{r ? <>{!both && <Story rv={r} />}<Timeline rv={r} onJump={both ? (x) => setJump({ at: clockOf(x) }) : undefined} /></> : <p className={p.note}>경기 기록 없음</p>}</div>
          {r && r.stats.length > 0 && <div className={s.wide}><div className={s.vs}><b>{r.home.team}</b><span>경기 기록</span><b>{r.away.team}</b></div><Stats rv={r} /></div>}
        </div></>))}
    </>
  );
}

function List({ id, title, ko, xs, league, sel, onSel }: { id: string; title: string; ko: string; xs: Row[]; league: string; sel: number; onSel: (i: number) => void }) {
  const [all, setAll] = useState(false);
  if (!xs.length) return null;
  return (
    <section aria-labelledby={id}><div className={p.head}><h3 id={id}>{title} <span>{ko} {xs.length}</span></h3></div>
      <ul className={s.list}>{xs.slice(0, all ? undefined : 8).map(({ m, i }) => { const [d, k = ""] = day(m); return (
        <li key={i}><button type="button" aria-pressed={i === sel} onClick={() => onSel(i)}><time>{d}</time><Badge src={m.opp_logo} size={24} />
          <span><b>{m.home_away === "H" ? "vs" : "@"} {m.opponent}</b><small>{compEnKo(m.comp, league)}</small></span>
          {done(m) ? <strong data-r={m.result}>{m.gf}–{m.ga}</strong> : <em>{k}</em>}</button></li>); })}</ul>
      {xs.length > 8 && <button type="button" className={s.moreBtn} onClick={() => setAll((x) => !x)}>{all ? "접기" : `${xs.length - 8}경기 더`}</button>}
    </section>
  );
}

export default function ScheduleScreen({ team, logo, accent, league }: { team: string; logo: string; accent: string; league: string }) {
  const [d, setD] = useState<Schedule | null>(null), [fail, setFail] = useState(false), [season, setSeason] = useState(""), [comp, setComp] = useState(""), [sel, setSel] = useState(-1), [fx, setFx] = useState<Fixture[]>([]);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let a = true; setD(null); setFail(false); setComp("");
    getSchedule(team, season).then((x) => { if (!a) return; setD(x); const n = x.matches.map(done).lastIndexOf(true); setSel(n < 0 ? 0 : n); }).catch(() => a && setFail(true));
    return () => { a = false; };
  }, [team, season]);
  useEffect(() => { let a = true; getTeamFixtures(team, league, 8).then((x) => a && setFx(x.next)).catch(() => {}); return () => { a = false; }; }, [team, league]);
  const comps = useMemo(() => { const g = new Map<string, number>(); d?.matches.forEach((m) => g.set(m.comp, (g.get(m.comp) ?? 0) + 1)); return [...g].sort((a, b) => b[1] - a[1]); }, [d]);
  const xs = useMemo<Row[]>(() => (d?.matches ?? []).map((m, i) => ({ m, i })).filter((x) => !comp || x.m.comp === comp), [d, comp]);
  if (fail) return <p className={p.note}>일정 응답 없음 — 잠시 뒤 다시</p>;
  if (!d) return <div className={p.flow} aria-busy="true"><div className={p.wait} style={{ height: 190 }} /><div className={p.wait} style={{ height: 420 }} /></div>;
  const past = xs.filter((x) => done(x.m)), n = (r: string) => past.filter((x) => x.m.result === r).length, w = n("W"), dr = n("D"), l = n("L"), ppg = past.length ? (w * 3 + dr) / past.length : 0;
  const m = d.matches[sel], pick = (c: string) => { setComp(c); const ys = d.matches.map((y, i) => ({ m: y, i })).filter((y) => !c || y.m.comp === c), z = ys.filter((y) => done(y.m)).pop() ?? ys[0]; if (z) setSel(z.i); };
  const go = (i: number) => { setSel(i); top.current?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
  return (
    <CutLeague.Provider value={league}><div className={p.flow}>
      <section aria-labelledby="sc-run">
        <div className={`${p.head} ${s.first}`}><h3 id="sc-run">SEASON <span>경기 {past.length} · 남은 경기 {xs.length - past.length}</span></h3>
          <Info label="시즌 줄 보는 법"><p>막대 = 득실차. 위 = 승, 아래 = 패, 점 = 무. ← → 키로 이동</p></Info>
          <div className={p.tabs} role="group" aria-label="시즌">{d.seasons.length > 1 && d.seasons.map((x) => <button key={x} type="button" aria-pressed={d.season === x} onClick={() => setSeason(x)}>{year(x)}</button>)}</div></div>
        <div className={s.sum}>
          <dl><div><dt>승</dt><dd>{w}</dd></div><div><dt>무</dt><dd>{dr}</dd></div><div><dt>패</dt><dd>{l}</dd></div>
            {past.length > 0 && <div><dt>경기당 승점</dt><dd>{ppg.toFixed(2)}{comp === "리그" && <Mean m={ppgMeaning(ppg)} />}</dd></div>}</dl>
          <div className={`${p.tabs} ${s.comps}`} role="group" aria-label="대회">{[["", d.matches.length] as [string, number], ...comps].map(([c, k]) => <button key={c} type="button" aria-pressed={comp === c} onClick={() => pick(c)}>{c ? compEnKo(c, league) : "전체"} {k}</button>)}</div>
        </div>
        <Run xs={xs} sel={sel} onSel={setSel} />
      </section>
      <div ref={top} className={s.anchor}>{m && <Game key={`${d.season}|${sel}`} team={team} logo={logo} color={d.color || accent} m={m} league={league} fx={fx.find((f) => f.event_id && f.event_id === m.event_id)} />}</div>
      <div className={s.lists}>
        <List id="sc-next" title="FIXTURES" ko="남은 경기" xs={xs.filter((x) => !done(x.m) && !noResult(x.m))} league={league} sel={sel} onSel={go} />
        <List id="sc-past" title="RESULTS" ko="끝난 경기" xs={[...past].reverse()} league={league} sel={sel} onSel={go} />
      </div>
      {(!d.seasons.length || d.season === d.seasons[0]) && <div className={s.intl}><IntlBreak team={team} /></div>}
    </div></CutLeague.Provider>
  );
}
