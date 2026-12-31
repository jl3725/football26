"use client";
import { useMemo, useState } from "react";
import { benchOf } from "@/lib/arena/bench";
import { mySide } from "@/lib/arena/rivals";
import { SUBS } from "@/lib/arena/engine";
import { autoXI, better, LINK, links, mean, slotOvr } from "@/lib/arena/squad";
import { abilities } from "@/lib/arena/style";
import { AB, DIALS, profile, tacOf } from "@/lib/arena/tactics";
import { NemesisLine } from "./Nemesis";
import { atOf, formOf, LEAST, same, shownOf, slotsAt, spotsOf, type XY } from "@/lib/arena/shape";
import type { Save } from "@/lib/arena/store";
import type { Run } from "@/lib/arena/useSave";
import { legsOf, pidOf, type Card, type Data } from "@/lib/arena/types";
import { surname } from "@/lib/names";
import { FORMATIONS } from "@/lib/xi";
import Info from "../Info";
import Ground, { type At } from "./Ground";
import { Legs, LEGS_RULES } from "./Legs";
import { TacticPad, TACTIC_RULES } from "./Tactics";
import { Traits, traitText } from "./Traits";
import { PCard } from "./ui";
import a from "./arena.module.css";
import t from "./traits.module.css";

const PROF: [Exclude<keyof ReturnType<typeof profile>, "all">, string][] = [["build", "후방 빌드업"], ["press", "압박"], ["ctrl", "중원 장악"], ["centA", "중앙 공격"], ["wideA", "측면 공격"], ["runA", "전환 속도"], ["airA", "공중전"], ["centD", "중앙 수비"], ["wideD", "측면 수비"], ["runD", "뒷공간 수비"]];
/** 11명과 벤치 — 카드를 끌어 아무 데나 놓거나 맞바꾼다. 자리를 누르면 그 자리에 설 수 있는 카드가 그 자리 OVR 순으로. */
export default function Squad({ save, run, d, onNemesis }: { save: Save; run: Run; d: Data; onNemesis: () => void }) {
  const at = atOf(save), form = useMemo(() => formOf(save), [save.form, save.xy]), slots = slotsAt(save.form, at), xy = at ?? spotsOf(save.form), shown = shownOf(save);                     // eslint-disable-line react-hooks/exhaustive-deps
  const own = useMemo(() => Object.keys(save.own).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; }), [save.own, d]), xi = save.xi.map((id) => (id ? d.byId.get(id) ?? null : null)), bench = useMemo(() => benchOf(own, save.xi, save.bench), [own, save.xi, save.bench]), [sel, setSel] = useState<At | null>(null), [more, setMore] = useState(24);
  const L = useMemo(() => links(xi), [save.xi, d]), avg = mean(xi, form), on = sel?.on ? sel.i : null, off = sel && !sel.on ? sel.i : null, role = on != null ? slots[on].role : null, pick = sel ? (sel.on ? xi[sel.i] : bench[sel.i]) : null;                     // eslint-disable-line react-hooks/exhaustive-deps
  const best = useMemo(() => better(own, xi, form), [own, save.xi, form]), ids = useMemo(() => autoXI(own, form), [own, form]), room = at ? mean(ids.map((x) => (x ? d.byId.get(x) ?? null : null)), form) - avg : 0;                            // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => own.map((c) => ({ c, v: role ? slotOvr(c, role) : c.ovr })).sort((p, q) => q.v - p.v || q.c.ovr - p.c.ovr), [own, role]), where = (c: Card) => { const i = save.xi.indexOf(c.id); if (i >= 0) return slots[i].role; return bench.some((b) => b?.id === c.id) ? "벤치" : ""; };
  /** 선발을 바꿔 적기 — 자리(포메이션·직접 놓은 곳)는 따로 말하지 않으면 그대로. */
  const put = (next: (string | null)[], to: XY[] = xy, seats?: (string | null)[]) => void run({ t: "xi", form: save.form, xi: next, ...(same(to, save.form) ? null : { xy: to }), ...(seats ? { bench: seats } : null) }), seat = () => bench.map((c) => c?.id ?? null);
  const change = (p: At, q: At) => {
    const next = [...save.xi], b = seat(); if (p.on && q.on) { [next[p.i], next[q.i]] = [next[q.i], next[p.i]]; put(next); return; } if (!p.on && !q.on) { [b[p.i], b[q.i]] = [b[q.i], b[p.i]]; void run({ t: "bench", bench: b }); return; }
    const i = p.on ? p.i : q.i, j = p.on ? q.i : p.i; if (!b[j]) return; [next[i], b[j]] = [b[j], next[i]]; put(next, xy, b);
  };
  const person = (id: string | null, c: Card) => id != null && pidOf(id) === pidOf(c.id);
  const place = (c: Card) => {
    if (!sel) { const i = save.xi.indexOf(c.id), j = bench.findIndex((b) => b?.id === c.id); if (i >= 0) setSel({ on: true, i }); else if (j >= 0) setSel({ on: false, i: j }); return; }
    const was = save.xi.findIndex((x) => person(x, c)), sat = bench.findIndex((b) => person(b?.id ?? null, c));
    if (sel.on) { const next = [...save.xi]; if (was >= 0) next[was] = next[sel.i]; else if (sat >= 0 && save.bench) { const b = seat(); b[sat] = next[sel.i]; next[sel.i] = c.id; put(next, xy, b); setSel(null); return; } next[sel.i] = c.id; put(next); }
    else if (was >= 0) { if (bench[sel.i]) change({ on: true, i: was }, sel); } else { const b = seat(); if (sat >= 0) b[sat] = b[sel.i]; b[sel.i] = c.id; void run({ t: "bench", bench: b }); }
    setSel(null);
  };
  const full = xi.every(Boolean), prof = useMemo(() => (full ? profile(mySide(xi as Card[], form, save.style, save.tac)) : null), [save.xi, form, d]), legs = full ? (xi as Card[]).map((c, i) => ({ c, r: slots[i].role, ...legsOf(c) })).slice(1) : [];                     // eslint-disable-line react-hooks/exhaustive-deps
  const shape = (f: string) => { setSel(null); void run({ t: "xi", form: f, xi: autoXI(own, f) }); }, tac = tacOf(save);
  return (
    <div className={a.squad}>
      <section className={a.pitch}>
        <header><h2>SQUAD <span>{shown} · 평균 {avg.toFixed(1)}{L.bonus ? ` · 호흡 +${L.bonus.toFixed(1)}` : ""}</span></h2><button type="button" className={a.sub} disabled={best.gain < 0.05} onClick={() => { setSel(null); void run({ t: "xi", form: best.form, xi: best.xi }); }}>{best.gain < 0.05 ? "최고 전력 구성" : <>자동 구성 <b className={a.plus}>+{best.gain.toFixed(1)}</b></>}</button></header>
        <Ground xi={xi} bench={bench} slots={slots} xy={xy} tac={tac} L={L} sel={sel} onSel={(p) => { setSel(p); setMore(24); }} onMove={(to) => put(save.xi, to)} onSwap={change} seat={<div><b>BENCH</b><Info label="벤치 기준"><p>교체로 들어갈 일곱 명. 한 경기 교체는 최대 {SUBS}명이며 나간 선수의 재투입 불가</p><p>카드를 끌어 선발 위에 놓으면 맞교환. 카드를 누르면 벤치에 앉힐 선수 목록</p><p>정하지 않으면 자리별로 가장 높은 카드가 자동으로 앉음(골키퍼 1명 포함)</p></Info><button type="button" disabled={!save.bench} onClick={() => { setSel(null); void run({ t: "bench", bench: null }); }}>{save.bench ? "자동으로" : "자동"}</button></div>} />
      </section>
      <aside className={a.desk}>
        <NemesisLine save={save} d={d} onOpen={onNemesis} />
        <section><h3>FORMATION <span>{at ? `${shown}${shown.startsWith(save.form) ? "" : ` · 출발점 ${save.form}`}` : "출발점 · 선수를 끌어 자유 배치"}</span><Info label="자리 배치 기준"><p>선수 카드를 끌어 원하는 곳에 배치. 다른 선수 위에 놓으면 맞교환. 카드를 누른 뒤 잔디를 누르거나 화살표 키로도 이동</p><p>역할은 놓은 구역이 정하고, 그 역할의 OVR로 출전. 수비 최소 {LEAST.DEF}명 · 미드필더 최소 {LEAST.MID}명 · 골키퍼 고정</p><p>놓은 위치 그대로 경기에 출전. 간격과 높이가 패스 길과 뒷공간을 바꿈</p></Info></h3><div className={a.chips}>{Object.keys(FORMATIONS).map((f) => <button key={f} type="button" aria-pressed={!at && f === save.form} onClick={() => shape(f)}>{f}</button>)}</div>
          {at && <p className={a.redo}><button type="button" className={a.sub} onClick={() => { setSel(null); put(save.xi, spotsOf(save.form)); }}>{save.form} 자리로 되돌리기</button>{room >= .05 && <button type="button" className={a.sub} onClick={() => { setSel(null); put(ids); }}>이 자리에 최적 선발 <b className={a.plus}>+{room.toFixed(1)}</b></button>}</p>}</section>
        <section><h3>TACTICS <span>기본 전술 + 다이얼 네 개</span>{TACTIC_RULES}</h3>
          <TacticPad style={save.style} tac={save.tac} onStyle={(k) => void run({ t: "style", style: k })} onTac={(t) => void run({ t: "tac", tac: t })} /></section>
        {prof && <section><h3>TEAM PROFILE <span>국면별 전력 · 선발 11명의 능력</span><Info label="국면별 전력"><p>그 국면에 관여하는 자리의, 그 국면에 쓰이는 능력 평균. 카드의 세부 기록에서 온 값이며 세부 기록이 없는 선수는 OVR 그대로</p></Info></h3>
          <ul className={a.prof}>{PROF.map(([k, ko]) => <li key={k}><small>{ko}</small><span><i style={{ width: `${Math.max(4, Math.min(100, ((prof[k] - 68) / 26) * 100))}%` }} /></span><b>{prof[k].toFixed(0)}</b></li>)}</ul></section>}
        <section><h3>CHEMISTRY <span>호흡 +{L.bonus.toFixed(1)} / {LINK.max}</span><Info label="호흡 기준"><p>선발 안에서 같은 구단 두 명마다 +{LINK.club}, 같은 나라 두 명마다 +{LINK.nat}. 팀 전체 OVR에 더하며 최대 +{LINK.max}. 게임 규칙</p></Info></h3>
          <p className={a.ties}>{[...L.club.map((x) => ({ ...x, k: "club" })), ...L.nat.map((x) => ({ ...x, k: "nat" }))].slice(0, 6).map((x) => <span key={x.k + x.name} data-k={x.k}>{x.name} <b>{x.n}</b></span>)}{!L.pairs.length && <i>같은 구단·나라 선수 없음</i>}</p></section>
        {full && <section><h3>STAMINA <span>체력 · 필드 선수 평균 {(legs.reduce((n, x) => n + x.v, 0) / 10).toFixed(0)}</span>{LEGS_RULES}</h3>
          <ul className={a.prof} data-legs="1">{legs.map((x) => <li key={x.c.id}><small>{x.r} {surname(x.c.name)}</small><span><i style={{ width: `${x.v}%` }} /></span><b data-est={x.est ? "1" : undefined}>{x.est ? "≈" : ""}{x.v}</b></li>)}</ul></section>}
        <section className={a.pool} data-pick={sel != null ? "1" : undefined}><h3>{role ? `${role} 자리` : off != null ? `벤치 ${off + 1}` : "MY CARDS"} <span>{pick ? `지금 ${surname(pick.name)} ${role ? slotOvr(pick, role) : pick.ovr}` : sel ? "빈 자리" : `보유 ${own.length}명`}</span>{sel != null && <button type="button" onClick={() => setSel(null)}>닫기</button>}</h3>
          {pick && role && pick.pos !== "GK" && <ul className={a.abil} aria-label={`${pick.name} 능력`}>{abilities(pick, d).map((v, k) => <li key={AB[k].k} data-d={v >= pick.ovr - 3 ? "up" : v < pick.ovr - 20 ? "low" : undefined}><small>{AB[k].ko}</small><b>{v}</b></li>)}</ul>}
          {pick && <p className={t.line}><b>STYLE</b><Traits id={pick.id} pct /></p>}
          {pick && <Legs c={pick} />}
          <ul>{list.slice(0, more).map(({ c, v }) => { const w = where(c); return <li key={c.id}><button type="button" onClick={() => place(c)} aria-pressed={!!w && w !== "벤치"} aria-label={`${c.name} ${v}${w ? ` ${w === "벤치" ? w : "선발"}` : ""} ${traitText(c, d)}`}><PCard c={c} v={role ? v : undefined} role={role ?? undefined} quiet tag={w || undefined} /><span className={t.under}><Traits id={c.id} n={1} /></span></button></li>; })}</ul>
          {list.length > more && <button type="button" className={a.sub} onClick={() => setMore((n) => n + 36)}>더 보기 {list.length - more}</button>}</section>
      </aside>
    </div>
  );
}
