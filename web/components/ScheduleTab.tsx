"use client";
import { ppgMeaning } from "@/lib/meaning";
import { MeaningTag } from "./Meaning";
import { useEffect, useMemo, useState } from "react";
import { activeLeague, getSchedule, getMatch, getTeamFixtures, type Schedule, type MatchDetail, type Match, type Fixture } from "@/lib/api";
import { useMatchPreview } from "@/lib/matchPreview";
import { nextIndex, noResult } from "@/lib/kst";
import { compEnKo } from "@/lib/match";
import { leagueSeasonLabel } from "@/lib/leagues";
import { ReviewSections } from "./MatchReview";
import Pitch from "./Pitch";
import IntlBreak from "./IntlBreak";
import { usePeek } from "./PlayerPeek";
import { Skel, SkelPitch, SkelRows } from "./Skeleton";
import Info from "./Info";

export const seasonLabel = (s: string) => (s ? leagueSeasonLabel(activeLeague(), s.slice(2, 4) + "/" + s.slice(7, 9)) : "");      // MLS = 2026
// 대회 배지 색
const COMP_STYLE: Record<string, string> = {
  "리그": "#8aa0b8", "챔피언스리그": "#5b8def", "유로파리그": "#e08a3c",
  "컨퍼런스리그": "#4fc27f", "FA컵": "#b98cd8", "EFL컵": "#c98a8a", "코파델레이": "#d8b34e",
};
export const compColor = (c: string) => COMP_STYLE[c] || "#8aa0b8";

// 예정 경기 — 예측 3출처(팬·모델·Elo) 한눈에 + 프리뷰 서랍 열기. 예전엔 '라인업은 경기 후 제공' 한 줄뿐이었다
function UpcomingPreview({ team, match, accent }: { team: string; match: Match; accent: string }) {
  const [fx, setFx] = useState<Fixture | null | undefined>(undefined);
  const preview = useMatchPreview();
  useEffect(() => {
    let a = true; setFx(undefined);
    getTeamFixtures(team, undefined, 8).then((d) => a && setFx(d.next.find((f) => f.event_id === match.event_id) ?? null)).catch(() => a && setFx(null));
    return () => { a = false; };
  }, [team, match.event_id]);
  if (fx === undefined) return <div style={{ padding: 20 }}><Skel h={16} w="60%" /></div>;
  if (!fx) return <div className="mgr-meta" style={{ padding: 20 }}>프리뷰는 1~2주 전 공개</div>;
  const home = fx.home.team === team;
  const rows: [string, { h: number; d: number; a: number } | undefined | null][] = [["FANS", fx.fans], ["MODEL", fx.model], ["ELO", fx.elo]];
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <div className="scd-prev">
      <div className="scd-prev-h"><b>PREVIEW</b><span>{fx.kst} · {home ? "홈" : "원정"} · 승/무/패</span></div>
      {rows.filter(([, p]) => p).map(([k, p]) => {
        const w = home ? p!.h : p!.a, l = home ? p!.a : p!.h;
        return (
          <div className="scd-prev-r" key={k}>
            <em>{k}</em>
            <span className="scd-prev-bar"><i style={{ width: pct(w), background: accent }} /><i style={{ width: pct(p!.d), background: "var(--line-strong)" }} /><i style={{ width: pct(l), background: "#8a94a8" }} /></span>
            <span className="scd-prev-v">{pct(w)} · {pct(p!.d)} · {pct(l)}</span>
          </div>
        );
      })}
      {fx.model?.score && <p className="scd-prev-note">모델 예상 스코어 {fx.model.score}</p>}
      {preview && <button className="scd-prev-open" onClick={() => preview(fx)}>프리뷰 열기 →</button>}
    </div>
  );
}

