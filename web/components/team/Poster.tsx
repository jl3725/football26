"use client";
import type { CSSProperties } from "react";
import type { Fixture, FixtureSide } from "@/lib/api";
import { BIG, compLabel, ddayLabel, rankLabel, splitKst, whyBig } from "@/lib/match";
import { liveLabel, useLive } from "@/lib/live";
import { useMatchPreview } from "@/lib/matchPreview";
import { useLiveFixture } from "@/lib/standings";
import { clubBg } from "../player/format";
import { Badge } from "../v2/kit";
import { mix } from "./Next";
import s from "./team.module.css";

/** 이번 주 큰 경기 — 팀 화면의 매치데이 패널을 홈·원정 어느 쪽 편도 아닌 모양으로. */
export default function Poster({ m: m0, onTeam }: { m: Fixture; onTeam?: (team: string, league: string) => void }) {
  const m = useLiveFixture(m0) ?? m0, open = useMatchPreview(), live = useLive(m.event_id), on = live && live.state !== "pre", { date, time } = splitKst(m.kst);
  const pr = m.model ?? m.prob ?? m.fans, odds = pr && ([["홈 승", pr.h], ["무", pr.d], ["원정 승", pr.a]] as const), why = m.big >= BIG ? whyBig(m, true) : "";
  const side = (x: FixtureSide, o: FixtureSide) => (
    <div className={s.side}>{x.logo && <img className={s.ghost} src={x.logo} alt="" />}<Badge src={x.logo} size={104} />
      <h4>{x.league && onTeam ? <button type="button" onClick={() => onTeam(x.team, x.league!)}>{x.team}</button> : x.team}</h4>
      <p>{[x.rank ? rankLabel(x, o) : "", x.ovr ? `OVR ${x.ovr}` : ""].filter(Boolean).join(" · ")}</p>
      {x.form.length > 0 && <ul className={s.dots} aria-label={`최근 ${x.form.join(" ")}`}>{x.form.map((r, i) => <li key={i} data-r={r} />)}</ul>}</div>);
  return (
    <div className={`${s.match} ${s.poster}`} style={{ "--h": clubBg(m.home.color), "--a": clubBg(m.away.color), "--hm": mix(m.home.color), "--am": mix(m.away.color) } as CSSProperties}>
      {side(m.home, m.away)}
      <div className={s.mid}>
        <small>{compLabel(m)} · {ddayLabel(m.d_day)}</small>
        <strong>{on ? `${live.home.score}–${live.away.score}` : time}</strong>
        <p>{on ? (live.state === "in" ? `LIVE ${liveLabel(live)}` : "종료") : `${date} 한국 시간`}</p>
        {odds && <div className={s.odds}><ul>{odds.map(([k, v]) => <li key={k}><b>{Math.round(v * 100)}<i>%</i></b>{k}</li>)}</ul><p aria-hidden="true">{odds.map(([k, v], i) => <u key={k} data-s={i} style={{ flexGrow: v }} />)}</p></div>}
        {why && <p className={s.say}>{why}</p>}
        {open && <button type="button" className={s.go} onClick={() => open(m)}>경기 프리뷰</button>}
      </div>
      {side(m.away, m.home)}
    </div>
  );
}
