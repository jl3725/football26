"use client";
import { useEffect, useState, type CSSProperties } from "react";
import { feeLabel, fmtEur, getCaptains, getInbox, type Captain, type InboxMsg, type Overview } from "@/lib/api";
import { lgEn } from "@/lib/match";
import { formMeaning, idxMeaning, ovrBand, rankMeaning } from "@/lib/meaning";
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
import Next from "./Next";
import Results from "./Results";
import s from "./team.module.css";

// 팀 첫 화면(v2) — 지금 이 팀이 어디에 있고(순위), 왜 그런지(시즌 결과 · 전력 대 성적), 다음은 누구인지.
// 예전엔 경기장 그림 세 장에 거의 같은 명단이 세 번, 순위가 네 번 나왔다 → 한 번씩만.
const LINES = [["attack", "공격", "gf"], ["midfield", "중원", null], ["defense", "수비", "ga"]] as const;

export default function TeamScreen({ ov, accent }: { ov: Overview; accent: string }) {
  const season = useTeamSeason(ov.team, ov.league);
  return (
    <div className={p.flow}>
      <Mast ov={ov} />
      <Briefing team={ov.team} />
      {ov.window?.is_open && <WindowCard team={ov.team} league={ov.league} w={ov.window} tin={ov.transfers.in} tout={ov.transfers.out} accent={accent} />}
      <Results team={ov.team} league={ov.league} season={season} />
      <Next team={ov.team} />
      <Strength ov={ov} profile={season?.profile ?? []} />
      <Key ov={ov} />
      <div className={p.trio}><Manager ov={ov} /><Goals ov={ov} mix={season?.goal_mix} /><Club ov={ov} /></div>
      {!ov.window?.is_open && <Moves ov={ov} />}
    </div>
  );
}

function Mast({ ov }: { ov: Overview }) {
  const live = useLiveRow(ov.team, ov.league), { isPinned, toggle } = usePins();
  const st = live ?? ov.standing, i = ov.info ?? {}, u = ov.ovr.unit_rank, on = isPinned(ov.team);
  const facts: [string, string, string?][] = [["SQUAD OVR 전력", String(ov.ovr.overall), u?.overall ? `리그 ${u.overall.rank}위` : undefined]];
  if (ov.manager) facts.push(["MANAGER 감독", ov.manager.name.replace(/\s*\(interim\)/i, "")]);
  else if (ov.manager_gap) facts.push(["MANAGER 감독", ov.manager_gap.state === "vacant" ? "공석" : "후임 확인 중"]);
  if (i.squad_value) facts.push(["SQUAD VALUE 몸값", fmtEur(i.squad_value), i.value_rank ? `리그 ${i.value_rank}위` : undefined]);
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
        const body = <><b>{m.player || m.title}</b><span>{m.player ? `${m.title} · ` : ""}{m.detail}</span></>;
        return who ? <button key={m.id} type="button" data-tone={m.tone} onClick={(e) => peek(e, { name: who, club: team })}>{body}</button>
          : <div key={m.id} data-tone={m.tone}>{body}</div>;
      })}
    </section>
  );
}

