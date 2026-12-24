"use client";
import { useEffect, useState } from "react";
import { getLineup, getThisWeek, type Fixture, type FixtureSide, type Lineup, type Overview, type Placement, type ThisWeek, type WeekAbsence } from "@/lib/api";
import { compLabel, ddayLabel, splitKst } from "@/lib/match";
import { liveLabel, useLive } from "@/lib/live";
import { useMatchPreview } from "@/lib/matchPreview";
import { surname } from "@/lib/names";
import { useLiveFixture } from "@/lib/standings";
import Info from "../Info";
import { usePeek } from "../PlayerPeek";
import p from "../player/player.module.css";
import { Grade, Shot } from "../v2/kit";
import s from "./team.module.css";

// 다음 경기(맞대결) + 선발(얼굴·등급 색). 선발 그림은 하나만 두고 예상·시즌·최근 5경기를 바꿔 본다.
const pc = (v: number) => `${Math.round(v * 100)}%`;
const until = (u: string) => (/^\d{4}-\d{2}-\d{2}$/.test(u) ? `~${u.slice(5).replace("-", ".")}` : u);

export function useWeek(team: string) {
  const [d, setD] = useState<ThisWeek | null | undefined>(undefined);
  useEffect(() => { let a = true; getThisWeek(team).then((x) => a && setD(x)).catch(() => a && setD(null)); return () => { a = false; }; }, [team]);
  return d;
}

const Club = ({ x, me }: { x: FixtureSide; me?: boolean }) => (
  <div className={s.club} data-me={me ? "1" : undefined}>{x.logo && <img src={x.logo} alt="" />}<h4>{x.team}</h4>
    <p>{[x.rank ? `${x.rank}위` : "", x.ovr ? `OVR ${x.ovr}` : ""].filter(Boolean).join(" · ")}</p>
    {x.form.length > 0 && <ul aria-label="최근 5경기">{x.form.map((r, i) => <li key={i} data-r={r}>{r}</li>)}</ul>}</div>
);

function Duel({ m, team, onOpen }: { m: Fixture; team: string; onOpen?: () => void }) {
  const live = useLive(m.event_id), home = m.home.team === team, { date, time } = splitKst(m.kst), on = live && live.state !== "pre";
  const pr = m.model ?? m.prob, w = pr ? (home ? pr.h : pr.a) : 0, l = pr ? (home ? pr.a : pr.h) : 0, fan = m.fans ? (home ? m.fans.h : m.fans.a) : null;
  const cut = ([["승", w, "W"], ["무", pr?.d ?? 0, "D"], ["패", l, "L"]] as const);
  return (
    <div className={s.duel}>
      <div className={s.face}>
        <Club x={m.home} me={home} />
        <p className={s.when}><small>{compLabel(m)} · {home ? "홈" : "원정"}</small>
          <b>{on ? `${live.home.score}–${live.away.score}` : ddayLabel(m.d_day)}</b><span>{on ? (live.state === "in" ? `LIVE ${liveLabel(live)}` : "종료") : `${date} ${time}`}</span></p>
        <Club x={m.away} me={!home} />
      </div>
      {pr && <div className={s.odds} role="img" aria-label={`${team} 기준 승 ${pc(w)}, 무 ${pc(pr.d)}, 패 ${pc(l)}`}>{cut.map(([k, v, r]) => <span key={k} data-r={r} style={{ flexGrow: v }}>{v >= 0.1 && <><i>{k}</i> <b>{pc(v)}</b></>}</span>)}</div>}
      <p className={s.say}>{[`${team} 기준`, m.model?.score ? `예상 ${home ? m.model.score : m.model.score.split("-").reverse().join("-")}` : "", fan != null ? `팬 투표 승 ${pc(fan)}` : ""].filter(Boolean).join(" · ")}
        {onOpen && <button type="button" className={s.link} onClick={onOpen}>경기 프리뷰</button>}</p>
    </div>
  );
}

function Out({ title, xs, club, covered = true }: { title: string; xs: WeekAbsence[]; club: string; covered?: boolean }) {
  const peek = usePeek();
  return (
    <div><h4 className={s.outT}>{title}<span>{covered ? `결장 ${xs.length}` : "결장 정보 없음"}</span></h4>
      <ul className={s.out}>{xs.slice(0, 5).map((a) => (
        <li key={a.player}><button type="button" onClick={(e) => peek(e, { name: a.player, club, hint: { photo: a.photo, ovr: a.ovr ?? undefined } })}>
          <Shot src={a.photo} name={a.player} /><span><b>{surname(a.player)}{a.starter && <em>선발</em>}</b><small>{a.injury}{a.until ? ` ${until(a.until)}` : ""}</small></span></button></li>))}
        {xs.length > 5 && <li className={s.more}>외 {xs.length - 5}명</li>}</ul></div>
  );
}

