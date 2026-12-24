"use client";
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { seen } from "@/lib/motion";
import { activeLeague, fmtEur, getPlayerDetail, type MetricBar, type PlayerDetail } from "@/lib/api";
import { surname } from "@/lib/names";
import Info from "../Info";
import { metricName, rawText } from "./format";
import s from "./player.module.css";
import { duoInk, Overlay, type Pair } from "./Versus";

// 비교 — 맞대결 포스터(위) → 겹친 레이더로 모양 차이 → 지표마다 양쪽으로 뻗는 막대로 정확한 차이.
// 리그가 다르면 두 선수 모두 8개 리그 같은 템플릿 기준(peers=all)으로 받아 같은 잣대로 놓는다.
function Wings({ rows }: { rows: Pair[] }) {
  return (
    <ul className={s.pairs} ref={seen}>{rows.map((r) => (
      <li key={r.label}>
        <i>{r.ra}</i><strong className={r.a > r.b ? s.win : ""}>{r.a}</strong>
        <span className={s.wing} data-win={r.a > r.b ? "1" : undefined}><u style={{ width: `${r.a}%` }} /></span>
        <span>{r.label}</span>
        <span className={s.wing} data-win={r.b > r.a ? "1" : undefined}><u style={{ width: `${r.b}%` }} /></span>
        <strong className={r.b > r.a ? s.win : ""}>{r.b}</strong><i>{r.rb}</i>
      </li>))}</ul>
  );
}

export default function Compare({ team, a, b, bTeam, bLeague, onPair }: { team: string; a: string; b: string; bTeam?: string; bLeague?: string; onPair: (p: [PlayerDetail, PlayerDetail] | null) => void }) {
  const [got, setGot] = useState<{ key: string; a: PlayerDetail; b: PlayerDetail } | null>(null);
  const [fail, setFail] = useState(false);
  const lg = activeLeague(), cross = !!bLeague && bLeague !== lg, key = `${a}|${b}|${bTeam ?? ""}`;
  useEffect(() => {
    let ok = true; setFail(false); onPair(null);
    const peers = cross ? "all" : "auto";
    Promise.all([getPlayerDetail(team, a, lg, "blend", "all", peers), getPlayerDetail(bTeam ?? team, b, bLeague ?? lg, "blend", "all", peers)])
      .then(([x, y]) => { if (ok) { setGot({ key, a: x, b: y }); onPair([x, y]); } }).catch(() => ok && setFail(true));
    return () => { ok = false; };
  }, [team, a, b, bTeam, bLeague, lg, cross, key, onPair]);
  if (fail) return <p className={s.note}>비교 자료 응답 없음 — 잠시 뒤 다시 선택</p>;
  if (got?.key !== key) return <div aria-busy="true"><div className={s.wait} style={{ height: 96 }} /><div className={s.wait} style={{ height: 420 }} /></div>;
  const { a: x, b: y } = got;

  const same = !!x.template && x.template.key === y.template?.key;
  const find = (m: MetricBar) => y.categories.flatMap((c) => c.metrics).find((n) => n.label === m.label);
  const groups = same ? x.categories.map((c) => ({ name: c.name, rows: c.metrics.flatMap((m): Pair[] => {
    const n = find(m);
    return n && !m.low && !n.low ? [{ label: metricName(m.label), a: m.pct, b: n.pct, ra: rawText(m.label, m.raw), rb: rawText(n.label, n.raw) }] : [];
  }) })).filter((g) => g.rows.length) : [];
  const yLine = Object.fromEntries((y.radar_line ?? y.radar).map((r) => [r.axis, r.value]));
  const axes: Pair[] = same ? [] : (x.radar_line ?? x.radar).flatMap((r) => (yLine[r.axis] == null ? [] : [{ label: r.axis, a: Math.round(r.value), b: Math.round(yLine[r.axis]) }]));

  // 숫자 한 줄 — better 0 은 좋고 나쁨이 없는 값(나이)
  const num = (label: string, u: number | null | undefined, v: number | null | undefined, f: (n: number) => string = String, better: 0 | 1 = 1, none = "—"): ReactNode =>
    u == null || v == null ? null : (
      <li key={label}><strong className={better && u > v ? s.win : ""}>{u ? f(u) : none}</strong><span>{label}</span><strong className={better && v > u ? s.win : ""}>{v ? f(v) : none}</strong></li>
    );
  const rows = same ? groups.flatMap((g) => g.rows) : axes, ink = duoInk(x.color, y.color), won = (k: 1 | -1) => rows.filter((r) => (r.a - r.b) * k > 0).length;
  return (
    <>
      <div className={s.versusTop} style={{ "--ca": ink[0], "--cb": ink[1] } as CSSProperties}>
      <Overlay rows={rows} ink={ink} />
      <section aria-labelledby="cp-num">
        <div className={s.head}><h3 id="cp-num">NUMBERS <span>이번 시즌</span></h3></div>
        <p className={s.keys}><span>{surname(x.player)}</span><span>{surname(y.player)}</span></p>
        <ul className={`${s.pairs} ${s.plain}`}>
          {num("평점", x.ss_rating, y.ss_rating, (v) => v.toFixed(2))}
          {cross && num("평점(EPL 환산)", x.rating_epl, y.rating_epl, (v) => v.toFixed(2))}
          {cross && x.league && num(`${x.league} 기준 OVR`, x.ovr, y.proj?.[x.league])}
          {cross && y.league && num(`${y.league} 기준 OVR`, x.proj?.[y.league], y.ovr)}
          {num("나이", x.age, y.age, (v) => `${Math.floor(v)}세`, 0)}
          {num("시장가치", x.value_eur, y.value_eur, fmtEur)}
          {num("출전(분)", x.minutes, y.minutes, (v) => v.toLocaleString())}
          {num("득점", x.goals, y.goals, String, 1, "0")}
          {num("도움", x.assists, y.assists, String, 1, "0")}
        </ul>
      </section></div>
      <section className={s.sec} aria-labelledby="cp-pct" style={{ "--ca": ink[0], "--cb": ink[1] } as CSSProperties}>
        <div className={s.head}>
          <h3 id="cp-pct">PROFILE <span>{same ? `${x.template!.ko} 백분위` : "포지션이 다른 두 선수 — 공통 항목"}{cross ? " · 8개 리그 기준" : ""}</span></h3>
          <Info label="비교 기준">
            <p><b>막대 길이</b> — 같은 포지션 대비 백분위(100 = 1등). 진한 쪽이 앞선 선수.</p>
            {cross && <p>리그가 달라 두 선수 모두 8개 리그 같은 포지션과 비교. &lsquo;○○ 기준 OVR&rsquo; = 그 리그로 옮길 때 예상(더 센 리그로 갈 때만 레벨 차 × 0.1 할인, 30세 이상 −1).</p>}
          </Info>
          {rows.length > 0 && <p className={s.form}><span>{surname(x.player)} 우위 <b>{won(1)}</b></span><span>{surname(y.player)} 우위 <b>{won(-1)}</b></span></p>}
        </div>
        {same ? groups.map((g) => <div key={g.name}><h4 className={s.sub}>{g.name}</h4><Wings rows={g.rows} /></div>) : <Wings rows={axes} />}
        {!axes.length && !groups.length && <p className={s.note}>출전이 적어 비교할 세부 지표 없음</p>}
      </section>
    </>
  );
}
