"use client";
import { useEffect, useState } from "react";
import { activeLeague, getMatch, getTeamFixtures, type Fixture, type Match, type MatchDetail, type Overview } from "@/lib/api";
import { useGoTab } from "@/lib/goTab";
import { noResult } from "@/lib/kst";
import { compEnKo, liftHex, pct3 } from "@/lib/match";
import { useMatchPreview } from "@/lib/matchPreview";
import { surname } from "@/lib/names";
import { ReviewSections } from "../../MatchReview";
import Pitch from "../../Pitch";
import { usePeek } from "../../PlayerPeek";
import { asFixture, compColor } from "../../ScheduleTab";
import { Skel, SkelPitch } from "../../Skeleton";
import { Badge, Face } from "../../v2/kit";

// 고른 경기 — 전광판(문장·점수) 아래, 끝난 경기는 선발·교체 → 리뷰 → 다시보기 → 타임라인·기록, 예정 경기는 승부 예측.
const RES: Record<string, string> = { W: "승", D: "무", L: "패" };

function Upcoming({ ov, m, next, met }: { ov: Overview; m: Match; next: boolean; met: Match[] }) {
  const [fx, setFx] = useState<Fixture | null | undefined>(undefined), preview = useMatchPreview(), go = useGoTab(), c = liftHex(ov.color);
  useEffect(() => { let a = true; setFx(undefined); getTeamFixtures(ov.team, undefined, 8).then((d) => a && setFx(d.next.find((f) => f.event_id === m.event_id) ?? null)).catch(() => a && setFx(null)); return () => { a = false; }; }, [ov.team, m.event_id]);
  const rows = fx ? ([["FANS", "팬 투표", fx.fans], ["MODEL", "모델", fx.model], ["ELO", "Elo", fx.elo]] as const).filter((r) => r[2]) : [], home = m.home_away === "H";
  return (
    <div className="sx-u">
      <section><h3>WIN PROBABILITY <span>승부 예측</span></h3>
        {fx === undefined ? <Skel h={120} r={12} /> : rows.length ? <><p className="sx-k"><span>승</span><span>무</span><span>패</span></p><ul>{rows.map(([en, ko, p]) => { const q = pct3(p!), w = home ? p!.h : p!.a, l = home ? p!.a : p!.h; return <li key={en}><b>{en}<small>{ko}</small></b><span>{([[w, c, "#0b1018", home ? q.h : q.a], [p!.d, "#3a4351", "#fff", q.d], [l, "#8a94a8", "#0b1018", home ? q.a : q.h]] as const).map(([v, bg, ink, n], i) => <i key={i} style={{ width: `${v * 100}%`, background: bg, color: ink }}>{v >= 0.1 && `${n}%`}</i>)}</span></li>; })}</ul>{fx?.model?.score && <p className="sx-s">유력 스코어 {fx.home.team} <b>{fx.model.score.replace("-", "–")}</b> {fx.away.team}</p>}</>
          : <p className="pv-empty">{noResult(m) ? "결과 미수집 경기" : "예측은 경기 1~2주 전 공개"}</p>}
        {(fx && preview) || (next && go) ? <p className="sx-a">{fx && preview && <button type="button" onClick={() => preview(fx)}>MATCH PREVIEW<small>프리뷰 열기</small></button>}{next && go && <button type="button" onClick={() => go("overview", "ov-next")}>MATCHDAY<small>예상 선발 · 줄별 비교</small></button>}</p> : null}
      </section>
      <section><h3>THIS SEASON <span>이번 시즌 맞대결</span></h3>
        {met.length ? <ul className="sx-met">{met.map((x) => <li key={x.event_id ?? x.date}><Badge src={x.opp_logo} size={30} /><span><b>{x.home_away === "H" ? "홈" : "원정"}</b><small>{x.kst ?? x.date}</small></span><strong data-r={x.result}>{x.status === "completed" ? x.score : noResult(x) ? "결과 미수집" : "예정"}</strong></li>)}</ul> : <p className="pv-empty">첫 맞대결</p>}</section>
    </div>
  );
}

export default function MatchPanel({ ov, m, next, all, accent }: { ov: Overview; m: Match; next: boolean; all: Match[]; accent: string }) {
  const [d, setD] = useState<MatchDetail | null>(null), peek = usePeek(), done = m.status === "completed", home = m.home_away === "H", mine = liftHex(ov.color || accent);
  useEffect(() => { let a = true; setD(null); if (m.event_id && m.has_lineup) getMatch(ov.team, m.event_id).then((x) => a && setD(x)).catch(() => {}); return () => { a = false; }; }, [ov.team, m.event_id, m.has_lineup]);
  const me = { n: ov.team, l: ov.logo, g: m.gf }, op = { n: m.opponent, l: m.opp_logo, g: m.ga }, [h, a] = home ? [me, op] : [op, me], who = (n: string, size: number) => <Face club={ov.team} league={ov.league} name={n} size={size} />;
  return (
    <section className="card sx" id="sc-match" aria-label={`${ov.team} ${m.opponent} 경기`}>
      <header className="sx-h" data-r={done ? m.result : undefined}>
        <p><Badge src={h.l} size={62} /><b>{h.n}</b></p>
        <div><span style={{ color: compColor(m.comp) }}>{compEnKo(m.comp, activeLeague())}</span>{done ? <strong>{h.g ?? "—"}<i>–</i>{a.g ?? "—"}</strong> : <strong>VS</strong>}<small>{m.kst ?? m.date}</small>{done && RES[m.result] && <em data-r={m.result}>{RES[m.result]}</em>}</div>
        <p><Badge src={a.l} size={62} /><b>{a.n}</b></p>
      </header>
      {!done ? <Upcoming ov={ov} m={m} next={next} met={all.filter((x) => x.opponent === m.opponent && x.event_id !== m.event_id)} /> : (
        <div className="pv-body scd-review sx-b">
          <section><h3>LINE-UP <span>선발{(d?.formation || m.formation) && ` · ${d?.formation || m.formation}`}</span></h3>
            {!m.has_lineup ? <p className="pv-empty">라인업 없음</p> : !d ? <SkelPitch /> : <><Pitch placements={d.placements} formation={d.formation} accent={accent} idKey={`m${m.event_id}`} team={ov.team} />
              {d.subs.length > 0 ? <ul className="sx-sub" aria-label="교체">{d.subs.map((s, i) => <li key={i}><em>{s.minute}</em><button type="button" onClick={(e) => peek(e, { name: s.player_in, club: ov.team })}>{who(s.player_in, 32)}<span>{surname(s.player_in)}</span></button><i aria-label="교체 투입">⇄</i><button type="button" data-out="1" onClick={(e) => peek(e, { name: s.player_out, club: ov.team })}>{who(s.player_out, 26)}<span>{surname(s.player_out)}</span></button></li>)}</ul>
                : d.bench.length > 0 && <ul className="sx-ben" aria-label="벤치">{d.bench.map((b) => <li key={b}><button type="button" onClick={(e) => peek(e, { name: b, club: ov.team })}>{who(b, 30)}<span>{surname(b)}</span></button></li>)}</ul>}</>}
          </section>
          {m.event_id && <ReviewSections m={asFixture(ov.team, m, accent)} inPlay={false} hc={home ? mine : "#8a94a8"} ac={home ? "#8a94a8" : mine} />}
        </div>)}
    </section>
  );
}
