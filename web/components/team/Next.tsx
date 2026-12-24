"use client";
import { useEffect, useState } from "react";
import { getLineup, getThisWeek, type Fixture, type Lineup, type Placement, type ThisWeek, type WeekAbsence } from "@/lib/api";
import { compLabel, ddayLabel, splitKst } from "@/lib/match";
import { liveLabel, useLive } from "@/lib/live";
import { useMatchPreview } from "@/lib/matchPreview";
import { surname } from "@/lib/names";
import { useLiveFixture } from "@/lib/standings";
import Info from "../Info";
import { usePeek } from "../PlayerPeek";
import p from "../player/player.module.css";
import s from "./team.module.css";

// 다음 경기 — 상대·예측·결장·예상 선발을 한 곳에. 선발 그림은 하나만 두고 예상·시즌·최근 5경기를 바꿔 본다.
const pc = (v: number) => `${Math.round(v * 100)}%`;
const until = (u: string) => (/^\d{4}-\d{2}-\d{2}$/.test(u) ? `~${u.slice(5).replace("-", ".")}` : u);

function Side({ m, team }: { m: Fixture; team: string }) {
  const live = useLive(m.event_id), home = m.home.team === team, me = home ? m.home : m.away, op = home ? m.away : m.home;
  const { date, time } = splitKst(m.kst), pr = m.model ?? m.prob, w = pr ? (home ? pr.h : pr.a) : 0, l = pr ? (home ? pr.a : pr.h) : 0;
  const fan = m.fans ? (home ? m.fans.h : m.fans.a) : null;
  return (
    <>
      <p className={s.when}>{live && live.state !== "pre" ? <b>{live.state === "in" ? `LIVE ${liveLabel(live)}` : "종료"}</b> : <b>{ddayLabel(m.d_day)}</b>} {date} {time} · {compLabel(m)} {home ? "홈" : "원정"}</p>
      <div className={s.opp}>{op.logo && <img src={op.logo} alt="" />}<div><h4>{op.team}</h4>
        <p>{[op.rank ? `${op.rank}위` : "", op.ovr ? `OVR ${op.ovr}` : "", op.form.length ? `최근 ${op.form.join("")}` : ""].filter(Boolean).join(" · ")}</p></div>
        {live && live.state !== "pre" && <strong>{home ? live.home.score : live.away.score}–{home ? live.away.score : live.home.score}</strong>}</div>
      {pr && (
        <div className={s.odds}>
          <div aria-hidden="true"><u style={{ flexGrow: w }} /><u style={{ flexGrow: pr.d }} /><u style={{ flexGrow: l }} /></div>
          <p><span><b>{pc(w)}</b> 승</span><span><b>{pc(pr.d)}</b> 무</span><span><b>{pc(l)}</b> 패</span></p>
        </div>
      )}
      {(fan != null || m.model?.score) && <p className={p.note}>{[m.model?.score ? `예상 스코어 ${home ? m.model.score : m.model.score.split("-").reverse().join("-")}` : "", fan != null ? `팬 투표 승 ${pc(fan)}` : "", `${me.team} 기준`].filter(Boolean).join(" · ")}</p>}
    </>
  );
}

function Out({ title, xs, club, covered = true }: { title: string; xs: WeekAbsence[]; club: string; covered?: boolean }) {
  const peek = usePeek();
  return (
    <div><h4 className={s.outT}>{title}<span>{covered ? `결장 ${xs.length}` : "결장 정보 없음"}</span></h4>
      <ul className={s.out}>{xs.slice(0, 6).map((a) => (
        <li key={a.player}><button type="button" onClick={(e) => peek(e, { name: a.player, club })}>{surname(a.player)}{a.starter && <em>선발</em>}</button><span>{a.injury}{a.until ? ` ${until(a.until)}` : ""}</span></li>))}
        {xs.length > 6 && <li><span>외 {xs.length - 6}명</span></li>}</ul></div>
  );
}

