"use client";
import { useLiveRow } from "@/lib/standings";
import FormPair from "./FormPair";
import type { Overview, TeamRecordRow } from "@/lib/api";
import { ovrMeaning, rankMeaning, absenceWord, untilText, type Absence } from "@/lib/meaning";
import { SusCard } from "./AbsenceMark";
import { MeaningTag } from "./Meaning";
import { feeLabel, fmtEur } from "@/lib/api";
import { tier, hexA, roleClass, futTier } from "@/lib/ui";
import Radar from "./Radar";
import RatingsBoard from "./RatingsBoard";
import TransferTicker from "./TransferTicker";
import WindowCard from "./WindowCard";
import LineupBoard from "./LineupBoard";
import CaptainBoard from "./CaptainBoard";
import OvrGuide from "./OvrGuide";
import OverviewSignals from "./OverviewSignals";
import IdentityCard from "./IdentityCard";
import { usePeek } from "./PlayerPeek";
import { Skel } from "./Skeleton";
import { useContext, useEffect, useState } from "react";
import Overview2 from "./blend/Overview2";
import { Delta, overviewParts } from "./overview/parts";
import Photo, { Blend } from "./v2/Photo";
import { TrendArrow } from "./Trend";
import ThisWeek from "./ThisWeek";
import { usePins } from "@/lib/pins";
import SectionHead from "./SectionHead";
import Info from "./Info";
import Clamp from "./Clamp";
import { GoalMixCompare, SeasonProfile, SeasonSnapshot, useTeamSeason } from "./TeamSeason";
import { surname } from "@/lib/names";

