"use client";
import { useMemo, useState } from "react";
import type { NetworkData } from "@/lib/api";
import { ovrBand } from "@/lib/meaning";
import { surname } from "@/lib/names";
import { usePeek } from "../../PlayerPeek";
import SectionHead from "../../SectionHead";
import { Face } from "../../v2/kit";
import { leagueKey, Who } from "../kit";
import Orbit, { Crest } from "./Orbit";

// 국적 — 국기 앞에 선 선수들. 나라를 고르면 그 대표팀 월드컵 명단이 어느 구단에 흩어져 있는지.
export default function Nations({ d, accent }: { d: NetworkData; accent: string }) {
  const peek = usePeek(), cs = d.nations.countries, natOf = (n: string) => d.national?.[n] ?? Object.values(d.national ?? {}).find((x) => x.fifa_name === n), first = cs.find((c) => natOf(c.name)) ?? cs[0], [sel, setSel] = useState(first?.name ?? ""), [club, setClub] = useState(d.team), by = useMemo(() => Object.fromEntries(d.players.map((p) => [p.name, p])), [d]);
  const cur = cs.find((c) => c.name === sel), nat = cur && natOf(cur.name), clubs = nat?.clubs.filter((c) => c.club !== "OTHER") ?? [], other = nat?.clubs.find((c) => c.club === "OTHER"), c = nat?.clubs.find((x) => x.club === club) ?? clubs[0], who = Object.fromEntries((nat?.players ?? []).map((p) => [p.player, p]));
  const stars = useMemo(() => clubs.slice(0, 16).map((x) => ({ key: x.club, name: x.club, logo: x.logo, w: x.n, tag: String(x.n), mark: x.club === d.team, strands: [{ c: x.club === d.team ? accent : "#ffffff", n: x.club === d.team ? x.n : x.n * 0.5 }] })), [nat, d.team, accent]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!cs.length) return <p className="net-empty">국적 정보 없음</p>;
  return (
    <>
      <ul className="na2">{cs.map((x) => { const n = x.players.length, m = n > 6 ? 5 : n; return (
        <li key={x.name} data-n={n > 4 ? "3" : n > 1 ? "2" : "1"}><button type="button" aria-pressed={sel === x.name} onClick={() => { setSel(x.name); setClub(d.team); }}>
          {x.flag && <img className="na2-b" src={x.flag} alt="" loading="lazy" />}<span className="na2-t"><b>{x.name}</b>{x.rank && <small>FIFA {x.rank}위</small>}</span>{x.wc > 0 && <span className="na2-w" title="2026 월드컵 명단">WC {x.wc}</span>}
          <span className="na2-f">{x.players.slice(0, m).map((p) => <Face key={p} club={d.team} league={d.league} name={p} size={n > 4 ? 56 : 62} />)}{n > m && <em>+{n - m}</em>}</span></button></li>); })}</ul>
      {cur && <ul className="na2-l">{cur.players.map((n) => { const p = by[n]; return <li key={n}><button type="button" onClick={(e) => peek(e, { name: n, club: d.team, hint: { photo: p?.photo, ovr: p?.ovr ?? undefined, pos: p?.pos } })}><Who club={d.team} league={d.league} name={n} photo={p?.photo} size={36} /><span>{surname(n)}<small>{[p?.pos, p?.wc && "월드컵 명단"].filter(Boolean).join(" · ")}</small></span>{!!p?.ovr && <b style={{ color: ovrBand(p.ovr).c }}>{p.ovr}</b>}</button></li>; })}</ul>}
      {cur && nat && clubs.length > 0 && <><SectionHead title="NATIONAL TEAM WEB" kr={`${cur.name} 대표팀 동료`} meta={`월드컵 명단 ${nat.players.length}명 · ${clubs.length}개 구단`} info={<><p>가운데 = 국기, 둘레 = 대표 선수의 소속 구단. 크기와 숫자 = 그 구단의 대표 선수 수.</p><p className="muted">구단을 누르면 명단</p></>} />
        <div className="nd-g"><Orbit hub={{ src: nat.flag, name: cur.name, round: true }} stars={stars} sel={c?.club ?? ""} onPick={setClub} color={accent} label={`${cur.name} 대표팀 선수의 소속 구단`} />
          {c && <section className="nd-p cl2-p" aria-live="polite"><header>{c.club !== "OTHER" && <Crest src={c.logo} name={c.club} size={48} />}<p><b>{c.club === "OTHER" ? "8개 리그 밖" : c.club}</b><span>{cur.name} 대표</span></p><strong>{c.n}<small>명</small></strong></header>
            <ul>{c.players.map((n) => { const p = who[n]; return <li key={n}><button type="button" onClick={(e) => peek(e, { name: n, club: p?.club || d.team, hint: { photo: p?.photo || undefined, ovr: p?.ovr ?? undefined } })}><Who club={p?.club || ""} league={leagueKey(p?.league) ?? p?.league} name={n} photo={p?.photo} size={38} /><span>{surname(n)}<small>{p?.pos}</small></span>{!!p?.ovr && <b style={{ color: ovrBand(p.ovr).c }}>{p.ovr}</b>}</button></li>; })}</ul>
            {other && c.club !== "OTHER" && <button type="button" className="cl2-o" onClick={() => setClub("OTHER")}>8개 리그 밖 {other.n}명</button>}
            <h4>SQUAD <span>월드컵 명단 {nat.players.length}명</span></h4><div className="cl2-g">{[...nat.players].sort((a, b) => (b.ovr ?? 0) - (a.ovr ?? 0)).map((p) => <button key={p.player} type="button" data-on={p.club === c.club ? "1" : undefined} title={`${p.player} · ${p.club ?? "8개 리그 밖"}`} aria-label={`${p.player} 소속 구단 보기`} onClick={() => setClub(p.club && clubs.some((x) => x.club === p.club) ? p.club : "OTHER")}><Who club={p.club ?? ""} league={leagueKey(p.league) ?? p.league} name={p.player} photo={p.photo} size={34} /></button>)}</div></section>}</div></>}
    </>
  );
}