/** 경기장 — 얼굴·OVR 등급 색·이름. */
function Eleven({ xs, club }: { xs: Placement[]; club: string }) {
  const peek = usePeek();
  const px = xs.map((a) => a.x);
  xs.forEach((a, i) => {                                         // 같은 줄에서 이름이 부딪히면 가운데 기준으로 넓힌다
    const row = xs.map((b, j) => ({ j, x: b.x, y: b.y })).filter((b) => Math.abs(b.y - a.y) < 5).sort((u, v) => u.x - v.x);
    if (row.length < 2 || row[0].j !== i) return;
    const gap = Math.min(...row.slice(1).map((b, k) => b.x - row[k].x));
    if (gap > 0 && gap < 22) row.forEach((b) => { px[b.j] = Math.max(10, Math.min(90, 50 + (b.x - 50) * (22 / gap))); });
  });
  return (
    <div className={s.pitch}>
      <svg viewBox="0 0 100 118" preserveAspectRatio="none" aria-hidden="true"><rect x=".5" y=".5" width="99" height="117" /><path d="M.5 59h99M28 .5v16h44V.5M28 117.5v-16h44v16" /><circle cx="50" cy="59" r="11" /></svg>
      {xs.map((a, i) => {
        const real = !!a.player && a.player !== "—" && a.player !== "영입 필요";
        return (
          <button key={a.slot + i} type="button" disabled={!real} data-out={a.injured ? "1" : undefined} style={{ left: `${px[i]}%`, top: `${a.kind === "GK" ? 90.5 : 4.5 + a.y * 0.92}%` }}
            title={real ? `${a.player} · ${a.slot}${a.injured ? " · 결장 중" : ""}` : undefined} onClick={(e) => peek(e, { name: a.player, club, hint: { photo: a.photo, ovr: a.ovr ?? undefined } })}>
            <i><Shot src={a.photo} name={real ? a.player : "?"} /><Grade v={a.ovr} /></i><span>{real ? surname(a.player) : "공석"}</span>
          </button>
        );
      })}
    </div>
  );
}

const LINES = [["attack", "공격"], ["midfield", "중원"], ["defense", "수비"]] as const;

export function XI({ d, ov }: { d: ThisWeek | null | undefined; ov: Overview }) {
  const [lu, setLu] = useState<Lineup | null>(null), [pick, setPick] = useState<"next" | "season" | "recent" | null>(null);
  const has = !!d?.xi.placements.length, tab = pick ?? (d === undefined || has ? "next" : "season");
  useEffect(() => {                                              // 시즌·최근 선발은 눌렀을 때만 받는다
    if (tab === "next" || lu) return;
    let a = true; getLineup(ov.team).then((x) => a && setLu(x)).catch(() => {});
    return () => { a = false; };
  }, [tab, lu, ov.team]);
  const xi = tab === "next" ? d?.xi : tab === "season" ? lu?.season : lu?.recent;
  const tabs = ([["next", "다음 경기"], ["season", "시즌"], ["recent", "최근 5경기"]] as const).filter(([k]) => k !== "next" || has);
  return (
    <section aria-labelledby="tm-xi">
      <div className={p.head}><h3 id="tm-xi">XI <span>선발 {xi?.formation ?? ""}</span></h3>
        <Info wide label="선발·전력 기준">
          {d?.xi.basis && <p><b>다음 경기</b> — {d.xi.basis}. 결장 자리는 같은 포지션 최고 OVR</p>}
          <p><b>공격·중원·수비</b> — 라인 상위 선수 OVR + 시즌 폼 + 최근 시즌 득점·실점 보정(±2.5). 부상자 포함</p>
        </Info>
        <div className={p.tabs} role="group" aria-label="선발 기준">{tabs.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setPick(k)}>{l}</button>)}</div></div>
      <div className={s.xi}>
        {xi?.placements.length ? <Eleven xs={xi.placements} club={ov.team} /> : <div className={`${p.wait} ${s.pitchWait}`} />}
        <ul className={s.rail}>{LINES.map(([k, ko]) => { const r = ov.ovr.unit_rank?.[k]; return <li key={k}><span>{ko}</span><Grade v={ov.ovr[k]} big />{r && <small>리그 {r.rank}위</small>}</li>; })}</ul>
      </div>
      {tab === "next" && !!d?.xi.changes.length && <p className={s.say}>{d.xi.changes.map((c) => `${surname(c.out)} → ${c.in ? surname(c.in) : "대체 없음"}`).join(" · ")}</p>}
    </section>
  );
}

export default function Next({ d, team }: { d: ThisWeek | null | undefined; team: string }) {
  const open = useMatchPreview(), m = useLiveFixture(d?.week[0]);
  if (d === undefined) return <div className={p.wait} style={{ height: 300 }} />;
  if (!d) return null;
  const rest = d.week.slice(1, 4), opp = d.opponent;
  return (
    <section className={p.sec} aria-labelledby="tm-next">
      <div className={p.head}><h3 id="tm-next">NEXT <span>다음 경기</span></h3>
        <Info wide label="예측 기준"><p><b>승·무·패</b> — 최근 경기 xG·Elo·결장 손실을 넣은 예측 모델</p></Info></div>
      <div className={s.next}>
        <div>
          {m ? <Duel m={m} team={team} onOpen={open ? () => open(m) : undefined} /> : <p className={p.note}>7일 안 경기 없음</p>}
          {rest.length > 0 && <ul className={s.rest}>{rest.map((x) => {
            const h = x.home.team === team, o = h ? x.away : x.home, k = splitKst(x.kst);
            return <li key={x.event_id ?? x.kickoff}><button type="button" disabled={!open} onClick={() => open?.(x)}><span>{k.date} {k.time}</span><b>{h ? "vs" : "@"} {o.team}</b><i>{compLabel(x)}{o.rank ? ` · ${o.rank}위` : ""}</i></button></li>;
          })}</ul>}
          {d.intl && <p className={p.note}>{d.intl.kind === "tournament" ? "대표팀 대회" : "A매치 기간"} D-{d.intl.days_to} · {d.intl.label} · 소집 {d.intl.n}명</p>}
        </div>
        {m && <div className={s.outs}><Out title={team} xs={d.absences} club={team} />{opp && <Out title={opp.team} xs={opp.absences} club={opp.team} covered={opp.covered} />}</div>}
      </div>
    </section>
  );
}