function MatchDetailView({ team, match, accent }: { team: string; match: Match; accent: string }) {
  const [d, setD] = useState<MatchDetail | null>(null);
  const peek = usePeek();
  useEffect(() => {
    let a = true; setD(null);
    if (match.event_id && match.has_lineup) getMatch(team, match.event_id).then((x) => a && setD(x)).catch(() => {});
    return () => { a = false; };
  }, [team, match.event_id, match.has_lineup]);

  const resColor = match.result === "W" ? "#1f8a4c" : match.result === "L" ? "#a5202f" : "#5a6270";
  return (
    <div className="card sc-detail">
      <div className="scd-head" style={{ background: `linear-gradient(120deg, ${accent}33, transparent)` }}>
        <div>
          <div className="scd-gw">
            <span className="comp-badge" title={match.comp} style={{ color: compColor(match.comp), borderColor: compColor(match.comp) + "66" }}>{compEnKo(match.comp, activeLeague())}</span>
            {match.kst ?? match.date} · {match.home_away === "H" ? "홈" : "원정"}
          </div>
          <div className="scd-opp">vs {match.opponent}</div>
        </div>
        <div className="scd-score" style={{ color: match.status === "completed" ? resColor : "#8a93a3" }}>
          {match.status === "completed" ? (match.score || "—") : noResult(match) ? "결과 미수집" : "예정"}
          <span>{match.result === "W" ? "승" : match.result === "L" ? "패" : match.result === "D" ? "무" : ""}</span>
        </div>
        {match.formation && <div className="scd-form">{match.formation}</div>}
      </div>
      {match.status !== "completed" ? (
        <UpcomingPreview team={team} match={match} accent={accent} />
      ) : !match.has_lineup ? (
        <div className="mgr-meta" style={{ padding: 20 }}>라인업 없음</div>
      ) : !d ? (
        <SkelPitch />
      ) : (
        <div className="scd-body">
          <Pitch placements={d.placements} formation={d.formation} accent={accent} idKey={`m${match.event_id}`} team={team} />
          <div className="scd-side">
            {d.subs.length > 0 ? (
              <>
                <div className="scd-sub-title">교체 · {d.subs.length}</div>
                {d.subs.map((s, i) => (
                  <div className="scd-sub" key={i}>
                    <span className="scd-min">{s.minute}</span>
                    <span className="scd-in peekable" onClick={(e) => peek(e, { name: s.player_in, club: team })}>▲ {s.player_in}</span>
                    <span className="scd-out peekable" onClick={(e) => peek(e, { name: s.player_out, club: team })}>▼ {s.player_out}</span>
                  </div>
                ))}
              </>
            ) : (
              <>
                <div className="scd-sub-title">벤치 · {d.bench.length}</div>
                {d.bench.map((b, i) => <div className="scd-bench peekable" key={i} onClick={(e) => peek(e, { name: b, club: team })}>{b}</div>)}
              </>
            )}
          </div>
        </div>
      )}
      {/* 경기 리뷰(헤드라인·요약·타임라인·기록 비교) — 홈·매치 서랍과 같은 /api/review */}
      {match.status === "completed" && match.event_id && (
        <div className="pv-body scd-review">
          {/* hc/ac = 홈/원정 색 — 원정 경기면 우리 색이 원정 쪽이어야 한다(예전엔 늘 홈에 칠해 상대 팀이 우리 색이었다) */}
          <ReviewSections m={asFixture(team, match, accent)} inPlay={false}
            hc={match.home_away === "H" ? accent : "#8a94a8"} ac={match.home_away === "H" ? "#8a94a8" : accent} />
        </div>
      )}
    </div>
  );
}

// 일정 행 → 리뷰 컴포넌트가 쓰는 최소 Fixture(팀 이름·로고만 필요)
export function asFixture(team: string, m: Match, color: string): Fixture {
  const me = { team, league: null, rank: null, points: null, logo: "", color, ovr: null, form: [] as string[] };
  const op = { team: m.opponent, league: null, rank: null, points: null, logo: m.opp_logo, color: "#8a94a8", ovr: null, form: [] as string[] };
  const [home, away] = m.home_away === "H" ? [me, op] : [op, me];
  return { event_id: m.event_id, comp_code: "", comp: m.comp, kickoff: "", kst: "", date: m.date, d_day: -1, home, away, big: 0, tags: [] };
}

