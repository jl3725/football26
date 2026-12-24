"use client";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { activeLeague, fmtEur, type PlayerDetail } from "@/lib/api";
import { useCutouts } from "@/lib/cutouts";
import { liftHex } from "@/lib/match";
import { ovrBand, signTone, ssMeaning } from "@/lib/meaning";
import { seen } from "@/lib/motion";
import { playerStory, signed, type PlayerStory } from "@/lib/playerStory";
import { hexA, tier } from "@/lib/ui";
import Info from "../Info";
import { MeaningTag } from "../Meaning";
import { contractLeft, glyphs, ym } from "../player/format";
import SectionHead from "../SectionHead";
import Photo from "../v2/Photo";
import Jump from "./Jump";

// 선수 화면 2.0 — v1 의 색·정보는 그대로, 순서를 팬의 질문으로 바꾼다.
//   누구인가(표지) → 한줄평 → 왜 이 점수인가 → 요즘 어떤가 → 어떤 선수인가 → 이번 시즌 기록 → 비슷한 선수 → 뉴스
export type PlayerParts = Record<"chips" | "just" | "take" | "form" | "badges" | "usage" | "influence" | "tabs" | "tpl" | "visual" | "sample" | "cats" | "similar" | "news", ReactNode>;
const JUMP: [string, string, string][] = [["pl-now", "NOW", "지금"], ["pl-why", "WHY", "이유"], ["pl-form", "FORM", "폼"], ["pl-style", "STYLE", "스타일"], ["pl-season", "SEASON", "기록"], ["pl-alike", "SIMILAR", "닮은 선수"], ["pl-news", "NEWS", "뉴스"]];

export default function Player2({ d, team, accent, parts }: { d: PlayerDetail; team: string; accent: string; parts: PlayerParts }) {
  const story = useMemo(() => playerStory(d), [d]), form = d.form != null || !!d.recent;
  return (
    <div className="p2" key={d.player}>
      <div id="pl-now"><Cover d={d} team={team} story={story} chips={parts.chips} /></div>
      <Jump items={JUMP} skip={[...(story ? [] : ["pl-why"]), ...(form ? [] : ["pl-form"]), ...(parts.similar ? [] : ["pl-alike"])]} />
      {parts.just}{parts.badges}{parts.take}
      {story && <div id="pl-why"><Why d={d} story={story} accent={accent} /></div>}
      {form && <section id="pl-form" className="card p2-s p2-form">{parts.form}</section>}
      <section id="pl-style" className="card p2-s"><SectionHead title="STYLE" kr="플레이 스타일" />{parts.tabs}{parts.tpl}{parts.visual}{parts.sample}{parts.cats}</section>
      <section id="pl-season" className="card p2-s"><SectionHead title="SEASON" kr="이번 시즌 역할과 기록" />{parts.usage}{parts.influence}</section>
      {parts.similar && <section id="pl-alike" className="card p2-s">{parts.similar}</section>}
      <section id="pl-news" className="card p2-s p2-news">{parts.news}</section>
    </div>
  );
}

