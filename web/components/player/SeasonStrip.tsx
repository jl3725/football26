"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { seen } from "@/lib/motion";
import type { PlayerDetail, SeasonLogComp, SeasonLogMatch } from "@/lib/api";
import { formMeaning, ssMeaning } from "@/lib/meaning";
import { fmToSs } from "../FormPair";
import { compShort } from "../SeasonLog";
import Info from "../Info";
import { md, toneOf } from "./format";
import s from "./player.module.css";

// 시즌 전체를 한 줄로 — 경기마다 평점이 평균선(6.9) 위로 솟거나 아래로 내려간다. 예전 FORM 다섯 칸 + 대회 표 + 출전 막대가
// 같은 경기를 세 번 그리던 것을 하나로 합쳤다. ← → 로 경기를 옮겨 읽는다.
const MID = 6.9, PX = 30, UP = 3.1 * PX, DN = 1.7 * PX;          // 1점 = 30px, 위(10점)·아래(5.2점)
const RES: Record<string, string> = { W: "승", D: "무", L: "패" };
const ST: Record<string, string> = { bench: "벤치", out: "명단 제외" };
const tone = (r?: number | null, min = 90) => (r && min >= 20 ? toneOf(ssMeaning(fmToSs(r))) : undefined);   // 20분 미만은 평점이 널뛰어 색을 안 준다

function line(m: SeasonLogMatch, gk: boolean): string {
  if (!m.minutes) return ST[m.status] ?? "출전 없음";
  return [`${m.minutes}′${m.status === "sub" ? " 교체" : ""}`,
    m.goals ? `${m.goals}골${m.pens ? `(PK ${m.pens})` : ""}` : "", m.assists ? `${m.assists}도움` : "",
    !m.has_stats ? "" : gk ? `선방 ${m.saves ?? 0} 실점 ${m.conceded ?? 0}` : m.shots ? `슈팅 ${m.shots}(유효 ${m.sot ?? 0})` : "",
    m.red ? "퇴장" : m.yellow ? "경고" : ""].filter(Boolean).join(" · ");
}

