"use client";
import { seen } from "@/lib/motion";
import type { HeatmapData, HeatmapPlayer, MetricBar, PlayerDetail } from "@/lib/api";
import { pctMeaning } from "@/lib/meaning";
import Info from "../Info";
import HeatPitch from "./HeatPitch";
import Shape from "./Shape";
import { metricName, rawText, toneOf } from "./format";
import s from "./player.module.css";

export type Basis = "blend" | "season";
export type Comps = "all" | "league";

// 지표 한 줄 — 가운데(50 = 같은 포지션 중간)에서 값까지 그은 선. 막대를 0부터 채우면 45 도 '반이나 찬' 것처럼 보였다.
function Metric({ m }: { m: MetricBar }) {
  const mean = pctMeaning(m.pct), t = toneOf(mean), l = Math.min(50, m.pct), w = Math.abs(m.pct - 50);
  return (
    <li className={`${s.met} ${m.low ? s.low : s[t ?? ""] ?? ""}`}
      title={m.low ? `시도 ${m.att ?? 0}회 — 10회 미만이라 백분위 제외` : `${metricName(m.label)} ${rawText(m.label, m.raw)} · ${mean.label}`}>
      <span>{metricName(m.label)}</span><i>{rawText(m.label, m.raw)}</i>
      <span className={s.rule} aria-hidden="true">{!m.low && <><u style={{ left: `${l}%`, width: `${w}%` }} /><b style={{ left: `${m.pct}%` }} /></>}</span>
      <strong>{m.low ? "표본 부족" : m.pct}</strong>
    </li>
  );
}

/** 첫눈 — 레이더(어떤 선수)와 활동 구역(어디서). */
export default function Glance({ d, hm, player, color, onTpl }: { d: PlayerDetail; hm: HeatmapData | null; player?: HeatmapPlayer; color: string; onTpl: (key: string) => void }) {
  const t = d.template, need = d.is_gk ? 300 : 450, eff = t?.eff_minutes ?? d.minutes, enough = t?.enough ?? eff >= need, tabs = t?.tabs ?? [];
  if (!enough && !player) return null;
  return (
    <section className={s.sec} aria-labelledby="ps-profile">
      <div className={s.head}>
        <h3 id="ps-profile">PROFILE <span>{t ? `${t.scope === "리그" ? "리그" : "8개 리그"} ${t.ko} ${t.n}명 안 위치` : "같은 포지션 안 위치"}</span></h3>
        <Info wide label="레이더·활동 구역 기준"><p><b>레이더</b> — 같은 포지션 대비 백분위. 안쪽 점선 고리 = 중간(50), 바깥 = 최고</p>
          {player && <p><b>활동 구역</b> — 이번 시즌 머문 위치, 밝을수록 자주. 표본 {player.n_points.toLocaleString()}개 · 출처 Sofascore</p>}</Info>
        {tabs.length > 1 && <div className={s.tabs} role="group" aria-label="비교 포지션">{tabs.map((x) => (
          <button key={x.key} type="button" aria-pressed={t!.key === x.key} title={`${x.ko} 기준`} onClick={() => onTpl(x.key)}>{x.roles.join("·")}</button>))}</div>}
      </div>
      <div className={s.look} data-solo={player && hm ? undefined : "1"}>
        {enough ? <Shape d={d} color={color} /> : <p className={s.note}>출전 {Math.round(eff).toLocaleString()}′ — 레이더는 {need}′부터 표시</p>}
        {player && hm && <figure className={s.zone}><HeatPitch grid={player.grid} gw={hm.gw} gh={hm.gh} /><figcaption>활동 구역 · 위가 상대 골문<span><i aria-hidden="true" />자주</span></figcaption></figure>}
      </div>
    </section>
  );
}

/** 세부 지표 — 접는 줄 안. */
export function Details({ d, basis, comps, onBasis, onComps }: { d: PlayerDetail; basis: Basis; comps: Comps; onBasis: (b: Basis) => void; onComps: (c: Comps) => void }) {
  const t = d.template;
  const opt = <T extends string>(label: string, v: T, xs: [T, string][], set: (x: T) => void) => (
    <span className={s.opt} role="group" aria-label={label}>{xs.map(([k, l]) => <button key={k} type="button" aria-pressed={v === k} onClick={() => set(k)}>{l}</button>)}</span>
  );
  return (
    <>
      <div className={s.cats} ref={seen}>{d.categories.map((c) => (
        <div key={c.name}><h4>{c.name}<b className={c.avg == null ? "" : s[toneOf(pctMeaning(c.avg)) ?? ""]}>{c.avg ?? "—"}</b></h4>
          <ul>{c.metrics.map((m) => <Metric key={m.label} m={m} />)}</ul></div>))}</div>
      {t && <p className={s.basis}>기준 {opt("대회 범위", comps, [["all", "전 대회"], ["league", "리그만"]], onComps)}{opt("시즌 범위", basis, [["blend", "안정화"], ["season", "이번 시즌만"]], onBasis)}
        <Info wide label="세부 지표 기준">
          <p><b>숫자</b> — 같은 {t.ko} {t.n}명 대비 백분위. 가운데 눈금 = 50(중간), 90분당 기록 기준.</p>
          <p><b>기록</b> — {t.comps === "league" ? "리그 경기만" : t.x_comps?.length
            ? `리그 ${(t.league_minutes ?? 0).toLocaleString()}′ + ${t.x_comps.map((c) => `${c.name} ${c.minutes}′${c.weight < 1 ? `(×${c.weight})` : ""}`).join(" · ")}` : "전 대회(이번 시즌 유럽·컵 출전 없음)"}</p>
          <p><b>{t.basis === "blend" ? "안정화" : "이번 시즌만"}</b> — {t.basis === "blend" && (t.prior_minutes ?? 0) > 0
            ? `이번 시즌 ${(t.cur_minutes ?? 0).toLocaleString()}′ + 지난 시즌 ${(t.prior_minutes ?? 0).toLocaleString()}′치(비중 ${Math.round((t.prior_share ?? 0) * 100)}%, 출전이 쌓일수록 감소)`
            : `이번 시즌 ${(t.cur_minutes ?? 0).toLocaleString()}′`}</p>
          {t.possession != null && <p><b>수비 횟수</b> — 팀 점유율 {t.possession}% 보정(×{t.padj}, 50% 기준).</p>}
        </Info></p>}
    </>
  );
}
