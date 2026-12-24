"use client";
import { useEffect, useState } from "react";
import { getNetwork, type NetInsight, type NetworkData, type Overview } from "@/lib/api";
import { surname } from "@/lib/names";
import EmptyState from "../EmptyState";
import NetManager from "../NetManager";
import NetRumors, { HEAT_NOTE } from "../NetRumors";
import NetTies from "../NetTies";
import SectionHead from "../SectionHead";
import { SkelTab } from "../Skeleton";
import { Face } from "../v2/kit";
import { Who } from "./kit";
import Build from "./network/Build";
import Chem from "./network/Chem";
import Clubs from "./network/Clubs";
import Influence from "./network/Influence";
import Nations from "./network/Nations";
import { Crest } from "./network/Orbit";

// Network 2.0 — 관계 여덟 가지. 위 타일이 답(숫자·얼굴)이자 탭, 아래가 그 관계의 그림 하나.
const LENS = [
  ["leadership", "LEADERSHIP", "주장단 · 영향력", <><p>가운데일수록, 클수록 영향력이 큰 선수. 숫자 = 영향력 0~100.</p><p>선수를 누르면 요소별 점수.</p></>],
  ["chemistry", "CHEMISTRY", "함께 뛴 관계", <><p>줄 = 두 선수가 동시에 그라운드에 있던 시간(라인업·교체). 굵을수록 긴 시간, 얼굴이 클수록 많이 출전.</p><p><b>핵심 연결</b> = 선수마다 가장 오래 함께 뛴 2명. 선수를 누르면 그 선수의 짝만 표시.</p><p className="muted">출처: ESPN 라인업·교체</p></>],
  ["origins", "ORIGINS", "스쿼드 구성", <><p>입단 연도별로 쌓은 현재 스쿼드. 얼굴 아래 색 = 데려온 방식.</p><p className="muted">출처: Transfermarkt</p></>],
  ["nations", "NATIONS", "국적 · 대표팀 동료", <><p>국기 앞 얼굴 = 그 나라 선수. WC = 2026 월드컵 명단 인원.</p><p className="muted">순위: FIFA 랭킹</p></>],
  ["ties", "TIES", "전 소속 동료", <><p>지난 시즌 라인업에서 함께 선발로 5경기 이상 뛴 동료가 지금 뛰는 구단.</p><p>선 굵기 = 함께 선발로 뛴 경기 수. 재회 = 다른 팀에서 함께 뛰다 지금 이 팀.</p><p className="muted">구단을 누르면 동료 목록</p></>],
  ["links", "LINKS", "구단 관계망", <><p>최근 두 이적창의 영입·방출, 떠난 선수가 지금 뛰는 구단, 이적설로 이은 관계.</p><p>연결 점수 = 영입·방출 건당 2 + 떠난 선수 1.5 + 이적설 0.8. 가까울수록 높은 점수.</p></>],
  ["rumors", "RUMOURS", "이적설 지도", <><p>경쟁 구단 → 영입 표적 → 이 팀 → 소속 선수 → 관심 구단. 굵기 = 열기, 색 = 단계.</p>{HEAT_NOTE}</>],
  ["manager", "MANAGER", "감독 커리어", <><p>감독·선수 경력과 같은 구단을 거친 현직 감독.</p><p className="muted">출처: 위키백과</p></>],
] as const;
type Lens = (typeof LENS)[number][0];

function Pic({ i, d, size }: { i: NetInsight; d: NetworkData; size: number }) {
  const who = (i.who ?? []).slice(0, 3), flag = i.flag && d.nations.countries.find((x) => x.name === i.flag)?.flag, logo = i.club && (d.links.clubs.find((x) => x.club === i.club)?.logo || d.ties.clubs.find((x) => x.club === i.club)?.logo);
  if (i.lens === "manager" && d.manager.photo) return <span className="nx2-f"><img className="nx2-m" src={d.manager.photo} alt="" /></span>;
  if (flag) return <span className="nx2-f"><img className="nx2-g" src={flag} alt="" /></span>;
  return <span className="nx2-f">{who.map((n) => { const r = i.lens === "rumors" && d.links.clubs.flatMap((c) => c.rumor_in).find((m) => m.player === n)?.photo; return r ? <Who key={n} club="" name={n} photo={r} size={size} /> : <Face key={n} club={d.team} league={d.league} name={n} size={size} />; })}{!who.length && i.club && <Crest src={logo || undefined} name={i.club} size={size} />}</span>;
}

export default function Network2({ ov, accent }: { ov: Overview; accent: string }) {
  const team = ov.team, [d, setD] = useState<NetworkData | null>(null), [err, setErr] = useState(false), [lens, setLens] = useState<Lens>("leadership");
  useEffect(() => { let a = true; setD(null); setErr(false); getNetwork(team).then((x) => a && setD(x)).catch(() => a && setErr(true)); return () => { a = false; }; }, [team]);
  if (err) return <EmptyState title="관계 자료를 불러오지 못함" note="잠시 뒤 다시 열기" />;
  if (!d) return <SkelTab />;
  if (!d.available) return <EmptyState title="관계 그래프 준비 중" note={d.reason || "선수 자료가 쌓이면 표시"} />;
  const [, en, ko, info] = LENS.find((l) => l[0] === lens)!, facts = d.insights.filter((i) => i.lens === lens), cut = (s?: string) => (s ?? "").split(" · ").map((x) => (d.players.some((p) => p.name === x) ? surname(x) : x)).join(" · ");
  return (
    <div className="fade tb2 net" style={{ "--ac": accent } as React.CSSProperties}>
      <div className="nx2" role="tablist" aria-label="관계 종류">{LENS.map(([k, e, kr]) => { const i = d.insights.find((x) => x.lens === k); return (
        <button key={k} type="button" role="tab" id={`nx-${k}`} aria-selected={lens === k} onClick={() => setLens(k)}><b>{e}</b><small>{kr}</small>{i ? <span className="nx2-v"><Pic i={i} d={d} size={38} />{i.big != null && <span><strong>{i.big}</strong><em>{i.unit}</em></span>}</span> : <span className="nx2-v"><em>기록 없음</em></span>}</button>); })}</div>
      <section className="card nx2-c" role="tabpanel" aria-labelledby={`nx-${lens}`}>
        <SectionHead title={en} kr={ko} meta={facts.length === 1 && lens !== "leadership" ? cut(facts[0].line) || undefined : undefined} info={info} />
        {facts.length > 1 && <ul className="nx2-i">{facts.map((i) => <li key={i.title}><Pic i={i} d={d} size={40} /><p><small>{i.title}</small><b>{i.big != null && <>{i.big}<em>{i.unit}</em></>}</b><span>{cut(i.line) || i.text}</span></p></li>)}</ul>}
        {lens === "leadership" ? <Influence d={d} accent={accent} /> : lens === "chemistry" ? <Chem d={d} /> : lens === "origins" ? <Build d={d} accent={accent} /> : lens === "nations" ? <Nations d={d} accent={accent} /> : lens === "ties" ? <NetTies d={d} accent={accent} /> : lens === "links" ? <Clubs d={d} accent={accent} /> : lens === "manager" ? <NetManager d={d} accent={accent} /> : <NetRumors team={team} accent={accent} logo={d.logo} />}
      </section>
    </div>
  );
}
