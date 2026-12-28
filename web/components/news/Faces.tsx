"use client";
import { useEffect, useState, type CSSProperties } from "react";
import type { NewsFace, NewsTrack } from "@/lib/api";
import { useCutouts } from "@/lib/cutouts";
import { outletName, surname, surnames } from "@/lib/names";
import { KIND, KindTag, StageMeter } from "../NewsTab";
import { usePeek } from "../PlayerPeek";
import SectionHead from "../SectionHead";
import { useNarrow } from "../TeamSeason";
import s from "./faces.module.css";

// 뉴스 IN THE NEWS — 최근 2주 기사에 이름이 나온 선수. 얼굴 크기 = 기사 수, 가운데가 1위. 누르면 아래에 그 선수 기사.
const KINDS = ["transfer", "injury", "match", "interview", "official", "other"];

export default function Faces({ xs, team, league, accent, track }: { xs: NewsFace[]; team: string; league: string; accent: string; track?: NewsTrack | null }) {
  const narrow = useNarrow(), cut = useCutouts(league), peek = usePeek(), [who, setWho] = useState(xs[0]?.player ?? ""), [bad, setBad] = useState<string[]>([]);
  useEffect(() => setWho(xs[0]?.player ?? ""), [xs]);
  const show = xs.slice(0, narrow ? 5 : 9), top = show[0]?.n ?? 1, f = show.find((p) => p.player === who) ?? show[0];
  if (show.length < 3 || !f) return null;
  const order = show.map((p, i) => ({ p, i })).sort((a, b) => (a.i % 2 ? -a.i : a.i) - (b.i % 2 ? -b.i : b.i));      // 1위 가운데, 2위 왼쪽, 3위 오른쪽 …
  // 폭을 기사 수만큼 나눠 갖는다(무대 폭의 %) — 몇 명이든 넘치지 않고, 셋뿐이어도 지나치게 커지지 않게
  const part = (n: number) => .42 + .58 * Math.sqrt(n / top), all = show.reduce((a, p) => a + part(p.n), 0), size = (n: number) => Math.min((part(n) / all) * 97, part(n) * (narrow ? 34 : 19)), peak = Math.max(1, ...f.days);
  const kinds = KINDS.filter((k) => f.kinds[k]).sort((a, b) => f.kinds[b] - f.kinds[a]);
  const short = surnames(show.map((p) => p.player));
  return (
    <section className={`card ${s.card}`} style={{ "--ac": accent } as CSSProperties}>
      <SectionHead title="IN THE NEWS" kr="화제의 선수" meta="최근 2주" info={<><p>최근 2주 기사 제목·요약에 이름이 나온 이 팀 선수. 얼굴 크기 = 기사 수(같은 제목은 한 건), 아래 띠 = 기사 종류.</p></>} />
      <div className={s.stage}>
        {order.map(({ p, i }) => {
          const src = cut(team, p.player)?.head, ok = src && !bad.includes(src);
          return (
            <button type="button" key={p.player} aria-pressed={p === f} onClick={() => setWho(p.player)} style={{ "--d": `${size(p.n).toFixed(2)}cqw`, zIndex: 20 - i } as CSSProperties} data-big={i < 3 ? "1" : undefined} title={`${p.player} · 기사 ${p.n}건`}>
              <span className={s.pic}>{ok ? <img src={src} alt="" onError={() => setBad((b) => [...b, src])} /> : <em>{surname(p.player).slice(0, 2)}</em>}</span>
              <b>{short(p.player)}</b><strong>{p.n}<small>건</small></strong>
              <span className={s.mix} aria-hidden="true">{KINDS.filter((k) => p.kinds[k]).map((k) => <i key={k} className={`k-${k}`} style={{ flex: p.kinds[k] }} />)}</span>
            </button>
          );
        })}
      </div>
      <ul className={s.key}>{KINDS.filter((k) => show.some((p) => p.kinds[k])).map((k) => <li key={k} className={`k-${k}`}>{KIND[k][0]}<span>{KIND[k][1]}</span></li>)}</ul>
      <div className={s.more} key={f.player}>
        <div className={s.lead}><b>{f.player}</b><span>{kinds.slice(0, 4).map((k) => `${KIND[k][1]} ${f.kinds[k]}`).join(" · ")}</span>
          <div className={s.days} role="img" aria-label={`날짜별 기사 수 — 최근 2주 ${f.n}건`}>{f.days.map((n, i) => <i key={i} data-n={n || undefined} style={{ height: `${n ? 14 + (n / peak) * 86 : 5}%` }} title={`${f.days.length - 1 - i}일 전 ${n}건`} />)}</div><p><span>2주 전</span><span>최근</span></p>
          <button type="button" onClick={(e) => peek(e, { name: f.player, club: team, league })}>선수 카드</button></div>
        <ul>{f.articles.slice(0, narrow ? 3 : 5).map((a) => <li key={a.link}><a href={a.link} target="_blank" rel="noreferrer">
          <span className={s.t}><KindTag k={a.kind || "other"} />{a.kind === "transfer" && <StageMeter stage={a.stage} track={track} />}</span><b>{a.headline}</b><small>{outletName(a.source)} · {+a.day.slice(5, 7)}/{+a.day.slice(8, 10)}</small></a></li>)}</ul>
      </div>
    </section>
  );
}
