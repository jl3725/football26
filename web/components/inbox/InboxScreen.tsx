"use client";
import { useEffect, useMemo, useState, type MouseEvent } from "react";
import { getInbox, type Fixture, type Inbox, type InboxMsg, type Signal } from "@/lib/api";
import { CutLeague } from "@/lib/cutouts";
import { useMatchPreview } from "@/lib/matchPreview";
import { surname } from "@/lib/names";
import { goTab } from "@/lib/nav";
import Info from "../Info";
import { usePeek } from "../PlayerPeek";
import { isRecent, useRead } from "../SignalsTab";
import Tracking from "../Tracking";
import { md } from "../player/format";
import p from "../player/player.module.css";
import { Badge, Face } from "../v2/kit";
import s from "./inbox.module.css";

// 인박스(v2) — 중요한 셋을 크게, 나머지는 날짜로 묶은 시간 줄. 아이콘 대신 얼굴·문장, 색은 좋고 나쁨 점 하나.
const CATS: [string, string][] = [["", "전체"], ["match", "경기"], ["form", "폼"], ["injury", "부상"], ["squad", "선수단"], ["contract", "계약"], ["value", "시장가치"], ["manager", "감독"]];
/** 선수·경기가 붙지 않은 팀 소식을 눌렀을 때 — 그 이야기의 근거가 있는 탭. */
const WHERE: Record<string, string> = { form: "schedule", match: "schedule", injury: "squad", squad: "squad", contract: "squad", value: "squad", manager: "network" };
const NOW = "지금";
/** 같은 제목이 둘 이상인 선수 메모 묶음(많은 것부터). */
const groups = (xs: InboxMsg[]) => { const g = new Map<string, InboxMsg[]>(); for (const m of xs) if (m.player && !m.date) g.set(m.title, [...(g.get(m.title) ?? []), m]); return [...g].filter(([, v]) => v.length > 1).sort((a, b) => b[1].length - a[1].length); };
const KO = Object.fromEntries([...CATS]);

