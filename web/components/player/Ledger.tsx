"use client";
import { useEffect, useState } from "react";
import { fmtEur, getPlayerNews, getSimilar, type PlayerDetail, type PlayerNewsItem, type SimilarResult } from "@/lib/api";
import { influenceMeaning, ovrBand, scoreMeaning } from "@/lib/meaning";
import { lgEn } from "@/lib/match";
import { useInfluence } from "../PlayerInfluence";
import { usePeek } from "../PlayerPeek";
import EnOriginal from "../EnOriginal";
import Info from "../Info";
import { md, toneOf, ym } from "./format";
import s from "./player.module.css";

const sign = (v: number) => `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;

/** WHY 89 — OVR 을 영수증처럼 한 줄씩 더한다. */
export function Why({ d }: { d: PlayerDetail }) {
  const [open, setOpen] = useState(false);                       // 폰에서만 접는다(큰 화면은 늘 펼침 — CSS)
  const ps = d.ovr_parts ?? [], r = d.ratings;
  if (!ps.length) return null;
  // 같은 이름은 한 줄로(베테랑 두 단계) · 합이 OVR 과 안 맞으면 나머지도 숨기지 않고 한 줄(지금 서버는 '팀 성적' 몫을 빼고 준다)
  const rows: { k: string; v: number; ko: string }[] = [];
  for (const p of ps) {
    const k = p.ko.split(" — ")[0].split("(")[0].trim(), same = rows.find((x) => x.k === k);
    if (same) { same.v += p.value; same.ko += ` · ${p.ko}`; } else rows.push({ k, v: p.value, ko: p.ko });
  }
  const gap = d.ovr - ps.reduce((a, p) => a + p.value, 0);
  if (Math.abs(gap) >= 0.6) rows.push({ k: "팀 성적 등 나머지", v: gap, ko: "팀 성적 반영과 반올림 — 항목별로 나누지 않은 몫" });
  const src = r && [["이번 시즌", r.blend], ["Sofascore", r.sofascore], ["FotMob", r.fotmob], ["365Scores", r.s365], ["지난 시즌", r.prev_blend]].filter((x): x is [string, number] => !!x[1]);
  const h = d.ovr_history ?? [], h0 = h[0], moved = h0 ? d.ovr - h0.ovr : 0, prev = d.trend?.ovr_prev;
  const top = rows.slice(1).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 2);
  return (
    <section className={s.led} aria-labelledby="ps-why" data-fold={open ? undefined : "1"}>
      <div className={s.head}><h3 id="ps-why">WHY {d.ovr} <span>OVR 계산</span></h3>
        <Info wide label="OVR 계산 방식">
          <p><b>OVR</b> = 시장가치로 정한 기준점 + 경기력·나이·포지션 보정.</p>
          <p>30세 이상은 나이로 깎인 몸값 대신 평점을 더 반영, 21세 이하는 출전이 쌓이기 전까지 기준점 쪽으로 당김.</p>
          <ul>{ps.map((p) => <li key={p.key}>{p.ko}</li>)}</ul>
        </Info></div>
      <button type="button" className={s.fold} aria-expanded={open} onClick={() => setOpen((x) => !x)}>
        <span>{rows[0].k} {rows[0].v.toFixed(1)}{top.map((x) => ` · ${x.k} ${sign(x.v)}`).join("")}</span><b>{open ? "접기" : "전체"}</b>
      </button>
      <table className={s.bill}><tbody>
        {rows.map((x, i) => <tr key={x.k} title={x.ko}><th scope="row">{x.k}</th><td>{i ? sign(x.v) : x.v.toFixed(1)}</td></tr>)}
        <tr className={s.sum}><th scope="row">{ovrBand(d.ovr).ko}</th><td>{d.ovr}</td></tr>
      </tbody></table>
      {src && src.length > 0 && <dl className={s.fine}>{src.map(([k, v], i) => <div key={k}><dt>{i ? k : "평점"}</dt><dd>{v.toFixed(2)}</dd></div>)}</dl>}
      {(h0 || prev) && <p className={s.note}>{h0 && <>{md(h0.date)} 이후 OVR {moved ? <b className={moved > 0 ? s.good : s.weak}>{h0.ovr} → {d.ovr}</b> : "변동 없음"}</>}
        {h0 && prev ? " · " : ""}{prev ? <>지난 시즌 {prev}{prev !== d.ovr && <> <b className={d.ovr > prev ? s.good : s.weak}>{d.ovr > prev ? "+" : "−"}{Math.abs(d.ovr - prev)}</b></>}</> : null}</p>}
    </section>
  );
}

/** 팀 안 자리·순위·몸값 — 흩어져 있던 세 조각을 한 칸에. */
export function Standing({ d }: { d: PlayerDetail }) {
  const { d: inf, p } = useInfluence(d.team, d.player);
  const vs = d.value_history ?? [], v0 = vs[0]?.value_eur, v1 = d.value_eur, pct = v0 && v1 ? Math.round(((v1 - v0) / v0) * 100) : 0;
  const why = p?.why.filter((x) => x !== p.role_ko) ?? [];
  if (inf && !p && !d.badges.length && !pct && !d.joined) return null;
  return (
    <section className={s.led} aria-labelledby="ps-team">
      <div className={s.head}><h3 id="ps-team">INFLUENCE <span>팀 내 영향력</span></h3>
        <Info wide label="영향력 기준"><p><b>영향력 0~100</b> — 팀 안 상대값(실력·출전·완장·볼 관여·연결·근속). NETWORK 탭 LEADERSHIP 과 같은 값</p>
          <p className="muted">OVR·승부 예측엔 미반영</p></Info></div>
      {inf === null ? <div className={s.wait} style={{ height: 96 }} /> : p && (
        <>
          <p className={s.big}><b>{p.influence}</b><span>팀 {inf.n}명 중 {p.rank}위 · {influenceMeaning(p.rank, inf.n).label}{p.role ? <i>{p.role_ko}</i> : null}</span></p>
          {why.length > 0 && <p className={s.why}>{why.join(" · ")}</p>}
        </>
      )}
      <table className={s.bill}><tbody>
        {d.badges.map((b) => <tr key={b.label}><th scope="row">{b.label}<i>{b.scope ?? "리그"}</i></th><td>{b.tie ? "공동 " : ""}{b.rank}위</td></tr>)}
        {d.joined && <tr><th scope="row">입단</th><td>{ym(d.joined)}</td></tr>}
        {pct !== 0 && <tr><th scope="row">시장가치<i>{md(vs[0].date)} {fmtEur(v0)}</i></th><td className={pct < 0 ? s.weak : s.good}>{pct > 0 ? "+" : "−"}{Math.abs(pct)}%</td></tr>}
      </tbody></table>
    </section>
  );
}

export function Similar({ player }: { player: string }) {
  const [xs, setXs] = useState<SimilarResult[] | null>(null);
  const [scope, setScope] = useState<"all" | "league">("all");
  const peek = usePeek();
  useEffect(() => {
    let a = true; setXs(null);
    getSimilar(player, undefined, scope).then((x) => a && setXs(x.results)).catch(() => a && setXs([]));
    return () => { a = false; };
  }, [player, scope]);
  if (xs && !xs.length && scope === "all") return null;
  return (
    <section className={s.led} aria-labelledby="ps-sim">
      <div className={s.head}><h3 id="ps-sim">SIMILAR <span>비슷한 선수</span></h3>
        <Info label="유사도 기준"><p>플레이 스타일 + 기록, 100 = 판박이. 기록은 리그 수준 보정</p></Info>
        <div className={s.tabs} role="group" aria-label="비교 범위">{([["all", "8개 리그"], ["league", "같은 리그"]] as const).map(([v, l]) => (
          <button key={v} type="button" aria-pressed={scope === v} onClick={() => setScope(v)}>{l}</button>))}</div></div>
      {!xs ? <div className={s.wait} style={{ height: 240 }} /> : !xs.length ? <p className={s.note}>같은 리그에 비슷한 선수 없음</p> : (
        <ul className={s.sim}>{xs.map((x) => (
          <li key={x.player + x.squad}><button type="button" title={`플레이 스타일 ${x.style} · 기록 ${x.perf}`}
            onClick={(e) => peek(e, { name: x.player, club: x.squad, hint: { pos: x.pos, age: x.age, value_eur: x.value_eur, logo: x.logo } })}>
            {x.logo ? <img src={x.logo} alt="" /> : <span />}
            <span><b>{x.player}</b><i>{x.squad}{x.cross_league ? ` · ${lgEn(x.league) || x.league}` : ""}</i></span>
            <strong className={s[toneOf(scoreMeaning(x.score)) ?? ""]}>{x.score}%</strong>
          </button></li>))}</ul>
      )}
    </section>
  );
}

export function News({ player, club }: { player: string; club: string }) {
  const [r, setR] = useState<{ xs: PlayerNewsItem[]; n: number } | null>(null);
  useEffect(() => {
    let a = true; setR(null);
    getPlayerNews(player, club).then((x) => a && setR({ xs: x.articles, n: x.total ?? x.articles.length })).catch(() => {});
    return () => { a = false; };
  }, [player, club]);
  if (!r?.xs.length) return null;
  return (
    <section className={s.sec} aria-labelledby="ps-news">
      <div className={s.head}><h3 id="ps-news">IN THE NEWS <span>{r.n > r.xs.length ? `기사 ${r.n}건 중 최근 ${r.xs.length}건` : "최근 기사"}</span></h3></div>
      <ul className={s.news}>{r.xs.map((x) => (
        <li key={x.link}>
          <time>{x.published ? md(x.published.slice(0, 10)) : ""}</time>
          <p><a href={x.link} target="_blank" rel="noreferrer">{x.headline}</a> <EnOriginal text={x.headline_en} ko={x.headline} /></p>
          <span>{x.source}</span>
        </li>))}</ul>
    </section>
  );
}
