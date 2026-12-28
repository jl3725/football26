"use client";
import { useState } from "react";
import type { PredBand, PredDetail, PredSrc } from "@/lib/api";
import { lgEn } from "@/lib/match";
import Info from "./Info";
import s from "./prediction.module.css";

// PREDICTION LEAGUE 아래 '확률 검증' — 말한 확률과 실제 적중 · 리그별 · 기간별 · 치우침 · 버전별(/api/prediction-league detail).
// 셋 다 같은 경기로만 잰다. 색은 출처마다 하나(--src-*), 점 모양도 달라 색을 못 가려도 읽힌다.
const SRC: { k: PredSrc; en: string }[] = [{ k: "fans", en: "FANS" }, { k: "model", en: "MODEL" }, { k: "elo", en: "ELO" }];
const pct = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v * 100)}%`), MIN = 12;
const W = 330, H = 236, L = 34, B = 24, T = 8, R = 10;
const X = (p: number) => L + ((p - 0.3) / 0.65) * (W - L - R), Y = (p: number) => H - B - ((p - 0.3) / 0.65) * (H - B - T);
const lgName = (k: string) => (k === "CROSS" ? "UEFA · CUP" : lgEn(k) || k);

function Mark({ k, x, y }: { k: PredSrc; x: number; y: number }) {
  const c = { fill: `var(--src-${k})`, stroke: "#141a24", strokeWidth: 1.5 };
  return k === "fans" ? <circle cx={x} cy={y} r={5} {...c} /> : k === "model" ? <rect x={x - 5} y={y - 5} width={10} height={10} rx={2} {...c} /> : <path d={`M${x},${y - 6.5}l6.5,6.5l-6.5,6.5l-6.5,-6.5z`} {...c} />;
}

function Reliability({ bands }: { bands: PredBand[] }) {
  const xs = bands.filter((b) => SRC.some(({ k }) => b[k].n >= MIN));
  const [i, setI] = useState(Math.max(0, xs.findIndex((b) => b.lo === 0.7))), cur = xs[i] ?? xs[0];
  if (!cur) return null;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className={s.plot} role="img" aria-label="말한 확률과 실제 적중률 — 점선에 가까울수록 정확">
        {[0.4, 0.6, 0.8].map((v) => <g key={v}><line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} className={s.grid} /><text x={L - 6} y={Y(v) + 4} textAnchor="end">{v * 100}%</text><text x={X(v)} y={H - 6} textAnchor="middle">{v * 100}%</text></g>)}
        <line x1={X(0.3)} y1={Y(0.3)} x2={X(0.95)} y2={Y(0.95)} className={s.diag} />
        <line x1={L + 8} x2={L + 30} y1={T + 8} y2={T + 8} className={s.diag} /><text x={L + 37} y={T + 12} className={s.lab}>말한 그대로</text>
        {cur && <rect x={X(Math.max(0.3, cur.lo))} width={X(Math.min(0.95, cur.hi)) - X(Math.max(0.3, cur.lo))} y={T} height={H - B - T} className={s.band} />}
        {SRC.map(({ k }) => { const ps = xs.filter((b) => b[k].n >= MIN); return <g key={k}><polyline points={ps.map((b) => `${X(b[k].p!)},${Y(b[k].acc!)}`).join(" ")} fill="none" stroke={`var(--src-${k})`} strokeWidth={2} />{ps.map((b) => <Mark key={b.lo} k={k} x={X(b[k].p!)} y={Y(b[k].acc!)} />)}</g>; })}
        {xs.map((b, j) => <rect key={b.lo} x={X(Math.max(0.3, b.lo))} width={X(Math.min(0.95, b.hi)) - X(Math.max(0.3, b.lo))} y={0} height={H} fill="transparent" onMouseEnter={() => setI(j)} onClick={() => setI(j)} />)}
      </svg>
      <table className={s.read}>
        <caption>확률 {cur.lo ? `${cur.lo * 100}` : ""}~{Math.round(cur.hi * 100)}% 라고 한 경기</caption>
        <thead><tr><th scope="col">출처</th><th scope="col">경기</th><th scope="col">말한 확률</th><th scope="col">실제 적중</th></tr></thead>
        <tbody>{SRC.map(({ k, en }) => <tr key={k}><th scope="row"><i data-k={k} />{en}</th><td>{cur[k].n}</td><td>{pct(cur[k].p)}</td><td><b>{pct(cur[k].acc)}</b></td></tr>)}</tbody>
      </table>
    </div>
  );
}

const best = (r: Record<PredSrc, { brier: number | null }>) => SRC.map((x) => x.k).sort((a, b) => (r[a].brier ?? 9) - (r[b].brier ?? 9))[0];

/** 줄마다 세 출처의 적중률 + 브라이어 — 가장 정확한 확률에 표시 */
function Rows({ head, rows }: { head: string; rows: { key: string; label: React.ReactNode; n: number; thin?: boolean; r: Record<PredSrc, { acc: number | null; brier: number | null }> }[] }) {
  return (
    <table className={s.tbl}>
      <thead><tr><th scope="col">{head}</th><th scope="col">경기</th>{SRC.map(({ k, en }) => <th scope="col" key={k}><i data-k={k} />{en}</th>)}</tr></thead>
      <tbody>{rows.map((x) => { const b = best(x.r); return (
        <tr key={x.key} data-thin={x.thin ? "1" : undefined}><th scope="row">{x.label}</th><td>{x.n}</td>
          {SRC.map(({ k }) => <td key={k} data-best={k === b && !x.thin ? "1" : undefined}><b>{pct(x.r[k].acc)}</b><small>{x.r[k].brier?.toFixed(3) ?? ""}</small></td>)}</tr>); })}</tbody>
    </table>
  );
}

const BIAS: Record<string, string> = { HOME: "홈 승", DRAW: "무승부", AWAY: "원정 승", FAVOURITE: "강팀 승" };

export default function PredictionCheck({ d }: { d: PredDetail }) {
  const [all, setAll] = useState(false), top = d.leagues.length > 10 ? 8 : d.leagues.length, lg = all ? d.leagues : d.leagues.slice(0, top), c = d.calibration;
  return (
    <div className={`card ${s.wrap}`}>
      <div className={s.box}>
        <h3>CALIBRATION<span>말한 확률 vs 실제</span><Info label="확률 검증 보는 법"><p>가로 = 가장 가능성 높다고 본 결과의 확률, 세로 = 그 예상이 실제로 맞은 비율. 점선 위에 있으면 말한 그대로, 아래면 지나친 자신감.</p><p className="muted">구간마다 {MIN}경기 이상일 때만 점을 찍음. 구간을 누르면 아래 표가 바뀜.</p></Info></h3>
        <Reliability bands={d.bands} />
        {c && c.t !== 1 && c.brier_before != null && <p className={s.note}><b>확률 보정</b> {c.asof.slice(5).replace("-", "/")} 갱신 · 확률 오차 {c.brier_before.toFixed(3)} → {c.brier_after?.toFixed(3)}
          <Info label="확률 보정 설명"><p>모델이 강하게 말한 경기일수록 실제보다 자신감이 컸음. 끝난 {c.n.toLocaleString()}경기로 매일 다시 배워 확률을 낮춰 맞춤. 예상 결과(승·무·패)는 그대로.</p><p className="muted">숫자는 그날 이전 기록만으로 배워 그날 경기에 적용한 시험값. 위 그림은 경기 전에 기록한 값이라 보정 전 경기가 섞여 있음.</p></Info></p>}
      </div>
      <div className={s.box}>
        <h3>BY LEAGUE<span>리그별</span><Info label="리그별 표 설명"><p>큰 숫자 = 적중률, 작은 숫자 = 브라이어(확률 오차, 낮을수록 정확). 칠해진 칸 = 그 리그에서 확률이 가장 정확한 출처.</p><p className="muted">20경기가 안 되는 리그는 흐리게, 순위 없이.</p></Info></h3>
        <Rows head="리그" rows={lg.map((x) => ({ key: x.league, label: lgName(x.league), n: x.n, thin: x.thin, r: x }))} />
        {d.leagues.length > top && <button type="button" className={s.more} aria-expanded={all} onClick={() => setAll(!all)}>{all ? "접기" : `리그 ${d.leagues.length - top}개 더`}</button>}
      </div>
      <div className={s.box}>
        <h3>PERIOD<span>기간별</span></h3>
        <Rows head="기간" rows={d.windows.map((x) => ({ key: String(x.days), label: x.days ? `최근 ${x.days}일` : "전체", n: x.n, r: x }))} />
        <h3>BIAS<span>치우침</span><Info label="치우침 설명"><p>말한 확률의 평균 − 실제 비율. +면 실제보다 높게, −면 낮게 봄. 강팀 승 = 60% 이상을 준 팀이 이긴 비율.</p></Info></h3>
        <table className={s.tbl}>
          <thead><tr><th scope="col">결과</th><th scope="col">실제</th>{SRC.map(({ k, en }) => <th scope="col" key={k}><i data-k={k} />{en}</th>)}</tr></thead>
          <tbody>{d.bias.map((b) => <tr key={b.key}><th scope="row">{BIAS[b.key] ?? b.key}</th><td>{b.key === "FAVOURITE" ? "출처별" : pct(b.model.real)}</td>
            {SRC.map(({ k }) => { const v = b[k].diff, n = v == null ? null : Math.round(v * 100); return <td key={k} data-off={n != null && Math.abs(n) >= 8 ? "1" : undefined} title={`말한 확률 ${pct(b[k].said)} · 실제 ${pct(b[k].real)} · ${b[k].n}번`}><b>{n == null ? "—" : n === 0 ? "0" : `${n > 0 ? "+" : "−"}${Math.abs(n)}`}</b><small>%p</small></td>; })}</tr>)}</tbody>
        </table>
        <h3>VERSION<span>모델 버전별</span><Info label="모델 버전 설명"><p>버전마다 경기가 달라 서로 바로 비교할 수 없음 — 같은 경기의 Elo 기준과 나란히 봄.</p><p className="muted">+ = 확률 보정을 적용한 기록.</p></Info></h3>
        <ul className={s.ver}>{d.versions.map((v) => <li key={v.ver}><b>{v.ver}</b><span>{v.since.slice(5).replace("-", "/")}부터 · {v.model.n}경기</span><em>{v.model.brier?.toFixed(3)}<small>ELO {v.elo.brier?.toFixed(3)}</small></em></li>)}</ul>
      </div>
    </div>
  );
}
