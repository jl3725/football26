"use client";
import { useEffect, useMemo, useState } from "react";
import { feeLabel, fmtEur, getDeadline, getDeadlineNeeds, type Deadline, type DeadlineLeague, type DeadlineNeeds, type LateMove, type Talk } from "@/lib/api";
import { LEAGUE_LIST, leagueLabel } from "@/lib/leagues";
import { dLabel, daysTo, mmdd, windowInfo } from "@/lib/window";
import { STAGE } from "../NetRumors";
import { usePeek } from "../PlayerPeek";
import SectionHead from "../SectionHead";
import { FieldGround, SKYTAB, SKYTV, TALLTV } from "../v2/field";
import { useWidth } from "../v2/kit";
import s from "./deadline.module.css";

// DEADLINE DAY — 마감 이틀 전부터 마감 다음 날까지. 팬이 그날 묻는 순서: 얼마 남았나(리그별) → 어느 팀이 아직 급한가(경기장) →
// 방금 누가 왔나 → 무엇이 막판까지 가나. league 를 주면 그 리그만(리그 홈), 없으면 전체 홈.
const ORDER = new Map(LEAGUE_LIST.map((l, i) => [l.key, i]));
const SPOT: Record<string, [number, number]> = { GK: [0.05, 0.5], LB: [0.27, 0.1], CB: [0.2, 0.5], RB: [0.27, 0.9], DM: [0.38, 0.5], CM: [0.52, 0.24], AM: [0.63, 0.62], LW: [0.77, 0.12], RW: [0.77, 0.88], ST: [0.9, 0.5] };
const left = (x: DeadlineLeague) => (x.is_open && x.closes ? daysTo(x.closes, x.tz, true) : 999);
const hot = (x: DeadlineLeague) => x.is_open && x.closing;

