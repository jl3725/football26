"use client";
import { useMemo, useState } from "react";
import { autoXI, better, LINK, links, mean, slotOvr } from "@/lib/arena/squad";
import type { Save } from "@/lib/arena/store";
import type { Run } from "@/lib/arena/useSave";
import { pidOf, STYLE, type Card, type Data, type Style } from "@/lib/arena/types";
import { surname } from "@/lib/names";
import { FORMATIONS } from "@/lib/xi";
import Info from "../Info";
import { FieldGround, XITV } from "../v2/field";
import { PCard } from "./ui";
import a from "./arena.module.css";

/** 자리 높이(%) — 골키퍼와 센터백 카드가 겹치지 않게 골키퍼만 조금 내린다. */
const rise = (y: number) => (y > 85 ? 89.5 : y * 0.9 + 3.5);
/** 11명 짜기 — 자리를 누르면 그 자리에 설 수 있는 카드가 그 자리 OVR 순으로. */
export default function Squad({ save, run, d }: { save: Save; run: Run; d: Data }) {
  const slots = FORMATIONS[save.form], own = useMemo(() => Object.keys(save.own).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; }), [save.own, d]), xi = save.xi.map((id) => (id ? d.byId.get(id) ?? null : null)), [sel, setSel] = useState<number | null>(null), [more, setMore] = useState(24);
  const L = useMemo(() => links(xi), [save.xi, d]), avg = mean(xi, save.form), role = sel != null ? slots[sel].role : null;                     // eslint-disable-line react-hooks/exhaustive-deps
  const best = useMemo(() => better(own, xi, save.form), [own, save.xi, save.form]);                            // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => own.map((c) => ({ c, v: role ? slotOvr(c, role) : c.ovr })).sort((p, q) => q.v - p.v || q.c.ovr - p.c.ovr), [own, role]), at = (id: string) => save.xi.indexOf(id);
  const place = (c: Card) => { if (sel == null) { const i = at(c.id); if (i >= 0) setSel(i); return; } const next = [...save.xi], was = save.xi.findIndex((x) => x != null && pidOf(x) === pidOf(c.id)); if (was >= 0) next[was] = next[sel]; next[sel] = c.id; void run({ t: "xi", form: save.form, xi: next }); setSel(null); };
  const shape = (f: string) => { setSel(null); void run({ t: "xi", form: f, xi: autoXI(own, f) }); }, spot = (s: { x: number; y: number }) => ({ left: `${s.x}%`, top: `${rise(s.y)}%` });
  return (
    <div className={a.squad}>
      <section className={a.pitch}>
        <header><h2>SQUAD <span>{save.form} · 평균 {avg.toFixed(1)}{L.bonus ? ` · 호흡 +${L.bonus.toFixed(1)}` : ""}</span></h2><button type="button" className={a.sub} disabled={best.gain < 0.05} onClick={() => { setSel(null); void run({ t: "xi", form: best.form, xi: best.xi }); }}>{best.gain < 0.05 ? "최고 전력 구성" : <>자동 구성 <b className={a.plus}>+{best.gain.toFixed(1)}</b></>}</button></header>
        <div className={a.grass}>
          <FieldGround f={XITV} />
          <svg className={a.links} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{L.pairs.filter(([i, j]) => Math.hypot(slots[i].x - slots[j].x, slots[i].y - slots[j].y) < 40).map(([i, j, k]) => <line key={`${i}-${j}`} data-k={k} x1={slots[i].x} y1={rise(slots[i].y)} x2={slots[j].x} y2={rise(slots[j].y)} />)}</svg>
          {slots.map((s, i) => { const c = xi[i]; return <button key={i} type="button" className={a.slot} style={spot(s)} aria-pressed={sel === i} onClick={() => { setSel(sel === i ? null : i); setMore(24); }} aria-label={`${s.role} ${c ? `${c.name} ${slotOvr(c, s.role)}` : "빈 자리"}`}>{c ? <PCard c={c} v={slotOvr(c, s.role)} role={s.role} quiet /> : <span className={a.hole}>{s.role}</span>}</button>; })}
        </div>
      </section>
      <aside className={a.desk}>
        <section><h3>FORMATION</h3><div className={a.chips}>{Object.keys(FORMATIONS).map((f) => <button key={f} type="button" aria-pressed={f === save.form} onClick={() => shape(f)}>{f}</button>)}</div></section>
        <section><h3>TACTICS <Info label="전술 상성"><p>전방 압박 › 점유 › 역습 › 전방 압박 순서로 우위. 우위인 쪽의 기대 득점 +10%. 게임 규칙이며 실제 데이터로 확인한 효과가 아님</p></Info></h3>
          <div className={a.chips} data-wide="1">{(Object.keys(STYLE) as Style[]).map((k) => <button key={k} type="button" aria-pressed={k === save.style} onClick={() => void run({ t: "style", style: k })}><b>{STYLE[k].en}</b><small>{STYLE[k].ko}{STYLE[k].beats ? ` · ${STYLE[STYLE[k].beats!].ko}에 우위` : " · 상성 없음"}</small></button>)}</div></section>
        <section><h3>CHEMISTRY <span>호흡 +{L.bonus.toFixed(1)} / {LINK.max}</span><Info label="호흡 기준"><p>선발 안에서 같은 구단 두 명마다 +{LINK.club}, 같은 나라 두 명마다 +{LINK.nat}. 팀 전체 OVR에 더하며 최대 +{LINK.max}. 게임 규칙</p></Info></h3>
          <p className={a.ties}>{[...L.club.map((x) => ({ ...x, k: "club" })), ...L.nat.map((x) => ({ ...x, k: "nat" }))].slice(0, 6).map((x) => <span key={x.k + x.name} data-k={x.k}>{x.name} <b>{x.n}</b></span>)}{!L.pairs.length && <i>같은 구단·나라 선수 없음</i>}</p></section>
        <section className={a.pool} data-pick={sel != null ? "1" : undefined}><h3>{role ? `${role} 자리` : "MY CARDS"} <span>{sel != null && xi[sel] ? `지금 ${surname(xi[sel]!.name)} ${slotOvr(xi[sel]!, role!)}` : role ? "빈 자리" : `보유 ${own.length}명`}</span>{sel != null && <button type="button" onClick={() => setSel(null)}>닫기</button>}</h3>
          <ul>{list.slice(0, more).map(({ c, v }) => { const i = at(c.id); return <li key={c.id}><button type="button" onClick={() => place(c)} aria-pressed={i >= 0} aria-label={`${c.name} ${v}${i >= 0 ? " 선발" : ""}`}><PCard c={c} v={role ? v : undefined} role={role ?? undefined} quiet tag={i >= 0 ? slots[i].role : undefined} /></button></li>; })}</ul>
          {list.length > more && <button type="button" className={a.sub} onClick={() => setMore((n) => n + 36)}>더 보기 {list.length - more}</button>}</section>
      </aside>
    </div>
  );
}
