"use client";
import { useMemo } from "react";
import type { NetPlayer, NetworkData } from "@/lib/api";
import { useGoTab } from "@/lib/goTab";
import { LEAGUE_LIST } from "@/lib/leagues";
import { surname } from "@/lib/names";
import Info from "../../Info";
import { ACQ } from "../../NetShared";
import { usePeek } from "../../PlayerPeek";
import SectionHead, { Chevron } from "../../SectionHead";
import { Who } from "../kit";

// 스쿼드가 쌓인 순서 — 입단 연도마다 한 층. 테두리 색 = 데려온 방식.
const NAME: Record<string, string> = { ...Object.fromEntries(LEAGUE_LIST.map((l) => [l.key, l.name])), ACADEMY: "Academy", OTHER: "기타 리그" }, fee = (v: number) => (v >= 1e6 ? `€${Math.round(v / 1e6)}M` : v > 0 ? `€${Math.round(v / 1e3)}K` : "");

export default function Build({ d, accent }: { d: NetworkData; accent: string }) {
  const peek = usePeek(), go = useGoTab(), by = useMemo(() => Object.fromEntries(d.players.map((p) => [p.name, p])), [d]), now = new Date().getFullYear(), cut = now - 11;
  const cols = useMemo(() => { const m = new Map<number, NetPlayer[]>(); for (const t of d.origins.timeline) { const y = Math.max(cut, t.year); m.set(y, [...(m.get(y) ?? []), ...t.players.flatMap((n) => by[n] ?? [])]); } return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([year, ps]) => ({ year, ps: ps.sort((a, b) => b.minutes - a.minutes) })); }, [d, by, cut]);
  const none = d.players.filter((p) => !p.origin.year), keys = Object.keys(ACQ).filter((k) => (d.origins.acq[k] ?? 0) > 0), total = d.players.length || 1, max = Math.max(1, ...d.origins.sources.map((s) => s.n));
  const man = (p: NetPlayer, size: number) => { const o = ACQ[p.origin.acq] ?? ACQ.unknown; return <button key={p.name} type="button" style={{ "--k": o.c } as React.CSSProperties} title={`${o.ko}${p.origin.from_club ? ` · ${p.origin.from_club}` : ""}${p.origin.fee_text ? ` · ${p.origin.fee_text}` : ""}`} onClick={(e) => peek(e, { name: p.name, club: d.team, hint: { photo: p.photo, ovr: p.ovr ?? undefined, pos: p.pos } })}><Who club={d.team} league={d.league} name={p.name} photo={p.photo} size={size} />{!!p.captain_rank && <i>{p.captain_rank === 1 ? "C" : "VC"}</i>}<span>{surname(p.name)}</span></button>; };
  return (
    <>
      <div className="bd2-m">{keys.map((k) => <span key={k} style={{ flexGrow: d.origins.acq[k], background: ACQ[k].c }}><b>{d.origins.acq[k]}</b></span>)}</div>
      <p className="bd2-k">{keys.map((k) => <span key={k}><i style={{ background: ACQ[k].c }} />{ACQ[k].ko}<b>{Math.round((d.origins.acq[k] / total) * 100)}%</b></span>)}</p>
      <ol className="bd2" style={{ "--n": cols.length } as React.CSSProperties}>{cols.map((c) => <li key={c.year} data-now={c.year === now ? "1" : undefined}><div>{c.ps.map((p) => man(p, 46))}</div><p><b>{c.year === cut ? `~${c.year}` : c.year}</b><small>{c.ps.length}명</small></p></li>)}</ol>
      {none.length > 0 && <div className="bd2-u"><p>입단일 확인 중 {none.length}<Info label="입단일 확인 중"><p>TM 스쿼드 명단에서 입단일을 찾지 못한 선수 — 최근 등록·유스 승격 등.</p></Info></p><div>{none.map((p) => man(p, 34))}</div></div>}
      <SectionHead title="SOURCES" kr="어디서 왔나" meta="직전 소속 리그" right={go ? <button type="button" className="sh-a" onClick={() => go("transfer", "rc-policy")}>RECRUIT<Chevron /></button> : undefined} />
      {d.origins.sources.length ? <ul className="bd2-s">{d.origins.sources.map((s) => <li key={s.league}><p><b>{NAME[s.league] ?? s.league}</b><small>{fee(s.fee_eur)}</small></p><i><i style={{ width: `${(s.n / max) * 100}%`, background: s.league === "ACADEMY" ? ACQ.academy.c : accent }} /></i><strong>{s.n}</strong><div>{s.players.map((n) => <button key={n} type="button" aria-label={`${n} 요약 보기`} onClick={(e) => peek(e, { name: n, club: d.team, hint: { photo: by[n]?.photo } })}><Who club={d.team} league={d.league} name={n} photo={by[n]?.photo} size={38} /></button>)}</div></li>)}</ul> : <p className="net-empty">출신 기록 없음</p>}
    </>
  );
}