export default function DeadlineDay({ league, onPick }: { league?: string; onPick: (team: string, league?: string) => void }) {
  const [d, setD] = useState<Deadline | null | "err">(null), [sel, setSel] = useState(""), [need, setNeed] = useState<DeadlineNeeds | null | "err">(null);
  useEffect(() => {
    let live = true;
    const get = () => getDeadline().then((r) => live && setD(r)).catch(() => live && setD((p) => p || "err"));
    get();
    const t = setInterval(get, 5 * 60_000);                       // 마감 날엔 켜 둔 화면에도 새 영입이 들어오게
    return () => { live = false; clearInterval(t); };
  }, []);
  const open = useMemo(() => (d && d !== "err" ? d.leagues.filter((x) => x.is_open && (league ? x.league === league : left(x) <= 21))
    .sort((a, b) => Number(hot(b)) - Number(hot(a)) || Number(left(a) < 0) - Number(left(b) < 0) || left(a) - left(b) || (ORDER.get(a.league) ?? 99) - (ORDER.get(b.league) ?? 99)) : []), [d, league]);
  const mapLg = league || sel || open.find(hot)?.league || "";
  useEffect(() => {
    if (!mapLg) return;
    let live = true; setNeed(null);
    getDeadlineNeeds(mapLg).then((r) => live && setNeed(r)).catch(() => live && setNeed("err"));
    return () => { live = false; };
  }, [mapLg]);
  if (d === "err" || (d && !open.some(hot))) return null;
  if (!d) return <section className={`card ${s.dd}`} aria-busy="true"><SectionHead title="DEADLINE DAY" kr="이적시장 마감" /><p className={s.none}>불러오는 중</p></section>;

  const first = open[0], info = windowInfo(first), pickLg = league || sel, shown = new Set(open.map((x) => x.league)), mine = (x: { league: string }) => (pickLg ? x.league === pickLg : shown.has(x.league));
  const late = d.late.filter(mine), talks = d.talks.filter(mine);
  return (
    <section className={`card ${s.dd}`} id="deadline-day" aria-label="DEADLINE DAY">
      <SectionHead title="DEADLINE DAY" kr={`${info?.kr ?? ""} 이적시장 마감`} info={<>
        <p>날짜 = FIFA 에 등록된 리그별 선수 등록 기간(현지 날짜). 마감 시각은 리그마다 달라 날짜까지만 표시.</p>
        <ul><li>STILL NEEDED — 포지션 니즈 &lsquo;시급&rsquo; 자리(뎁스·부상·이번 시즌 이적). 팀마다 많아야 두 자리</li><li>JUST IN — 최근 사흘에 새로 확인된 영입(임대 포함, Transfermarkt)</li><li>ON THE TABLE — 최근 나흘, 서로 다른 매체 두 곳 이상이 보도한 협상·합의. 공식 기록 전</li></ul></>} />
      <div className={s.top} data-solo={league ? undefined : "1"}>
        {/* 전체 홈은 바로 위 TRANSFER WINDOW 띠가 큰 숫자를 맡는다 — 같은 D-DAY 를 두 번 크게 쓰지 않는다 */}
        {league && <div className={s.big} data-shut={info?.phase === "shut" ? "1" : undefined}>
          <b>{dLabel(info?.days ?? null)}</b>
          <span>{info?.phase === "shut" ? "마감 · 막판 발표 반영 중" : `${mmdd(info?.date)} 마감`}</span>
        </div>}
        <ul className={s.lgs} aria-label="리그별 마감">
          {!league && <li><button type="button" aria-pressed={!sel} onClick={() => setSel("")}><b>ALL</b><em>{d.leagues.reduce((a, x) => a + (x.is_open ? x.signings : 0), 0)}</em><small>이번 창 영입</small></button></li>}
          {!league && open.map((x) => (
            <li key={x.league}><button type="button" aria-pressed={pickLg === x.league} data-hot={hot(x) ? "1" : undefined} onClick={() => setSel(x.league)}>
              <b>{leagueLabel(x.league)}</b><em>{dLabel(left(x))}</em><small>{mmdd(x.closes)} · 영입 {x.signings}{x.loans > 0 && ` · 임대 ${x.loans}`}</small></button></li>))}
          {league && ([["SIGNINGS", first.signings, "완전 이적"], ["LOANS", first.loans, "임대"], ["SPEND", first.spend_eur ? fmtEur(first.spend_eur) : "€0", "이적료"]] as const).map(([k, v, t]) => <li key={k} className={s.kpi}><b>{k}</b><em>{v}</em><small>이번 창 {t}</small></li>)}
        </ul>
      </div>
      <NeedMap need={need} league={mapLg} shut={left(open.find((x) => x.league === mapLg) ?? first) < 0} onPick={onPick} />
      <div className={s.two}>
        <div><h3>JUST IN <span>방금 확인된 영입</span></h3>{late.length ? <ol className={s.feed}>{late.slice(0, 10).map((x) => <Late key={x.league + x.player + x.to} x={x} today={d.today} onPick={onPick} tag={!pickLg} />)}</ol> : <p className={s.none}>최근 사흘 새 영입 없음</p>}</div>
        <div><h3>ON THE TABLE <span>막판 협상</span></h3>{talks.length ? <ol className={s.feed}>{talks.slice(0, 10).map((x) => <Deal key={x.player + x.to} x={x} tag={!pickLg} />)}</ol> : <p className={s.none}>두 매체 이상이 보도한 협상 없음</p>}</div>
      </div>
    </section>
  );
}

const Crest = ({ src, name, size }: { src?: string; name: string; size: number }) => (src ? <img src={src} alt="" width={size} height={size} loading="lazy" /> : <i className={s.nologo} style={{ width: size, height: size }} aria-hidden="true">{name.slice(0, 1)}</i>);
const Shot = ({ src, name }: { src?: string; name: string }) => <span className={s.shot} aria-hidden="true">{src ? <img src={src} alt="" loading="lazy" /> : name.split(" ").pop()?.slice(0, 2)}</span>;

function Late({ x, today, onPick, tag }: { x: LateMove; today: string; onPick: (t: string, l?: string) => void; tag: boolean }) {
  const [day, time] = x.seen.split(" ");
  return (
    <li><button type="button" onClick={() => onPick(x.to, x.league)}>
      <Shot src={x.photo} name={x.player} />
      <span className={s.who}><b>{x.player}</b><small>{x.from || "무소속"} → {x.to}{tag && ` · ${leagueLabel(x.league)}`}</small></span>
      <Crest src={x.to_logo} name={x.to} size={28} />
      <span className={s.fee}><b data-loan={x.loan ? "1" : undefined}>{x.from ? feeLabel(x.fee_eur, x.fee_text) : "자유 계약"}</b><small>{day === today ? time : `${mmdd(day)} ${time}`}</small></span>
    </button></li>
  );
}

