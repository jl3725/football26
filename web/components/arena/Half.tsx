"use client";
import { useMemo, useRef, useState } from "react";
import { goals, lambdas, PLAN, reply, SUBS, type Chance, type Ev, type Plan, type Side } from "@/lib/arena/engine";
import type { Phase } from "@/lib/arena/board";
import { swap } from "@/lib/arena/rivals";
import type { Form } from "@/lib/arena/shape";
import { slotOvr } from "@/lib/arena/squad";
import { DIALS, tacOf, tiredOf, type Tac } from "@/lib/arena/tactics";
import { pidOf, type Card } from "@/lib/arena/types";
import { surname } from "@/lib/names";
import { Face } from "../v2/kit";
import Board from "./Board";
import { Feed, Stats, type Kits } from "./Play";
import { Dials, TacticPad, TACTIC_RULES } from "./Tactics";
import a from "./arena.module.css";
import m from "./match.module.css";

/** 하프타임 — 지시 하나, 전술, 벤치에서 교체 다섯 명까지. 고르는 대로 전술판과 후반 기대 득점이 바뀌고, 결과 줄은 늘 아래에 있다. */
export default function Half({ me, opp, opp2, cs, evs, poss, bench, k, form, onGo }: { me: Side; opp: Side; opp2: Side; cs: Chance[]; evs: Ev[]; poss: number; bench: Card[]; k: Kits; form: Form; onGo: (p: Plan, subs: [number, string][], tac?: Tac) => void }) {
  const [plan, setPlan] = useState<Plan>("keep"), [subs, setSubs] = useState<[number, string][]>([]), [out, setOut] = useState<number | null>(null), [tac, setTac] = useState<Tac>(tacOf(me)), [view, setView] = useState<Phase>("attack"), gs = [goals(cs, 0), goals(cs, 1)], ai = reply(gs[1], gs[0]), pick = useRef<HTMLDivElement>(null);
  const now = useMemo(() => ({ ...swap(me, subs, k.d), tac }), [me, subs, k.d, tac]), l = lambdas(now, opp2, [plan, ai], true).map((v) => v * 0.54), was = useMemo(() => lambdas(me, opp2, ["keep", ai], true).map((v) => v * 0.54), [me, opp2, ai]), role = out != null ? me.xi[out].role : null, moved = tac.some((v, i) => v !== tacOf(me)[i]), t1 = tacOf(opp), t2 = tacOf(opp2), turn = t2.findIndex((v, i) => v !== t1[i]), tired = tiredOf(now);
  const cand = role ? bench.filter((c) => !subs.some((s) => pidOf(s[1]) === pidOf(c.id) && s[0] !== out)).map((c) => ({ c, v: slotOvr(c, role) })).sort((p, q) => q.v - p.v).slice(0, 8) : [], diff = (i: 0 | 1) => { const v = l[i] - was[i]; return Math.abs(v) < 0.005 ? null : <em data-tone={(i ? v < 0 : v > 0) ? "up" : "down"}>{v > 0 ? "+" : "−"}{Math.abs(v).toFixed(2)}</em>; };
  const turnTac = (t: Tac) => { const i = t.findIndex((v, j) => v !== tac[j]); if (i >= 0) setView(i < 2 ? "defend" : "attack"); setTac(t); };
  return (
    <div className={m.ht}>
      <header><small>HALF TIME</small><h2><span>{k.names[0]}</span><b>{gs[0]}</b><i>–</i><b>{gs[1]}</b><span>{k.names[1]}</span></h2>{gs[0] + gs[1] > 0 && <Feed cs={cs} names={k.names} colors={k.colors} full />}</header>
      <section><h3>TEAM TALK <span>후반 지시</span></h3>
        <div className={a.plans}>{(Object.keys(PLAN) as Plan[]).map((p) => <button key={p} type="button" aria-pressed={plan === p} onClick={() => setPlan(p)}><b>{PLAN[p].en}</b><span>{PLAN[p].ko}</span><small>득점 {PLAN[p].own === 1 ? "그대로" : `${PLAN[p].own > 1 ? "+" : ""}${Math.round((PLAN[p].own - 1) * 100)}%`} · 실점 {PLAN[p].opp === 1 ? "그대로" : `${PLAN[p].opp > 1 ? "+" : ""}${Math.round((PLAN[p].opp - 1) * 100)}%`}</small></button>)}</div></section>
      <div className={m.hgrid}>
        <section><h3>SECOND HALF TACTICS <span>후반 전술{moved ? " · 변경" : ""}</span>{TACTIC_RULES}</h3><Board me={now} opp={opp2} form={form} foe={k.foe} mine={k.colors[0]} theirs={k.colors[1]} view={view} onView={setView} /><TacticPad lite style={me.style} tac={tac} onStyle={(s) => setTac(tacOf({ style: s }))} onTac={turnTac} /></section>
        <section><h3>SUBSTITUTIONS <span>교체 {subs.length}/{SUBS}</span></h3><p className={m.hint}>벤치 {bench.length}명 가운데 교체 · 숫자는 후반 OVR, 선발은 체력 저하 −{tired}</p>
          <ul className={a.eleven}>{now.xi.map((x, i) => <li key={i}><button type="button" aria-pressed={out === i} data-in={x.sub ? "1" : undefined} disabled={!x.sub && subs.length >= SUBS} onClick={() => { setOut(out === i ? null : i); if (out !== i) setTimeout(() => pick.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 30); }}><Face club={x.club} league={x.league} name={x.name} color={k.colors[0]} size={34} /><span><b>{surname(x.name)}</b><small>{x.role}{x.sub ? ` · ${surname(me.xi[i].name)} 대신` : ""}</small></span><em>{x.sub || x.role === "GK" ? x.ovr : Math.round(x.ovr - tired)}</em></button></li>)}</ul>
          {out != null && <div className={a.bench} ref={pick}><p>{surname(me.xi[out].name)} 자리({role}) 교체 선수</p>{now.xi[out].sub && <button type="button" onClick={() => { setSubs((s) => s.filter((x) => x[0] !== out)); setOut(null); }}>교체 취소</button>}<ul>{cand.map(({ c, v }) => { const base = Math.round(me.xi[out].ovr - (role === "GK" ? 0 : tired)); return <li key={c.id}><button type="button" onClick={() => { setSubs((s) => [...s.filter((x) => x[0] !== out), [out, c.id]]); setOut(null); }}><Face club={c.club} league={c.lg} name={c.name} color="#5b6a80" size={34} /><span><b>{surname(c.name)}</b><small>{c.pos}</small></span><em data-up={v > base ? "1" : undefined}>{v}</em></button></li>; })}</ul></div>}
          <h3 className={m.opp}>{k.names[1]} <span>후반 전술 · {PLAN[ai].ko}</span></h3><Dials tac={t2} was={t1} />
          <h3 className={m.opp}>FIRST HALF <span>전반 기록</span></h3><Stats cs={cs} poss={poss} evs={evs} /></section>
      </div>
      <div className={m.dock}>
        <div><small>후반 기대 득점</small><p><b style={{ color: k.colors[0] }}>{l[0].toFixed(2)}{diff(0)}</b><i>:</i><b style={{ color: k.colors[1] }}>{l[1].toFixed(2)}{diff(1)}</b></p><span>{k.names[1]} — {PLAN[ai].ko}{turn >= 0 ? ` · ${DIALS[turn].ko} ${DIALS[turn].steps[t2[turn]]}` : ""}</span></div>
        <button type="button" className={a.cta} onClick={() => onGo(plan, subs, moved ? tac : undefined)}>SECOND HALF</button>
      </div>
    </div>
  );
}
