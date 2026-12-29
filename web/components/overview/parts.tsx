"use client";
import type { Overview, TeamRecordRow, TeamSeason } from "@/lib/api";
import { feeLabel, fmtEur } from "@/lib/api";
import { leagueSeasonLabel } from "@/lib/leagues";
import { ovrMeaning, rankMeaning, absenceWord, untilText, type Absence } from "@/lib/meaning";
import { surname, titleCase } from "@/lib/names";
import { tier, hexA, roleClass, futTier } from "@/lib/ui";
import { SusCard } from "../AbsenceMark";
import CaptainBoard from "../CaptainBoard";
import Clamp from "../Clamp";
import FormPair from "../FormPair";
import IdentityCard from "../IdentityCard";
import Info from "../Info";
import LineupBoard from "../LineupBoard";
import { MeaningTag } from "../Meaning";
import OvrGuide from "../OvrGuide";
import type { usePeek } from "../PlayerPeek";
import Radar from "../Radar";
import RatingsBoard from "../RatingsBoard";
import SectionHead from "../SectionHead";
import { Skel } from "../Skeleton";
import { GoalMixCompare, SeasonProfile } from "../TeamSeason";
import TransferTicker from "../TransferTicker";
import { TrendArrow } from "../Trend";
import Photo from "../v2/Photo";
import WindowCard from "../WindowCard";

// 팀 화면 조각 — 1.0 Overview 와 2.0 의 각 탭(Overview·Squad·Analytics·Recruit)이 같은 조각을 쓴다.
function repStars(rank?: number | null): string {
  if (!rank) return "★★★☆☆";
  const n = rank <= 2 ? 5 : rank <= 6 ? 4 : rank <= 11 ? 3 : rank <= 16 ? 2 : 1;
  return "★".repeat(n) + "☆".repeat(5 - n);
}

export function Delta({ d }: { d?: number }) {
  if (!d) return null;
  const up = d > 0;
  return (
    <span className="delta" style={{ color: up ? "#4fc27f" : "#e07070" }} title="이번 이적시장 반영 변화">
      {up ? "▲" : "▼"}{Math.abs(d)}
    </span>
  );
}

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

export function overviewParts({ ov, accent, season, peek }: { ov: Overview; accent: string; season: TeamSeason | null | undefined; peek: ReturnType<typeof usePeek> }) {
  const info = ov.info || {}, snap = ov.snapshot;
  const ticker = ov.window?.is_open
        ? <WindowCard team={ov.team} league={ov.league} w={ov.window} tin={ov.transfers.in} tout={ov.transfers.out} accent={accent} />
        : <TransferTicker tin={ov.transfers.in} tout={ov.transfers.out} accent={accent} label={`${leagueSeasonLabel(ov.league, ov.data_season)} 이적`} />;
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
                <div data-holo className={`star-card hoverable fut ${futTier(st.ovr)}`} key={i} style={{ cursor: "pointer" }}
                  onClick={(e) => peek(e, { name: st.player, club: ov.team, hint: { photo: st.photo, ovr: st.ovr, pos: st.pos, role: st.role, big_match: st.big_match } })}>
                  {st.big_match && <span className="star-bm" title="UCL/UEL 급 무대 검증">⚡</span>}
                  {st.photo ? <Photo src={st.photo} alt="" /> : <span className="star-ph" />}
                  <div className="star-ovr" style={{ color: tt.light }} title={`OVR ${st.ovr} · ${tt.ko}`}>
                    {st.ovr}<TrendArrow t={st.trend} ovr={st.ovr} />
                  </div>
                  <div className="star-name"><span className="nm-f">{st.player}</span><span className="nm-s">{surname(st.player)}</span></div>
                  <div className="star-meta">{st.pos}</div>
                  <FormPair season={st.form} recent={st.form_recent} n={st.recent_n} sm />
                  <div className="star-ga">{st.pos === "GK" && !st.goals && !st.assists ? "골키퍼" : `${st.goals}G ${st.assists}A`}</div>
                  {st.role && <span className={"role-tag sm " + roleClass(st.role)}>{st.role}</span>}
                  <i className="hl" aria-hidden />
                </div>
              );
            })}
          </div>
        </div>
      );
  const identity = <IdentityCard team={ov.team} league={ov.league} accent={accent} />;
  // 스쿼드 연령 구조 — POT(잠재력) 숫자는 쓰지 않는다: 25/26→26/27 검증에서 예측 성장 +8.2 · 실제 +2.2, 도달 10%(2026-11-05)
  const age = <RatingsBoard ov={ov} accent={accent} />;
  const leaders = ov.leaders.length > 0 && (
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
      );
  const injuries = (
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
                <span className="inj-until">{untilText(x.until) || "복귀 시점 미정"}</span>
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
  );
  const transfers = (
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
  );
  const lineup = <LineupBoard team={ov.team} accent={accent} departed={ov.departed} />;
  const captain = <CaptainBoard team={ov.team} accent={accent} />;
  return { ticker, strength, profile, scoring, manager, club, stars, identity, age, leaders, injuries, transfers, lineup, captain };
}