export default function OverviewTab({ ov, accent }: { ov: Overview; accent: string }) {
  const t = tier(ov.ovr.overall);
  const s = ov.standing;
  const lr = useLiveRow(ov.team, ov.league);   // 리그 경기 중·직후 잠정 순위(lib/standings)
  const heroForm = lr?.live?.state === "post" ? lr.form : ov.form;
  const info = ov.info || {};
  const snap = ov.snapshot;
  const peek = usePeek(), blend = useContext(Blend);
  const [more, setMore] = useState(false);
  useEffect(() => { try { setMore(localStorage.getItem("ov_more") === "1"); } catch { /* 저장소 차단 */ } }, []);
  const toggleMore = (v: boolean) => { setMore(v); try { localStorage.setItem("ov_more", v ? "1" : "0"); } catch { /* 무시 */ } };
  const season = useTeamSeason(ov.team, ov.league);   // 시즌 현황·프로필(순위·근거 포함)
  const leagueCap = (ov.league || "EPL").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([a-zA-Z])(\d)/g, "$1 $2").toUpperCase();

  // 구획 조각 — 1.0 배치와 2.0 배치(components/blend)가 같은 조각을 쓴다(components/overview/parts)
  const p = overviewParts({ ov, accent, season, peek }), { ticker, strength, profile, scoring, manager, club, stars, lineup, captain } = p;
  if (blend) return <Overview2 ov={ov} season={season} accent={accent} form={heroForm} liveRow={lr}
    pin={<PinButton team={ov.team} league={ov.league} logo={ov.logo} />} parts={{ ticker, manager, club, stars, captain }} />;

  return (
    <div className="fade">
      {/* 이적시장이 열려 있으면 WINDOW 카드(IN·OUT · 이적설 · 보강 필요 자리), 닫혀 있으면 지난 창 이적 티커 */}
      {ticker}

      {/* HERO */}
      <div className="hero" style={{ background: `linear-gradient(120deg, ${hexA(ov.color, 0.30)}, ${hexA(ov.color, 0.03)} 55%, transparent)` }}>
        <div className="hero-glow" style={{ background: `radial-gradient(circle, ${hexA(accent, 0.5)}, transparent 70%)` }} />
        {ov.logo && <img className="hero-mark" src={ov.logo} alt="" aria-hidden="true" />}
        {ov.logo && <img className="hero-logo" src={ov.logo} alt="" />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="hero-rank">#{lr?.rank ?? s.rank}{lr?.live && <span className="hero-live" title="공식 순위(매일 아침 갱신) 전 — 라이브 스코어를 더한 잠정 순위">{lr.live.state === "in" && <i className="live-dot" />}{lr.live.label} 잠정</span>} · {leagueCap}{info.nick ? ` · ${info.nick}` : ""}</div>
          <h1>{ov.team}</h1>
          {/* 빈 칸은 빼고 잇는다 — 경기장 정보가 없는 팀(Gent)에서 'KAA Gent · · 20,000석'이 됐다(2026-10-19 점검) */}
          <div className="full">{[ov.fullName, info.stadium, ov.capacity ? `${ov.capacity.toLocaleString()}석` : ""].filter(Boolean).join(" · ")}</div>
          <div className="form-row">
            {heroForm.length === 0 && <span className="full">최근 경기 없음</span>}
            {/* 헤더 점 = 리그 최근 5경기(오래된 → 최근). 아래 SEASON SNAPSHOT 의 LAST 5 는 전 대회라 표기로 구분(2026-10-19 점검) */}
            {heroForm.length > 0 && <span className="hero-form-k" title="리그 최근 5경기(왼쪽 → 오른쪽 = 오래된 → 최근) · 아래 LAST 5 는 컵·유럽 포함 전 대회">LEAGUE</span>}
            {heroForm.map((f, i) => <div key={i} className={`dot ${f}`}>{f}</div>)}
            <PinButton team={ov.team} league={ov.league} logo={ov.logo} />
          </div>
        </div>
        <div className="ovr-badge" style={{ borderColor: hexA(t.light, 0.5) }}>
          <div className="teko ovr-n" style={{ color: t.light }}>{ov.ovr.overall}</div>
          <div className="ovr-cap" style={{ color: t.light }}>{t.name}</div>
          <div className="ovr-sub" title={`OVR 등급: ${t.ko}`}>OVERALL{ov.ovr_delta?.overall ? <Delta d={ov.ovr_delta.overall} /> : null}
            {ov.ovr.unit_rank?.overall && <em className="ovr-rank"> · 리그 {ov.ovr.unit_rank.overall.rank}위</em>}</div>
        </div>
      </div>

      {/* 지금 이 팀이 어떤가 — 순위·승점 흐름·최근 5경기(리뷰). 바뀌지 않는 구단 정보는 아래 CLUB 카드로 */}
      <div className="ov5-top"><SeasonSnapshot d={season} team={ov.team} league={ov.league} color={ov.color} /></div>

      {/* THIS WEEK(감독용) — 7일 안 경기 · 양 팀 결장 · 결장 반영 예상 XI · 로테이션 부담. 예전 '다음 경기' 카드 자리 */}
      <ThisWeek team={ov.team} accent={accent} />

      {/* 최근 감지 변화(시장가치 급등·급락 등) */}
      <OverviewSignals team={ov.team} accent={accent} />

      <div className="grid">{strength}{profile}{scoring}{manager}{club}</div>

      {/* 포메이션 (시즌평균 / 최근5 / 26/27예상 토글) */}
      {lineup}
      {/* 핵심 선수 */}
      {stars}
      {/* 주장단 — 더 보기 밖으로(사용자 요청: 강조). 영향력 지도·리더십 코어는 NETWORK 탭 */}
      {captain}

      {/* 더 보기 — 정체성 · 스쿼드 평가 · 리더 · 부상/이적. 첫 화면은 '지금 이 팀이 어떤가'에 집중하고
          나머지는 요청 시 펼친다(선택은 이 브라우저에 기억). */}
      <button type="button" className="more-btn" aria-expanded={more} onClick={() => toggleMore(!more)}>
        {more ? "간단히 보기 ↑" : "더 보기 ↓"}
      </button>
      {more && <>{p.identity}{p.age}{p.leaders}<div className="grid" style={{ marginTop: 16 }}>{p.injuries}{p.transfers}</div></>}
    </div>
  );
}

// 내 팀 고정 — 사이드바 '내 팀'·홈 주의 보드가 먼저 보여 준다(이 브라우저에만 저장)
function PinButton({ team, league, logo }: { team: string; league: string; logo?: string }) {
  const { isPinned, toggle } = usePins();
  const on = isPinned(team);
  return (
    <button className={`pin-btn${on ? " on" : ""}`} aria-pressed={on} onClick={() => toggle({ team, league, logo })}
      title={on ? "내 팀에서 빼기" : "내 팀으로 고정 — 사이드바와 홈에서 먼저 보여 줍니다"}>
      {on ? "★ 내 팀" : "☆ 내 팀 고정"}
    </button>
  );
}
