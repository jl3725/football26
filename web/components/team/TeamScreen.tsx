"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { feeLabel, fmtEur, getCaptains, getInbox, type Captain, type InboxMsg, type Overview } from "@/lib/api";
import { lgEn } from "@/lib/match";
import { formMeaning, idxMeaning } from "@/lib/meaning";
import { surname } from "@/lib/names";
import { usePins } from "@/lib/pins";
import { useLiveRow } from "@/lib/standings";
import Clamp from "../Clamp";
import Info from "../Info";
import { usePeek } from "../PlayerPeek";
import { useTeamSeason } from "../TeamSeason";
import WindowCard from "../WindowCard";
import { glyphs, inkOn, luminance, toneOf } from "../player/format";
import p from "../player/player.module.css";
import { Fold, Grade, Mean, Shot } from "../v2/kit";
import Next, { useWeek, XI } from "./Next";
import Race, { Five } from "./Race";
import Results from "./Results";
import s from "./team.module.css";

// 팀 첫 화면(v2) — 첫 화면은 그림으로 읽는다: 승점 경쟁·최근 5경기·선발 얼굴·핵심 선수. 숫자 표는 아래 접는 줄.
// 처음 시안은 전부 흰 숫자와 얇은 선이라 깔끔해도 눈이 멈출 곳이 없었다(2026-12-24 사용자 지적).
export default function TeamScreen({ ov, accent }: { ov: Overview; accent: string }) {
  const season = useTeamSeason(ov.team, ov.league), week = useWeek(ov.team), m = ov.manager, g = ov.manager_gap, t = ov.transfers;
  const st = season?.standing, mix = season?.goal_mix?.cur, big = [...t.in].sort((a, b) => b.fee_eur - a.fee_eur)[0];
  return (
    <div className={p.flow}>
      <Mast ov={ov} />
      <div className={s.glance}>
        {season === undefined ? <div className={p.wait} style={{ height: 420, margin: 0 }} /> : season && season.path.path.length > 1
          ? <div><Race d={season} team={ov.team} color={ov.color} /><Five xs={season.recent} team={ov.team} /></div> : <Profile xs={season?.profile ?? []} />}
        <XI d={week} ov={ov} />
      </div>
      <Briefing team={ov.team} />
      {ov.window?.is_open && <WindowCard team={ov.team} league={ov.league} w={ov.window} tin={t.in} tout={t.out} accent={accent} />}
      <Key ov={ov} />
      <Next d={week} team={ov.team} />
      {season && season.path.path.length > 1 && season.profile.length > 0 && <div className={p.sec}><Profile xs={season.profile} /></div>}
      <div className={s.folds}>
        <Fold id="res" title="RESULTS" ko="경기별 결과" answer={st && <>리그 <strong>{st.won}승 {st.drawn}무 {st.lost}패</strong> · 득점 {st.gf} 실점 {st.ga}</>}><Results team={ov.team} league={ov.league} season={season} /></Fold>
        {!ov.window?.is_open && (t.in.length > 0 || t.out.length > 0) && <Fold id="mv" title="TRANSFERS" ko="지난 이적시장" answer={<>영입 {t.in.length} · 이탈 {t.out.length}{big && big.fee_eur > 0 && <> · <strong>{surname(big.player)} {feeLabel(big.fee_eur, big.fee_text)}</strong></>}</>}><Moves ov={ov} /></Fold>}
        <Fold id="mgr" title="MANAGER" ko="감독" answer={m ? <><strong>{m.name}</strong>{m.formation_used ? ` · ${m.formation_used.formation}` : ""}{since(m.appointed)}</> : g?.state === "vacant" ? "공석" : "후임 확인 중"}><Manager ov={ov} /></Fold>
        {(mix?.total || ov.snapshot) && <Fold id="goal" title="GOALS" ko="득점 방식" answer={mix?.total ? <>오픈플레이 <strong>{Math.round((mix.open / mix.total) * 100)}%</strong> · 세트피스 {Math.round((mix.set_piece / mix.total) * 100)}%</> : undefined}><Goals ov={ov} mix={season?.goal_mix} /></Fold>}
        <Fold id="club" title="CLUB" ko="구단" answer={[ov.info?.city, ov.info?.founded && `${ov.info.founded} 창단`, ov.info?.squad_value && `몸값 ${fmtEur(ov.info.squad_value)}`].filter(Boolean).join(" · ")}><Club ov={ov} /></Fold>
      </div>
    </div>
  );
}

