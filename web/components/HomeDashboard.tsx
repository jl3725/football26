"use client";
import dynamic from "next/dynamic";
import { dLabel, windowInfo } from "@/lib/window";
import { useEffect, useState, type ReactNode } from "react";
import { feeLabel, getHome, getIntlHub, getLeagueLab, type Fixture, type Home, type LeagueLab } from "@/lib/api";
import LeagueFocus from "./LeagueFocus";
import { ResultsTicker, WatchGrid } from "./HubPulse";
import { MatchRecap } from "./MatchReview";
import International from "./International";
import AllDashboard from "./AllDashboard";
import { Skel, SkelCards } from "./Skeleton";
import { phaseOf, seasonStatusText } from "@/lib/season";
import LeagueFixtures from "./LeagueFixtures";
import Jump from "./blend/Jump";
import SectionHead from "./SectionHead";
import Info from "./Info";
import WeeklyDigest from "./WeeklyDigest";
import { LEAGUES_ACTIVE, leagueSeasonLabel } from "@/lib/leagues";
import { liftHex } from "@/lib/match";
import { TONE } from "@/lib/meaning";
import { mgrName, outletName } from "@/lib/names";
import { keepTrying, retryOnce } from "@/lib/retry";
import { zoneNote, zoneOf } from "@/lib/zones";
import LeagueMap from "./LeagueMap";
import LeagueLauncher from "./LeagueLauncher";
import Photo from "./v2/Photo";
import WindowMap from "./window/WindowMap";

const DeadlineDay = dynamic(() => import("./deadline/DeadlineDay"), { ssr: false });   // 마감 며칠만 쓰는 화면 — 평소 홈 첫 화면에 싣지 않는다

