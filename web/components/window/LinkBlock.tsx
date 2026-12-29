"use client";
import type { WinLink } from "@/lib/api";
import { clubShort, outletName } from "@/lib/names";
import Info from "../Info";
import s from "./linkBlock.module.css";

// 이적설 하나의 근거 — 단계 · 어디서 몇 번 · 처음과 마지막 · 기사 두 줄. 이적 지도에서 연 선수 창(PlayerPeek) 안에 들어간다.
type Stage = { en: string; ko: string; c: string; r: number };
export const STAGE: Record<string, Stage> = {
  done: { en: "AGREED", ko: "합의", c: "var(--positive)", r: 3 }, agreed: { en: "AGREED", ko: "합의", c: "var(--positive)", r: 3 },
  talks: { en: "TALKS", ko: "협상", c: "var(--warning)", r: 2 }, interest: { en: "INTEREST", ko: "관심", c: "#8fa3c2", r: 1 }, rumour: { en: "INTEREST", ko: "관심", c: "#8fa3c2", r: 1 },
  denied: { en: "DENIED", ko: "부인", c: "var(--danger)", r: 0 },
};
const TERMS: Stage = { en: "TERMS", ko: "개인 조건", c: "var(--warning)", r: 2.5 };
/** 선수와의 개인 조건만 합의 — 구단끼리는 아직이라 초록이 아니다 */
export const stageOf = (x: WinLink) => (STAGE[x.stage].r === 3 && x.agree === "personal" ? TERMS : STAGE[x.stage]);
const md = (d?: string | null) => (d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : "");

export default function LinkBlock({ x, logo }: { x: WinLink; logo?: string }) {
  const st = stageOf(x), by = (["agreed", "talks", "interest", "denied"] as const).map((k) => [k, x.by?.[k] ?? 0] as const).filter(([, n]) => n > 0);
  return (
    <section className={s.b} style={{ ["--c" as string]: st.c }}>
      <h4>TRANSFER LINK<span>이적설</span>
        <Info label="이적설 단계 기준">
          <p><b>합의</b> = 최근 30일에 서로 다른 매체 둘 이상이 합의로 보도. <b>협상</b> = 한 곳 이상. 그 뒤 매체 둘 이상이 부인하면 한 단계 아래.</p>
          <p><b>개인 조건</b> = 선수와의 조건만 합의, 구단 간 합의 전.</p>
          <p><b>적중</b> = 지난 닫힌 이적시장에서 그 매체의 이적 보도가 실제로 이뤄진 비율. 판정된 보도가 적은 매체는 기록 없음.</p>
        </Info>
        <strong>{st.ko}</strong></h4>
      <p className={s.to}>→ {logo && <img src={logo} alt="" />}<b>{clubShort(x.to)}</b>{x.blocked && <em>현 구단 이적 반대 보도</em>}</p>
      {by.length > 0 && <><div className={s.bar} aria-hidden="true">{by.map(([k, n]) => <i key={k} style={{ flexGrow: n, background: STAGE[k].c }} />)}</div>
        <p className={s.by}>{by.map(([k, n]) => <span key={k} style={{ ["--k" as string]: STAGE[k].c }}>{STAGE[k].ko} <b>{n}</b></span>)}</p></>}
      <p className={s.sum}>{[x.first && `첫 보도 ${md(x.first)}`, x.last && `최근 ${md(x.last)}`, x.n ? `매체 ${x.outlets}곳 · 기사 ${x.n}건` : "", x.tm?.prob != null ? `TM 성사 확률 ${Math.round(x.tm.prob)}%` : !x.n ? "Transfermarkt 이적설 목록 · 기사 없음" : ""].filter(Boolean).map((t) => <span key={t as string}>{t}</span>)}</p>
      {(x.src ?? []).length > 0 && <ul>{x.src!.map((n) => (
        <li key={n.date + n.outlet}><i style={{ color: STAGE[n.stage]?.c }}>{STAGE[n.stage]?.ko}</i><div>
          {n.link ? <a href={n.link} target="_blank" rel="noreferrer">{n.headline || n.outlet}</a> : <span>{n.headline || n.outlet}</span>}
          <small>{[outletName(n.outlet), md(n.date), n.rate ? `적중 ${n.rate[0]}/${n.rate[1]}` : "적중 기록 없음"].join(" · ")}</small></div></li>
      ))}</ul>}
    </section>
  );
}
