"use client";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { getThisWeek, type Fixture, type FixtureSide, type Placement } from "@/lib/api";
import { useCutouts } from "@/lib/cutouts";
import { useLive } from "@/lib/live";
import { BIG, compLabel, compTone, liftHex, rankLabel, splitKst, whyBig } from "@/lib/match";
import { useMatchPreview } from "@/lib/matchPreview";
import { surname } from "@/lib/names";
import { useLiveFixture } from "@/lib/standings";
import { tier } from "@/lib/ui";
import Info from "../Info";
import { TopRated, useTopRated } from "../JustPlayed";
import { Center, Crest, FormBoxes, PredictBar, StateBadge } from "../MatchCard";
import { clubBg, glyphs, kits } from "../player/format";
import { usePeek } from "../PlayerPeek";
import { Chevron } from "../SectionHead";

type Go = (team: string, league?: string) => void;
type Star = { player: string; ovr: number; photo: string };

/** 경기의 한 줄 이야기 — 같은 리그면 순위·승점 차, 아니면 모델과 팬이 본 승자. */
export function matchHead(m: Fixture): [string, string] | null {
  const h = m.home, a = m.away, pc = (x: number) => Math.round(x * 100);
  if (h.league && h.league === a.league && h.rank && a.rank && h.points != null && a.points != null) {
    const d = Math.abs(h.points - a.points); return [`${h.rank}위와 ${a.rank}위`, d ? `승점 ${d}점 차` : "승점 동률"];
  }
  const p = m.model ?? m.fans; if (!p) return null;
  const f = p.h >= p.a ? h : a, v = Math.max(p.h, p.a);
  return [`${m.model ? "모델" : "팬"}의 선택`, `${f.team} ${pc(v)}%`];
}

/** 홈 표지 — 이번 주 가장 볼 만한 경기 하나를 크게. 두 팀 핵심 선수 셋씩이 가운데 킥오프 시각을 마주 본다. */
export default function MatchCover({ m: m0, onPick, foot, pick }: { m: Fixture; onPick: Go; foot?: ReactNode; pick?: boolean }) {
  const m = useLiveFixture(m0), preview = useMatchPreview(), { date, time } = splitKst(m.kst), lv = useLive(m.event_id), tr = useTopRated(m, lv), peek = usePeek(), why = whyBig(m), head = matchHead(m);
  const [hc, ac] = kits(clubBg(m.home.color), clubBg(m.away.color)), stars = [useStars(m.home), useStars(m.away)], label = pick ? "MATCH TO WATCH" : m.d_day <= 1 ? "MATCH OF THE DAY" : "MATCH OF THE WEEK";
  return (
    <section className="mc" aria-label={`${m.home.team} 대 ${m.away.team}`} data-live={lv?.state === "in" ? "1" : undefined} style={{ "--h": hc, "--a": ac, "--h2": liftHex(hc), "--a2": liftHex(ac) } as CSSProperties}>
      <Team s={m.home} o={m.away} stars={stars[0]} onPick={onPick} />
      <div className="mc-c">
        <p className="mc-k"><span className={`bdg ${compTone(m.comp_code)}`}>{compLabel(m)}</span><StateBadge m={m} lv={lv} /></p>
        <b className="mc-when">{label}</b>
        <Center lv={lv} time={time} date={date} cls="mh5-ko" sub={`${date} · KST`} />
        {head && (!lv || lv.state === "pre") && <p className="mc-head"><span>{head[0]}</span><b>{head[1]}</b></p>}
        {preview && <button type="button" className="btn5" onClick={() => preview(m)}>{lv?.state === "post" ? "MATCH REVIEW" : "MATCH PREVIEW"}<Chevron /></button>}
      </div>
      <Team s={m.away} o={m.home} stars={stars[1]} onPick={onPick} right />
      <div className="mc-b">
        {tr ? <TopRated {...tr} onPeek={peek} /> : <PredictBar m={m} detail />}
        <p className="mc-why">{why && <><em>WHY</em><span>{why}</span></>}<i>BIG SCORE {m.big}<Info label="빅매치 지수"><p>빅매치 지수 <b>{m.big}</b> — 대회 비중(챔스 등)·순위 맞대결·양 팀 전력을 합친 점수.</p><p className="muted">{BIG} 이상이면 빅매치.</p></Info></i></p>
      </div>
      {foot}
    </section>
  );
}

/** 예상 선발(결장 제외)에서 OVR 이 가장 높은 셋. 받는 중 = null, 못 받음 = []. */
function useStars(s: FixtureSide): Star[] | null {
  const [xs, setXs] = useState<Star[] | null>(null);
  useEffect(() => {
    let on = true; setXs(null); if (!s.league) return;
    getThisWeek(s.team, s.league).then((d) => on && setXs(d.xi.placements.filter((p): p is Placement & { ovr: number } => !!p.player && p.player !== "—" && p.ovr != null).sort((a, b) => b.ovr - a.ovr).slice(0, 3))).catch(() => on && setXs([]));
    return () => { on = false; };
  }, [s.team, s.league]);
  return xs;
}

function Team({ s, o, stars, onPick, right }: { s: FixtureSide; o: FixtureSide; stars: Star[] | null; onPick: Go; right?: boolean }) {
  const cut = useCutouts(s.league)(s.team, stars?.[0]?.player ?? ""), all = useCutouts(s.league), peek = usePeek();
  const cuts = (stars ?? []).map((x) => all(s.team, x.player)), wait = !!s.league && (!stars || (stars.length > 0 && cut === undefined)), order = [1, 0, 2].filter((k) => stars?.[k]);
  return (
    <div className="mc-t" data-r={right ? "1" : undefined}>
      <button type="button" className="mc-n" disabled={!s.league} onClick={() => s.league && onPick(s.team, s.league)} title={s.league ? `${s.team} 팀 화면` : s.team} style={{ "--n": Math.max(8, glyphs(s.team)) } as CSSProperties}>
        <Crest s={s} size={54} /><b>{s.team}</b>
        <span>{[rankLabel(s, o), s.points != null ? `${s.points}점` : "", s.ovr ? `OVR ${s.ovr}` : ""].filter(Boolean).join(" · ")}</span><FormBoxes form={s.form} />
      </button>
      {!wait && order.length > 0 ? (
        <ul className="mc-s">{order.map((k) => { const x = stars![k], src = cuts[k]?.head; return (
          <li key={x.player} data-top={k === 0 ? "1" : undefined}><button type="button" onClick={(e) => peek(e, { name: x.player, club: s.team, league: s.league ?? undefined, hint: { photo: x.photo, ovr: x.ovr } })}>
            {src ? <img src={src} alt="" /> : <i>{surname(x.player).slice(0, 2)}</i>}<span><b style={{ color: tier(x.ovr).light }}>{x.ovr}</b>{surname(x.player)}</span></button></li>); })}</ul>)
        : wait ? <ul className="mc-s mc-w" aria-busy="true">{[1, 0, 2].map((k) => <li key={k} data-top={k === 0 ? "1" : undefined}><i /><span /></li>)}</ul>
        : <div className="mc-s" aria-hidden="true">{s.logo && <img className="mc-big" src={s.logo} alt="" />}</div>}
    </div>
  );
}
