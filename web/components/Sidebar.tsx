"use client";
import { useStandings } from "@/lib/standings";
import { useState } from "react";
import type { Team, NextSeason } from "@/lib/api";
import { showNextSeason, type Phase } from "@/lib/season";
import { usePins } from "@/lib/pins";
import { TIER_LABEL, leagueInfo, leagueLabel, leagueName } from "@/lib/leagues";
import { useLeagueGroups } from "@/lib/leagueMap";
import { zoneList, zoneNote, zoneOf } from "@/lib/zones";
import Info from "./Info";
import { SkelRows } from "./Skeleton";

// 다음 시즌 라벨 (현재 "YY/YY" → 한 해 뒤). 시즌 문구는 박아 두지 않는다 — scripts/check_season_literals.py
function nextSeasonLabel(cur: string): string {
  const m = cur.match(/(\d{2})\s*\/\s*(\d{2})/);
  if (!m) return "";
  const a = (parseInt(m[1], 10) + 1) % 100;
  const b = (parseInt(m[2], 10) + 1) % 100;
  return `${String(a).padStart(2, "0")}/${String(b).padStart(2, "0")}`;
}

export default function Sidebar({
  teams, wait, sel, onSelect, seasonLabel = "", next = null, atHome = false, onHome,
  league = "EPL", onLeague, phase, onPickTeam,
}: {
  teams: Team[]; /** 목록을 받는 중 */ wait?: boolean; sel: string; onSelect: (t: string) => void;
  seasonLabel?: string; next?: NextSeason | null; phase?: Phase;
  atHome?: boolean; onHome?: () => void;
  league?: string; onLeague?: (l: string) => void;
  onPickTeam?: (team: string, league: string) => void;
}) {
  const { pins } = usePins();
  const groups = useLeagueGroups();
  const [pickedTab, setSeasonTab] = useState<"next" | "cur">("next"); // 오프시즌엔 새 시즌 먼저
  // 시즌 중에는 '다음 시즌' 탭이 현재 시즌과 같아 숨기고 현재 순위만(단계 로딩 전에도 깜빡임 없이 현재 순위)
  const hasNext = !!phase && showNextSeason({ phase });
  const seasonTab = hasNext ? pickedTab : "cur";
  const nextLabel = next?.season_label || nextSeasonLabel(seasonLabel);
  const total = teams.length;
  const leagueTitle = leagueName(league);
  const euro = (leagueInfo(league)?.confed ?? "UEFA") === "UEFA";

  // 현재 데이터 시즌: 순위순 — 리그 경기 중·직후엔 잠정 순위(lib/standings: 공식 순위 + 라이브 스코어)
  const ls = useStandings(league);
  const curShown = teams.map((t) => {
    const r = ls.on ? ls.byTeam.get(t.name) : undefined;
    return r ? { ...t, rank: r.rank, points: r.points, live: r.live, move: r.move } : { ...t, live: undefined, move: 0 };
  }).sort((a, b) => a.rank - b.rank);
  // 다음 시즌: 감지된 실제 로스터(승격/강등 반영), 알파벳순. 없으면 현재 팀 폴백.
  const nextShown = (next?.teams?.length
    ? next.teams
    : teams.map((t) => ({ name: t.name, color: t.color, logo: t.logo, promoted: false }))
  ).slice().sort((a, b) => a.name.localeCompare(b.name));

  return (
    <aside id="primary-navigation" className="side">
      <div className="brand">
        <div className="brand-orb" aria-hidden="true"><span /><span /></div>
        <div>
          <div className="brand-name">SCOUT<span>.AI</span></div>
          <div className="brand-sub">Decision intelligence</div>
        </div>
        <span className="brand-version">26</span>
      </div>

      <div className="competition-picker">
        <label htmlFor="competition-select">Competition</label>
        <div className="competition-select-wrap">
          <span className="competition-mark" aria-hidden="true" />
          <select
            id="competition-select"
            value={league}
            onChange={(event) => onLeague?.(event.target.value)}
            aria-label="리그 선택"
          >
            {/* 홈 리그 지도와 같은 묶음 — 티어는 서버가 리그 수준으로 매김, 2부 리그는 1부 바로 뒤 ↳ */}
            {([1, 2, 3] as const).map((t) => (
              <optgroup key={t} label={TIER_LABEL[t]}>
                {groups[t].filter((l) => !l.soon).flatMap((l) => [l, ...l.subs.map((s) => ({ ...s, sub: true }))]).map((l) => (
                  <option key={l.key} value={l.key}>{"sub" in l ? "↳ " : `${leagueInfo(l.key)?.flag ?? ""} `}{l.short}</option>
                ))}
              </optgroup>
            ))}
          </select>
          <span className="competition-chevron" aria-hidden="true">⌄</span>
        </div>
      </div>

      <button className={`home-nav${atHome ? " active" : ""}`} onClick={() => onHome?.()} aria-current={atHome ? "page" : undefined}>
        <span className="home-nav-mark" />
        <span className="home-nav-txt">
          <span className="home-nav-t">리그 홈</span>
          <span className="home-nav-sub">{league === "EPL" ? "PREMIER LEAGUE" : leagueLabel(league)}</span>
        </span>
        <span className="home-nav-dot" />
      </button>

      {/* 게임 — 분석 화면과 떨어진 자기 주소(/arena) */}
      <a className="home-nav arena-nav" href="/arena">
        <span className="home-nav-mark" />
        <span className="home-nav-txt"><span className="home-nav-t">ARENA</span><span className="home-nav-sub">선수 카드 게임</span></span>
        <span className="side-go" aria-hidden="true">›</span>
      </a>

      {/* 내 팀 — 팀 화면 ☆ 로 고정(이 브라우저에만 저장). 리그가 달라도 한 번에 이동 */}
      {pins.length > 0 && (
        <div className="side-pins">
          <div className="side-label">내 팀</div>
          {pins.map((p) => (
            <button key={p.team} className={`team-btn pin${p.team === sel && !atHome ? " active" : ""}`}
              onClick={() => onPickTeam?.(p.team, p.league)}>
              <span className="rankchip pin-star">★</span>
              {p.logo ? <img src={p.logo} alt="" /> : <span style={{ width: 22 }} />}
              <span className="tn">{p.team}</span>
            </button>
          ))}
        </div>
      )}

      {hasNext && (
        <div className="side-tabs">
          <button className={seasonTab === "next" ? "active" : ""} onClick={() => setSeasonTab("next")}>{nextLabel}</button>
          <button className={seasonTab === "cur" ? "active" : ""} onClick={() => setSeasonTab("cur")}>{seasonLabel}</button>
        </div>
      )}
      <div className="side-label">
        {leagueTitle} · {seasonTab === "next" ? `${nextLabel} (개막 전)` : seasonLabel}
        {seasonTab === "cur" && ls.on && <span className={`side-live${ls.inPlay ? " in" : ""}`} title="공식 순위(매일 아침 갱신) 전 — 진행 중·끝난 경기 스코어를 더한 잠정 순위">{ls.inPlay && <i className="live-dot" />}LIVE 잠정</span>}
      </div>

      <div className="team-scroll">
        {seasonTab === "cur"
          ? curShown.map((t) => {
              const z = zoneOf(league, t.rank, total), cls = `${t.rank === 1 ? "z-title" : z?.cls ?? ""}`;
              return (
                <button key={t.name}
                  title={z ? `${t.rank}위 · ${z.ko}` : undefined}
                  className={`team-btn ${cls}${t.name === sel ? " active" : ""}`}
                  onClick={() => onSelect(t.name)}
                  aria-current={t.name === sel ? "page" : undefined}
                  style={t.name === sel ? { ["--tc" as any]: t.color } : undefined}>
                  <span className="rankchip">{t.rank}</span>
                  {t.logo ? <img src={t.logo} alt="" /> : <span style={{ width: 22 }} />}
                  <span className="tn">{t.name}</span>
                  {t.move ? <span className={`side-mv ${t.move > 0 ? "up" : "dn"}`} title={`잠정 순위 ${Math.abs(t.move)}계단 ${t.move > 0 ? "상승" : "하락"}`}>{t.move > 0 ? "▲" : "▼"}{Math.abs(t.move)}</span> : null}
                  <span className={`pts${t.live ? " lv" : ""}`} title={t.live ? `${t.live.label} ${t.live.gf}-${t.live.ga} 반영(잠정)` : undefined}>
                    {t.live?.state === "in" && <i className="live-dot" />}{t.points}</span>
                </button>
              );
            })
          : nextShown.map((t) => (
              <button key={t.name}
                className={`team-btn${t.name === sel ? " active" : ""}`}
                onClick={() => onSelect(t.name)}
                aria-current={t.name === sel ? "page" : undefined}
                style={t.name === sel ? { ["--tc" as any]: t.color } : undefined}>
                <span className="rankchip">·</span>
                {t.logo ? <img src={t.logo} alt="" /> : <span style={{ width: 22 }} />}
                <span className="tn">{t.name}</span>
                {t.promoted && <span className="promo-badge">승격</span>}
              </button>
            ))}
        {(seasonTab === "cur" ? curShown : nextShown).length === 0 && (wait ? <SkelRows n={12} h={34} /> : <div className="empty">검색 결과 없음</div>)}
      </div>

      {seasonTab === "cur" && total > 0 && (
        <div className="zone-legend">
          <span><i className="z-dot z-title" />{euro ? "1위" : "서포터즈 실드"}</span>
          {zoneList(league, total).map(({ z, at }) => <span key={z.kind} title={at}><i className={`z-dot ${z.cls}`} />{z.ko}</span>)}
          <Info label="순위 구간"><p>{zoneList(league, total).map(({ z, at }) => `${z.ko} ${at}`).join(" · ") || zoneNote(league)}</p>
            {zoneList(league, total).length > 0 && <p className="muted">{zoneNote(league) || (league === "Championship" ? "승격 PO 는 3~8위 여섯 팀" : "컵 우승팀이 상위권에 든 기본 배정. UEFA 추가 출전권은 시즌 뒤 확정")}</p>}</Info>
        </div>
      )}
      {seasonTab === "next" && (
        <div className="side-note">
          {next?.promoted?.length
            ? <>개막 전 · 알파벳순 · <b style={{ color: "#4fc27f" }}>승격</b> {next.promoted.join(", ")} / <b style={{ color: "#e07070" }}>강등</b> {next.relegated.join(", ")}</>
            : "개막 전 · 알파벳순"}
        </div>
      )}
    </aside>
  );
}