/** '18 November 2026' → ' · 2026.11 부임' */
const since = (d?: string) => { const t = d ? new Date(d) : null; return t && !Number.isNaN(t.getTime()) ? ` · ${t.getFullYear()}.${String(t.getMonth() + 1).padStart(2, "0")} 부임` : ""; };

function Mast({ ov }: { ov: Overview }) {
  const live = useLiveRow(ov.team, ov.league), { isPinned, toggle } = usePins();
  const st = live ?? ov.standing, i = ov.info ?? {}, u = ov.ovr.unit_rank, on = isPinned(ov.team);
  const facts: [string, string, string?][] = [["SQUAD OVR 전력", String(ov.ovr.overall), u?.overall ? `리그 ${u.overall.rank}위` : undefined]];
  if (ov.manager) facts.push(["MANAGER 감독", ov.manager.name.replace(/\s*\(interim\)/i, "")]);
  else if (ov.manager_gap) facts.push(["MANAGER 감독", ov.manager_gap.state === "vacant" ? "공석" : "후임 확인 중"]);
  return (
    <header className={`${p.mast} ${s.mast}`} data-dark={luminance(ov.color) < 0.045 ? "1" : undefined}
      style={{ "--club": ov.color, "--on": inkOn(ov.color), "--n": glyphs(ov.team) } as CSSProperties}>
      {ov.logo && <span className={s.crest}><img src={ov.logo} alt="" /></span>}
      <div className={p.id}>
        <p className={p.kick}>{[lgEn(ov.league) || ov.league, i.nick, i.stadium].filter(Boolean).join(" · ")}</p>
        <h2 className={p.name}><b>{ov.team}</b></h2>
      </div>
      <div className={p.ovr}>
        <b>{st.rank || "—"}</b>
        <span title={live?.live ? "라이브 스코어를 더한 잠정 순위" : undefined}>리그 순위 · {st.points}점{live?.live && <em> · {live.live.label} 잠정</em>}</span>
      </div>
      <dl className={p.facts}>{facts.map(([k, v, sub]) => <div key={k}><dt>{k}</dt><dd>{v}{sub && <i>{sub}</i>}</dd></div>)}</dl>
      <div className={p.acts}><button type="button" aria-pressed={on} onClick={() => toggle({ team: ov.team, league: ov.league, logo: ov.logo })}><span>{on ? "PINNED" : "PIN"} <i>{on ? "내 팀에서 빼기" : "내 팀으로 고정"}</i></span></button></div>
    </header>
  );
}

/** 지금 중요한 세 가지 — Inbox 상위. 다음 경기·일정은 아래 NEXT 에 있어 뺀다. */
function Briefing({ team }: { team: string }) {
  const [xs, setXs] = useState<InboxMsg[] | null>(null);
  const peek = usePeek();
  useEffect(() => {
    let a = true;
    getInbox(team).then((d) => a && setXs(d.messages.filter((m) => m.type !== "match_next" && m.type !== "congestion").sort((x, y) => y.prio - x.prio)
      .filter((m, i, xs) => !m.player || xs.findIndex((x) => x.player === m.player) === i).slice(0, 3)))    // 한 선수는 한 번만(지난 부상이 또 나왔다)
      .catch(() => a && setXs([]));
    return () => { a = false; };
  }, [team]);
  if (xs && !xs.length) return null;
  return (
    <section className={s.brief} aria-label="지금 중요한 세 가지">
      {!xs ? [0, 1, 2].map((i) => <div key={i} className={p.wait} style={{ height: 64, margin: 0 }} />) : xs.map((m) => {
        const who = m.action?.kind === "player" ? m.action.name : "";
        const body = <>{m.player && <Shot src={m.photo} name={m.player} />}<b>{m.player || m.title}</b><span>{m.player ? `${m.title} · ` : ""}{m.detail}</span></>;
        return who ? <button key={m.id} type="button" data-tone={m.tone} onClick={(e) => peek(e, { name: who, club: team })}>{body}</button>
          : <div key={m.id} data-tone={m.tone}>{body}</div>;
      })}
    </section>
  );
}