const ESPN_CODE: Record<string, string> = Object.fromEntries(LEAGUES_ACTIVE.map((l) => [l.key, l.espn]));
const eurM = (v: number) => (v >= 1e9 ? `€${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `€${Math.round(v / 1e6)}M` : v > 0 ? `€${Math.round(v / 1e3)}K` : "€0");

// 선두 세 팀 — 가운데 1위, 왼쪽 2위, 오른쪽 3위. 단 높이 = 승점 차이가 아니라 순위(승점은 숫자로)
function Podium({ rows, onPick }: { rows: Home["standings"]; onPick: (t: string) => void }) {
  return (
    <ol className="hx-pod" aria-label="선두 세 팀">
      {[1, 0, 2].map((k) => rows[k]).map((t) => (
        <li key={t.name} data-r={t.rank} style={{ ["--c" as string]: liftHex(t.color) }}>
          <button type="button" onClick={() => onPick(t.name)} title={`${t.name} 팀 화면`}>
            {t.logo && <img src={t.logo} alt="" />}
            <b>{t.name}</b>
            <span><i>{t.rank}</i>{t.points}<em>PTS</em></span>
          </button>
        </li>
      ))}
    </ol>
  );
}

// 섹션 머리 — 영어 제목 + 작은 한글 보조(디자인 v5 공통형)
function Sec({ en, kr, right, id }: { en: string; kr: string; accent?: string; right?: ReactNode; id?: string }) {
  return <SectionHead id={id} title={en} kr={kr} right={right} />;
}
// 리그 홈 길잡이(blend/Jump) — 화면에 있는 구획만 놓인 순서대로 나온다. lh-market 은 이적 지도, lh-table·lh-xi 는 LeagueFocus 머리
const JUMP: [string, string, string][] = [["lh-week", "THIS WEEK", "이번 주"], ["lh-market", "MARKET", "이적"], ["lh-recap", "RECAP", "리뷰"], ["lh-digest", "DIGEST", "주간 요약"], ["lh-table", "STANDINGS", "순위"],
  ["lh-xi", "PLAYERS", "선수"], ["lh-wire", "WIRE", "속보"], ["lh-signals", "SIGNALS", "감지"], ["lh-news", "NEWS", "뉴스"]];

type LeagueOpt = { key: string; label: string };
// 이적 속보 단계(뉴스 이적 분류 — 관심 · 협상 · 합의 · 완료)
const WIRE_KO: Record<string, string> = { done: "완료", agreed: "합의", terms: "개인 합의", talks: "협상", rumor: "루머" };

// 결과 파일에 아직 없는 최근·오늘 리그 경기(lab.pending) → 방금 끝난(FT) 경기를 MATCH RECAP 에 바로 올리기 위한 Fixture
function pendingFixtures(lab: LeagueLab, league: string): Fixture[] {
  const row = (n: string) => (lab.table ?? []).find((t) => t.team === n);
  const side = (n: string) => {
    const t = row(n);
    return { team: n, league, rank: t?.rank ?? null, points: t?.points ?? null, logo: t?.logo ?? "", color: "", ovr: t?.ovr ?? null, form: t?.form ?? [] };
  };
  return Object.entries(lab.pending ?? {}).map(([id, p]) => ({
    event_id: id, comp_code: ESPN_CODE[league] ?? "", comp: "", kickoff: "", kst: "", date: "", d_day: 0,
    home: side(p.home), away: side(p.away), big: 0, tags: [],
  }));
}

export default function HomeDashboard({ accent, onPickTeam, onPickLeagueTeam, leagueLabel = "EPL",
  league = "EPL", onLeague, view, onView, initialIntlComp }: {
  accent: string; onPickTeam: (t: string) => void; onPickLeagueTeam?: (t: string, league?: string, tab?: string) => void;
  leagueLabel?: string; league?: string; leagues?: LeagueOpt[]; onLeague?: (l: string) => void;
  view?: "all" | "league" | "INTL"; onView?: (v: "all" | "league" | "INTL") => void;   // 페이지가 주소와 함께 관리
  initialIntlComp?: string;
}) {
  const [h, setH] = useState<Home | null>(null), [wireMore, setWireMore] = useState(false), [sigMore, setSigMore] = useState(false);
  const [bad, setBad] = useState(false), [again, setAgain] = useState(0);       // 두 번 받아도 실패 — 회색 자리표시 대신 '다시 시도'
  const [own, setOwn] = useState<"all" | "league" | "INTL">("all");   // 전체 · 리그 홈 · 국가대표(페이지가 안 넘기면 자체 상태)
  const comp = view ?? own;
  const setComp = (v: "all" | "league" | "INTL") => { setOwn(v); onView?.(v); };
  // 국가대표 불빛 — 대회 진행·A매치 기간 중이면 초록(깜빡임), 14일 안이면 노랑, 아니면 끔(끝난 월드컵에 초록이 켜져 있던 것)
  const [intlState, setIntlState] = useState<"live" | "soon" | "none">("none");
  useEffect(() => { let a = true; getIntlHub().then((h) => a && setIntlState(h.status)).catch(() => {}); return () => { a = false; }; }, []);
  const [lab, setLab] = useState<LeagueLab | null>(null);              // 리그 분석 랩(결과·주목할 매치·순위표·베스트 XI …)
  // leagueLabel 변경(리그 전환) 시 재조회 — getHome 은 모듈 활성리그(_league) 사용
  useEffect(() => { let a = true; setH(null); setBad(false); retryOnce(() => getHome(), 8000).then((d) => a && setH(d)).catch(() => a && setBad(true)); return () => { a = false; }; }, [leagueLabel, again]);
  useEffect(() => {
    if (comp !== "league") return;
    let a = true; setLab(null);
    keepTrying(() => getLeagueLab(league), () => a).then((d) => a && setLab(d)).catch(() => {});
    return () => { a = false; };
  }, [league, comp, again]);

  // 리그 고르기 — 전체 홈은 리그 지도(LeagueMap), 리그 홈·국가대표는 접는 런처(LeagueLauncher). 예전엔 리그 탭 15개가
  // 한 줄이라 잘리고 위계가 안 보였다(2026-10-22 사용자와 기획).
  const pickTL = onPickLeagueTeam ?? ((t: string) => onPickTeam(t));
  const goLeague = (k: string) => { setComp("league"); onLeague?.(k); };
  const intlBtn = (
    <button className={`wc intl-${intlState}${comp === "INTL" ? " active" : ""}`} onClick={() => setComp("INTL")}
      title={intlState === "live" ? "국가대표 — 대회·A매치 진행 중" : intlState === "soon" ? "국가대표 — 14일 안에 시작" : "국가대표 — 대륙별 대회·A매치"}>
      {intlState !== "none" && <span className="wc-dot" />}INTERNATIONAL</button>
  );
  const seg = (
    <div className="comp-seg">
      <button className={comp === "all" ? "active" : ""} onClick={() => setComp("all")}>전체</button>
      {intlBtn}
    </div>
  );
  const switcher = (
    <LeagueLauncher current={league} view={comp === "INTL" ? "INTL" : "league"} onAll={() => setComp("all")} onPick={goLeague}
      right={<div className="comp-seg">{intlBtn}</div>} />
  );

  if (comp === "all") return (
    <div className="fade home"><AllDashboard accent={accent} onPick={pickTL} switcher={seg}
      leagueMap={<LeagueMap onPick={goLeague} />} /></div>
  );
  if (comp === "INTL") return (
    <div className="fade home"><div className="wc-topbar">{switcher}</div><International accent={accent} onPickTeam={pickTL} initialComp={initialIntlComp} /></div>
  );
  if (!h && bad) return (
    <div className="fade home">
      <div className="wc-topbar">{switcher}</div>
      <div className="nodata-card"><h3>{leagueLabel}</h3><p>서버 응답 없음 — 무료 서버가 깨어나는 데 1~2분</p>
        <button className="loan-more" onClick={() => setAgain((n) => n + 1)}>다시 시도</button></div>
    </div>
  );
  if (!h) return (
    <div className="fade home skel-wrap">
      <div className="wc-topbar">{switcher}</div>
      <Skel h={140} r={18} style={{ marginBottom: 16 }} />
      <SkelCards n={6} />
    </div>
  );

  const nextLabel = h.roster_next?.season_label || h.window.label;
  const inSeason = phaseOf(h.window) === "in_season";
  const deals = h.transfers.top_deals;
  const feat = deals[0];
  const maxNet = Math.max(1, ...h.transfers.net_spend.map((n) => Math.abs(n.net)));
  const from = (c: string) => (/^without club$/i.test(c) ? "무소속" : c);

  // 이적시장 — 창이 열려 있거나 두 주 안에 열리면 경기 다음 자리로 올린다(빼거나 겹쳐 보이지 않게 한 곳에만)
  const hot = ["open", "deadline", "shut", "soon"].includes(windowInfo(h.window)?.phase ?? "");
  const market = (
    <WindowMap key={league} league={league} accent={accent} onPick={onPickTeam}>
      <div className="home-grid">
        <div className="card">
          {feat && (
            <button className="feat" onClick={() => onPickTeam(feat.to)} style={{ ["--tc" as any]: accent }}>
              <div className="feat-tag">최대어</div>
              <div className="feat-row">
                {feat.photo ? <Photo className="feat-photo" src={feat.photo} alt="" />
                  : feat.to_logo && <img className="feat-logo" src={feat.to_logo} alt="" />}
                <div className="feat-mid">
                  <div className="feat-name">{feat.player}</div>
                  <div className="feat-move">{from(feat.from)} <span className="feat-arr">→</span> {feat.to}</div>
                </div>
                <div className="feat-fee teko" style={{ color: accent }}>{feeLabel(feat.fee_eur, feat.fee_text)}</div>
              </div>
            </button>
          )}
          <div className="rows">
            {deals.slice(1, 6).map((d, i) => (
              <button className="row2" key={i} onClick={() => onPickTeam(d.to)}>
                <span className="row2-idx">{i + 2}</span>
                {d.photo ? <Photo className="row2-photo" src={d.photo} alt="" />
                  : d.to_logo ? <img src={d.to_logo} alt="" /> : <span className="ph22" />}
                <div className="row2-mid"><b>{d.player}</b><span>{from(d.from)} → {d.to}</span></div>
                <span className="row2-r teko">{feeLabel(d.fee_eur, d.fee_text)}</span>
              </button>
            ))}
            {deals.length === 0 && <div className="mgr-meta">이번 시즌 영구 이적 없음</div>}
          </div>
        </div>

        <div className="card">
          <div className="card-h">NET SPEND <small>순지출 순위 · 지출 − 수입</small></div>
          <div className="rows">
            {h.transfers.net_spend.slice(0, 7).map((n) => (
              <button className="netx" key={n.team} onClick={() => onPickTeam(n.team)} title={`지출 ${eurM(n.spend)} · 수입 ${eurM(n.income)}`}>
                {n.logo ? <img src={n.logo} alt="" /> : <span className="ph22" />}
                <span className="netx-team">{n.team}</span>
                <span className="netx-track"><span className="netx-fill" style={{ width: `${(Math.abs(n.net) / maxNet) * 100}%`, background: n.net < 0 ? TONE.good.c : accent }} /></span>
                <span className="netx-val teko">{n.net < 0 ? `+${eurM(-n.net)}` : eurM(n.net)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </WindowMap>
  );

  return (
    <div className="fade home">
      {/* ── HERO ── */}
      <div className="hx" style={{ ["--tc" as any]: accent }}>
        <div className="hx-glow" style={{ background: `radial-gradient(60% 120% at 85% 0%, ${accent}44, transparent 70%)` }} />
        {/* 시즌·이적창 상태가 칩·키커·메타 세 번 반복되던 것 → 키커 한 줄(+ⓘ 상세), 칩은 이적시장이 열렸을 때만 */}
        <div className="hx-top">
          {switcher}
          {h.window.is_open && (
            <div className="hx-live">
              <span className="livedot" />
              {`${h.window.label} ${h.window.kr ?? ""} 이적시장 OPEN · ${dLabel(windowInfo(h.window)?.days ?? null)}`}
            </div>
          )}
        </div>

        <div className="hx-cover"><div>
        <div className="hx-kicker">{inSeason ? leagueSeasonLabel(league, h.season) : nextLabel} SEASON
          <Info label="시즌 상태"><p>{seasonStatusText(h.window, leagueSeasonLabel(league, h.season), nextLabel)}</p></Info>
        </div>
        <h1 className="hx-title">{leagueLabel === "EPL" ? "PREMIER LEAGUE" : leagueLabel}</h1>
        </div>{h.standings.length > 2 && <Podium rows={h.standings.slice(0, 3)} onPick={onPickTeam} />}</div>

        <div className="kpis">
          <div className="kpi"><div className="kpi-n teko" style={{ color: accent }}>{eurM(h.kpi.spend)}</div><div className="kpi-l">이적 총지출</div></div>
          <div className="kpi"><div className="kpi-n teko">{h.kpi.deals}</div><div className="kpi-l">영입 · 임대 제외</div></div>
          <div className="kpi"><div className="kpi-n teko">{h.kpi.mgr_changes}</div><div className="kpi-l">감독 교체</div></div>
          <div className="kpi"><div className="kpi-n teko">{h.kpi.injuries}</div><div className="kpi-l">부상·복귀 소식</div></div>
        </div>
      </div>

      <Jump items={JUMP} />

      {lab && <div style={{ marginTop: 18 }}><ResultsTicker results={lab.results ?? []} onPick={(t, lg) => pickTL(t, lg)} comps={[ESPN_CODE[league] ?? ""]} days={7} /></div>}

      {h.window.closing && <DeadlineDay key={league} league={league} onPick={(t, lg) => pickTL(t, lg)} />}

      {/* ── 이번 주 경기(매치 센터) — 시즌 중엔 이적보다 먼저. 빅매치는 강조 카드 + 목록 배지 ── */}
      <LeagueFixtures head={<Sec id="lh-week" en="THIS WEEK" kr="이번 주 경기" accent={accent} />} league={league} accent={accent} onPick={(t, lg) => pickTL(t, lg)} />

      {hot && market}

      {lab && (lab.results ?? []).length > 0 && (
        <>
          <Sec id="lh-recap" en="MATCH RECAP" kr="경기 리뷰" />
          <MatchRecap results={lab.results!} extra={pendingFixtures(lab, league)} />
        </>
      )}

      {lab && (lab.watch ?? []).length > 0 && (
        <>
          <Sec en="MATCHES TO WATCH" kr="주목할 매치" />
          <WatchGrid items={lab.watch!} onPick={(t, lg) => pickTL(t, lg)} />
        </>
      )}

      {/* ── 이번 주에 바뀐 것: 폼 ▲▼ · 부상 변동 · 뉴스 언급 · 루머 · A매치 (규칙 기반 주간 요약) ── */}
      <Sec id="lh-digest" en="WEEKLY DIGEST" kr="이번 주 요약" />
      <WeeklyDigest league={league} />

      {/* ── 리그 집중: 전체 순위표 · 우승 경쟁 · 전력 대비 · 베스트 XI · 득점왕 · 기대값 · 도움왕 · 팀 스타일 · 볼 위닝 · 부상 타격 ── */}
      <Sec en="LEAGUE FOCUS" kr="리그 집중" />
      <LeagueFocus league={league} lab={lab} onPick={(t, lg) => pickTL(t, lg)} full />

      {/* ── 이적 속보 (LIVE 피드) ── */}
      {h.buzz && h.buzz.length > 0 && (
        <>
          <Sec id="lh-wire" en="TRANSFER WIRE" kr="이적 속보" accent={accent}
            right={<span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><span className="wire-live"><span className="wc-dot" />LIVE</span><Info label="이적 속보 기준"><p>최근 2주 안에 서로 다른 매체 2곳 이상이 전했거나, 공식 이적 기록이 있는 소식만.</p><p className="muted">합의·완료는 기사 한 건의 표현이 아니라 여러 보도를 대조한 단계. 이미 그 팀 소속인 선수의 지난 이적 기사는 제외.</p></Info></span>} />
          <div className="card">
            <div className="wire" data-cut={wireMore ? undefined : ""}>
              {h.buzz.slice(0, 12).map((b, i) => (
                <a className="wire-row" key={i} href={b.link || undefined} target="_blank" rel="noreferrer">
                  <span className={`wire-tag ${b.tier === "done" || b.tier === "agreed" ? "agreed" : "rumor"}`}>{WIRE_KO[b.tier] ?? "루머"}</span>
                  <div className="wire-mid">
                    <b>{b.title}</b>
                    <span>{[outletName(b.source), b.published ? b.published.slice(5) : ""].filter(Boolean).join(" · ")}</span>
                  </div>
                </a>
              ))}
            </div>
            {h.buzz.length > 6 && <button className="more5 more5-p" onClick={() => setWireMore((v) => !v)}>{wireMore ? "SHOW LESS" : `SHOW ${Math.min(12, h.buzz.length) - 6} MORE`}</button>}
          </div>
        </>
      )}

      {!hot && market}

      {/* ── 자동 감지 ── */}
      <Sec id="lh-signals" en="LIVE SIGNALS" kr="자동 감지" accent={accent}
        right={<span className="sec-count">{h.signals.length}</span>} />
      <div className="card">
        <div className="sig-grid">
          {h.signals.slice(0, sigMore ? undefined : 8).map((s, i) => (
            <button className={`sigx ${s.tone}`} key={i} onClick={() => s.team && onPickTeam(s.team)}>
              {s.photo
                ? <span className="sigx-av"><Photo src={s.photo} alt="" /><em>{s.icon}</em></span>
                : <span className="sigx-ic">{s.icon}</span>}
              <div className="sigx-mid">
                <b>{s.title}</b>
                <span>{[s.player, s.detail].filter(Boolean).join(" · ")}</span>
              </div>
              {s.logo && <img className="sigx-logo" src={s.logo} alt="" />}
            </button>
          ))}
        </div>
        {h.signals.length > 8 && <button className="more5" onClick={() => setSigMore((v) => !v)}>{sigMore ? "SHOW LESS" : `SHOW ${h.signals.length - 8} MORE`}</button>}
      </div>

      {/* ── 감독 교체 ── */}
      {h.manager_changes.length > 0 && (
        <>
          <Sec en="THE DUGOUT" kr="감독 교체" accent={accent}
            right={<span className="sec-count">{h.manager_changes.length}</span>} />
          <div className="mgr-rail">
            {h.manager_changes.map((c, i) => (
              <button className="mgx" key={i} onClick={() => onPickTeam(c.team)}>
                {c.photo ? <Photo className="mgx-photo" src={c.photo} alt="" /> : <span className="mgx-ph" />}
                {c.logo && <img className="mgx-logo" src={c.logo} alt="" />}
                <div className="mgx-name">{mgrName(c.current)}</div>
                <div className="mgx-prev">
                  {c.previous_photo && <Photo className="mgx-prev-photo" src={c.previous_photo} alt="" />}
                  ← {mgrName(c.previous)}
                </div>
                <div className="mgx-meta">{[c.formation, c.changed_at].filter(Boolean).join(" · ")}</div>
              </button>
            ))}
          </div>
        </>
      )}

      {/* ── 뉴스 · 순위 ── */}
      <Sec id="lh-news" en="LATEST" kr="뉴스 · 승격·강등" accent={accent} />
      <div className="home-grid">
        <div className="card">
          <div className="card-h">HEADLINES <small>헤드라인</small></div>
          <div className="rows">
            {h.news.length === 0 && <div className="mgr-meta">뉴스 없음</div>}
            {h.news.slice(0, 6).map((n, i) => (
              <a className="newx" key={i} href={n.link || undefined} target="_blank" rel="noreferrer">
                {n.image ? <img src={n.image} alt="" /> : n.logo ? <img className="newx-c" src={n.logo} alt="" /> : <span className="newx-ph" />}
                <div className="newx-mid"><b>{n.headline}</b><span>{[n.team, outletName(n.source)].filter(Boolean).join(" · ")}</span></div>
              </a>
            ))}
          </div>
        </div>

        {/* 시즌 중엔 다음 시즌 승격·강등이 비어 있다 — 지금 강등권 3팀과 잔류선까지 승점 차로(2026-10-20 점검) */}
        {(h.roster_next?.promoted?.length || h.roster_next?.relegated?.length) ? (
          <div className="card">
            <div className="card-h">UP / DOWN <small>승격 · 강등</small></div>
            <div className="stx-foot" style={{ marginTop: 0 }}>
              {nextLabel} 승격 <b style={{ color: "#4fc27f" }}>{h.roster_next?.promoted?.join(", ") || "-"}</b>
              <br />강등 <b style={{ color: "#e0556b" }}>{h.roster_next?.relegated?.join(", ") || "-"}</b>
            </div>
          </div>
        ) : (() => {
          const tb = [...(lab?.table ?? [])].sort((a, b) => a.rank - b.rank), at = (t: { rank: number }) => zoneOf(league, t.rank, tb.length)?.kind;
          const low = tb.filter((t) => at(t) === "rel" || at(t) === "rpo"), safe = tb[tb.length - low.length - 1];     // 잔류 마지노선 = 강등권(플레이오프 포함) 바로 위. MLS 는 강등이 없다
          if (!low.length || !safe) return null;
          return (
            <div className="card">
              <div className="card-h">RELEGATION <small>지금 강등권</small></div>
              <div className="rows">
                {low.map((t) => (
                  <div className="stx-foot" key={t.team} style={{ marginTop: 0, display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span>{t.rank}위 <b style={{ color: "#e0556b" }}>{t.team}</b> {t.points}점{at(t) === "rpo" ? " · 강등 PO" : ""}</span>
                    <span>잔류선({safe.team} {safe.points}점)까지 {Math.max(0, safe.points - t.points)}점</span>
                  </div>
                ))}
                {zoneNote(league) && <div className="mgr-meta">{zoneNote(league)}</div>}
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
}
