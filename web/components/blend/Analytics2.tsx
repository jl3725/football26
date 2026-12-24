"use client";
import { useEffect, useState } from "react";
import { fmtEur, getAnalytics, type Analytics, type Overview } from "@/lib/api";
import { useGoTab } from "@/lib/goTab";
import { isLeagueCode } from "@/lib/leagues";
import { SkelTab } from "../Skeleton";
import { useTeamSeason } from "../TeamSeason";
import { useTeamTrends } from "../TeamTrends";
import Context from "./analytics/Context";
import { GoalClock, GoalTypes } from "./analytics/Goals";
import Leaders from "./analytics/Leaders";
import LeagueRanks from "./analytics/LeagueRanks";
import MatchFlow from "./analytics/MatchFlow";
import Tactics from "./analytics/Tactics";
import Territory from "./analytics/Territory";
import ZoneMap from "./analytics/ZoneMap";

// Analytics 2.0 — '어떻게 이기고 지나': 경기 흐름 → 구역별 경쟁력 → 기록별 순위 → 골 시간대·유형 → 상황별 → 전술 → 점유 구역 → 팀 내 1위 → 영입 연결.
const LINE: Record<string, string> = { GK: "골키퍼", DEF: "수비", MID: "미드필드", ATT: "공격" };
export default function Analytics2({ ov, accent }: { ov: Overview; accent: string }) {
  const [a, setA] = useState<Analytics | null | undefined>(undefined), season = useTeamSeason(ov.team, ov.league), t = useTeamTrends(ov.team), go = useGoTab();
  useEffect(() => { let on = true; setA(undefined); getAnalytics(ov.team).then((d) => on && setA(d)).catch(() => on && setA(null)); return () => { on = false; }; }, [ov.team]);
  if (a === undefined || t === undefined || season === undefined) return <SkelTab />;
  const c = a?.color || accent, timing = t?.available ? t.timing : null, mix = season?.goal_mix, hasMix = !!mix?.cur?.total || !!ov.snapshot;
  const worst = Object.entries(a?.line_share ?? {}).sort((x, y) => y[1] - x[1])[0], missed = Object.values(a?.line_missed ?? {}).reduce((x, y) => x + y, 0), weak = a?.factors.weaknesses[0], s = a?.transfer_summary, x = a?.context, played = x && [x.home_ppg, x.away_ppg, ...Object.values(x.tier_ppg)].some((v) => v);
  return (
    <div className="fade tb2">
      {t?.available && <MatchFlow d={t} color={c} />}
      {!!season?.profile.length && <ZoneMap ov={ov} season={season} factors={a?.factors} />}
      {t?.available && <LeagueRanks ps={t.percentiles} games={t.matches.filter((m) => isLeagueCode(m.comp_code)).length} />}
      {(timing || hasMix) && <div className={timing && hasMix ? "tb2-2" : ""}>{timing && <GoalClock t={timing} color={c} />}{hasMix && <GoalTypes ov={ov} mix={mix} />}</div>}
      {played && <Context c={x} season={season} />}
      <Tactics ov={ov} evo={a?.manager_evo} />
      <Territory ov={ov} />
      <Leaders ov={ov} />
      {go && a && (weak || s) && <button type="button" className="to" onClick={() => go("transfer")}><b>RECRUIT<small>이적 시사점</small></b>{weak && <span>보강 지점<em>{weak.label} {weak.value}</em></span>}{worst && missed >= 5 && <span>부상 공백<em>{LINE[worst[0]]} {worst[1]}%</em></span>}{s && <span>이적 지출<em>{fmtEur(s.spend)}</em></span>}{s && <span>영입 / 방출<em>{s.in_count} / {s.out_count}</em></span>}<i aria-hidden="true">›</i></button>}
    </div>
  );
}