/** 전력 대 성적 — 왼쪽은 가진 선수(OVR), 오른쪽은 실제 경기 내용. */
function Strength({ ov, profile }: { ov: Overview; profile: { key: string; kr: string; value: number; rank: number; n: number; hint: string; prev_rank?: number | null }[] }) {
  const cur = ov.ovr.record?.current, peek = usePeek();
  return (
    <section className={p.sec} aria-labelledby="tm-str">
      <div className={p.head}><h3 id="tm-str">STRENGTH <span>가진 전력과 실제 경기 내용</span></h3>
        <Info wide label="전력·경기 내용 기준">
          <p><b>전력</b> — 라인 상위 선수 OVR + 이번 시즌 폼 + 최근 시즌 득점·실점 보정(±2.5). 부상자 포함.</p>
          <p><b>경기 내용</b> — 가운데 눈금 = 50(리그 평균). ▲▼ = 지난 시즌 순위 대비 3계단 이상.</p>
        </Info></div>
      <div className={s.two}>
        <div>
          {LINES.map(([k, ko, rec]) => {
            const v = ov.ovr[k], r = ov.ovr.unit_rank?.[k], pg = cur && rec ? (rec === "gf" ? cur.gf_pg : cur.ga_pg) : null, pr = cur && rec ? (rec === "gf" ? cur.gf_rank : cur.ga_rank) : null;
            return (
              <div className={s.unit} key={k}>
                <b>{v}</b>
                <div>
                  <h4>{ko}{r && <span className={p[toneOf(rankMeaning(r.rank, r.n)) ?? ""]}>리그 {r.rank}위</span>}</h4>
                  <p>{(ov.ovr.units?.[k] ?? []).map((x) => <button key={x.player} type="button" title={x.injured ? "결장 중" : undefined} data-out={x.injured ? "1" : undefined} onClick={(e) => peek(e, { name: x.player, club: ov.team })}>{surname(x.player)}</button>)}</p>
                  {pg != null && pr != null && <p className={s.rec}>경기당 {rec === "gf" ? "득점" : "실점"} {pg.toFixed(2)} · <span className={p[toneOf(rankMeaning(pr, cur!.n)) ?? ""]}>{pr}위</span></p>}
                </div>
              </div>
            );
          })}
        </div>
        {profile.length > 0 && (
          <ul>{profile.map((a) => {
            const m = idxMeaning(a.value), d = a.prev_rank ? a.prev_rank - a.rank : 0;
            return (
              <li key={a.key} className={`${p.met} ${p[toneOf(m) ?? ""] ?? ""}`} title={m.label}>
                <span>{a.kr}</span><i>{a.rank}위{Math.abs(d) >= 3 ? ` ${d > 0 ? "▲" : "▼"}${Math.abs(d)}` : ""}</i>
                <span className={p.rule} aria-hidden="true"><u style={{ left: `${Math.min(50, a.value)}%`, width: `${Math.abs(a.value - 50)}%` }} /><b style={{ left: `${a.value}%` }} /></span>
                <strong>{a.value}</strong>
              </li>
            );
          })}</ul>
        )}
      </div>
    </section>
  );
}

function Key({ ov }: { ov: Overview }) {
  const peek = usePeek();
  if (!ov.stars.length) return null;
  const f = (v?: number | null) => (v == null ? "—" : <span className={p[toneOf(formMeaning(v)) ?? ""]}>{v}</span>);
  const seen = new Map<string, string[]>();                       // 부문별 1위 — 같은 선수는 한 번에
  for (const l of ov.leaders) seen.set(l.player, [...(seen.get(l.player) ?? []), `${l.label} ${l.value}`]);
  return (
    <section className={p.sec} aria-labelledby="tm-key">
      <div className={p.head}><h3 id="tm-key">KEY PLAYERS <span>OVR 상위 {ov.stars.length}명</span></h3></div>
      <table className={`${p.log} ${s.key}`}>
        <thead><tr><th>선수</th><th>OVR</th><th>시즌 폼</th><th>최근 5</th><th>골</th><th>도움</th></tr></thead>
        <tbody>{ov.stars.map((x) => (
          <tr key={x.player}>
            <th scope="row"><button type="button" onClick={(e) => peek(e, { name: x.player, club: ov.team, hint: { photo: x.photo, ovr: x.ovr, pos: x.pos } })}>{x.player}</button><i>{x.pos}</i></th>
            <td title={ovrBand(x.ovr).ko}>{x.ovr}</td><td>{f(x.form)}</td><td>{f(x.form_recent)}</td><td>{x.goals}</td><td>{x.assists}</td>
          </tr>))}</tbody>
      </table>
      {seen.size > 0 && <p className={p.note}>팀 1위 — {[...seen].map(([n, xs]) => `${surname(n)} ${xs.join(" · ")}`).join(" / ")}</p>}
    </section>
  );
}