/** 선수 표지 — 이름 앞에 선수, 왼쪽에 결론 한 줄, 오른쪽에 OVR, 아래 띠에 출전·골·도움·몸값·계약. */
function Cover({ d, team, story, chips }: { d: PlayerDetail; team: string; story: PlayerStory | null; chips: ReactNode }) {
  const t = tier(d.ovr), cut = useCutouts(activeLeague())(team, d.player), [bad, setBad] = useState(""), full = cut?.full && cut.full !== bad ? cut.full : "";
  const log = d.season_log?.available ? d.season_log : null, all = log && log.by_comp.length > 1 ? log.total : null, vh = d.value_history ?? [], v0 = vh[0]?.value_eur, dv = v0 && d.value_eur ? Math.round(((d.value_eur - v0) / v0) * 100) : 0;
  const played = log?.matches.filter((m) => m.minutes > 0).length, shut = d.is_gk ? log?.matches.filter((m) => m.minutes >= 60 && m.has_stats && m.conceded === 0).length : undefined;
  const cells: { k: string; v: ReactNode; s: ReactNode }[] = [
    { k: "MINUTES", v: <>{(all?.minutes ?? d.minutes).toLocaleString()}<small>′</small></>, s: [all ? `리그 ${d.minutes.toLocaleString()}′` : "리그", played ? `${played}경기` : ""].filter(Boolean).join(" · ") },
    ...(d.is_gk && shut !== undefined ? [{ k: "CLEAN SHEETS", v: shut, s: "무실점 · 60′ 이상" }] : []),
    { k: "GOALS", v: all?.goals ?? d.goals, s: all ? `리그 ${d.goals}` : "골" },
    { k: "ASSISTS", v: all?.assists ?? d.assists, s: all ? `리그 ${d.assists}` : "도움" },
    ...(d.value_eur > 0 ? [{ k: "VALUE", v: fmtEur(d.value_eur), s: dv ? <><b style={{ color: signTone(dv).c }}>{dv > 0 ? "▲" : "▼"}{Math.abs(dv)}%</b> 시장가치</> : "시장가치" }] : []),
    ...(d.contract_until ? [{ k: "CONTRACT", v: ym(d.contract_until), s: <>{contractLeft(d.contract_until).replace(/^ \(|\)$/g, "")}{d.joined && <i>입단 {ym(d.joined)}</i>}</> }] : d.joined ? [{ k: "JOINED", v: ym(d.joined), s: "입단" }] : []),
  ];
  return (
    <section className="pc" aria-labelledby="pc-h" data-cut={full ? "1" : undefined} style={{ "--c": d.color, "--c2": liftHex(d.color), "--n": Math.max(9, glyphs(d.player)), "--k": cells.length } as CSSProperties}>
      <h2 id="pc-h" className="pd-name">{d.player}</h2>
      {full ? <img className="pc-img" data-hero="cut" src={full} alt="" onError={() => setBad(full)} />
        : cut?.head ? <img className="pc-face" data-hero="round" src={cut.head} alt="" /> : d.photo ? <Photo className="pc-face" data-hero="round" src={d.photo} alt="" /> : null}
      <div className="pc-l">
        <p className="cv-eye">{[d.positions?.length ? d.main_pos ?? "" : d.pos, d.age > 0 ? `${d.age}세` : "", d.nationality].filter(Boolean).join(" · ")}</p>
        {story && <p className="cv-head" data-tone={story.tone}><span>{story.head[0]}</span><b>{story.head[1]}</b></p>}
        {story && story.subs.length > 0 && <p className="cv-sub">{story.subs.map((x) => <span key={x.key}>{x.ko} {signed(x.v)}</span>)}</p>}
      </div>
      <div className="pc-r">
        <div className="ovr-badge pd-ovr2" style={{ borderColor: hexA(t.light, 0.5) }} title={`OVR ${d.ovr} · ${t.ko} (${ovrBand(d.ovr).range}) — ${ovrBand(d.ovr).desc}`}>
          <div className="teko ovr-n" style={{ color: t.light }}>{d.ovr}</div>
          <div className="ovr-cap" style={{ color: t.light }}>{t.name}</div>
          <div className="ovr-sub">OVR{d.main_pos ? ` · ${d.main_pos}` : ""} · {t.ko}</div>
        </div>
        {chips}
      </div>
      <div className="pc-bar ts5-kpis" data-k={cells.length}>{cells.map((c) => <div key={c.k}><em>{c.k}</em><b>{c.v}</b><span>{c.s}</span></div>)}</div>
    </section>
  );
}