/** 경기 내용 — 잘하는 것부터. 길이 = 리그 안 위치, 색 = 뜻, 흰 눈금 = 리그 평균. */
function Profile({ xs }: { xs: { key: string; kr: string; value: number; rank: number; n: number; prev_rank?: number | null }[] }) {
  if (!xs.length) return <div />;
  return (
    <section aria-labelledby="tm-prof">
      <div className={p.head}><h3 id="tm-prof">PROFILE <span>잘하는 것부터</span></h3>
        <Info wide label="경기 내용 기준"><p>실제 경기 기록으로 본 리그 안 위치 0~99. 흰 눈금 = 50(리그 평균)</p><p>▲▼ = 지난 시즌 순위 대비 3계단 이상</p></Info></div>
      <ul className={s.prof}>{[...xs].sort((a, b) => b.value - a.value).map((a) => {
        const m = idxMeaning(a.value), d = a.prev_rank ? a.prev_rank - a.rank : 0;
        return (
          <li key={a.key} data-tone={m.tone}><h4>{a.kr}<b>{a.rank}위{Math.abs(d) >= 3 && <i>{d > 0 ? "▲" : "▼"}{Math.abs(d)}</i>}</b></h4>
            <span className={s.bar} aria-hidden="true"><u style={{ width: `${a.value}%` }} /></span><Mean m={m} /></li>
        );
      })}</ul>
    </section>
  );
}

function Key({ ov }: { ov: Overview }) {
  const peek = usePeek();
  if (!ov.stars.length) return null;
  return (
    <section className={p.sec} aria-labelledby="tm-key">
      <div className={p.head}><h3 id="tm-key">KEY PLAYERS <span>OVR 상위 {ov.stars.length}명</span></h3>
        <Info label="폼 기준"><p>최근 5경기 평점의 같은 리그·포지션 안 위치(72 = 중간). 기록이 적으면 시즌 폼</p></Info></div>
      <ul className={s.key}>{ov.stars.map((x) => {
        const f = x.form_recent ?? x.form;
        return (
          <li key={x.player}><button type="button" onClick={(e) => peek(e, { name: x.player, club: ov.team, hint: { photo: x.photo, ovr: x.ovr, pos: x.pos } })}>
            <i><Shot src={x.photo} name={x.player} big /><Grade v={x.ovr} big /></i>
            <b>{surname(x.player)}</b><span>{x.pos} · {x.goals}골 {x.assists}도움</span>{f != null && <Mean m={formMeaning(f)}>폼 {f} </Mean>}</button></li>
        );
      })}</ul>
    </section>
  );
}

function Manager({ ov }: { ov: Overview }) {
  const m = ov.manager, g = ov.manager_gap;
  return (
    <div className={s.led}>
      {m ? (
        <>
          <div className={s.mgr}>{m.photo && <img src={m.photo} alt="" />}<div><b>{m.name}</b><p>{m.headline || [m.nationality, m.appointed && `부임 ${m.appointed}`].filter(Boolean).join(" · ")}</p></div></div>
          <table className={p.bill}><tbody>
            {m.formation_used && <tr><th scope="row">주 포메이션<i>{m.formation_used.n}/{m.formation_used.total}경기</i></th><td>{m.formation_used.formation}</td></tr>}
            {m.previous && <tr><th scope="row">전임</th><td className={s.text}>{m.previous.name}</td></tr>}
          </tbody></table>
          {m.bio && <Clamp className={s.bio} text={m.bio} />}
          <p className={s.say}>출처 Wikipedia·FotMob·Wikidata</p>
        </>
      ) : <p className={p.note}>{g ? `${g.state === "vacant" ? "감독 공석" : "후임 확인 중"}${g.previous ? ` · 전임 ${g.previous}` : ""}` : "감독 정보 없음"}</p>}
    </div>
  );
}

