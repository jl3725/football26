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
import Photo, { Blend } from "./v2/Photo";
import { TrendArrow } from "./Trend";
import ThisWeek from "./ThisWeek";
import { usePins } from "@/lib/pins";
import SectionHead from "./SectionHead";
import Info from "./Info";
import Clamp from "./Clamp";
import { GoalMixCompare, SeasonProfile, SeasonSnapshot, useTeamSeason } from "./TeamSeason";
import { surname } from "@/lib/names";

function repStars(rank?: number | null): string {
  if (!rank) return "★★★☆☆";
  const n = rank <= 2 ? 5 : rank <= 6 ? 4 : rank <= 11 ? 3 : rank <= 16 ? 2 : 1;
  return "★".repeat(n) + "☆".repeat(5 - n);
}

function Delta({ d }: { d?: number }) {
  if (!d) return null;
  const up = d > 0;
  return (
    <span className="delta" style={{ color: up ? "#4fc27f" : "#e07070" }} title="이번 이적시장 반영 변화">
      {up ? "▲" : "▼"}{Math.abs(d)}
    </span>
  );
}

const titleCase = (s: string) => s.split(" ").map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
type UnitWho = { player: string; strength: number; injured?: boolean; absence?: Absence; until?: string }[];
type RecRow = TeamRecordRow;
const shortName = surname;

