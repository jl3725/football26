"use client";
import { kstDate } from "@/lib/kst";
import { useEffect, useState } from "react";
import { getAnalytics, getSchedule, type Analytics, type Match, type Overview } from "@/lib/api";
import { backBy } from "@/lib/meaning";
import { titleCase } from "@/lib/names";
import Info from "../../Info";
import { usePeek } from "../../PlayerPeek";
import SectionHead from "../../SectionHead";
import { Badge, Face, useWidth } from "../../v2/kit";

// 부상 — 언제 돌아오고 그때까지 어느 경기를 빠지나(복귀 달력), 이번 시즌 어디가 가장 비었나(시즌 결장).
const DAY = 864e5, LINE = [["ATT", "공격", "#d98169"], ["MID", "중원", "#caa64e"], ["DEF", "수비", "#6aa6e0"], ["GK", "골키퍼", "#7fb4f0"]] as const;
/** 복귀 예상 — 날짜면 그날, '1월 초·중순·말'이면 그 열흘의 처음과 끝, 그 밖(출전 불투명·약 3주)은 null. */
const back = (s: string, now: Date): { lo: Date; d: Date; about: string } | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s || ""); if (m) { const d = new Date(+m[3], +m[2] - 1, +m[1]); return { lo: d, d, about: "" }; }
  const q = /^(\d{1,2})월\s*(초|중순|말)?\s*복귀 예상$/.exec(s || ""); if (!q) return null;
  const mo = +q[1] - 1, y = now.getFullYear() + (mo < now.getMonth() - 1 ? 1 : 0), end = new Date(y, mo + 1, 0).getDate(), [a, b] = q[2] === "초" ? [1, 10] : q[2] === "중순" ? [11, 20] : q[2] === "말" ? [21, end] : [1, end];
  return { lo: new Date(y, mo, a), d: new Date(y, mo, b), about: `${q[1]}월${q[2] ? ` ${q[2]}` : ""}` };
};
const later = <T extends { d: Date }>(b: T | null, now: Date) => (b && b.d >= now ? b : null);            // 예정일이 지났는데 아직 명단에 있음 = 미정
const wide = (s: string, k: number) => [...s].reduce((n, c) => n + (/[가-힣]/.test(c) ? k : k * 0.58), 0);
const md = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`;

export default function Medical({ ov }: { ov: Overview }) {
  const [box, w] = useWidth<HTMLDivElement>(900), [ms, setMs] = useState<Match[]>([]), [an, setAn] = useState<Analytics | null>(null), peek = usePeek();
  useEffect(() => {
    let a = true; setMs([]); setAn(null);
    getSchedule(ov.team).then((x) => a && setMs(x.matches)).catch(() => {}); getAnalytics(ov.team).then((x) => a && setAn(x)).catch(() => {});
    return () => { a = false; };
  }, [ov.team]);
  const now = new Date(`${kstDate()}T00:00`);
  const men = ov.injuries.map((x) => ({ ...x, d: null as Date | null, lo: null as Date | null, about: "", ...later(back(x.until, now), now) })).sort((a, b) => (a.d?.getTime() ?? 9e15) - (b.d?.getTime() ?? 9e15)), known = men.flatMap((x) => (x.d ? [x.d.getTime()] : []));
  const span = Math.min(98, Math.max(35, ...known.map((t) => (t - now.getTime()) / DAY + 7))), side = w < 620 ? 0 : 236, lane = Math.max(120, w - side - 8), px = (t: number) => (Math.min(span, Math.max(0, (t - now.getTime()) / DAY)) / span) * lane;
  const next = ms.filter((m) => m.status !== "completed" && !m.result).map((m) => ({ m, t: new Date(`${m.date}T00:00`).getTime() })).filter((x) => x.t >= now.getTime()).sort((a, b) => a.t - b.t), shown = next.filter((x) => x.t <= now.getTime() + span * DAY);
  let last = -99; const marks = shown.map((x) => { const at = px(x.t), crest = at - last >= 24; if (crest) last = at; return { ...x, at, crest }; });
  const months: { at: number; l: string }[] = []; for (let d = new Date(now.getFullYear(), now.getMonth() + 1, 1); (d.getTime() - now.getTime()) / DAY < span; d = new Date(d.getFullYear(), d.getMonth() + 1, 1)) months.push({ at: px(d.getTime()), l: `${d.getMonth() + 1}월` });
  const missed = Object.values(an?.line_missed ?? {}).reduce((a, b) => a + b, 0), top = Math.max(1, ...(an?.injuries ?? []).map((x) => x.games_missed));
  return (
    <section className="card mdc" id="sq-med" aria-label="부상">
      <SectionHead title="TREATMENT ROOM" kr="부상·복귀 예상" meta={`${men.length}명`} info={<><p>막대 끝 = 복귀 예상일(Transfermarkt·FotMob). <b>결장 예정</b> = 그날까지 잡힌 경기 수(전 대회).</p><p className="muted">점선 = 아직 정해지지 않은 기간. '1월 말'처럼 대략만 나온 선수는 그 열흘이 점선.</p></>} />
      <div ref={box}>{men.length === 0 ? <p className="mdc-0">현재 부상자 없음</p> : (
        <div className="mdc-t" data-tall={side ? undefined : "1"}>
          <div className="mdc-c" style={{ marginLeft: side }}>{months.map((m) => <span key={m.l} style={{ left: m.at }}>{m.l}</span>)}{marks.map((x) => <i key={x.m.event_id ?? x.t} data-dot={x.crest ? undefined : "1"} style={{ left: x.at }} title={`${md(new Date(x.t))} ${x.m.opponent} · ${x.m.comp}`}>{x.crest && <Badge src={x.m.opp_logo} size={20} />}</i>)}</div>
          <ul>{men.map((x) => { const end = x.d ? px(x.d.getTime()) : lane, sure = x.lo ? px(x.lo.getTime()) : 0, n = x.d ? next.filter((q) => q.t <= x.d!.getTime()).length : 0, n0 = x.about ? next.filter((q) => q.t < x.lo!.getTime()).length : n, word = x.about || (x.d ? md(x.d) : backBy(x.until).replace("복귀 시점 미정", "미정") || "미정"), em = n ? `결장 예정 ${n0 < n ? `${n0}–${n}` : n}` : "", need = wide(word, 15) + (em ? wide(em, 11.5) + 7 : 0) + 12, inn = Math.max(10, end) + 8 + need > lane, over = !!x.d && (x.d.getTime() - now.getTime()) / DAY > span; return (
            <li key={x.player}><button type="button" onClick={(e) => peek(e, { name: x.player, club: ov.team, hint: { photo: x.photo, pos: x.pos } })}>
              <span className="mdc-w" style={{ width: side || undefined }}><Face club={ov.team} league={ov.league} name={x.player} color="#ff7285" size={38} /><span><b>{x.player}</b><small>{x.injury || "부상"}{x.source === "fotmob" && " · FotMob"}</small></span></span>
              <span className="mdc-l">{marks.map((q) => <i key={q.m.event_id ?? q.t} style={{ left: q.at }} data-miss={x.d && q.t > x.d.getTime() ? undefined : "1"} />)}
                {x.about && <i className="mdc-b" data-open="1" style={{ width: Math.max(10, end) }} />}{(!x.about || sure > 4) && <i className="mdc-b" data-open={x.d ? undefined : "1"} data-over={over ? "1" : undefined} style={{ width: Math.max(10, x.about ? sure : end) }} />}
                <b style={inn ? { right: 0 } : { left: Math.max(10, end) + 8 }} data-in={inn ? "1" : undefined}>{word}{em && <em>{em}</em>}</b></span>
            </button></li>); })}</ul>
        </div>)}</div>
      {(ov.injury_returns ?? []).length > 0 && <p className="mdc-r"><b>RETURNED</b>{ov.injury_returns!.map((r) => <span key={r.player}>{titleCase(r.player)} {r.date.slice(5).replace("-", "/")}</span>)}<Info label="복귀 판정"><p>부상 시작 뒤 실제로 출전한 선수는 복귀로 봄(날짜 = 그 출전).</p></Info></p>}
      {an && missed > 0 && (
        <div className="mdc-s"><h4>SEASON ABSENCES <span>이번 시즌 부상 결장 {missed}경기</span>{missed < 5 && <span> · 표본 적음</span>}</h4>
          <div className="mdc-p" data-tall={side ? undefined : "1"} role="img" aria-label={LINE.map(([k, ko]) => `${ko} ${an.line_share[k] || 0}%`).join(", ")}>{LINE.map(([k, ko, c]) => (an.line_share[k] || 0) > 0 && <i key={k} style={{ flexGrow: an.line_share[k], background: c }}>{an.line_share[k] >= 9 && <b>{!side && k === "GK" ? "GK" : ko} {an.line_share[k]}%</b>}</i>)}</div>
          <ul>{an.injuries.map((x) => <li key={x.player}><button type="button" onClick={(e) => peek(e, { name: x.player, club: ov.team, hint: { photo: x.photo } })}><Face club={ov.team} league={ov.league} name={x.player} size={32} /><span><b>{x.player}</b><small>{x.injury || "부상"} · {x.days_out}일</small><i><i style={{ width: `${(x.games_missed / top) * 100}%`, background: LINE.find(([k]) => k === x.line)?.[2] ?? "#8a94a3" }} /></i></span><strong>{x.games_missed}<small>경기</small></strong></button></li>)}</ul>
        </div>)}
    </section>
  );
}
