"use client";
import type { CSSProperties, MouseEvent } from "react";
import type { InboxTimeline } from "@/lib/api";
import { clubShort, surnames } from "@/lib/names";
import SectionHead from "../SectionHead";
import { useNarrow } from "../TeamSeason";
import { Badge, Face } from "../v2/kit";
import s from "./timeline.module.css";

// 소식함 TIMELINE — 지난 5주 ~ 다음 2주. 위 = 경기(문장·스코어), 아래 = 선수마다 결장 기간. 세로 눈금 = 이 팀 경기라 몇 경기를 비웠는지 바로 보인다.
const T = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 86_400_000, md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8, 10)}`;

export default function Timeline({ d, team, league, accent, open }: { d: InboxTimeline; team: string; league: string; accent: string; open: (e: MouseEvent<HTMLElement>, player: string, photo: string) => void }) {
  const narrow = useNarrow(), now = T(d.today), a = narrow ? now - 17 : T(d.from), b = narrow ? now + 11 : T(d.to), span = b - a + 1;
  const x = (t: number) => Math.min(100, Math.max(0, ((t - a) / span) * 100)), mid = (day: string) => x(T(day) + .5);
  const ms = d.matches.filter((m) => T(m.date) >= a && T(m.date) <= b), next = ms.find((m) => !m.done && T(m.date) >= now - 1), lanes = d.lanes.filter((l) => l.spans.some((v) => !v.to || T(v.to) > a + 2));
  const short = surnames(lanes.map((l) => l.player));
  const wide = narrow ? 245 : 880, px = (t: string) => [...t].reduce((n, c) => n + (c > "\u1100" ? 12.5 : 6.8), 16), fits = (t: string, w: number) => (w / 100) * wide > px(t);      // 막대보다 긴 글은 넣지 않는다(잘린 '허벅…' 대신 설명 풍선)
  return (
    <section className={`card ${s.card}`} style={{ "--ac": accent, "--today": `${x(now + .5)}%` } as CSSProperties}>
      <SectionHead title="TIMELINE" kr="경기와 결장" meta={narrow ? "지난 2주 · 다음 11일" : "지난 5주 · 다음 2주"} info={<>
        <p>위는 경기, 아래는 선수별 결장 기간. 세로 눈금은 이 팀 경기라 막대가 지나간 눈금 수가 비운 경기 수.</p>
        <p>빨강 = 결장 중이던 기간, 초록 끝 = 복귀, 점선 = 복귀 예상까지. 왼쪽이 흐린 막대는 다친 날 기록 없음.</p>
        <p className="muted">복귀 예상일은 TM·FotMob 표기. &apos;초·중순·말&apos;은 어림.</p></>} />
      <div className={s.stage}>
        <div className={s.grid} aria-hidden="true">{ms.map((m) => <i key={m.date + m.opp} data-done={m.done ? "1" : undefined} style={{ left: `${mid(m.date)}%` }} />)}<b><span>TODAY</span></b></div>
        <div className={s.row} data-top="1">
          <div className={s.who}><b>MATCHES</b><small>{next ? `다음 경기 ${T(next.date) <= now ? "오늘" : `D-${T(next.date) - now}`}` : "예정 경기 없음"}</small></div>
          <ol className={s.track}>{ms.map((m) => (
            <li key={m.date + m.opp} data-r={m.done ? m.res : "N"} data-next={m === next ? "1" : undefined} style={{ left: `${mid(m.date)}%` }}
              title={`${m.kst || md(m.date)} · ${m.comp} · ${m.home ? "홈" : "원정"} vs ${m.opp}${m.score ? ` ${m.score}` : ""}`}>
              {m.logo ? <Badge src={m.logo} size={narrow ? 22 : m === next ? 42 : 34} /> : <em>{clubShort(m.opp).slice(0, 3)}</em>}<strong>{m.done ? m.score.replace("-", "–") : md(m.date)}</strong>{!narrow && m.done && <small>{md(m.date)}</small>}
            </li>
          ))}</ol>
        </div>
        {lanes.map((l) => {
          const last = l.spans[l.spans.length - 1], missed = (v: (typeof l.spans)[number]) => ms.filter((m) => m.done && T(m.date) >= (v.from ? T(v.from) : T(v.to)) && T(m.date) < (v.to ? T(v.to) : now + 1));
          return (
            <button type="button" className={s.row} key={l.player} data-now={l.now ? "1" : undefined} onClick={(e) => open(e, l.player, l.photo)}>
              <span className={s.who}><Face club={team} league={league} name={l.player} size={narrow ? 32 : 40} color={l.now ? "var(--danger)" : "var(--positive)"} />
                <span><b>{short(l.player)}</b><small>{l.now ? (l.ban ? "출장 정지" : "결장 중") : `${md(last.to)} 복귀`}</small></span></span>
              <span className={s.track}>{l.spans.map((v, i) => {
                const from = v.from ? T(v.from) : Math.max(a, T(v.to || d.today) - 7), end = v.to ? T(v.to) : now + 1, back = v.back ? T(v.back) : 0;
                if (end <= a) return null;
                const w = Math.max(1.2, x(end) - x(from)), n = v.from ? missed(v).length : 0, long = `${v.why}${n ? ` · ${n}경기` : ""}`, text = [long, v.why, n ? `${n}경기` : ""].find((t) => t && fits(t, w));
                const wait = Math.max(6, x(back || b + 1) - x(end)), room = (t: string) => fits(t, wait) || x(end) + wait + (px(t) / wide) * 100 < 100,
                  says = !back ? v.note || "복귀 미정" : [`${md(v.back)}${v.rough ? "쯤" : ""} 복귀 예상`, `${md(v.back)} 복귀`].find(room) ?? md(v.back);
                return (
                  <span key={i}>
                    <i className={s.bar} data-open={v.from ? undefined : "1"} data-back={v.to ? "1" : undefined} style={{ left: `${x(from)}%`, width: `${w}%` }}
                      title={`${v.why} · ${v.from ? md(v.from) : "시작일 기록 없음"} ~ ${v.to ? md(v.to) : "현재"}`}>{text && <em>{text}</em>}</i>
                    {!v.to && <i className={s.wait} data-none={back ? undefined : "1"} data-after={fits(says, wait) ? undefined : "1"} style={{ left: `${x(end)}%`, width: `${wait}%` }}><em>{says}</em></i>}
                    {v.from && missed(v).map((m) => <u key={m.date} style={{ left: `${mid(m.date)}%` }} />)}
                  </span>
                );
              })}</span>
            </button>
          );
        })}
        {!lanes.length && <p className={s.none}>이 기간 결장 기록 없음</p>}
      </div>
    </section>
  );
}
