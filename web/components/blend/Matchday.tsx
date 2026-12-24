"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { getThisWeek, type Placement, type ThisWeek } from "@/lib/api";
import { liftHex } from "@/lib/match";
import { ovrBand } from "@/lib/meaning";
import { surname } from "@/lib/names";
import Info from "../Info";
import MatchCard from "../MatchCard";
import Pitch from "../Pitch";
import { clubBg, kits } from "../player/format";
import { useOpenTeam, usePeek } from "../PlayerPeek";
import SectionHead from "../SectionHead";
import { AbsList, Rotation, WeekAlerts, XiChanges } from "../ThisWeek";
import { TrendArrow } from "../Trend";
import { FieldGround, MIDTV, seat, spread, LONGTV, TABTV, TV } from "../v2/field";
import { Face, useWidth } from "../v2/kit";

const avg = (xs: Placement[], n: number) => { const v = xs.map((p) => p.ovr ?? 0).filter(Boolean).sort((a, b) => b - a).slice(0, n); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
/** 줄 — 자리 높이로 나눈다(포메이션 이름이 달라도 통한다). */
const lines = (xs: Placement[]) => ({ att: avg(xs.filter((p) => p.y < 44), 4), mid: avg(xs.filter((p) => p.y >= 44 && p.y < 66), 4), def: avg(xs.filter((p) => p.y >= 66), 5) });

/** 폰 — 줄 사이를 고르게 벌려 뒷줄 이름이 앞줄 얼굴에 가리지 않게 한다. */
const even = (xs: Placement[]) => { const ys = [...new Set(xs.map((p) => p.y))].sort((a, b) => b - a).filter((y, i, v) => i === 0 || v[i - 1] - y >= 6), n = Math.max(1, ys.length - 1); return xs.map((p) => ({ ...p, y: 87 - (66 * Math.max(0, ys.findIndex((y) => Math.abs(y - p.y) < 6))) / n })); };

/** 다음 경기 — 두 팀 예상 선발을 한 경기장에 마주 세우고, 어느 줄에서 갈리는지까지. */
export default function Matchday({ team, league, d, accent }: { team: string; league: string; d: ThisWeek; accent: string }) {
  const m = d.week[0], opp = d.opponent, home = m?.home.team === team, openTeam = useOpenTeam(), [o, setO] = useState<ThisWeek | null | undefined>(undefined);
  useEffect(() => {
    let on = true; setO(undefined);
    if (!opp?.covered || !opp.league) { setO(null); return; }
    getThisWeek(opp.team, opp.league).then((x) => on && setO(x)).catch(() => on && setO(null));
    return () => { on = false; };
  }, [opp?.team, opp?.league, opp?.covered]);
  const go = (t: string, lg?: string | null) => { if (t !== team && lg && openTeam) openTeam(t, lg); };
  const n7 = d.week.filter((x) => (x.d_day ?? 99) <= 7).length, wait = o === undefined && !!opp?.covered, both = !!m && d.xi.placements.length > 9 && (o?.xi.placements.length ?? 0) > 9;
  // 왼쪽 = 홈팀(경기장·경기 카드와 같은 방향)
  const us = lines(d.xi.placements), them = both ? lines(o!.xi.placements) : null, [L, R] = home ? [us, them] : [them, us];
  const duels = L && R ? ([["공격 vs 수비", L.att, R.def], ["중원 vs 중원", L.mid, R.mid], ["수비 vs 공격", L.def, R.att]] as const).filter(([, a, b]) => a != null && b != null) : [];
  return (
    <section className="card md" id="ov-next" aria-label="다음 경기">
      <SectionHead title="MATCHDAY" kr="다음 경기" meta={n7 ? `7일 ${n7}경기` : undefined}
        info={<><p><b>예상 선발</b> = {d.xi.basis}. 결장 자리는 같은 세부 포지션에서 OVR 이 가장 높은 선수</p><p><b>▲▼</b> = 2주 전 대비 OVR 변화(흐린 색은 지난 시즌 대비)</p><p><b>LINE BATTLE</b> = 마주 서는 줄의 예상 선발 평균 OVR</p><p>경기 카드를 누르면 프리뷰</p></>} />
      <WeekAlerts d={d} n7={n7} />
      <div className="md-r">
        {both || (wait && m && d.xi.placements.length > 9) ? <Field m={m} team={team} league={league} opp={opp!.team} oppLeague={opp!.league!} us={d.xi} them={both ? o!.xi : null} home={home} />
          : d.xi.placements.length > 0 && <div className="md-one"><Pitch placements={d.xi.placements} accent={accent} team={team} showOut={false} /></div>}
        <XiChanges d={d} />
      </div>
      <div className="md-b">
        {m && <div><MatchCard m={m} onPick={go} /></div>}
        <div>
          {duels.length > 0 && <div className="md-duel"><h3>LINE BATTLE <em>줄별 전력 비교</em></h3>
            <p className="md-side"><span>{m.home.team}</span><span>{m.away.team}</span></p>
            <ul>{duels.map(([l, a, b]) => { const g = Math.round((a! - b!) * 10) / 10, mine = home ? g : -g; return (
              <li key={l} data-hi={g > 0.9 ? "l" : g < -0.9 ? "r" : undefined} data-win={mine > 0.9 ? "1" : mine < -0.9 ? "0" : undefined}><b style={{ color: ovrBand(Math.round(a!)).c }}>{Math.round(a!)}</b><span>{l}<i><s style={{ width: `${Math.min(50, Math.abs(g) * 5)}%`, [g >= 0 ? "right" : "left"]: "50%" }} /></i></span><b style={{ color: ovrBand(Math.round(b!)).c }}>{Math.round(b!)}</b></li>); })}</ul></div>}
          {d.week.length > 1 && <div className="md-rest">{d.week.slice(1, 3).map((x, i) => <MatchCard key={i} m={x} onPick={go} compact />)}</div>}
          <Rotation d={d} team={team} />
        </div>
        <div className="md-abs">
          <section className="tw-sec"><h3>ABSENCES <em>{team} · {d.absences.length}명</em></h3><AbsList items={d.absences} team={team} empty="결장 없음" /></section>
          {opp && <section className="tw-sec"><h3>ABSENCES <em>{opp.team}{opp.covered ? ` · ${opp.absences.length}명` : ""}</em></h3>
            {opp.covered ? <AbsList items={opp.absences} team={opp.team} empty="결장 없음" /> : <p className="tw-empty">결장 정보 없음<Info label="결장 정보 없음 이유"><p>수집 리그 밖 팀이라 결장 정보를 모으지 않습니다.</p></Info></p>}</section>}
        </div>
      </div>
    </section>
  );
}

function Field({ m, team, league, opp, oppLeague, us, them, home }: { m: ThisWeek["week"][number]; team: string; league: string; opp: string; oppLeague: string; us: ThisWeek["xi"]; them: ThisWeek["xi"] | null; home: boolean }) {
  const [box, w] = useWidth<HTMLDivElement>(620), f = w < 460 ? LONGTV : w < 600 ? MIDTV : w < 860 ? TABTV : TV, peek = usePeek(), [hc, ac] = kits(clubBg(m.home.color), clubBg(m.away.color));
  const set = (xs: Placement[]) => (f.tall ? even(spread(xs)) : spread(xs)), hf = home ? us.formation : them?.formation, af = home ? them?.formation : us.formation;
  const men = [...set(us.placements).map((p) => ({ p, h: home, t: team, lg: league })), ...set(them?.placements ?? []).map((p) => ({ p, h: !home, t: opp, lg: oppLeague }))].filter((x) => x.p.player && x.p.player !== "—");
  const court = (
    <div className="md-f" ref={box} data-tall={f.tall ? "1" : undefined} style={{ "--h": clubBg(m.home.color), "--a": clubBg(m.away.color) } as CSSProperties}>
      <FieldGround f={f} />
      {!f.tall && <div className="md-led" aria-hidden="true" data-tab={f === TABTV ? "1" : undefined}><b>{m.home.team} <i>{hf}</i></b><b><i>{af}</i> {m.away.team}</b></div>}
      {!them && <p className="md-load" data-h={home ? undefined : "1"}>상대 예상 선발 확인 중</p>}
      {men.map(({ p, h, t, lg }) => {
        const s = seat(f, h, p.x, p.y), [x, y] = f.at(s.l, s.t), z = f.sc(s.l, s.t), b = p.ovr != null ? ovrBand(p.ovr) : null;
        return (
          <button key={t + p.player} type="button" className="md-man" data-new={p.changed ? "1" : undefined} style={{ left: `${(x / f.W) * 100}%`, top: `${(y / f.H) * 100}%`, zIndex: Math.round(y / 2) + 2 }} title={`${p.player}${p.changed ? " · 결장 대체" : ""}`}
            onClick={(e) => peek(e, { name: p.player, club: t, hint: { photo: p.photo, ovr: p.ovr ?? undefined } })}>
            <span className="md-fc"><Face club={t} league={lg} name={p.player} color={liftHex(h ? hc : ac)} size={Math.round(f.tall ? 34 : (22 + 26 * z) * Math.min(1.1, w / 980))} />{p.ovr != null && p.trend && <span className="ptok-trend"><TrendArrow t={p.trend} ovr={p.ovr} /></span>}</span>
            {b && <i style={{ background: b.c }}>{p.ovr}</i>}<span>{surname(p.player)}</span>
          </button>);
      })}
    </div>
  );
  // 폰: 팀 이름은 경기장 밖 위아래 띠 — 안에 두면 골키퍼 이름과 겹친다
  return <div className="md-w" data-tall={f.tall ? "1" : undefined} style={{ "--h": clubBg(m.home.color), "--a": clubBg(m.away.color) } as CSSProperties}>{f.tall && <b className="md-tag" data-a="1">{m.away.team} <i>{af}</i></b>}{court}{f.tall && <b className="md-tag">{m.home.team} <i>{hf}</i></b>}</div>;
}
