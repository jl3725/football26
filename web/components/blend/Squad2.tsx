"use client";
import { useEffect, useMemo, useState } from "react";
import { getSquad, type Overview, type Squad } from "@/lib/api";
import { useTeamSeason } from "../TeamSeason";
import { overviewParts } from "../overview/parts";
import { usePeek } from "../PlayerPeek";
import SectionHead from "../SectionHead";
import { Skel, SkelTab } from "../Skeleton";
import SquadBuilder from "../SquadBuilder";
import Loans from "./squad/Loans";
import AgeMap from "./squad/AgeMap";
import DepthMap from "./squad/DepthMap";
import LineStrength from "./squad/LineStrength";
import Medical from "./squad/Medical";
import SquadList from "./squad/SquadList";

// Squad 2.0 — '어디가 얇은가': 뎁스 지도 → 줄별 전력 → 포메이션 → 나이 → 부상·복귀 → 명단 → 임대. 선수단에 관한 것은 모두 여기 한 번만.
export default function Squad2({ ov, accent }: { ov: Overview; accent: string }) {
  const [d, setD] = useState<Squad | null>(null), [fail, setFail] = useState(false), [xi, setXi] = useState(false), peek = usePeek(), season = useTeamSeason(ov.team, ov.league);
  useEffect(() => { let a = true; setD(null); setFail(false); getSquad(ov.team).then((x) => a && setD(x)).catch(() => a && setFail(true)); return () => { a = false; }; }, [ov.team]);
  const p = useMemo(() => overviewParts({ ov, accent, season, peek }), [ov, accent, season, peek]);
  if (!d && !fail) return <SkelTab />;
  return (
    <div className="fade tb2">
      <div className="tb2-sw" role="group" aria-label="스쿼드 보기">{([[false, "SQUAD", "선수단"], [true, "BEST XI BUILDER", "베스트 XI 빌더"]] as const).map(([v, en, ko]) => <button key={en} type="button" aria-pressed={xi === v} onClick={() => setXi(v)}><b>{en}</b><span>{ko}</span></button>)}</div>
      {xi ? <section className="card"><SectionHead title="BEST XI BUILDER" kr="베스트 XI 빌더" meta="칸을 눌러 교체" info={<><p>칸마다 &lsquo;선수 OVR × 그 자리 포지션 적합도&rsquo;의 합이 가장 큰 배치를 자동으로 고릅니다.</p><p>칸을 누르면 그 자리에 맞는 순으로 교체 후보가 나옵니다.</p></>} /><SquadBuilder team={ov.team} accent={accent} /></section> : <>
        {d ? <section className="card" id="sq-depth" aria-label="포지션별 뎁스"><SectionHead title="DEPTH MAP" kr="포지션별 뎁스" meta="얇은 자리부터" info={<><p><b>뎁스</b> = 2·3번째 옵션의 OVR + 인원으로 매긴 점수(탄탄 75+ · 양호 65+ · 보통 55+ · 얇음 45+ · 매우 얇음 45 아래).</p><p>자리를 누르면 그 자리의 모든 후보. 포지션 = 실제로 선 자리 기준, <b>멀티</b> = 그 선수의 2·3번째 포지션, <b>✚</b> = 부상.</p></>} /><DepthMap buckets={d.buckets} team={ov.team} league={ov.league} color={d.color} /></section> : <section className="card"><Skel h={320} r={14} /></section>}
        <LineStrength ov={ov} season={season} />
        <AgeMap ov={ov} />
        {p.lineup}
        <Medical ov={ov} />
        {d && <SquadList d={d} league={ov.league} played={ov.standing?.played ?? 0} />}
        {d && <Loans d={d} league={ov.league} />}
      </>}
    </div>
  );
}
