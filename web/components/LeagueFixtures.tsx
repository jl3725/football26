"use client";
import { retryOnce } from "@/lib/retry";
import { useLiveFixture } from "@/lib/standings";
import { useEffect, useState, type ReactNode } from "react";
import { getFixtures, type Fixture } from "@/lib/api";
import MatchCard from "./MatchCard";
import { Skel } from "./Skeleton";
import { BIG, compLabel, ddayLabel } from "@/lib/match";
import { useMatchPreview } from "@/lib/matchPreview";
import { useLive, liveLabel } from "@/lib/live";
import { isLeagueCode } from "@/lib/leagues";
import { clubShort } from "@/lib/names";

// 리그 탭 '이번 주 경기' — 위: 그 리그 빅매치 강조 카드, 아래: 날짜별 전 경기(소속 팀의 유럽대회 포함).
// 일정은 클라우드 daily_data 가 매일 갱신, 순위·폼·D-day 는 열 때 계산(src/match_center.py).

function Row({ m: m0, league, onPick }: { m: Fixture; league: string; onPick: (t: string, lg?: string) => void }) {
  const m = useLiveFixture(m0);
  const big = m.big >= BIG;
  const preview = useMatchPreview();
  const lv = useLive(m.event_id);
  const side = (s: Fixture["home"]) => (
    <button className="lf-team" disabled={!s.league} onClick={(e) => { e.stopPropagation(); if (s.league) onPick(s.team, s.league); }}>
      {s.logo ? <img src={s.logo} alt="" /> : <span className="lf-ph" style={{ background: s.color }} />}
      <span className="lf-name" title={s.team}><i>{s.team}</i><i>{clubShort(s.team, [])}</i></span>
      {s.rank && s.league === league ? <em>{s.rank}</em> : null}
    </button>
  );
  return (
    <div className={`lf-row${big ? " big" : ""}${preview ? " clickable" : ""}`} onClick={() => preview?.(m)} title="매치 프리뷰">
      <span className={`lf-time${lv?.state === "in" ? " in" : ""}`}>{lv && lv.state !== "pre" ? liveLabel(lv) : (m.kst.split(" ")[1] ?? "")}</span>
      <div className="lf-match">{side(m.home)}<span className="lf-vs">{lv && lv.state !== "pre" ? `${lv.home.score ?? 0} : ${lv.away.score ?? 0}` : "vs"}</span>{side(m.away)}</div>
      <span className="lf-side">
        {!isLeagueCode(m.comp_code) && <span className={`lf-comp${m.comp_code === "uefa.champions" ? " ucl" : ""}`}>{compLabel(m)}</span>}
        {big && <span className="lf-big" title={m.tags.join(" · ")}>BIG</span>}
      </span>
    </div>
  );
}

export default function LeagueFixtures({ league, accent, onPick, head }:
  { league: string; accent: string; head?: ReactNode; onPick: (t: string, lg?: string) => void }) {
  const [d, setD] = useState<{ big: Fixture[]; matches: Fixture[] } | null>(null);
  useEffect(() => {
    let a = true; setD(null);
    retryOnce(() => getFixtures(7, league, 3), 8000).then((x) => a && setD({ big: x.big, matches: x.matches ?? [] })).catch(() => a && setD({ big: [], matches: [] }));
    return () => { a = false; };
  }, [league]);
  if (!d) return <>{head}<Skel h={220} /></>;
  if (d.matches.length === 0) return null;                // 쉬는 주 — 제목만 남기지 않는다(MLS 비시즌)

  const days: { label: string; d: number; items: Fixture[] }[] = [];
  for (const m of d.matches) {
    const label = m.kst.split(" ")[0];
    const last = days[days.length - 1];
    if (last && last.label === label) last.items.push(m);
    else days.push({ label, d: m.d_day, items: [m] });
  }
  return (<>
    {head}
    <div className="lf" style={{ ["--tc" as any]: accent }}>
      <div className="lf-cols">
        {d.big.map((m, i) => <div key={m.event_id ?? i}><MatchCard m={m} onPick={(t, lg) => lg && onPick(t, lg)} /></div>)}
        {days.map((g) => (
          <div className="card lf-day" key={g.label}>
            <div className="lf-day-h">{g.label}<span>{ddayLabel(g.d)}</span></div>
            {g.items.map((m, i) => <Row key={m.event_id ?? i} m={m} league={league} onPick={onPick} />)}
          </div>
        ))}
      </div>
    </div>
  </>);
}