function Manager({ ov }: { ov: Overview }) {
  const m = ov.manager, g = ov.manager_gap;
  return (
    <section className={p.led} aria-labelledby="tm-mgr">
      <div className={p.head}><h3 id="tm-mgr">MANAGER <span>감독</span></h3>
        {m && <Info label="감독 정보 출처"><p>소속·부임일·직전 팀 — 감독 경력 자료(Wikipedia·FotMob·Wikidata)</p><p>소개 글 — Wikipedia, 현재 소속과 맞는 글만 표시</p></Info>}</div>
      {m ? (
        <>
          <div className={s.mgr}>{m.photo && <img src={m.photo} alt="" />}<div><b>{m.name}</b><p>{m.headline || [m.nationality, m.appointed && `부임 ${m.appointed}`].filter(Boolean).join(" · ")}</p></div></div>
          <table className={p.bill}><tbody>
            {m.formation_used && <tr><th scope="row">주 포메이션<i>{m.formation_used.n}/{m.formation_used.total}경기</i></th><td>{m.formation_used.formation}</td></tr>}
            {m.previous && <tr><th scope="row">전임</th><td className={s.text}>{m.previous.name}</td></tr>}
          </tbody></table>
          {m.bio && <Clamp className={s.bio} text={m.bio} />}
        </>
      ) : <p className={p.note}>{g ? `${g.state === "vacant" ? "감독 공석" : "후임 확인 중"}${g.previous ? ` · 전임 ${g.previous}` : ""}` : "감독 정보 없음"}</p>}
    </section>
  );
}

function Goals({ ov, mix }: { ov: Overview; mix?: { cur: Mix | null; prev: Mix | null } | null }) {
  const c = mix?.cur, q = mix?.prev, n = ov.snapshot;
  if (!c?.total && !n) return null;
  const pct = (v: Mix | null | undefined, k: "open" | "set_piece" | "pen") => (v?.total ? Math.round((v[k] / v.total) * 100) : null);
  const rows: [string, "open" | "set_piece" | "pen"][] = [["오픈플레이", "open"], ["세트피스", "set_piece"], ["페널티", "pen"]];
  return (
    <section className={p.led} aria-labelledby="tm-goal">
      <div className={p.head}><h3 id="tm-goal">GOALS <span>득점 방식</span></h3></div>
      <table className={p.bill}><tbody>
        {c?.total ? rows.map(([l, k]) => <tr key={k}><th scope="row">{l}<i>{c[k]}골{q?.total ? ` · 지난 시즌 ${pct(q, k)}%` : ""}</i></th><td>{pct(c, k)}%</td></tr>)
          : n && ([["오픈플레이", n.open_play], ["세트피스", n.set_piece], ["페널티", n.penalty]] as const).map(([l, v]) => <tr key={l}><th scope="row">{l}</th><td>{v}</td></tr>)}
        {n && <tr><th scope="row">경고<i>경기당 {n.yellow_per_match}</i></th><td>{n.yellows}</td></tr>}
        {n && n.reds > 0 && <tr><th scope="row">퇴장</th><td>{n.reds}</td></tr>}
      </tbody></table>
    </section>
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
    <section className={p.led} aria-labelledby="tm-club">
      <div className={p.head}><h3 id="tm-club">CLUB <span>구단</span></h3></div>
      <table className={p.bill}><tbody>
        {main && <tr><th scope="row">주장</th><td className={s.text}>{who(main)}</td></tr>}
        {vice.length > 0 && <tr><th scope="row">부주장</th><td className={s.text}>{vice.map(who)}</td></tr>}
        {a && <tr><th scope="row">평균 나이<i>리그 {a.league_wavg}</i></th><td>{a.wavg}</td></tr>}
        {i.city && <tr><th scope="row">연고지</th><td className={s.text}>{i.city}</td></tr>}
        {i.founded && <tr><th scope="row">창단</th><td>{i.founded}</td></tr>}
        {ov.capacity > 0 && <tr><th scope="row">관중석</th><td>{ov.capacity.toLocaleString()}</td></tr>}
      </tbody></table>
    </section>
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
    <section className={p.sec} aria-labelledby="tm-mv">
      <div className={p.head}><h3 id="tm-mv">TRANSFERS <span>지난 이적시장 · 이적료 순 5명씩</span></h3></div>
      <div className={s.two}>{side("영입", t.in, true)}{side("이탈", t.out, false)}</div>
    </section>
  );
}
