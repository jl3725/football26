"use client";
import type { Overview } from "@/lib/api";
import { surname } from "@/lib/names";
import { usePeek } from "../../PlayerPeek";
import SectionHead from "../../SectionHead";
import { Face } from "../../v2/kit";

const EN: Record<string, string> = { 득점: "GOALS", 도움: "ASSISTS", "xG/90": "xG / 90", "키패스/90": "KEY PASSES / 90", "태클/90": "TACKLES / 90" };
/** 팀 내 1위 — 부문마다 얼굴과 기록 하나. */
export default function Leaders({ ov }: { ov: Overview }) {
  const peek = usePeek(), at = ov.leaders_asof ? `${Number(ov.leaders_asof.slice(5, 7))}/${Number(ov.leaders_asof.slice(8, 10))}` : "";
  if (!ov.leaders.length) return null;
  return (
    <section className="card ld" id="an-leaders" aria-label="팀 내 1위">
      <SectionHead title="TEAM LEADERS" kr="부문별 1위" meta={at && `${at} 기준`} info={at ? <p>골·도움은 {at} 경기까지 반영.</p> : undefined} />
      <ul>{ov.leaders.map((x) => <li key={x.label}><button type="button" onClick={(e) => peek(e, { name: x.player, club: ov.team, hint: { photo: x.photo } })}><Face club={ov.team} league={ov.league} name={x.player} size={76} /><span><small>{EN[x.label] ?? x.label}</small><strong>{x.value}</strong><b>{surname(x.player)}</b></span></button></li>)}</ul>
    </section>
  );
}