export default function InboxScreen({ team, logo, accent, league }: { team: string; logo: string; accent: string; league: string }) {
  const [d, setD] = useState<Inbox | null>(null), [fail, setFail] = useState(false), [cat, setCat] = useState(""), [all, setAll] = useState(false);
  const { read, mark, markAll } = useRead(team), peek = usePeek(), preview = useMatchPreview();
  useEffect(() => { let a = true; setD(null); setFail(false); getInbox(team).then((x) => a && setD(x)).catch(() => a && setFail(true)); return () => { a = false; }; }, [team]);
  const days = useMemo(() => {
    if (!d) return [];
    const top = new Set(d.briefing.map((m) => m.id)), today = d.generated.slice(0, 10), g = new Map<string, InboxMsg[]>();
    for (const m of d.messages) { if (cat ? m.cat !== cat : top.has(m.id)) continue; const k = !m.date || m.date > today ? NOW : m.date; g.set(k, [...(g.get(k) ?? []), m]); }
    return [...g].sort(([a], [b]) => (a === NOW ? -1 : b === NOW ? 1 : b.localeCompare(a)));
  }, [d, cat]);
  const track = <Tracking team={team} accent={accent} />;
  if (fail) return <div className={p.flow}>{track}<p className={p.note}>소식함 응답 없음 — 잠시 뒤 다시</p></div>;
  if (!d) return <div className={p.flow} aria-busy="true">{track}<div className={p.wait} style={{ height: 170 }} /><div className={p.wait} style={{ height: 460 }} /></div>;
  const fresh = (m: InboxMsg) => !read.has(m.id) && (isRecent(m.date) || m.cat === "match"), nNew = d.messages.filter(fresh).length;
  const act = (m: InboxMsg) => (e: MouseEvent) => {
    mark(m.id);
    if (m.action?.kind === "match" && m.action.fixture) preview?.(m.action.fixture as Fixture);
    else if (m.action?.kind === "player" && m.action.name) peek(e, { name: m.action.name, club: team, hint: { photo: m.photo } });
    else if (WHERE[m.cat]) goTab(WHERE[m.cat]);
  };
  const mark1 = (m: InboxMsg, size: number) => {
    const f = m.action?.kind === "match" ? (m.action.fixture as Fixture | null) : null;
    return m.player ? <Face club={team} name={m.player} color={accent} size={size} /> : <span className={s.crest} style={{ width: size, height: size }}><Badge src={(f?.home && (f.home.team === team ? f.away.logo : f.home.logo)) || logo} size={Math.round(size * 0.72)} /></span>;
  };
  let left = all || cat ? Infinity : 34;
  const total = days.reduce((n, [, xs]) => n + xs.length, 0);
  return (
    <CutLeague.Provider value={league}><div className={p.flow}>
      {track}
      {d.briefing.length > 0 && <section aria-labelledby="ib-top">
        <div className={`${p.head} ${s.first}`}><h3 id="ib-top">INBOX <span>지금 중요한 셋</span></h3><Info label="소식함 기준"><p>경기·폼·부상·선발 제외·계약·시장가치·감독 소식 자동 감지, 중요도 순 상위 셋</p><p>NEW = 최근 4일 안의 읽지 않은 소식(이 브라우저 기준)</p></Info></div>
        <ul className={s.top}>{d.briefing.map((m) => <li key={m.id} data-tone={m.tone}><button type="button" onClick={act(m)}>{mark1(m, 72)}<span><small>{m.player ? m.title : KO[m.cat] ?? "소식"}</small><b>{m.player || m.title}</b><small>{m.detail}</small></span></button></li>)}</ul></section>}
      <div className={s.cols}>
        <section aria-labelledby="ib-feed">
          <div className={p.head}><h3 id="ib-feed">FEED <span>팀 소식 {d.messages.length}{nNew ? ` · 새 소식 ${nNew}` : ""}</span></h3>{nNew > 0 && <button type="button" className={s.read} onClick={() => markAll(d.messages.map((m) => m.id))}>모두 읽음</button>}</div>
          <div className={`${p.tabs} ${s.cats}`} role="group" aria-label="소식 종류">{CATS.filter(([k]) => !k || d.counts[k]).map(([k, l]) => <button key={l} type="button" aria-pressed={cat === k} onClick={() => setCat(k)}>{l} {k ? d.counts[k] : ""}</button>)}</div>
          {days.map(([k, xs]) => { const ys = xs.slice(0, Math.max(0, left)); left -= ys.length; return ys.length > 0 && (
            <div key={k} className={s.day}><time>{k === NOW ? k : md(k)}</time>
              <ul>{ys.filter((m) => k !== NOW || cat || !groups(ys).some(([t]) => t === m.title)).map((m) => <li key={m.id} data-tone={m.tone}><button type="button" onClick={act(m)}>{mark1(m, 44)}<span><b>{m.player ? `${m.player} — ${m.title}` : m.title}</b><small>{m.detail}</small></span>{fresh(m) && <em>NEW</em>}</button></li>)}
                {k === NOW && !cat && groups(ys).length > 0 && <li className={s.groups}>{groups(ys).map(([t, gs]) => <div key={t} data-tone={gs[0].tone}><b>{t} <small>{gs.length}명</small></b><p>{gs.map((m) => <button key={m.id} type="button" onClick={act(m)} title={m.detail}><Face club={team} name={m.player} color={accent} size={40} /><span>{surname(m.player)}</span></button>)}</p></div>)}</li>}</ul></div>); })}
          {!days.length && <p className={p.note}>소식 없음</p>}
          {!cat && total > 34 && <button type="button" className={s.moreBtn} onClick={() => setAll((x) => !x)}>{all ? "접기" : `${total - 34}건 더`}</button>}
        </section>
        <section aria-labelledby="ib-opp">
          <div className={p.head}><h3 id="ib-opp">{d.opponents?.length ? "OPPONENTS" : "LEAGUE"} <span>{d.opponents?.length ? "다음 상대 소식" : "리그 소식"}</span></h3></div>
          {d.league_events.length ? <Others xs={d.league_events} /> : <p className={p.note}>최근 30일 소식 없음</p>}
        </section>
      </div>
    </div></CutLeague.Provider>
  );
}

function Others({ xs }: { xs: Signal[] }) {
  const peek = usePeek(), by = new Map<string, Signal[]>();
  for (const x of xs) by.set(x.team, [...(by.get(x.team) ?? []), x]);
  return <>{[...by].map(([club, ys]) => (
    <div key={club} className={s.club}><h4><Badge src={ys[0].logo} size={26} />{club}</h4>
      <ul>{ys.slice(0, 5).map((x, i) => <li key={i} data-tone={x.tone}><button type="button" disabled={!x.player} onClick={(e) => peek(e, { name: x.player, club, hint: { photo: x.photo } })}>
        {x.player ? <Face club={club} name={x.player} color="#59635c" size={36} /> : <span />}<span><b>{x.player || x.title}</b><small>{x.player ? `${x.title} · ` : ""}{x.detail}</small></span>{x.date && <time>{md(x.date)}</time>}</button></li>)}</ul></div>))}</>;
}