function Goals({ ov, mix }: { ov: Overview; mix?: { cur: Mix | null; prev: Mix | null } | null }) {
  const c = mix?.cur, q = mix?.prev, n = ov.snapshot;
  if (!c?.total && !n) return null;
  const pct = (v: Mix | null | undefined, k: "open" | "set_piece" | "pen") => (v?.total ? Math.round((v[k] / v.total) * 100) : null);
  const rows: [string, "open" | "set_piece" | "pen"][] = [["오픈플레이", "open"], ["세트피스", "set_piece"], ["페널티", "pen"]];
  return (
    <div className={s.led}>
      <table className={p.bill}><tbody>
        {c?.total ? rows.map(([l, k]) => <tr key={k}><th scope="row">{l}<i>{c[k]}골{q?.total ? ` · 지난 시즌 ${pct(q, k)}%` : ""}</i></th><td>{pct(c, k)}%</td></tr>)
          : n && ([["오픈플레이", n.open_play], ["세트피스", n.set_piece], ["페널티", n.penalty]] as const).map(([l, v]) => <tr key={l}><th scope="row">{l}</th><td>{v}</td></tr>)}
        {n && <tr><th scope="row">경고<i>경기당 {n.yellow_per_match}</i></th><td>{n.yellows}</td></tr>}
        {n && n.reds > 0 && <tr><th scope="row">퇴장</th><td>{n.reds}</td></tr>}
      </tbody></table>
    </div>
  );
}
type Mix = { total: number; open: number; set_piece: number; pen: number };

function Club({ ov }: { ov: Overview }) {
  const [caps, setCaps] = useState<Captain[]>([]);
  const peek = usePeek(), i = ov.info ?? {}, a = ov.age_summary;
  useEffect(() => { let ok = true; getCaptains(ov.team).then((d) => ok && setCaps(d.captains)).catch(() => {}); return () => { ok = false; }; }, [ov.team]);
  const main = caps.find((c) => c.is_main) ?? caps[0], vice = caps.filter((c) => c !== main).slice(0, 2);
  const who = (c: Captain) => <button key={c.name} type="button" onClick={(e) => peek(e, { name: c.name, club: ov.team })}>{surname(c.name)}{c.injured ? " (결장)" : ""}</button>;
  return (
    <div className={s.led}>
      <table className={p.bill}><tbody>
        {main && <tr><th scope="row">주장</th><td className={s.text}>{who(main)}</td></tr>}
        {vice.length > 0 && <tr><th scope="row">부주장</th><td className={s.text}>{vice.map(who)}</td></tr>}
        {a && <tr><th scope="row">평균 나이<i>리그 {a.league_wavg}</i></th><td>{a.wavg}</td></tr>}
        {i.city && <tr><th scope="row">연고지</th><td className={s.text}>{i.city}</td></tr>}
        {i.founded && <tr><th scope="row">창단</th><td>{i.founded}</td></tr>}
        {ov.capacity > 0 && <tr><th scope="row">관중석</th><td>{ov.capacity.toLocaleString()}</td></tr>}
      </tbody></table>
    </div>
  );
}

function Moves({ ov }: { ov: Overview }) {
  const peek = usePeek(), t = ov.transfers;
  if (!t.in.length && !t.out.length) return null;
  const side = (title: string, xs: typeof t.in, mine: boolean) => (
    <div><h4 className={p.sub}>{title}</h4>
      <table className={p.bill}><tbody>{[...xs].sort((a, b) => b.fee_eur - a.fee_eur).slice(0, 5).map((x) => (
        <tr key={x.player + x.club}><th scope="row"><button type="button" onClick={(e) => peek(e, { name: x.player, club: mine ? ov.team : undefined, hint: { pos: x.pos } })}>{x.player}</button><i>{mine ? "←" : "→"} {x.club}</i></th><td className={x.fee_eur > 0 ? "" : s.text}>{feeLabel(x.fee_eur, x.fee_text)}</td></tr>))}</tbody></table></div>
  );
  return (
    <div className={s.two}>{side("영입 · 이적료 순", t.in, true)}{side("이탈 · 이적료 순", t.out, false)}</div>
  );
}
