"use client";
import { useMemo, useState } from "react";
import { mySide } from "@/lib/arena/rivals";
import { autoXI, better, LINK, links, mean, slotOvr } from "@/lib/arena/squad";
import { lean } from "@/lib/arena/board";
import { AB, DIALS, profile, tacOf } from "@/lib/arena/tactics";
import type { Save } from "@/lib/arena/store";
import type { Run } from "@/lib/arena/useSave";
import { pidOf, type Card, type Data } from "@/lib/arena/types";
import { surname } from "@/lib/names";
import { FORMATIONS } from "@/lib/xi";
import Info from "../Info";
import { FieldGround, XITV } from "../v2/field";
import { TacticPad, TACTIC_RULES } from "./Tactics";
import { PCard } from "./ui";
import a from "./arena.module.css";

const PROF: [Exclude<keyof ReturnType<typeof profile>, "all">, string][] = [["build", "후방 빌드업"], ["press", "압박"], ["ctrl", "중원 장악"], ["centA", "중앙 공격"], ["wideA", "측면 공격"], ["runA", "전환 속도"], ["airA", "공중전"], ["centD", "중앙 수비"], ["wideD", "측면 수비"], ["runD", "뒷공간 수비"]];
/** 자리 높이(%) — 골키퍼와 센터백 카드가 겹치지 않게 골키퍼만 조금 내린다. */
const rise = (y: number) => (y > 85 ? 89.5 : y * 0.9 + 3.5);
/** 11명 짜기 — 자리를 누르면 그 자리에 설 수 있는 카드가 그 자리 OVR 순으로. */
export default function Squad({ save, run, d }: { save: Save; run: Run; d: Data }) {
  const slots = FORMATIONS[save.form], own = useMemo(() => Object.keys(save.own).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; }), [save.own, d]), xi = save.xi.map((id) => (id ? d.byId.get(id) ?? null : null)), [sel, setSel] = useState<number | null>(null), [more, setMore] = useState(24);
  const L = useMemo(() => links(xi), [save.xi, d]), avg = mean(xi, save.form), role = sel != null ? slots[sel].role : null;                     // eslint-disable-line react-hooks/exhaustive-deps
  const best = useMemo(() => better(own, xi, save.form), [own, save.xi, save.form]);                            // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => own.map((c) => ({ c, v: role ? slotOvr(c, role) : c.ovr })).sort((p, q) => q.v - p.v || q.c.ovr - p.c.ovr), [own, role]), at = (id: string) => save.xi.indexOf(id);
  const place = (c: Card) => { if (sel == null) { const i = at(c.id); if (i >= 0) setSel(i); return; } const next = [...save.xi], was = save.xi.findIndex((x) => x != null && pidOf(x) === pidOf(c.id)); if (was >= 0) next[was] = next[sel]; next[sel] = c.id; void run({ t: "xi", form: save.form, xi: next }); setSel(null); };
  const full = xi.every(Boolean), prof = useMemo(() => (full ? profile(mySide(xi as Card[], save.form, save.style, save.tac)) : null), [save.xi, save.form, d]), pick = sel != null ? xi[sel] : null;                     // eslint-disable-line react-hooks/exhaustive-deps
  const shape = (f: string) => { setSel(null); void run({ t: "xi", form: f, xi: autoXI(own, f) }); }, tac = tacOf(save), pos = slots.map((s) => lean(s, tac)), spot = (s: { x: number; y: number }) => ({ left: `${s.x}%`, top: `${rise(s.y)}%` });
  return (
    <div className={a.squad}>
      <section className={a.pitch}>
        <header><h2>SQUAD <span>{save.form} · 평균 {avg.toFixed(1)}{L.bonus ? ` · 호흡 +${L.bonus.toFixed(1)}` : ""}</span></h2><button type="button" className={a.sub} disabled={best.gain < 0.05} onClick={() => { setSel(null); void run({ t: "xi", form: best.form, xi: best.xi }); }}>{best.gain < 0.05 ? "최고 전력 구성" : <>자동 구성 <b className={a.plus}>+{best.gain.toFixed(1)}</b></>}</button></header>
        <div className={a.grass}>
          <FieldGround f={XITV} />
          <svg className={a.links} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{L.pairs.filter(([i, j]) => Math.hypot(slots[i].x - slots[j].x, slots[i].y - slots[j].y) < 40).map(([i, j, k]) => <line key={`${i}-${j}`} data-k={k} x1={pos[i].x} y1={rise(pos[i].y)} x2={pos[j].x} y2={rise(pos[j].y)} />)}</svg>
          <span className={a.zone} data-n={tac[0]} style={{ height: `${[30, 45, 62][tac[0]]}%` }} aria-hidden="true"><b>압박 {DIALS[0].steps[tac[0]]}</b></span>
          {slots.map((s, i) => { const c = xi[i]; return <button key={i} type="button" className={a.slot} style={spot(pos[i])} aria-pressed={sel === i} onClick={() => { setSel(sel === i ? null : i); setMore(24); }} aria-label={`${s.role} ${c ? `${c.name} ${slotOvr(c, s.role)}` : "빈 자리"}`}>{c ? <PCard c={c} v={slotOvr(c, s.role)} role={s.role} quiet /> : <span className={a.hole}>{s.role}</span>}</button>; })}
        </div>
      </section>
      <aside className={a.desk}>
        <section><h3>FORMATION</h3><div className={a.chips}>{Object.keys(FORMATIONS).map((f) => <button key={f} type="button" aria-pressed={f === save.form} onClick={() => shape(f)}>{f}</button>)}</div></section>
        <section><h3>TACTICS <span>기본 전술 + 다이얼 네 개</span>{TACTIC_RULES}</h3>
          <TacticPad style={save.style} tac={save.tac} onStyle={(k) => void run({ t: "style", style: k })} onTac={(t) => void run({ t: "tac", tac: t })} /></section>
        {prof && <section><h3>TEAM PROFILE <span>국면별 전력 · 선발 11명의 능력</span><Info label="국면별 전력"><p>그 국면에 관여하는 자리의, 그 국면에 쓰이는 능력 평균. 카드의 세부 기록에서 온 값이며 세부 기록이 없는 선수는 OVR 그대로</p></Info></h3>
          <ul className={a.prof}>{PROF.map(([k, ko]) => <li key={k}><small>{ko}</small><span><i style={{ width: `${Math.max(4, Math.min(100, ((prof[k] - 68) / 26) * 100))}%` }} /></span><b>{prof[k].toFixed(0)}</b></li>)}</ul></section>}
        <section><h3>CHEMISTRY <span>호흡 +{L.bonus.toFixed(1)} / {LINK.max}</span><Info label="호흡 기준"><p>선발 안에서 같은 구단 두 명마다 +{LINK.club}, 같은 나라 두 명마다 +{LINK.nat}. 팀 전체 OVR에 더하며 최대 +{LINK.max}. 게임 규칙</p></Info></h3>
          <p className={a.ties}>{[...L.club.map((x) => ({ ...x, k: "club" })), ...L.nat.map((x) => ({ ...x, k: "nat" }))].slice(0, 6).map((x) => <span key={x.k + x.name} data-k={x.k}>{x.name} <b>{x.n}</b></span>)}{!L.pairs.length && <i>같은 구단·나라 선수 없음</i>}</p></section>
        <section className={a.pool} data-pick={sel != null ? "1" : undefined}><h3>{role ? `${role} 자리` : "MY CARDS"} <span>{sel != null && xi[sel] ? `지금 ${surname(xi[sel]!.name)} ${slotOvr(xi[sel]!, role!)}` : role ? "빈 자리" : `보유 ${own.length}명`}</span>{sel != null && <button type="button" onClick={() => setSel(null)}>닫기</button>}</h3>
          {pick && role && <ul className={a.abil} aria-label={`${pick.name} 능력`}>{AB.map((x, k) => { const dv = (pick.ab || [])[k] ?? 0; return <li key={x.k} data-d={dv >= 2 ? "up" : dv <= -2 ? "down" : undefined}><small>{x.ko}</small><b>{slotOvr(pick, role) + dv}</b></li>; })}</ul>}
          <ul>{list.slice(0, more).map(({ c, v }) => { const i = at(c.id); return <li key={c.id}><button type="button" onClick={() => place(c)} aria-pressed={i >= 0} aria-label={`${c.name} ${v}${i >= 0 ? " 선발" : ""}`}><PCard c={c} v={role ? v : undefined} role={role ?? undefined} quiet tag={i >= 0 ? slots[i].role : undefined} /></button></li>; })}</ul>
          {list.length > more && <button type="button" className={a.sub} onClick={() => setMore((n) => n + 36)}>더 보기 {list.length - more}</button>}</section>
      </aside>
    </div>
  );
}
