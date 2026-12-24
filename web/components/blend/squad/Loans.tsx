"use client";
import { useState } from "react";
import type { Squad } from "@/lib/api";
import { ovrBand } from "@/lib/meaning";
import { usePeek } from "../../PlayerPeek";
import SectionHead from "../../SectionHead";
import { Face } from "../../v2/kit";

/** 임대 보낸 선수 — 계약은 이 팀, 지금은 다른 팀(스쿼드·XI·팀 OVR 에서 뺀다). */
export default function Loans({ d, league }: { d: Squad; league: string }) {
  const xs = d.loans ?? [], [all, setAll] = useState(false), peek = usePeek();
  if (!xs.length) return null;
  return (
    <section className="card ln2" id="sq-loan" aria-label="임대 보낸 선수">
      <SectionHead title="OUT ON LOAN" kr="임대 보낸 선수" meta={`${xs.length}명`} info={<><p>계약은 이 팀, 지금은 다른 팀에서 뛰는 선수 — 스쿼드·XI·팀 OVR 에서 뺍니다.</p><p className="muted">행선지 기록(출전 분·OVR)은 수록 리그 안에서만 보입니다.</p></>} />
      <ul>{xs.slice(0, all ? undefined : 8).map((l) => <li key={l.player}><button type="button" onClick={(e) => peek(e, { name: l.player, club: l.club || d.team, hint: { photo: l.photo, ovr: l.ovr ?? undefined, pos: l.pos } })}>
        <Face club={d.team} league={league} name={l.player} size={42} /><span><b>{l.player}</b><small>{l.club ? <>→ {l.club}</> : "행선지 미상"}{l.minutes != null && ` · ${l.minutes.toLocaleString()}′`}</small></span>{l.ovr != null && <strong style={{ color: ovrBand(l.ovr).c }}>{l.ovr}</strong>}</button></li>)}</ul>
      {xs.length > 8 && <button className="loan-more" onClick={() => setAll((x) => !x)}>{all ? "접기" : `+${xs.length - 8}명 더 보기`}</button>}
    </section>
  );
}