/** 선으로만 그린 경기장 — 얼굴 대신 이름과 OVR. */
function Eleven({ xs, club }: { xs: Placement[]; club: string }) {
  const peek = usePeek();
  const px = xs.map((a) => a.x);
  xs.forEach((a, i) => {                                         // 같은 줄에서 이름이 부딪히면 가운데 기준으로 넓힌다
    const row = xs.map((b, j) => ({ j, x: b.x, y: b.y })).filter((b) => Math.abs(b.y - a.y) < 5).sort((u, v) => u.x - v.x);
    if (row.length < 2 || row[0].j !== i) return;
    const gap = Math.min(...row.slice(1).map((b, k) => b.x - row[k].x));
    if (gap > 0 && gap < 22) row.forEach((b) => { px[b.j] = Math.max(9, Math.min(91, 50 + (b.x - 50) * (22 / gap))); });
  });
  return (
    <div className={s.pitch}>
      <svg viewBox="0 0 100 124" aria-hidden="true"><rect x=".5" y=".5" width="99" height="123" /><path d="M.5 62h99M28 .5v17h44V.5M28 123.5v-17h44v17M40 .5v6h20v-6M40 123.5v-6h20v6" /><circle cx="50" cy="62" r="11" /></svg>
      {xs.map((a, i) => {
        const real = !!a.player && a.player !== "—" && a.player !== "영입 필요";
        return (
          <button key={a.slot + i} type="button" disabled={!real} data-out={a.injured ? "1" : undefined} style={{ left: `${px[i]}%`, top: `${a.kind === "GK" ? 92 : 4 + a.y * 0.94}%` }}
            title={real ? `${a.player} · ${a.slot}${a.injured ? " · 결장 중" : ""}` : undefined} onClick={(e) => peek(e, { name: a.player, club, hint: { photo: a.photo, ovr: a.ovr ?? undefined } })}>
            <b>{a.ovr ?? "—"}</b><span>{real ? surname(a.player) : "공석"}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function Next({ team }: { team: string }) {
  const [d, setD] = useState<ThisWeek | null | undefined>(undefined);
  const [lu, setLu] = useState<Lineup | null>(null);
  const [tab, setTab] = useState<"next" | "season" | "recent">("next");
  const open = useMatchPreview(), m = useLiveFixture(d?.week[0]);
  useEffect(() => {
    let a = true;
    getThisWeek(team).then((x) => { if (a) { setD(x); if (!x.xi.placements.length) setTab("season"); } }).catch(() => { if (a) { setD(null); setTab("season"); } });
    return () => { a = false; };
  }, [team]);
  useEffect(() => {                                              // 시즌·최근 선발은 눌렀을 때만 받는다
    if (tab === "next" || lu) return;
    let a = true; getLineup(team).then((x) => a && setLu(x)).catch(() => {});
    return () => { a = false; };
  }, [tab, lu, team]);
  if (d === undefined) return <div className={p.wait} style={{ height: 420 }} />;
  const xi = tab === "next" ? d?.xi : tab === "season" ? lu?.season : lu?.recent;
  const tabs = ([["next", "예상"], ["season", "시즌"], ["recent", "최근 5경기"]] as const).filter(([k]) => k !== "next" || d?.xi.placements.length);
  const rest = d?.week.slice(1, 4) ?? [], opp = d?.opponent;
  return (
    <section className={p.sec} aria-labelledby="tm-next">
      <div className={p.head}><h3 id="tm-next">NEXT <span>다음 경기와 선발</span></h3>
        <Info wide label="예측·예상 선발 기준">
          <p><b>승·무·패</b> — 최근 경기 xG·Elo·결장 손실을 넣은 예측 모델.</p>
          {d?.xi.basis && <p><b>예상 선발</b> — {d.xi.basis}. 결장 자리는 같은 포지션 최고 OVR.</p>}
        </Info></div>
      <div className={s.next}>
        <div>
          {m ? <Side m={m} team={team} /> : <p className={p.note}>7일 안 경기 없음</p>}
          {m && open && <button type="button" className={s.link} onClick={() => open(m)}>경기 프리뷰</button>}
          {d && m && <div className={s.outs}><Out title={team} xs={d.absences} club={team} />{opp && <Out title={opp.team} xs={opp.absences} club={opp.team} covered={opp.covered} />}</div>}
          {!!d?.rotation.length && <p className={p.note}>최근 14일 출전 많음 — {d.rotation.map((r) => `${surname(r.player)} ${r.minutes14}′`).join(" · ")}</p>}
          {d?.intl && <p className={p.note}>{d.intl.kind === "tournament" ? "대표팀 대회" : "A매치 기간"} D-{d.intl.days_to} · {d.intl.label} · 소집 {d.intl.n}명</p>}
          {rest.length > 0 && <ul className={s.rest}>{rest.map((x) => {
            const h = x.home.team === team, o = h ? x.away : x.home, k = splitKst(x.kst);
            return <li key={x.event_id ?? x.kickoff}><button type="button" disabled={!open} onClick={() => open?.(x)}><span>{k.date} {k.time}</span><b>{h ? "vs" : "@"} {o.team}</b><i>{compLabel(x)}{o.rank ? ` · ${o.rank}위` : ""}</i></button></li>;
          })}</ul>}
        </div>
        <div>
          <div className={s.xiHead}><b>{xi?.formation ?? "—"}</b>
            <div className={p.tabs} role="group" aria-label="선발 기준">{tabs.map(([k, l]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div></div>
          {xi?.placements.length ? <Eleven xs={xi.placements} club={team} /> : <div className={p.wait} style={{ height: 420, margin: 0 }} />}
          {tab === "next" && !!d?.xi.changes.length && <p className={p.note}>{d.xi.changes.map((c) => `${surname(c.out)} → ${c.in ? surname(c.in) : "대체 없음"}`).join(" · ")}</p>}
        </div>
      </div>
    </section>
  );
}
