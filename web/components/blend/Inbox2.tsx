"use client";
import { useEffect, useMemo, useState } from "react";
import { getInbox, type Fixture, type Inbox, type InboxMsg, type Overview, type Signal } from "@/lib/api";
import { useMatchPreview } from "@/lib/matchPreview";
import { surname } from "@/lib/names";
import Icon from "../Icon";
import { usePeek } from "../PlayerPeek";
import { stacks } from "../v2/stacks";
import SectionHead from "../SectionHead";
import { CATS, CAT_EN, isRecent, TONE, useRead } from "../SignalsTab";
import { SkelTab } from "../Skeleton";
import Tracking from "../Tracking";
import { Badge, Face } from "../v2/kit";
import Timeline from "../inbox/Timeline";
import { MSG_ICON, Who } from "./kit";

// Inbox 2.0 — 영입 후보 소식 → 중요한 셋(큰 얼굴) → 분류마다 한 묶음(같은 선수의 소식은 한 칸) → 다음 상대 소식은 상대별로.
const md = (d: string) => (d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : ""), CAT_ICON: Record<string, string> = { all: "inbox", match: "calendar", form: "trend", injury: "medic", squad: "users", contract: "file", value: "tag", manager: "user" };

export default function Inbox2({ ov, accent }: { ov: Overview; accent: string }) {
  const team = ov.team, [d, setD] = useState<Inbox | null>(null), [fail, setFail] = useState(false), [cat, setCat] = useState("all"), { read, mark, markAll } = useRead(team), peek = usePeek(), preview = useMatchPreview();
  useEffect(() => { let a = true; setD(null); setFail(false); getInbox(team).then((x) => a && setD(x)).catch(() => a && setFail(true)); return () => { a = false; }; }, [team]);
  const groups = useMemo(() => {
    if (!d) return [];
    const top = new Set(d.briefing.map((m) => m.id));
    return CATS.slice(1).filter(([k]) => cat === "all" || cat === k).map(([k, ko]) => {
      const by = new Map<string, InboxMsg[]>();
      for (const m of d.messages) if (m.cat === k && (cat !== "all" || !top.has(m.id))) by.set(m.player || m.id, [...(by.get(m.player || m.id) ?? []), m]);
      return { k, ko, xs: [...by.values()].map((v) => v.sort((a, b) => b.date.localeCompare(a.date))) };
    }).filter((g) => g.xs.length);
  }, [d, cat]);
  if (!d) return fail ? <p className="pv-empty">소식함을 불러오지 못함</p> : <div className="fade"><Tracking team={team} accent={accent} /><SkelTab /></div>;
  const unread = (m: InboxMsg) => !read.has(m.id) && (isRecent(m.date) || m.cat === "match"), nNew = d.messages.filter(unread).length;
  const open = (xs: InboxMsg[]) => (e: React.MouseEvent) => { const m = xs[0]; xs.forEach((x) => mark(x.id)); if (m.action?.kind === "match" && m.action.fixture) preview?.(m.action.fixture as Fixture); else if (m.player) peek(e, { name: m.player, club: team, hint: { photo: m.photo } }); };
  const rival = (m: InboxMsg) => { const f = m.action?.kind === "match" ? (m.action.fixture as Fixture | undefined) : undefined; return f?.home ? (f.home.team === team ? f.away : f.home) : null; };
  const pic = (m: InboxMsg, size: number) => { const r = rival(m); return m.player ? <Face club={team} league={ov.league} name={m.player} size={size} color={TONE[m.tone]} /> : r?.logo ? <Badge src={r.logo} size={Math.round(size * 0.86)} /> : <span className="ix2-i" style={{ width: size, height: size }}><Icon name={MSG_ICON[m.type] ?? "bell"} size={Math.round(size * 0.46)} color="var(--k)" /></span>; };
  const foes = (d.opponents?.length ? d.opponents : [...new Set(d.league_events.map((s) => s.team))]).map((t) => ({ t, xs: d.league_events.filter((s) => s.team === t) as (Signal & { vs?: string })[] })).filter((x) => x.xs.length);
  const box = (g: (typeof groups)[number]) => <section key={g.k} className="card ix2-g"><h3><Icon name={CAT_ICON[g.k]} size={17} />{CAT_EN[g.k]}<span>{g.ko}</span></h3>
          <ul>{stacks(g.xs, (xs) => xs[0].id, (xs) => { const m = xs[0], more = xs.slice(1), hot = xs.some(unread); return <li key={m.id} data-new={hot ? "1" : undefined} style={{ "--k": TONE[m.tone] ?? "#8a94a8" } as React.CSSProperties}><button type="button" onClick={open(xs)}>{pic(m, 54)}<span><b>{m.player ? surname(m.player) : m.title}{hot && <i>NEW</i>}</b>{m.player && <strong>{m.title}{m.date && <small>{md(m.date)}</small>}</strong>}<span>{m.detail}</span>{more.map((x) => <span key={x.id} className="ix2-o"><i style={{ background: TONE[x.tone] }} />{md(x.date)} {x.title}{x.title !== m.title || x.detail !== m.detail ? ` · ${x.detail}` : ""}</span>)}</span></button></li>; }, 290, (xs) => 82 + 28 * (xs.length - 1))}</ul></section>;
  const late = ["value", "manager"], main = cat === "all" ? groups.filter((g) => !late.includes(g.k)) : groups, rest = cat === "all" ? groups.filter((g) => late.includes(g.k)) : [];
  return (
    <div className="fade tb2">
      <Tracking team={team} accent={accent} />
      <section className="card ix2">
        <SectionHead title="INBOX" kr="팀 소식함" meta={`${d.messages.length}건${nNew ? ` · 새 소식 ${nNew}` : ""}`} info={<><p>경기 일정·팀 폼·선수 폼(OVR 2주 변화)·부상·선발 제외·계약·시장가치·감독 소식을 자동으로 감지.</p><p className="muted">큰 카드 = 중요도 상위 3건. NEW = 최근 4일 안의 읽지 않은 소식(이 브라우저 기준).</p></>} right={nNew ? <button type="button" className="ib5-all" onClick={() => markAll(d.messages.map((m) => m.id))}>모두 읽음</button> : undefined} />
        {d.briefing.length > 0 && <ul className="ix2-b">{d.briefing.map((m) => <li key={m.id} style={{ "--k": TONE[m.tone] ?? "#8a94a8" } as React.CSSProperties}><button type="button" onClick={open([m])}>{pic(m, 104)}<span><em>{CAT_EN[m.cat] ?? m.cat.toUpperCase()}{unread(m) && <i>NEW</i>}{m.date && <small>{md(m.date)}</small>}</em><b>{m.player ? surname(m.player) : m.title}</b>{m.player && <strong>{m.title}</strong>}<span>{m.detail}</span></span></button></li>)}</ul>}
        <div className="ix2-c" role="group" aria-label="분류">{CATS.filter(([k]) => k === "all" || d.counts[k]).map(([k, l]) => <button key={k} type="button" aria-pressed={cat === k} onClick={() => setCat(k)}><Icon name={CAT_ICON[k]} size={15} />{l}<em>{k === "all" ? d.messages.length : d.counts[k]}</em></button>)}</div>
      </section>
      {d.timeline && <Timeline d={d.timeline} team={team} league={ov.league} accent={accent} open={(e, name, photo) => peek(e, { name, club: team, league: ov.league, hint: { photo } })} />}
      <div className="ix2-m">
        <div>{main.map(box)}
          {!groups.length && <p className="pv-empty">소식 없음</p>}</div>
        <div><section className="card ix2-w"><SectionHead title={d.opponents?.length ? "OPPONENT WATCH" : "LEAGUE WIRE"} kr={d.opponents?.length ? "다음 상대 소식" : "리그 소식"} meta="최근 30일" />
          {foes.length ? foes.map((f) => <div key={f.t} className="ix2-f"><header><Badge src={f.xs[0].logo} size={40} /><p><b>{f.t}</b>{f.xs[0].vs && <small>{f.xs[0].vs.replace(" 상대", " 경기")}</small>}</p><span>{([["injury_new", "#ff7285", "부상"], ["injury_return", "#68e0a5", "복귀"]] as const).map(([k, c, l]) => { const n = f.xs.filter((x) => x.type === k).length; return n > 0 && <em key={k} style={{ color: c }}>{l} {n}</em>; })}</span></header>
            <ul>{f.xs.map((s, i) => <li key={i} style={{ "--k": TONE[s.tone] ?? "#8a94a8" } as React.CSSProperties}><button type="button" disabled={!s.player} onClick={(e) => s.player && peek(e, { name: s.player, club: s.team, hint: { photo: s.photo } })}><span className="ix2-p">{s.player ? <Who club={s.team} league={ov.league} name={s.player} photo={s.photo} size={42} /> : <span className="ix2-i" style={{ width: 42, height: 42 }}><Icon name={MSG_ICON[s.type] ?? "bell"} size={20} color="var(--k)" /></span>}{s.player && <i><Icon name={MSG_ICON[s.type] ?? "bell"} size={12} color="#0b1018" /></i>}</span><span><b>{s.player ? surname(s.player) : s.title}</b><small>{s.detail}</small></span><time>{md(s.date)}</time></button></li>)}</ul></div>) : <p className="pv-empty">최근 소식 없음</p>}
        </section>{rest.map(box)}</div>
      </div>
    </div>
  );
}