function Deal({ x, tag }: { x: Talk; tag: boolean }) {
  const peek = usePeek(), st = STAGE[x.stage], label = x.stage === "agreed" && x.agree === "personal" ? "TERMS" : st.en;
  return (
    <li><button type="button" onClick={(e) => peek(e, { name: x.player, club: x.from, league: x.pleague ?? undefined, hint: { photo: x.photo, ovr: x.ovr ?? undefined } })}>
      <Shot src={x.photo} name={x.player} />
      <span className={s.who}><b>{x.player}{x.blocked && <em title="파는 구단이 막는다는 보도(최근 10일)">BLOCKED</em>}</b><small>{x.from || "소속 미상"} → {x.to}{tag && ` · ${leagueLabel(x.league)}`}</small></span>
      <Crest src={x.to_logo} name={x.to} size={28} />
      <span className={s.fee}><b style={{ color: st.c }} title={label === "TERMS" ? "선수 개인 조건 합의 보도 — 구단 간 합의 전" : st.ko}>{label}</b></span></button>
      <a href={x.link || undefined} target="_blank" rel="noopener noreferrer" title={x.headline}>매체 {x.outlets}곳<small>{mmdd(x.last)}</small></a>
    </li>
  );
}

/** 아직 못 메운 자리 — 경기장 자리마다 그 자리가 시급한 구단의 문장. 누르면 옆에 구단별 근거. */
function NeedMap({ need, league, shut, onPick }: { need: DeadlineNeeds | null | "err"; league: string; shut: boolean; onPick: (t: string, l?: string) => void }) {
  const [box, w] = useWidth<HTMLDivElement>(720), f = w < 560 ? TALLTV : w < 700 ? SKYTAB : SKYTV, [role, setRole] = useState("");
  const by = useMemo(() => {
    const m = new Map<string, { team: string; logo: string; urgency: number; reason: string; in: string[]; label: string }[]>();
    if (need && need !== "err") for (const t of need.teams) for (const r of t.roles) m.set(r.role, [...(m.get(r.role) ?? []), { team: t.team, logo: t.logo, ...r }]);
    for (const xs of m.values()) xs.sort((a, b) => b.urgency - a.urgency);
    return m;
  }, [need]);
  const top = [...by.entries()].sort((a, b) => b[1].length - a[1].length || b[1][0].urgency - a[1][0].urgency)[0]?.[0] ?? "", cur = by.has(role) ? role : top, rows = by.get(cur) ?? [];
  if (need === "err") return null;
  const cap = f.tall ? 3 : 5, size = f.tall ? 26 : 30;
  return (
    <div className={s.need}>
      <h3>STILL NEEDED <span>{leagueLabel(league)} · {shut ? "못 메우고 닫힌 자리" : "아직 못 메운 자리"}</span>{need && <em>{need.teams.length}<small> / {need.clubs}개 구단</small></em>}</h3>
      <div className={s.map} ref={box}><FieldGround f={f} />
        {need === null && <p className={s.wait}>불러오는 중</p>}
        {need && !need.teams.length && <p className={s.wait}>시급한 자리가 남은 구단 없음</p>}
        {[...by.entries()].filter(([r]) => SPOT[r]).map(([r, xs]) => {
          const [l, t] = SPOT[r], [x, y] = f.at(l, t);
          return (
            <button key={r} type="button" className={s.spot} aria-pressed={cur === r} aria-label={`${xs[0].label} — ${xs.length}개 구단: ${xs.map((q) => q.team).join(", ")}`} onClick={() => setRole(r)}
              style={{ left: `${Math.max(f.tall ? 14 : 7, Math.min(f.tall ? 86 : 93, (x / f.W) * 100))}%`, top: `${(y / f.H) * 100}%`, zIndex: Math.round(y) }}>
              <span><b>{r}</b><strong>{xs.length}</strong></span>
              <span className={s.crests} data-n={Math.min(xs.length, cap + 1)}>{xs.slice(0, xs.length > cap + 1 ? cap : cap + 1).map((q) => <Crest key={q.team} src={q.logo} name={q.team} size={size} />)}{xs.length > cap + 1 && <i>+{xs.length - cap}</i>}</span>
              <u /></button>);
        })}
      </div>
      {rows.length > 0 && (
        <div className={s.side} aria-live="polite">
          <header><b>{cur}</b><span>{rows[0].label}<small>{rows.length}개 구단</small></span></header>
          <ol>{rows.map((q) => (
            <li key={q.team}><button type="button" onClick={() => onPick(q.team, league)}><Crest src={q.logo} name={q.team} size={30} />
              <span><b>{q.team}</b><small>{q.reason}</small>{q.in.length > 0 && <small className={s.got}>+ {q.in.join(", ")}</small>}</span>
              <strong>{q.urgency}</strong></button></li>))}</ol>
        </div>)}
    </div>
  );
}