/** 왜 이 점수인가 — 몸값 기준점에서 시작해 단계마다 오르내린 끝이 지금 OVR. 칸을 누르면 그 단계의 뜻. */
function Why({ d, story, accent }: { d: PlayerDetail; story: PlayerStory; accent: string }) {
  const { base, steps, lo, hi, ovr } = story, top = [...steps].sort((a, b) => Math.abs(b.v) - Math.abs(a.v))[0], [on, setOn] = useState("");
  const pc = (v: number) => ((v - lo) / (hi - lo)) * 100, cur = [base, ...steps].find((s) => s.key === (on || top?.key)) ?? base, band = ovrBand(ovr);
  const bar = (from: number, to: number) => ({ "--lo": `${pc(Math.min(from, to))}%`, "--sz": `${pc(Math.max(from, to)) - pc(Math.min(from, to))}%`, "--at": `${pc(to)}%` }) as CSSProperties;
  return (
    <section className="card p2-s p2-why" aria-labelledby="p2-why">
      <SectionHead title={`WHY ${ovr}`} kr="몸값에서 OVR까지" meta={`${steps.length}단계`}
        info={<><p><b>OVR</b> = 시장가치로 정한 기준점 + 경기력·나이·포지션 보정.</p><p>30세 이상은 몸값이 나이로 깎여 실력을 덜 말해 주므로 나이만큼 &apos;평점이 말하는 수준&apos;을 섞고, 21세 이하는 출전이 쌓이기 전까지 기준점 쪽으로 당깁니다.</p><p className="muted">칸을 누르면 그 단계의 뜻</p></>} />
      <ol className="wf" ref={seen} style={{ "--n": steps.length + 2 } as CSSProperties}>
        <li style={bar(lo, base.to)} data-end="1"><button type="button" aria-pressed={cur.key === base.key} onClick={() => setOn(base.key)}><span className="wf-t"><i /><b>{base.v.toFixed(1)}</b></span><span className="wf-n">{base.ko}</span></button></li>
        {steps.map((s) => <li key={s.key} style={bar(s.from, s.to)} data-dir={s.v > 0 ? "up" : "dn"}><button type="button" aria-pressed={cur.key === s.key} onClick={() => setOn(s.key)}><span className="wf-t"><i /><b>{signed(s.v)}</b></span><span className="wf-n">{s.ko}</span></button></li>)}
        <li style={{ ...bar(lo, ovr), "--b": band.c } as CSSProperties} data-end="2"><div title={`${band.ko} · ${band.desc}`}><span className="wf-t"><i /><b>{ovr}</b></span><span className="wf-n">OVR</span></div></li>
      </ol>
      <p className="wf-cap" aria-live="polite"><b>{cur.en}</b>{cur.key !== base.key && <strong style={{ color: signTone(cur.v).c }}>{signed(cur.v)}</strong>}<span>{cur.full}</span></p>
      <div className="p2-ev">
        <Rating d={d} />
        <Line k="VALUE" ko="시장가치" big={d.value_eur > 0 ? fmtEur(d.value_eur) : ""} xs={(d.value_history ?? []).map((x) => [x.date, x.value_eur])} fmt={fmtEur} pct color={accent} />
        <Line k="OVR TREND" ko="OVR 추이" big={`${ovr}`} xs={(d.ovr_history ?? []).map((x) => [x.date, x.ovr])} fmt={(v) => `${v}`} step color={band.c}
          foot={d.trend && <>{d.trend.ovr_d != null && <span>2주 <b style={{ color: signTone(d.trend.ovr_d).c }}>{chg(d.trend.ovr_d)}</b></span>}{!!d.trend.form_d && <span>폼 <b style={{ color: signTone(d.trend.form_d).c }}>{chg(d.trend.form_d)}</b></span>}{d.trend.ovr_prev != null && <span>지난 시즌 {d.trend.ovr_prev} <b style={{ color: signTone(ovr - d.trend.ovr_prev).c }}>{chg(ovr - d.trend.ovr_prev)}</b></span>}</>} />
      </div>
    </section>
  );
}
const chg = (d: number) => (d > 0 ? `▲${d}` : d < 0 ? `▼${-d}` : "±0");

