"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { getSchedule, getTeamTrends, type Match, type TeamSeason, type TrendMatch } from "@/lib/api";
import { compEnKo } from "@/lib/match";
import { useMatchPreview } from "@/lib/matchPreview";
import Info from "../Info";
import { md } from "../player/format";
import p from "../player/player.module.css";
import s from "./team.module.css";

// 시즌 결과 한 줄 — 막대 = 득실차, 가로 눈금 = xG 차(경기 내용). 눈금이 막대보다 위면 내용이 결과보다 나았던 경기다.
// 예전엔 순위·승점·득실·xG 네 칸 + 승점 곡선 + 최근 5경기 목록이 따로 있었다.
const G = 24, CAP = 4, RES: Record<string, string> = { W: "승", D: "무", L: "패" };
const clip = (v: number) => Math.max(-CAP, Math.min(CAP, v));
type Row = Match & { t?: TrendMatch };

export default function Results({ team, league, season }: { team: string; league: string; season: TeamSeason | null | undefined }) {
  const [ms, setMs] = useState<Row[] | null>(null);
  const [pin, setPin] = useState(-1);
  const [hover, setHover] = useState<number | null>(null);
  const [comp, setComp] = useState("");
  const box = useRef<HTMLDivElement>(null), open = useMatchPreview();
  useEffect(() => {
    let a = true;
    const trends = getTeamTrends(team).catch(() => null);           // xG·슈팅은 있으면 얹는다(라이트 리그는 일부만)
    getSchedule(team).then((d) => {
      if (!a) return;
      const xs = d.matches.filter((m) => m.status === "completed" && m.gf != null && m.ga != null);
      setMs(xs); setPin(xs.length - 1);
      trends.then((t) => {
        if (!a || !t) return;
        const by = new Map(t.matches.map((x) => [String(x.event_id), x]));
        setMs(xs.map((m) => ({ ...m, t: m.event_id ? by.get(String(m.event_id)) : undefined })));
      });
    }).catch(() => a && setMs([]));
    return () => { a = false; };
  }, [team]);
  const n = ms?.length ?? 0;
  useEffect(() => { const b = box.current; if (b) b.scrollLeft = b.scrollWidth; }, [n]);

  const comps = useMemo(() => {
    const g = new Map<string, Row[]>();
    for (const m of ms ?? []) g.set(m.comp, [...(g.get(m.comp) ?? []), m]);
    return [...g].sort((a, b) => b[1].length - a[1].length);
  }, [ms]);
  if (!ms) return <div className={p.wait} style={{ height: 320 }} />;
  if (!n) return null;

  const m = ms[hover ?? pin] ?? ms[n - 1], hasX = ms.some((x) => x.t?.xg != null);
  const on = (x: Row) => !comp || x.comp === comp;
  const reach = (k: 1 | -1) => Math.max(1, ...ms.map((x) => Math.max(k * clip(x.gf! - x.ga!), x.t?.xg != null && x.t.xga != null ? k * clip(x.t.xg - x.t.xga) : 0)));
  const up = reach(1) * G + 6, dn = reach(-1) * G + 6;
  const key = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step && e.key !== "Home" && e.key !== "End") return;
    e.preventDefault();
    let i = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : pin + step!;
    while (step && ms[i] && !on(ms[i])) i += step;
    if (!ms[i]) return;
    setPin(i); setHover(null);
    box.current?.querySelectorAll<HTMLButtonElement>("button")[i]?.focus();
  };
  const st = season?.standing, gap = (label: string) => {
    const r = season?.refs.find((x) => x.label === label), last = r?.path[r.path.length - 1];
    return st && last != null && last > st.points ? <span key={label}>{label}와 <b>{last - st.points}</b>점 차</span> : null;
  };
  const review = season?.recent.find((x) => x.event_id && x.event_id === m.event_id);
  const sum = (xs: Row[], f: (x: Row) => number | null | undefined) => xs.reduce((a, x) => a + (f(x) ?? 0), 0);
  const line = (name: string, xs: Row[], pick?: string) => {
    const w = (r: string) => xs.filter((x) => x.result === r).length, xg = xs.filter((x) => x.t?.xg != null && x.t.xga != null);
    return (
      <tr key={name} data-on={pick && comp === pick ? "1" : undefined} className={pick ? undefined : p.sum}>
        <th scope="row">{pick ? <button type="button" aria-pressed={comp === pick} title={`${pick} 경기만 강조`} onClick={() => setComp(comp === pick ? "" : pick)}>{name}</button> : name}</th>
        <td>{xs.length}</td><td>{w("W")}</td><td>{w("D")}</td><td>{w("L")}</td>
        <td>{sum(xs, (x) => x.gf)}<i>:{sum(xs, (x) => x.ga)}</i></td>
        {hasX && <td className={p.wideOnly}>{xg.length ? <>{(sum(xg, (x) => x.t!.xg) / xg.length).toFixed(2)}<i>:{(sum(xg, (x) => x.t!.xga) / xg.length).toFixed(2)}</i></> : "—"}</td>}
      </tr>
    );
  };
  const xText = (x: Row) => (x.t?.xg != null && x.t.xga != null ? `xG ${x.t.xg.toFixed(1)}–${x.t.xga.toFixed(1)}` : "");
  return (
    <section className={p.sec} aria-labelledby="tm-res">
      <div className={p.head}>
        <h3 id="tm-res">SEASON <span>이번 시즌 {n}경기 결과</span></h3>
        <Info wide label="결과 띠 보는 법">
          <p>막대 하나 = 한 경기 득실차. 위 = 승, 아래 = 패, 가운데 선 위 점 = 무.</p>
          {hasX && <p>가로 눈금 = xG 차(슈팅 위치·상황으로 본 기대 득점 차). 막대보다 위면 내용이 결과보다 나았던 경기.</p>}
          <p>← → 키로 경기 이동 · 4골 차 넘으면 4에서 자름</p>
        </Info>
        <p className={p.form}>{gap("1위")}{gap("4위")}{season?.xg_rank ? <span>xG 리그 <b>{season.xg_rank}</b>위</span> : null}</p>
      </div>
      <div className={p.read} aria-live="polite">
        <span className={p.when}>{md(m.date)} {compEnKo(m.comp, league)}</span>
        <span className={p.game}><i>{m.home_away === "A" ? "@" : "vs"}</i> {m.opponent} {RES[m.result] ?? ""}</span>
        <span className={p.did}>{[xText(m), m.t?.shots != null ? `슈팅 ${m.t.shots}–${m.t.opp_shots ?? 0}` : "", m.formation].filter(Boolean).join(" · ")}
          {review && open && <button type="button" className={s.link} onClick={() => open(review)}>경기 리뷰</button>}</span>
        <b className={`${p.rt} ${m.result === "W" ? p.good : m.result === "L" ? p.weak : ""}`}>{m.gf}–{m.ga}</b>
      </div>
      <div className={p.strip} ref={box} onMouseLeave={() => setHover(null)} onKeyDown={key} role="group" aria-label="경기별 득실차">
        <div className={p.cols} style={{ "--cols": n, "--up": `${up}px`, "--dn": `${dn}px`, "--top": "6px" } as CSSProperties}>
          {ms.map((x, i) => {
            const v = clip(x.gf! - x.ga!) * G, month = i === 0 || x.date.slice(5, 7) !== ms[i - 1].date.slice(5, 7);
            return (
              <button key={x.date + x.opponent} type="button" tabIndex={i === pin ? 0 : -1} aria-pressed={i === pin} className={`${p.m} ${on(x) ? "" : p.off}`} data-on={i === (hover ?? pin) ? "1" : undefined}
                onMouseEnter={() => setHover(i)} onFocus={() => setPin(i)} onClick={() => { setPin(i); setHover(null); }}
                aria-label={`${md(x.date)} ${x.opponent} ${x.gf}–${x.ga} ${RES[x.result] ?? ""} ${xText(x)}`}>
                {v ? <span className={`${p.stem} ${v > 0 ? p.good : p.weak}`} style={{ height: Math.abs(v), [v > 0 ? "bottom" : "top"]: v > 0 ? "calc(var(--dn) + 34px)" : "calc(var(--top) + var(--up))" }} /> : <span className={s.even} />}
                {x.t?.xg != null && x.t.xga != null && <span className={s.tick} style={{ bottom: `calc(var(--dn) + 33px + ${clip(x.t.xg - x.t.xga) * G}px)` }} />}
                <em data-r={x.result}>{x.result}</em>{month && <small>{Number(x.date.slice(5, 7))}월</small>}
              </button>
            );
          })}
        </div>
      </div>
      <table className={p.log}>
        <thead><tr><th>대회</th><th>경기</th><th>승</th><th>무</th><th>패</th><th>득점<i>:실점</i></th>{hasX && <th className={p.wideOnly}>경기당 xG<i>:허용</i></th>}</tr></thead>
        <tbody>{comps.map(([c, xs]) => line(compEnKo(c, league), xs, c))}{comps.length > 1 && line("합계", ms)}</tbody>
      </table>
    </section>
  );
}
