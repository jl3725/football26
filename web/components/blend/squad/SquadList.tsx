"use client";
import { useState } from "react";
import { fmtEur, type Squad, type SquadPlayer } from "@/lib/api";
import { otherAppsParts, otherAppsText } from "@/lib/match";
import { ovrBand } from "@/lib/meaning";
import { ageText } from "@/lib/ui";
import { usePeek } from "../../PlayerPeek";
import SectionHead from "../../SectionHead";
import { TrendArrow } from "../../Trend";
import { Face } from "../../v2/kit";

// 명단 — 한 표에서 줄(포지션)로 거르고 OVR·나이·출전·가치로 세운다. 막대 = 실제 출전 시간·시장가치.
const LINE = [["ALL", "전체"], ["GK", "골키퍼"], ["DEF", "수비"], ["MID", "미드필드"], ["ATT", "공격"]] as const;
const SORT = { ovr: ["OVR", (p: SquadPlayer) => p.ovr], minutes: ["출전", (p: SquadPlayer) => p.minutes], value: ["가치", (p: SquadPlayer) => p.value_eur ?? 0], age: ["나이", (p: SquadPlayer) => -(p.age || 99)] } as const;

export default function SquadList({ d, league, played }: { d: Squad; league: string; played: number }) {
  const [ln, setLn] = useState<string>("ALL"), [by, setBy] = useState<keyof typeof SORT>("ovr"), peek = usePeek();
  const all = Object.values(d.lines).flat(), xs = [...(ln === "ALL" ? all : d.lines[ln] ?? [])].sort((a, b) => SORT[by][1](b) - SORT[by][1](a) || b.ovr - a.ovr), mx = Math.max(1, played * 90, ...all.map((p) => p.minutes)), vx = Math.max(1, ...all.map((p) => p.value_eur ?? 0));
  return (
    <section className="card sl" id="sq-list" aria-label="선수 명단">
      <SectionHead title="SQUAD LIST" kr="선수 명단" meta={`${all.length}명`} info={<p>출전 막대 = 치른 리그 경기(90분) 대비, 가치 막대 = 팀 내 최고 시장가치 대비. 흐린 줄 = 이번 시즌 출전 없음(OVR 은 지난 시즌 기준).</p>} />
      <div className="sl-c"><div role="group" aria-label="포지션">{LINE.map(([k, ko]) => <button key={k} type="button" aria-pressed={ln === k} onClick={() => setLn(k)}>{ko}<em>{k === "ALL" ? all.length : d.lines[k]?.length ?? 0}</em></button>)}</div>
        <div role="group" aria-label="정렬">{(Object.keys(SORT) as (keyof typeof SORT)[]).map((k) => <button key={k} type="button" aria-pressed={by === k} onClick={() => setBy(k)}>{SORT[k][0]}</button>)}</div></div>
      <ol>{xs.map((p) => { const other = p.other_apps && (p.roster_only || p.minutes === 0); return (
        <li key={p.player} data-idle={p.roster_only && !p.other_apps ? "1" : undefined}><button type="button" onClick={(e) => peek(e, { name: p.player, club: d.team, hint: { photo: p.photo, ovr: p.ovr, pos: p.pos, age: p.age, value_eur: p.value_eur } })}>
          <strong style={{ color: ovrBand(p.ovr).c }}>{p.ovr}<TrendArrow t={p.trend} ovr={p.ovr} /></strong><Face club={d.team} league={league} name={p.player} size={40} />
          <span className="sl-n"><b>{p.player}</b><small>{(p.roles?.length ? p.roles : [p.pos]).slice(0, 3).join(" · ")} · {ageText(p.age)}</small></span>
          <span className="sl-m"><small>{other ? <em title={`리그 출전 없음 — ${otherAppsText(p.other_apps!, 9)}`}>리그 0′ · {otherAppsParts(p.other_apps!, 1)[0]}</em> : p.roster_only ? "출전 없음" : `${p.minutes.toLocaleString()}′`}{p.goals || p.assists ? <b>{p.goals}G {p.assists}A</b> : null}</small><i><i style={{ width: `${Math.min(100, (p.minutes / mx) * 100)}%` }} /></i></span>
          <span className="sl-v"><small>{fmtEur(p.value_eur)}</small><i><i style={{ width: `${((p.value_eur ?? 0) / vx) * 100}%` }} /></i></span>
        </button></li>); })}</ol>
    </section>
  );
}
