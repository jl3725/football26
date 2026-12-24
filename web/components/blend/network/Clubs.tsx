"use client";
import { useMemo, useState } from "react";
import type { NetworkData } from "@/lib/api";
import { surname } from "@/lib/names";
import { KINDS, WEIGHT_NOTE } from "../../NetLinks";
import { usePeek } from "../../PlayerPeek";
import { Who } from "../kit";
import Orbit, { Crest } from "./Orbit";

// 구단 관계 — 최근 두 이적창의 영입·방출, 떠난 선수의 지금 팀, 이적설로 이은 구단.
export default function Clubs({ d, accent }: { d: NetworkData; accent: string }) {
  const peek = usePeek(), clubs = d.links.clubs, [sel, setSel] = useState(clubs[0]?.club ?? ""), cur = clubs.find((c) => c.club === sel);
  const stars = useMemo(() => clubs.map((c) => ({ key: c.club, name: c.club, logo: c.logo, w: c.weight, strands: KINDS.filter((k) => c[k.k].length).map((k) => ({ c: k.c, n: c[k.k].length, dash: k.dash ? "3 9" : undefined })) })), [clubs]);
  if (!clubs.length) return <p className="net-empty">연결된 구단 기록 없음</p>;
  return (
    <>
      <div className="ch2-h"><span className="net-legend">{KINDS.map((k) => <span key={k.k}><i style={{ background: k.c }} />{k.ko}</span>)}</span></div>
      <div className="nd-g">
        <Orbit hub={{ src: d.logo, name: d.team }} stars={stars} sel={sel} onPick={setSel} color={accent} label="구단 관계망" />
        {cur && <section className="nd-p cl2-p" aria-live="polite"><header><Crest src={cur.logo} name={cur.club} size={48} /><p><b>{cur.club}</b><span>{cur.league ?? "8개 리그 밖"}</span></p><strong title={WEIGHT_NOTE}>{cur.weight}<small>연결 점수</small></strong></header>
          {KINDS.filter((k) => cur[k.k].length).map((k) => <div key={k.k}><h4 style={{ color: k.c }}>{k.en}<span>{k.ko}</span></h4><ul>{cur[k.k].map((m, i) => { const there = k.k === "alumni" || k.k === "out" || k.k === "rumor_in"; return <li key={m.player + i}><button type="button" onClick={(e) => peek(e, { name: m.player, club: there ? cur.club : d.team, hint: { photo: m.photo || undefined } })}><Who club={there ? cur.club : d.team} league={there ? cur.league : d.league} name={m.player} photo={m.photo} size={38} /><span>{surname(m.player)}<small>{m.fee_text?.replace(/^-$/, "").replace(/^End of loan.*/i, "임대 종료").replace(/^loan transfer$/i, "임대").replace(/^free transfer$/i, "자유 이적") || (m.prob ? `성사 확률 ${m.prob}%` : m.window || "")}</small></span>{!!m.ovr && <b>{m.ovr}</b>}</button></li>; })}</ul></div>)}</section>}
      </div>
    </>
  );
}
