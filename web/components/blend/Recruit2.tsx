"use client";
import { useEffect, useState } from "react";
import { getAnalytics, getIdentity, getNeeds, getRecommend, getTransfers, type AuditItem, type Identity, type Needs, type Overview, type Recommend, type Transfers } from "@/lib/api";
import FitEvaluator from "../FitEvaluator";
import ManagerSimPanel from "../ManagerSimPanel";
import RecruitPool from "../RecruitPool";
import ScoutReport from "../ScoutReport";
import SectionHead from "../SectionHead";
import { SkelTab } from "../Skeleton";
import TransferWorkspace from "../TransferWorkspace";
import WindowCard from "../WindowCard";
import { Audit, Dream, Lost } from "./recruit/Cards";
import Flow from "./recruit/Flow";
import NeedsMap from "./recruit/NeedsMap";
import Policy from "./recruit/Policy";

// Recruit 2.0 — '어디를, 누구로, 얼마에': 보강 지도 → 작업대 → 후보 → 드림 타깃 → 정책·예산 → 이적 흐름 → 영입 점검. 이적에 관한 것은 모두 여기 한 번만.
const TM: Record<string, string> = { GK: "Goalkeeper", LB: "Left-Back", CB: "Centre-Back", RB: "Right-Back", DM: "Defensive Midfield", CM: "Central Midfield", AM: "Attacking Midfield", LW: "Left Winger", RW: "Right Winger", ST: "Centre-Forward" }, BACK = Object.fromEntries(Object.entries(TM).map(([k, v]) => [v, k]));
const ALT: Record<string, string> = { RWB: "Right-Back", LWB: "Left-Back", RM: "Right Midfield", LM: "Left Midfield", CF: "Centre-Forward", SS: "Second Striker" };
const VIEWS = [["scout", "SCOUT DESK", "스카우트 데스크"], ["fit", "FIT CHECK", "적합도 평가"], ["sim", "MANAGER SWAP", "감독 교체"]] as const;

export default function Recruit2({ ov, accent }: { ov: Overview; accent: string }) {
  const team = ov.team, [d, setD] = useState<Transfers | null>(null), [rec, setRec] = useState<Recommend | null>(null), [needs, setNeeds] = useState<Needs | null>(null), [id, setId] = useState<Identity | null>(null), [audit, setAudit] = useState<AuditItem[]>([]), [fail, setFail] = useState(false);
  const [view, setView] = useState<(typeof VIEWS)[number][0]>("scout"), [role, setRole] = useState<string | undefined>(), [fit, setFit] = useState<{ player: string; role: string } | null>(null), [report, setReport] = useState<{ player: string; club: string; league: string } | null>(null);
  useEffect(() => {
    let a = true; setD(null); setRec(null); setNeeds(null); setId(null); setAudit([]); setFail(false);
    getTransfers(team).then((x) => a && setD(x)).catch(() => a && setFail(true)); getRecommend(team).then((x) => a && setRec(x)).catch(() => {}); getNeeds(team).then((x) => a && setNeeds(x)).catch(() => {});
    getIdentity(team, ov.league).then((x) => a && setId(x)).catch(() => {}); getAnalytics(team).then((x) => a && setAudit(x.audit)).catch(() => {});
    return () => { a = false; };
  }, [team, ov.league]);
  if (fail) return <p className="pv-empty">이적 자료를 불러오지 못함</p>;
  if (!d) return <SkelTab />;
  const tips = (rec?.recommendations ?? []).map((r) => { const k = (r.pos || "").split(/[ ,/]/)[0]; return { player: r.player, role: TM[r.bucket || ""] || TM[k] || ALT[k] || "" }; });
  return (
    <div className="fade tb2">
      <div className="tb2-sw" role="group" aria-label="영입 보기">{VIEWS.map(([v, en, ko]) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}><b>{en}</b><span>{ko}</span></button>)}</div>
      {view === "fit" ? <FitEvaluator team={team} accent={accent} suggestions={tips} initial={fit} /> : view === "sim" ? <ManagerSimPanel team={team} accent={accent} /> : <>
        {ov.window?.is_open && <WindowCard team={team} league={ov.league} w={ov.window} tin={ov.transfers.in} tout={ov.transfers.out} accent={accent} />}
        {!!needs?.positions?.length && <NeedsMap needs={needs} team={team} league={ov.league} onRole={(r) => setRole(TM[r] ?? "")} />}
        {needs && !needs.positions?.length && needs.needs.length > 0 && <section className="card"><SectionHead title="SQUAD NEEDS" kr="보강 과제" /><div className="need-grid">{needs.needs.map((n, i) => <div className={`need-card st-${n.status}`} key={i}><div className="need-top"><span className="need-line">{n.line_label}</span><span className="need-title">{n.title}</span><span className={`need-sev ${n.severity}`}>{n.severity === "high" ? "높음" : n.severity === "med" ? "중간" : "낮음"}</span></div><div className="need-reason">{n.reason}</div>{n.status === "addressed" && <div className="need-status ok">{n.player} 영입으로 보강</div>}{n.status === "worsened" && <div className="need-status bad">{n.player} 방출로 공백</div>}</div>)}</div></section>}
        <TransferWorkspace team={team} accent={accent} onFit={(player, r) => { setFit({ player, role: r }); setView("fit"); }} onReport={(player, club, league) => setReport({ player, club, league })} />
        <section className="card rp2" id="recruit-pool" aria-label="스카우팅 풀"><SectionHead title="SCOUTING POOL" kr="영입 후보" meta={`전 리그${role ? ` · ${BACK[role] ?? role}` : ""}`} info={<><p>이 팀 니즈 포지션에 맞는 후보. 카드 = 선수 요약, <b>☆</b> = 위 작업대에 고정.</p><ul><li><b>OVR</b> — 다른 리그 선수는 이 팀 리그 수준으로 보정한 예상값(작은 숫자 = 현재 리그 OVR)</li><li><b>스타일 유사도</b> — 이 팀이 그 자리에 쓰는 플레이 스타일과 닮은 정도 0~100</li><li><b>정책 부합/밖</b> — 최근 두 시즌 영입 나이·이적료 기준과 대조</li><li><b>라이벌</b> — 라이벌·더비 구단 소속, 거래가 드묾</li><li><b>가능성 낮음</b> — 경쟁 팀·강팀의 핵심 주전</li><li><b>계약 N개월</b> — 12개월 안 만료</li><li><b>링크</b> — 이 팀과 루머 연결 · <b>선례</b> — 그 리그에서 온 이적 사례 수</li></ul></>} /><RecruitPool team={team} accent={accent} focusRole={role} /></section>
        <Dream xs={rec?.longshots ?? []} team={team} />
        <Lost xs={rec?.lost_targets ?? []} />
        <Policy p={needs?.policy} id={id} tin={d.in} team={team} league={ov.league} color={accent} />
        <Flow d={d} team={team} league={ov.league} logo={ov.logo} />
        <Audit xs={audit} team={team} league={ov.league} played={ov.standing?.played ?? 0} />
      </>}
      {report && <ScoutReport team={report.club} player={report.player} league={report.league || undefined} buyer={team} accent={accent} onClose={() => setReport(null)} />}
    </div>
  );
}