export default function SeasonStrip({ d }: { d: PlayerDetail }) {
  const log = d.season_log!;
  const ms = log.matches, gk = !!log.is_gk, stats = !!log.stats_coverage;    // 라이트 리그는 슈팅 기록이 없다
  const lastPlayed = useMemo(() => { for (let i = ms.length - 1; i >= 0; i--) if (ms[i].minutes > 0) return i; return ms.length - 1; }, [ms]);
  const [pin, setPin] = useState(lastPlayed);
  const [hover, setHover] = useState<number | null>(null);
  const [comp, setComp] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { setPin(lastPlayed); setComp(""); }, [ms, lastPlayed]);
  useEffect(() => { const b = box.current; if (b) b.scrollLeft = b.scrollWidth; }, [ms]);     // 폰·시즌 막판 — 최근 경기부터 보이게
  const m = ms[hover ?? pin] ?? ms[lastPlayed];
  const on = (x: SeasonLogMatch) => !comp || x.comp === comp;
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    let i = e.key === "Home" ? 0 : e.key === "End" ? ms.length - 1 : pin + step!;
    while (step && ms[i] && !on(ms[i])) i += step;               // 고른 대회 경기만 건너뛰며
    if (!ms[i]) return;
    setPin(i); setHover(null);
    box.current?.querySelectorAll<HTMLButtonElement>("button")[i]?.focus();
  };
  const cell = (c: SeasonLogComp) => (
    <>
      <td>{c.apps}<i>({c.starts})</i></td><td>{c.minutes.toLocaleString()}</td>
      <td>{c.goals}</td><td>{c.assists}</td>
      <td className={s[tone(c.rating) ?? ""]}>{c.rating ? c.rating.toFixed(2) : "—"}</td>
      {stats && <td className={s.wideOnly}>{gk ? <>{c.saves ?? 0}<i>({c.conceded ?? 0})</i></> : <>{c.shots ?? 0}<i>({c.sot ?? 0})</i></>}</td>}
      <td className={s.wideOnly}>{c.yellow || "—"}{c.red ? <i> 퇴장 {c.red}</i> : null}</td>
    </>
  );
  const top = 12 + 11 * Math.max(1, ...ms.map((x) => (gk ? 1 : x.goals) + x.assists));      // 골·도움이 많은 날도 안 잘리게
  const f = d.form, l5 = d.recent?.score;
  return (
    <section className={s.sec} aria-labelledby="ps-season">
      <div className={s.head}>
        <h3 id="ps-season">SEASON <span>시즌 {log.total.apps}경기 출전</span></h3>
        <Info wide label="경기 띠 보는 법">
          <p>막대 하나 = 한 경기 평점. 가운데 선(6.9 = 보통 경기) 위는 잘한 날, 아래는 아쉬운 날.</p>
          <ul><li>막대 굵기 = 출전 시간 · 빈 동그라미 = 결장·벤치 · 20분 미만은 색 없음</li><li>● {gk ? "무실점" : "골"}{gk ? "" : " · ○ 도움"}</li><li>← → 키로 경기 이동</li></ul>
          <p className="muted">평점 = 그 경기에 있는 원천 평균(FotMob 척도) · {gk ? "선방·실점" : "슈팅"} = ESPN 경기 기록</p>
        </Info>
        <p className={s.form}>
          {f != null && <span>시즌 폼 <b className={s[toneOf(formMeaning(f)) ?? ""]}>{f}</b> {formMeaning(f).label}</span>}
          {l5 != null && <span>최근 {Math.min(d.recent!.n, 5)}경기 <b className={s[toneOf(formMeaning(l5)) ?? ""]}>{l5}</b> {formMeaning(l5).label}</span>}
        </p>
      </div>

      <div className={s.read} aria-live="polite">
        <span className={s.when}>{md(m.date)} {compShort(m.comp_code, m.comp)}</span>
        <span className={s.game}><i>{m.home_away === "A" ? "@" : "vs"}</i> {m.opponent} <b>{m.score.replace("-", "–")}</b> {RES[m.result] ?? ""}</span>
        <span className={s.did}>{line(m, gk)}</span>
        <b className={`${s.rt} ${s[tone(m.rating, m.minutes) ?? ""] ?? ""}`}>{m.rating ? m.rating.toFixed(1) : "—"}</b>
      </div>

      <div className={s.strip} ref={box} onMouseLeave={() => setHover(null)} onKeyDown={key} role="group" aria-label="경기별 평점">
        <div className={s.cols} ref={seen} style={{ "--cols": ms.length, "--up": `${UP}px`, "--dn": `${DN}px`, "--top": `${top}px` } as CSSProperties}>
          {ms.map((x, i) => {
            const r = x.rating ?? 0, v = r ? Math.max(-DN, Math.min(UP, (r - MID) * PX)) : 0;
            const month = i === 0 || x.date.slice(5, 7) !== ms[i - 1].date.slice(5, 7) ? `${Number(x.date.slice(5, 7))}월` : "";
            const dots = gk ? (x.minutes >= 60 && x.has_stats && !x.conceded ? 1 : 0) : x.goals;
            return (
              <button key={x.date + x.opponent} type="button" tabIndex={i === pin ? 0 : -1} aria-pressed={i === pin}
                className={`${s.m} ${on(x) ? "" : s.off}`} data-on={i === (hover ?? pin) ? "1" : undefined}
                onMouseEnter={() => setHover(i)} onFocus={() => setPin(i)} onClick={() => { setPin(i); setHover(null); }}
                aria-label={`${md(x.date)} ${x.opponent} ${x.score} ${RES[x.result] ?? ""} ${line(x, gk)}${r ? ` 평점 ${r.toFixed(1)}` : ""}`}>
                {x.minutes > 0 && r > 0
                  ? <span className={`${s.stem} ${s[tone(r, x.minutes) ?? ""] ?? ""}`} style={{ height: Math.max(2, Math.abs(v)), width: `${Math.max(14, Math.min(80, (x.minutes / 90) * 80))}%`, [v >= 0 ? "bottom" : "top"]: v >= 0 ? "calc(var(--dn) + 34px)" : "calc(var(--top) + var(--up))" }} />
                  : <span className={s.none} />}
                {(dots > 0 || x.assists > 0) && (
                  <span className={s.marks} style={{ bottom: `calc(var(--dn) + 34px + ${Math.max(0, v) + 5}px)` }}>
                    {Array.from({ length: x.assists }, (_, k) => <i key={`a${k}`} className={s.ring} />)}
                    {Array.from({ length: dots }, (_, k) => <i key={`g${k}`} />)}
                  </span>
                )}
                <em data-r={x.result}>{x.result}</em>
                {month && <small>{month}</small>}
              </button>
            );
          })}
        </div>
      </div>

      <table className={s.log}>
        <thead><tr><th>대회</th><th>출전<i>(선발)</i></th><th>분</th><th>골</th><th>도움</th><th>평점</th>
          {stats && <th className={s.wideOnly}>{gk ? <>선방<i>(실점)</i></> : <>슈팅<i>(유효)</i></>}</th>}<th className={s.wideOnly}>경고</th></tr></thead>
        <tbody>
          {log.by_comp.filter((c) => c.matches).map((c) => (
            <tr key={c.comp} data-on={comp === c.comp ? "1" : undefined}>
              <th scope="row"><button type="button" aria-pressed={comp === c.comp} title={`${c.comp} 경기만 강조`} onClick={() => setComp(comp === c.comp ? "" : c.comp)}>{compShort(c.code, c.comp)}</button></th>
              {cell(c)}
            </tr>
          ))}
          {log.by_comp.length > 1 && <tr className={s.sum}><th scope="row">합계</th>{cell(log.total)}</tr>}
        </tbody>
      </table>
    </section>
  );
}