/** 경기력 입력 — 시즌별 평점과 출처. */
function Rating({ d }: { d: PlayerDetail }) {
  const r = d.ratings;
  if (!r || !(r.sofascore || r.fotmob || r.s365)) return null;
  const n = [r.sofascore, r.fotmob, r.s365].filter((v) => v != null).length, lag = r.sofascore_share != null && n > 1 && r.sofascore_share < 0.9 / n, min = (m?: number | null) => (lag && m ? ` (${m.toLocaleString()}′)` : "");
  const cols = ([["2시즌 전", r.hist, ""], ["지난 시즌", r.prev_blend, r.prev_minutes ? `${r.prev_minutes.toLocaleString()}′` : ""], ["이번 시즌", r.blend, ""]] as const).filter(([, v]) => v), m = r.blend ? ssMeaning(r.blend) : null;
  return (
    <div className="p2-e">
      <p><b>RATING</b><span>시즌 평점</span>
        <Info wide label="평점 출처"><p><b>이번 시즌</b> = Sofascore · FotMob · 365Scores 평균{r.fotmob != null && r.fotmob_scaled != null ? ` · FotMob ${r.fotmob.toFixed(2)} → 같은 척도 ${r.fotmob_scaled.toFixed(2)}` : ""}{r.s365 != null && r.s365_scaled != null ? ` · 365Scores ${r.s365.toFixed(2)} → 같은 척도 ${r.s365_scaled.toFixed(2)}` : ""}</p>
          <p className="muted">세 출처는 각자 반영한 출전 시간만큼 섞습니다 — Sofascore 가 늦게 들어오면 그동안 FotMob·365Scores 비중이 커집니다. 365Scores 는 포지션 라인별로 같은 척도로 맞춥니다</p>
          <p className="muted">OVR 경기력은 이번·지난·2시즌 전을 출전 시간으로 섞고(오래될수록 덜 · 지난 시즌은 나이만큼 옮겨 — 유망주 ↑ 노장 ↓), 폼은 이번 시즌만</p></Info></p>
      <strong style={m ? { color: m.c } : undefined}>{r.blend?.toFixed(2) ?? "—"}</strong>{m && <MeaningTag sm m={m} />}
      <div className="p2-cols">{cols.map(([l, v, s], i) => <div key={l} data-on={i === cols.length - 1 ? "1" : undefined} title={s ? `${l} ${s}` : undefined}><u>{v!.toFixed(2)}</u><i style={{ height: `${Math.max(8, Math.min(100, ((v! - 6) / 2.2) * 100))}%` }} /><span>{l}</span></div>)}</div>
      <em>{[r.sofascore != null ? `Sofascore ${r.sofascore.toFixed(2)}${min(r.sofascore_minutes)}` : "", r.fotmob != null ? `FotMob ${r.fotmob.toFixed(2)}${min(r.fotmob_minutes)}` : "", r.s365 != null ? `365Scores ${r.s365.toFixed(2)}${min(r.s365_minutes)}` : ""].filter(Boolean).join(" · ")}{lag && <> · Sofascore 최근 경기 반영 전</>}</em>
    </div>
  );
}

/** 값 하나의 흐름 — 날짜 비례 선. 기록이 하나뿐이면 숫자만. */
function Line({ k, ko, big, xs, fmt, step, pct, color, foot }: { k: string; ko: string; big: string; xs: [string, number][]; fmt: (v: number) => string; step?: boolean; pct?: boolean; color: string; foot?: ReactNode }) {
  if (!big) return null;
  const vs = xs.map((x) => x[1]), a = vs[0], b = vs[vs.length - 1], mn = Math.min(...vs), mx = Math.max(...vs), ts = xs.map((x) => +new Date(x[0])), span = Math.max(1, ts[ts.length - 1] - ts[0]), draw = xs.length > 1;
  const X = (i: number) => 4 + ((ts[i] - ts[0]) / span) * 192, Y = (v: number) => (mx === mn ? 32 : 56 - ((v - mn) / Math.max(mx - mn, step ? 2 : 0)) * 46), chgv = draw ? (pct ? (a ? Math.round(((b - a) / a) * 100) : 0) : b - a) : 0;
  const path = vs.map((v, i) => (i ? (step ? `H${X(i)}V${Y(v)}` : `L${X(i)},${Y(v)}`) : `M${X(0)},${Y(v)}`)).join("");
  return (
    <div className="p2-e">
      <p><b>{k}</b><span>{ko}</span></p>
      <strong>{big}</strong>{chgv !== 0 && <small style={{ color: signTone(chgv).c }}>{chgv > 0 ? "▲" : "▼"}{Math.abs(chgv)}{pct ? "%" : ""}</small>}
      {draw && <svg viewBox="0 0 200 64" preserveAspectRatio="none" role="img" aria-label={`${xs[0][0]} ${fmt(a)} → ${xs[xs.length - 1][0]} ${fmt(b)}`}><path d={`${path}V64H4Z`} fill={color} opacity=".14" /><path d={path} fill="none" stroke={color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" /></svg>}
      <em>{draw && <span>{xs[0][0].slice(5).replace("-", "/")} {fmt(a)} → {fmt(b)}{step ? ` · ${Math.round(span / 864e5)}일` : ""}</span>}{foot}</em>
    </div>
  );
}
