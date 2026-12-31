"use client";
import { useMemo, useState } from "react";
import { gradeInfo } from "@/lib/arena/tonight";
import { moved } from "@/lib/arena/ovr";
import type { Save } from "@/lib/arena/store";
import { known } from "@/lib/arena/style";
import { SERIES } from "@/lib/arena/special";
import { printOf } from "@/lib/arena/copies";
import { pidOf, type Card, type Data } from "@/lib/arena/types";
import { usePeek } from "../PlayerPeek";
import { period, why } from "./Form";
import { FinishPanel, useLook } from "./Finish";
import { Legs, LEGS_RULES } from "./Legs";
import { PlayerStyle, Traits } from "./Traits";
import { Full, PCard } from "./ui";
import a from "./arena.module.css";
import f from "./form.module.css";

type Ver = { key: string; en: string; ko: string; c: Card; have: boolean; word?: [string, string?]; day?: string };
const plus = (h0: string, n: number) => new Date(Date.parse(`${h0}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10), dot = (s: string) => s.replace(/-/g, ".");
/** 한 선수의 판 전부 — OPENING(기록 시작 때) · LIVE(지금) · 특별판. OPENING 은 LIVE 를 가지면 같이 열린다. */
export function versions(pid: string, save: Save, d: Data): Ver[] {
  const live = d.byId.get(pid), sp = d.issues.flatMap((i) => i.cards.filter((c) => pidOf(c.id) === pid)).reverse(), h = live?.h?.[0], own = !!save.own[pid], out: Ver[] = [];
  if (live && h && d.h0) { const day = plus(d.h0, h[0]); out.push({ key: "open", en: "OPENING", ko: dot(day), day, c: { ...live, ovr: h[1], sp: undefined }, have: own, word: ["OPENING", dot(day)] }); }
  if (live) out.push({ key: pid, en: "LIVE", ko: "매일 반영", c: live, have: own, word: ["LIVE"] });
  return [...out, ...sp.map((c) => ({ key: c.id, en: SERIES[c.sp!.kind].en, ko: c.sp!.tag, c, have: !!save.own[c.id], day: c.sp!.to }))];
}
/** OVR 선 — LIVE 는 계단, 특별판은 마름모. */
function Line({ vs, d, live }: { vs: Ver[]; d: Data; live?: Card }) {
  const h = live?.h ?? []; if (!live || !h.length || !d.h0) return null;
  const now = Math.round((Date.now() - Date.parse(`${d.h0}T00:00:00Z`)) / 864e5), pts = [...h.filter((x) => x[0] < now), [now, live.ovr] as [number, number]], sp = vs.filter((v) => v.c.sp).map((v) => ({ v, x: Math.round((Date.parse(v.c.sp!.to) - Date.parse(d.h0)) / 864e5), y: v.c.sp!.base + v.c.sp!.up }));
  const x0 = Math.min(pts[0][0], ...sp.map((s) => s.x)), x1 = Math.max(now, x0 + 20), ys = [...pts.map((p) => p[1]), ...sp.map((s) => s.y)], lo = Math.min(...ys) - 2, hi = Math.max(...ys) + 2, X = (v: number) => 14 + ((v - x0) / (x1 - x0)) * 566, Y = (v: number) => 130 - ((v - lo) / (hi - lo)) * 112;
  const path = `M${X(pts[0][0]).toFixed(1)} ${Y(pts[0][1]).toFixed(1)}${pts.slice(1).map((p) => `H${X(p[0]).toFixed(1)}V${Y(p[1]).toFixed(1)}`).join("")}`, turn = pts.filter((p, i) => i === 0 || p[1] !== pts[i - 1][1]), show = turn.length <= 9 ? turn : turn.filter((p, i) => i === 0 || i === turn.length - 1 || p[1] === Math.max(...turn.map((q) => q[1])) || p[1] === Math.min(...turn.map((q) => q[1])));
  const months: [number, string][] = []; for (let t = new Date(`${plus(d.h0, x0).slice(0, 7)}-01T00:00:00Z`); ; t = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 1))) { const n = Math.round((+t - Date.parse(`${d.h0}T00:00:00Z`)) / 864e5); if (n > x1) break; if (n >= x0) months.push([n, `${t.getUTCMonth() + 1}월`]); }
  return (
    <svg className={f.line} viewBox="0 0 600 156" role="img" aria-label={`OVR ${pts[0][1]}에서 ${live.ovr}`}>
      {months.map(([n, t]) => <g key={n}><line x1={X(n)} x2={X(n)} y1="12" y2="132" /><text x={X(n)} y="150">{t}</text></g>)}
      <path data-k="fill" d={`${path}V134H${X(pts[0][0]).toFixed(1)}Z`} /><path data-k="live" d={path} />
      {show.map((p, i) => <g key={p[0]}><circle cx={X(p[0])} cy={Y(p[1])} r="4" /><text data-k="v" x={Math.min(586, Math.max(12, X(p[0])))} y={Y(p[1]) + (i > 0 && p[1] < show[i - 1][1] ? 21 : -10)}>{p[1]}</text></g>)}
      {sp.map(({ v, x, y }) => <g key={v.key} data-k={v.c.sp!.kind} data-have={v.have ? "1" : undefined}><rect x={X(x) - 5} y={Y(y) - 5} width="10" height="10" transform={`rotate(45 ${X(x)} ${Y(y)})`} /><text data-k="v" x={Math.min(586, X(x))} y={Y(y) - 11}>{y}</text></g>)}
    </svg>
  );
}
/** PLAYER HISTORY — 한 선수의 카드가 쌓이는 곳. 카드마다 이 구단에서의 기록이 붙는다. */
export default function History({ id, save, d, onClose }: { /** 누른 카드 — 특별판이면 그 특별판부터 */ id: string; save: Save; d: Data; onClose: () => void }) {
  const pid = pidOf(id), vs = useMemo(() => versions(pid, save, d), [pid, save, d]), live = d.byId.get(pid), any = live ?? vs[0]?.c, [on, setOn] = useState(() => vs.find((v) => v.key === id)?.key ?? pid), v = vs.find((x) => x.key === on) ?? vs[0], peek = usePeek(), pr = useMemo(() => printOf(save.own, pid), [save.own, pid]), fin = useLook(pr, v?.c); if (!any || !v) return null;
  const ids = vs.filter((x) => x.key !== "open").map((x) => x.key), sum = ids.reduce((s, id) => { const p = save.own[id]?.p; return p ? [s[0] + p[0], s[1] + p[1], s[2] + p[2], Math.max(s[3], p[3])] : s; }, [0, 0, 0, 0]), o = save.own[pid], first = ids.map((id) => save.own[id]).filter(Boolean).sort((p, q) => p.at.localeCompare(q.at))[0], best = save.tn?.best[pid], have = vs.filter((x) => x.have).length, sp = v.c.sp, last = [...vs].reverse().find((x) => x.c.sp), up = live ? moved(live, o) : 0, rec = save.own[v.key];
  return (
    <Full label={`${any.name} 카드 기록`} onClose={onClose} className={f.hist}><div>
      <header><div><h2>{any.name.toUpperCase()} <span>{any.club} · {any.pos}</span></h2>{/* 폰은 PLAYER STYLE 이 첫 화면 아래라, 어떤 선수인지를 이름 밑에 먼저 */}{live && known(live) && <p className={f.kind}><Traits id={live.id} n={3} /></p>}</div><button type="button" className={a.x} onClick={onClose} aria-label="닫기">×</button></header>
      <div className={f.main}>
        <div className={f.big} key={v.key}><PCard c={v.c} word={sp ? undefined : v.word} g={v.key === "open" || !v.have ? null : undefined} fin={fin.fin ?? (pr && v.have ? pr : undefined)} tag={v.have ? undefined : <span data-none="1">미보유</span>} /></div>
        <div className={f.info}>
          <section><h3>COLLECTION <span>{have} / {vs.length} · {Math.round((have / vs.length) * 100)}%</span></h3><ul className={f.vers}>{vs.map((x) => <li key={x.key}><button type="button" aria-pressed={x.key === v.key} onClick={() => setOn(x.key)} aria-label={`${x.en} ${x.ko} ${x.c.ovr}${x.have ? "" : " 미보유"}`}><PCard c={x.c} g={x.c.sp ? undefined : null} off={x.have ? undefined : "soft"} quiet /><b>{x.en}</b><span>{x.ko}</span></button></li>)}</ul></section>
          <section><h3>{v.en} <span>{sp ? `${sp.tag} · ${period(sp)}` : v.key === "open" ? "기록 시작 때의 OVR" : "사이트 OVR과 함께 변동"}</span></h3>
            <p className={f.note}>{sp ? why(sp).concat(`${v.c.pos} ${sp.rank}위`).join(" · ") : v.key === "open" ? `${v.c.ovr} → 지금 ${live?.ovr ?? "–"}` : o ? `처음 받은 OVR ${o.ovr}${up ? ` → 지금 ${live!.ovr}` : ""}` : "미보유"}{rec?.via === "tn" && <em>SCOUTED</em>}</p>
            {rec && v.key !== "open" && <p className={f.own}><span>받은 날 <b>{dot(rec.at)}</b></span>{rec.p ? <><span>출전 <b>{rec.p[0]}</b></span><span>골 <b>{rec.p[1]}</b></span><span>도움 <b>{rec.p[2]}</b></span></> : <span>이 카드 출전 <b>0</b></span>}</p>}</section>
          <PlayerStyle c={v.key === "open" && live ? live : v.c} d={d} />
          <FinishPanel c={v.c} p={pr} look={fin.look} onLook={fin.setLook} />
          <section><h3>STAMINA <span>체력 · 같은 포지션 평균 50</span>{LEGS_RULES}</h3><Legs c={live ?? v.c} bare /></section>
          <section><h3>MY CLUB <span>이 구단에서의 기록</span></h3><dl className={f.club}><div><dt>출전</dt><dd>{sum[0]}</dd></div><div><dt>골</dt><dd>{sum[1]}</dd></div><div><dt>도움</dt><dd>{sum[2]}</dd></div><div><dt>최고 평점</dt><dd>{sum[3] ? sum[3].toFixed(1) : "–"}</dd></div><div><dt>첫 영입</dt><dd>{first ? dot(first.at).slice(2) : "–"}</dd></div><div><dt>경기 등급</dt><dd>{best ? gradeInfo(best.g).en : "–"}</dd></div></dl></section>
        </div>
      </div>
      <section className={f.graph}><h3>OVR <span>{live ? `${live.h?.[0]?.[1] ?? live.ovr} → ${live.ovr}` : "현재 명단에 없음"}{last ? ` · 마지막 특별판 ${last.ko}` : ""}</span></h3><Line vs={vs} d={d} live={live} /><p className={f.key}><i data-k="live" />LIVE<i data-k="form" />HOT FORM{vs.some((x) => x.c.sp?.kind === "month") && <><i data-k="month" />MONTHLY</>}</p></section>
      <footer><button type="button" className={a.sub} onClick={(e) => peek(e, { name: any.name, club: any.club, hint: { photo: any.photo } })}>선수 분석 보기</button></footer>
    </div></Full>
  );
}