export default function ScheduleTab({ team, accent }: { team: string; accent: string }) {
  const [data, setData] = useState<Schedule | null>(null);
  const [season, setSeason] = useState<string>("");
  const [comp, setComp] = useState<string>("전체");
  const [sel, setSel] = useState<number>(-1);

  useEffect(() => {
    let a = true; setData(null); setSel(-1); setComp("전체");
    getSchedule(team, season).then((d) => {
      if (!a) return;
      setData(d);
      // 치러진 마지막 경기 선택, 없으면(예정 시즌) 첫 경기
      const played = d.matches.map((m, i) => ({ m, i })).filter((x) => x.m.status === "completed");
      setSel(played.length ? played[played.length - 1].i : (d.matches.length ? 0 : -1));
    }).catch(() => {});
    return () => { a = false; };
  }, [team, season]);
  if (!data) return (
    <div className="skel-wrap">
      <Skel h={64} r={13} style={{ marginBottom: 14 }} />
      <div className="skel-grid" style={{ gridTemplateColumns: "1fr 1.1fr" }}>
        <SkelRows n={10} h={36} />
        <Skel h={420} r={16} />
      </div>
    </div>
  );

  const comps = Array.from(new Set(data.matches.map((m) => m.comp)));
  const shown = data.matches.map((m, i) => ({ m, i })).filter((x) => comp === "전체" || x.m.comp === comp);
  const nextIdx = nextIndex(data.matches);
  // 요약·PPG 는 대회 필터를 따른다 — 전 대회를 섞은 PPG 에 리그 기준 이름표(우승권·강등권)가 붙던 것(2026-10-20 점검)
  const played = shown.map((x) => x.m).filter((m) => m.status === "completed");
  const leagueOnly = comp === "리그";
  const w = played.filter((m) => m.result === "W").length;
  const dd = played.filter((m) => m.result === "D").length;
  const l = played.filter((m) => m.result === "L").length;
  const ppg = played.length ? ((w * 3 + dd) / played.length).toFixed(2) : "-";
  const upcoming = shown.filter((x) => x.m.status !== "completed" && !noResult(x.m)).length;

  return (
    <div className="fade">
      {/* 시즌 토글 */}
      {data.seasons.length > 1 && (
        <div className="season-toggle">
          {data.seasons.map((s) => (
            <button key={s} className={`seg${(data.season === s) ? " active" : ""}`}
              onClick={() => setSeason(s)}
              style={data.season === s ? { background: accent, color: "#0b0f17" } : undefined}>{seasonLabel(s)}</button>
          ))}
        </div>
      )}

      <div className="stat-strip" style={{ marginTop: 10, gridTemplateColumns: "repeat(5,1fr)" }}>
        {played.length > 0 ? (
          <>
            <div className="stat"><div className="v">{played.length}</div><div className="l">Played</div></div>
            <div className="stat"><div className="v" style={{ color: "#4fc27f" }}>{w}</div><div className="l">Won</div></div>
            <div className="stat"><div className="v" style={{ color: "#9aa4b4" }}>{dd}</div><div className="l">Drawn</div></div>
            <div className="stat"><div className="v" style={{ color: "#e07070" }}>{l}</div><div className="l">Lost</div></div>
            <div className="stat">
              <div className="v" style={{ color: ppg === "-" || !leagueOnly ? accent : ppgMeaning(Number(ppg)).c }}>{ppg}</div>
              <div className="l">PPG{comp === "전체" ? " · 전 대회" : ""}{ppg !== "-" && leagueOnly && <> <MeaningTag m={ppgMeaning(Number(ppg))} sm /></>}
                <Info label="PPG 설명"><p><b>PPG</b> = 경기당 승점(이 목록의 끝난 경기, 0~3).</p><p className="muted">38경기 환산 2.2 ≈ 우승권 · 1.75 ≈ 유럽권 · 1.0 ≈ 강등권. 등급 표시는 리그 경기만 골랐을 때 붙습니다.</p></Info></div>
            </div>
          </>
        ) : (
          <>
            <div className="stat"><div className="v" style={{ color: accent }}>{data.matches.length}</div><div className="l">예정 경기</div></div>
            <div className="stat" style={{ gridColumn: "span 4", textAlign: "left", paddingLeft: 14 }}>
              <div className="l" style={{ marginBottom: 4 }}>{seasonLabel(data.season)} 시즌 · 대회별</div>
              <div className="v" style={{ fontSize: "var(--t3)" }}>
                {comps.map((c) => <span key={c} className="comp-badge" title={c} style={{ color: compColor(c), borderColor: compColor(c) + "66", marginRight: 6 }}>{compEnKo(c, activeLeague())} {data.matches.filter((m) => m.comp === c).length}</span>)}
              </div>
            </div>
          </>
        )}
      </div>

      {/* 대회 필터 */}
      <div className="comp-filter">
        {["전체", ...comps].map((c) => (
          <button key={c} className={`comp-pill${comp === c ? " active" : ""}`} onClick={() => { setComp(c); setSel(-1); }}
            style={comp === c ? { background: accent, color: "#0b0f17", borderColor: accent } : { borderColor: c === "전체" ? "var(--line)" : compColor(c) + "55" }}>
            {c === "전체" ? "ALL" : compEnKo(c, activeLeague())}{c !== "전체" ? ` ${data.matches.filter((m) => m.comp === c).length}` : ""}
          </button>
        ))}
      </div>

      <div className="sched-layout">
        <div className="card sched-list-card">
          <h3>{shown.length} Matches{comp !== "전체" ? ` · ${compEnKo(comp, activeLeague())}` : ""}</h3>
          <div className="sched-list">
            {shown.map(({ m, i }) => (
              <button className={`sched-row${sel === i ? " active" : ""}${i === nextIdx ? " next" : ""}`} key={i} onClick={() => setSel(i)}
                style={sel === i ? { background: `${accent}22` } : undefined}>
                <span className="sc-comp" style={{ background: compColor(m.comp) }} title={m.comp} />
                <span className="sc-date">{m.kst ?? m.date.slice(5)}</span>
                <span className={`sc-ha ${m.home_away === "H" ? "h" : "a"}`}>{m.home_away}</span>
                {m.opp_logo ? <img className="sc-logo" src={m.opp_logo} alt="" /> : <span className="sc-logo" />}
                <span className="sc-opp">{m.opponent}{i === nextIdx && <em className="sc-next">다음 경기</em>}</span>
                <span className="sc-score">{m.status === "completed" ? (m.score || "—") : <em className="sc-vs">vs</em>}</span>
                {/* 결과는 W/D/L 만 — 예전엔 API 의 'nan' 이 그대로 찍혔다 */}
                {["W", "D", "L"].includes(m.result)
                  ? <span className={`sc-res ${m.result}`}>{m.result}</span>
                  : <span className="sc-res upcoming">·</span>}
              </button>
            ))}
          </div>
        </div>
        {sel >= 0 && data.matches[sel] && <MatchDetailView team={team} match={data.matches[sel]} accent={accent} />}
      </div>
      {/* 다음 A매치 기간·소집 선수 — 현재 시즌을 볼 때만 */}
      {(!data.seasons.length || data.season === data.seasons[0]) && <IntlBreak team={team} />}
    </div>
  );
}