// 라인 OVR — 숫자 + 등급 단어(OVR 띠) + 리그 순위 + (공격·수비) 시즌별 득점·실점 기록.
// 막대는 팀 라인 OVR 이 실제로 퍼진 65~95 구간 — 0~100 으로 그리면 모든 팀이 80% 근처라 차이가 안 보였다.
function Unit({ label, ko, value, delta, perf, who, rank, rec, recKind }: {
  label: string; ko: string; value: number; delta?: number; perf?: number; who?: UnitWho;
  rank?: { rank: number; n: number }; rec?: { current: RecRow | null; past: RecRow[] }; recKind?: "gf" | "ga";
}) {
  const t = tier(value);
  const rm = rank ? rankMeaning(rank.rank, rank.n) : null;
  const w = Math.max(4, Math.min(100, ((value - 65) / 30) * 100));
  const rows = rec && recKind ? [...rec.past].reverse().concat(rec.current ? [rec.current] : []) : [];
  const perfTag = perf != null && Math.abs(perf) >= 0.3 && (
    <span className={`unit-perf ${perf > 0 ? "up" : "down"}`}
      title="기록 보정 — 시즌별 리그 안 상대값을 최근일수록 크게(이번 시즌은 경기 수만큼) 섞어 OVR 에 ±2.5 이내로 더한다">
      기록 보정 {perf > 0 ? "+" : ""}{perf.toFixed(1)}
    </span>
  );
  return (
    <div className="unit">
      <div className="unit-top">
        <b>{label}<em className="unit-ko">{ko}</em></b>
        <span>
          <Delta d={delta} />
          {rank && rm && <em className="unit-rank" style={{ color: rm.c }} title={`${rank.n}팀 중 ${rank.rank}위 — ${rm.label}`}>리그 {rank.rank}위</em>}
          <MeaningTag m={ovrMeaning(value)} sm title="OVR 등급(OVR GUIDE 와 같은 기준)" />
          <span style={{ color: t.light }}>{value}</span>
        </span>
      </div>
      <div className="bar"><span style={{ width: `${w}%`, background: `linear-gradient(90deg, ${t.deep}, ${t.light})` }} /></div>
      {who && who.length > 0 && (
        <div className="unit-who">
          {who.map((x) => (
            <span key={x.player} className={x.injured ? "inj" : ""} title={`${x.player} ${x.strength}${x.injured ? ` · ${absenceWord(x.absence)}${x.until ? `(${untilText(x.until)})` : ""}` : ""}`}>
              {shortName(x.player)}{x.injured ? (x.absence === "suspension" ? <SusCard /> : " ✚") : ""}
            </span>
          ))}
        </div>
      )}
      {rows.length > 0 ? (
        <div className="unit-rec" title={recKind === "ga" ? "경기당 실점 — 적을수록 좋음 · 색 = 그 시즌 리그 순위" : "경기당 득점 — 많을수록 좋음 · 색 = 그 시즌 리그 순위"}>
          <span className="lbl">{recKind === "ga" ? "실점/경기" : "득점/경기"}</span>
          {rows.map((r) => {
            const rk = recKind === "ga" ? r.ga_rank : r.gf_rank;
            const mm = rankMeaning(rk, r.n);
            const cur = !!rec?.current && r.season === rec.current.season;
            const v = (recKind === "ga" ? r.ga_pg : r.gf_pg).toFixed(2);
            return (
              <span key={r.season} className={`chip${cur ? " cur" : ""}`} style={{ color: mm.c, background: mm.bg }}
                title={`${r.label}${cur ? `(진행 중 ${r.played}경기)` : ""} · ${v} · 리그 ${rk}위/${r.n} · ${mm.label}`}>
                <i>{r.label}</i>{v}<em>{rk}위</em>
              </span>
            );
          })}
          {perfTag}
        </div>
      ) : perfTag ? <div className="unit-rec">{perfTag}</div> : null}
    </div>
  );
}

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

  // 구획 조각 — v1 배치와 2.0 배치(components/blend/Overview2)가 같은 조각을 쓴다
  const ticker = ov.window?.is_open
        ? <WindowCard team={ov.team} league={ov.league} w={ov.window} tin={ov.transfers.in} tout={ov.transfers.out} accent={accent} />
        : <TransferTicker tin={ov.transfers.in} tout={ov.transfers.out} accent={accent} label={`${ov.data_season} 이적`} />;
  const strength = (
        <div className="card">
          <SectionHead title="SQUAD STRENGTH" kr="선수 평점 기반 전력"
            info={<>
              <p><b>숫자</b> = 라인 상위 선수 OVR(+ 이번 시즌 폼) + 최근 시즌 득점·실점 기록 보정(±2.5). 단어 = OVR 등급.</p>
              <p><b>리그 N위</b> = 같은 리그 팀들 중 이 라인 순위. 기록 칸 색 = 그 시즌 리그 순위(초록 상위 · 회색 중위 · 주황·빨강 하위).</p>
              <p className="muted">부상자(✚)도 &lsquo;가진 전력&rsquo;이라 포함합니다.</p>
            </>}
            meta={(ov.ovr_delta && (ov.ovr_delta.attack || ov.ovr_delta.midfield || ov.ovr_delta.defense || ov.ovr_delta.overall))
              ? <>{ov.window?.label ?? ""} 이적 반영 <b style={{ color: "#4fc27f" }}>▲</b>/<b style={{ color: "#e07070" }}>▼</b></> : "라인별 주전 OVR"} />
          <div className="unit-list">
            <Unit label="ATTACK" ko="공격" value={ov.ovr.attack} delta={ov.ovr_delta?.attack} perf={ov.ovr.perf_adj?.attack}
              who={ov.ovr.units?.attack} rank={ov.ovr.unit_rank?.attack} rec={ov.ovr.record} recKind="gf" />
            <Unit label="MIDFIELD" ko="중원" value={ov.ovr.midfield} delta={ov.ovr_delta?.midfield} perf={ov.ovr.perf_adj?.midfield}
              who={ov.ovr.units?.midfield} rank={ov.ovr.unit_rank?.midfield} />
            <Unit label="DEFENSE" ko="수비" value={ov.ovr.defense} delta={ov.ovr_delta?.defense} perf={ov.ovr.perf_adj?.defense}
              who={ov.ovr.units?.defense} rank={ov.ovr.unit_rank?.defense} rec={ov.ovr.record} recKind="ga" />
          </div>
        </div>
  );
  const profile = (
        <div className="card">
          <SectionHead title="SEASON PROFILE" kr="경기 내용 · 리그 순위"
            info={<>
              <p><b>지수</b> = 리그 안 상대값(50 = 리그 평균, 막대 가운데 선). <b>N위</b> = 지수의 리그 순위, (기록 N위) = 경기당 득점·실점 자체의 순위.</p>
              <p><b>▲▼</b> = 지난 시즌 같은 지표의 순위 대비(3계단 이상).</p>
              <p className="muted">시즌 초에는 표본이 적어 지수가 50 쪽으로 보정됩니다.</p>
            </>} />
          {season === undefined ? <Skel h={220} r={10} /> : season?.profile.length ? <SeasonProfile axes={season.profile} />
            : <Radar data={ov.radar} color={accent} />}
        </div>
  );
  const scoring = snap && (
          <div className="card">
            <SectionHead title="SCORING · DISCIPLINE" kr="득점 유형 · 규율" meta="리그"
              info={<>
                <p>리그 경기 기준 득점 유형(오픈플레이·세트피스·페널티)과 경고·퇴장.</p>
                <p className="muted">출처: {snap.source ?? "Statbunker"}</p>
              </>} />
            <div className="stat-strip" style={{ marginTop: 0 }}>
              <div className="stat"><div className="v" style={{ color: accent }}>{snap.open_play}</div><div className="l">오픈플레이</div></div>
              <div className="stat"><div className="v" style={{ color: accent }}>{snap.set_piece}</div><div className="l">세트피스</div></div>
              <div className="stat"><div className="v" style={{ color: accent }}>{snap.penalty}</div><div className="l">페널티</div></div>
              <div className="stat"><div className="v">{snap.yellow_per_match}</div><div className="l">경고/경기</div></div>
            </div>
            <div className="disc-row">
              <span className="disc yellow">🟨 {snap.yellows}</span>
              <span className="disc red">🟥 {snap.reds}</span>
            </div>
            {season?.goal_mix && <GoalMixCompare mix={season.goal_mix} />}
          </div>
        );
  const manager = (
        <div className={`card${snap ? "" : " span-all mgr-wide"}`}>
          <SectionHead title="MANAGER" kr="감독"
            info={ov.manager ? <p>소속·부임일·직전 팀: 감독 경력 데이터(Wikipedia 경력 칸·FotMob·Wikidata)<br />소개 글: Wikipedia, 현재 소속과 맞는 글만 표시</p> : undefined} />
          {ov.manager ? (
            <>
              <div className="mgr">
                {ov.manager.photo ? (
                  <img className="mgr-photo" src={ov.manager.photo} alt={ov.manager.name}
                    style={{ borderColor: hexA(accent, 0.4) }} />
                ) : (
                  <div className="mgr-avatar" style={{ background: `linear-gradient(135deg, ${hexA(accent, 0.5)}, ${hexA(accent, 0.15)})` }}>
                    {ov.manager.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
                  </div>
                )}
                <div style={{ minWidth: 0 }}>
                  <div className="mgr-name">{ov.manager.name}</div>
                  <div className="mgr-meta">
                    {[ov.manager.nationality,
                      ov.manager.formation_used ? `${ov.manager.formation_used.formation} (${ov.manager.formation_used.n}/${ov.manager.formation_used.total}경기)` : ov.manager.formation,
                      !ov.manager.headline && ov.manager.appointed ? "부임 " + ov.manager.appointed : ""].filter(Boolean).join(" · ")}
                  </div>
                  {ov.manager.headline && <div className="mgr-head">{ov.manager.headline}</div>}
                  {ov.manager.previous && (
                    <div className="mgr-change" style={{ color: accent }}>
                      ⟲ {ov.manager.previous.name} → {ov.manager.name.replace(/\s*\(interim\)/i, "")}
                    </div>
                  )}
                </div>
              </div>
              {ov.manager.bio && <Clamp className="mgr-bio" text={ov.manager.bio} />}
            </>
          ) : ov.manager_gap ? (
            <>
              <div className="mgr-name">{ov.manager_gap.state === "vacant" ? "VACANT" : "TBC"}</div>
              <div className="mgr-meta">{[ov.manager_gap.state === "vacant" ? "감독 공석" : "후임 감독 확인 중",
                ov.manager_gap.previous && `전임 ${ov.manager_gap.previous}`].filter(Boolean).join(" · ")}</div>
            </>
          ) : <div className="mgr-meta">감독 정보 없음</div>}
        </div>
  );
  const club = (
        <div className="card span-all">
          <SectionHead title="CLUB" kr="구단 정보" />
          <div className="info-strip">
            <div className="info-item"><span className="l">평판</span><span className="v" style={{ color: "#f9dd7e", letterSpacing: 1 }}>{repStars(info.value_rank)}</span></div>
            <div className="info-item"><span className="l">연고지</span><span className="v">{info.city || "-"}</span></div>
            <div className="info-item"><span className="l">창단</span><span className="v">{info.founded || "-"}</span></div>
            <div className="info-item"><span className="l">스쿼드 가치</span><span className="v">{info.squad_value ? fmtEur(info.squad_value) : "-"}<em> ({info.value_rank ? info.value_rank + "위" : "-"})</em></span></div>
          </div>
          {info.desc && <Clamp className="info-desc" style={{ borderColor: hexA(accent, 0.3) }} text={info.desc} />}
        </div>
  );
  const stars = ov.stars.length > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <SectionHead title="KEY PLAYERS" kr="핵심 선수" meta="평점(OVR) TOP 5" right={<OvrGuide />} />
          <div className="stars-row">
            {ov.stars.map((st, i) => {
              const tt = tier(st.ovr);
              return (
                <div className={`star-card hoverable fut ${futTier(st.ovr)}`} key={i} style={{ cursor: "pointer" }}
                  onClick={(e) => peek(e, { name: st.player, club: ov.team, hint: { photo: st.photo, ovr: st.ovr, pos: st.pos, role: st.role, big_match: st.big_match } })}>
                  {st.big_match && <span className="star-bm" title="UCL/UEL 급 무대 검증">⚡</span>}
                  {st.photo ? <Photo src={st.photo} alt="" /> : <span className="star-ph" />}
                  <div className="star-ovr" style={{ color: tt.light }} title={`OVR ${st.ovr} · ${tt.ko}`}>
                    {st.ovr}<TrendArrow t={st.trend} ovr={st.ovr} />
                  </div>
                  <div className="star-name">{st.player}</div>
                  <div className="star-meta">{st.pos}</div>
                  <FormPair season={st.form} recent={st.form_recent} n={st.recent_n} sm />
                  <div className="star-ga">{st.goals}G {st.assists}A</div>
                  {st.role && <span className={"role-tag sm " + roleClass(st.role)}>{st.role}</span>}
                </div>
              );
            })}
          </div>
        </div>
      );
  const extra = (
    <>
      {/* 팀 정체성 — 감독 전술 블렌드 · 영입 성향 · 예산 */}
      <IdentityCard team={ov.team} league={ov.league} accent={accent} />
      {/* 스쿼드 연령 구조 — POT(잠재력) 숫자는 쓰지 않는다: 25/26→26/27 검증에서 예측 성장 +8.2 · 실제 +2.2, 도달 10%(2026-11-05) */}
      <RatingsBoard ov={ov} accent={accent} />
      {/* 팀 리더 */}
      {ov.leaders.length > 0 && (
        <div className="card" style={{ marginTop: 16 }}>
          <SectionHead title="TEAM LEADERS"
            kr={`부문별 1위${ov.leaders_asof ? ` · ${Number(ov.leaders_asof.slice(5, 7))}/${Number(ov.leaders_asof.slice(8, 10))} 기준` : ""}`}
            info={ov.leaders_asof ? <p>골·도움은 {Number(ov.leaders_asof.slice(5, 7))}/{Number(ov.leaders_asof.slice(8, 10))} 경기까지 반영됩니다.</p> : undefined} />
          <div className="leaders-row">
            {ov.leaders.map((ld, i) => (
              <div className="leader peekable" key={i}
                onClick={(e) => peek(e, { name: ld.player, club: ov.team, hint: { photo: ld.photo } })}>
                <div className="leader-lbl" style={{ color: accent }}>{ld.label}</div>
                {ld.photo ? <Photo src={ld.photo} alt="" /> : <span className="leader-ph" />}
                <div className="leader-name">{surname(ld.player)}</div>
                <div className="leader-val teko">{ld.value}</div>
              </div>
            ))}
          </div>
        </div>
      )}
      {/* 부상 + 이적 2열 */}
      <div className="grid" style={{ marginTop: 16 }}>
        <div className="card">
          <SectionHead title="INJURIES" kr="현재 부상자" meta={`${ov.injuries.length}명`} />
          <div className="tf2-list">
            {ov.injuries.map((x, i) => (
              <div className="tf2-row peekable" key={i}
                onClick={(e) => peek(e, { name: x.player, club: ov.team, hint: { photo: x.photo, pos: x.pos } })}>
                {x.photo ? <Photo className="tf2-photo" src={x.photo} alt="" /> : <span className="tf2-photo ph" />}
                <div className="tf2-info">
                  <div className="tf2-name">{x.player}</div>
                  <div className="tf2-meta">{x.pos ? `${x.pos} · ` : ""}{x.injury || "부상"}
                    {x.source === "fotmob" && <span className="inj-src" title="FotMob 다음 경기 결장 명단·경기 중 부상 교체 — Transfermarkt 보다 빨리 반영">FotMob</span>}</div>
                </div>
                <span className="inj-until">{/^\d{2}\/\d{2}\/\d{4}$/.test(x.until || "") ? `~${x.until.slice(0, 5)}` : (x.until || "?")}</span>
              </div>
            ))}
            {ov.injuries.length === 0 && <div className="mgr-meta">부상자 없음 ✓</div>}
          </div>
          {(ov.injury_returns ?? []).length > 0 && (
            <p className="sp5-note">
              복귀: {ov.injury_returns!.map((r) => `${titleCase(r.player)} ${r.date.slice(5).replace("-", "/")}`).join(" · ")}
              <Info label="복귀 판정"><p>Transfermarkt 부상 목록은 갱신이 늦어, 부상 시작 뒤 실제로 선발·교체 출전한 선수는 복귀로 봅니다(날짜 = 그 출전).</p></Info>
            </p>
          )}
        </div>

        <div className="card">
          <SectionHead title="TRANSFERS" kr="이적 In / Out" />
          <div className="tf-list">
            {ov.transfers.in.slice(0, 4).map((x, i) => (
              <div key={"i" + i} className="tf-row tf-in peekable"
                onClick={(e) => peek(e, { name: x.player, club: ov.team, hint: { pos: x.pos } })}>
                <span className="tf-ar">▲</span><span className="tf-name">{x.player}</span>
                <span className="tf-pos">{x.pos}</span><span className="tf-fee">{feeLabel(x.fee_eur, x.fee_text)}</span>
              </div>
            ))}
            {ov.transfers.out.slice(0, 3).map((x, i) => (
              <div key={"o" + i} className="tf-row tf-out peekable"
                onClick={(e) => peek(e, { name: x.player, hint: { pos: x.pos } })}>
                <span className="tf-ar">▼</span><span className="tf-name">{x.player}</span>
                <span className="tf-pos">{x.pos}</span><span className="tf-fee">{feeLabel(x.fee_eur, x.fee_text)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
  const lineup = <LineupBoard team={ov.team} accent={accent} departed={ov.departed} />;
  const captain = <CaptainBoard team={ov.team} accent={accent} />;
  if (blend) return <Overview2 ov={ov} season={season} accent={accent} form={heroForm} liveRow={lr}
    pin={<PinButton team={ov.team} league={ov.league} logo={ov.logo} />} parts={{ ticker, strength, profile, scoring, manager, club, stars, extra, lineup, captain }} />;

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
      {more && extra}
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
