"use client";
import { useMemo, useState } from "react";
import { PLAN, SUBS, goals, type Plan } from "@/lib/arena/engine";
import { into } from "@/lib/arena/bench";
import { used } from "@/lib/arena/bout";
import type { Phase } from "@/lib/arena/board";
import { planOf, second } from "@/lib/arena/odds";
import type { Form } from "@/lib/arena/shape";
import type { Team } from "@/lib/arena/sim";
import type { Live } from "@/lib/arena/store";
import { DIALS, tacOf, type Tac } from "@/lib/arena/tactics";
import { restGain, type Film } from "@/lib/arena/v3";
import { surname } from "@/lib/names";
import Board from "./Board";
import { COND_RULES, Dugout } from "./Dugout";
import { Feed, type Kits, type Squad } from "./Play";
import { Sheet } from "./Sheet";
import { Dials, TacticPad, TACTIC_RULES } from "./Tactics";
import a from "./arena.module.css";
import m from "./match.module.css";

const pct = (v: number) => { const n = Math.round((v - 1) * 100); return n ? `${n > 0 ? "+" : "−"}${Math.abs(n)}%` : "그대로"; };
/** 하프타임 — 지시 하나, 전술, 벤치에서 교체. 고르는 대로 전술판과 후반 기대 득점이 바뀌고, 결과 줄은 늘 아래에 있다. */
export default function Half({ run, f, ai, squad, k, form, onGo }: { run: Live; /** 지금까지의 기록 */ f: Film; /** 상대 감독의 대응 */ ai: NonNullable<Live["ai"]>; squad: Squad; k: Kits; form: Form; onGo: (p: Plan, subs: [number, string][], tac?: Tac) => void }) {
  const [plan, setPlan] = useState<Plan>("keep"), [subs, setSubs] = useState<[number, string][]>([]), t0 = tacOf(run.me), [tac, setTac] = useState<Tac>(t0), [view, setView] = useState<Phase>("attack"), h = f.halves[0], gs = [goals(h.chances, 0), goals(h.chances, 1)], cast = useMemo(() => f.cast(2700), [f]);
  const opp2 = useMemo<Team>(() => ({ ...run.opp, xi: cast[1].xi, tac: ai.tac }), [run.opp, cast, ai]), was = useMemo<Team>(() => ({ ...run.me, xi: cast[0].xi }), [run.me, cast]), now = useMemo<Team>(() => ({ ...was, tac, xi: was.xi.map((x, i) => { const id = subs.find((s) => s[0] === i)?.[1], b = id && squad.bench.find((q) => q.m.id === id); if (!b) return x; const n = into(b, x.role); return { ...n, ovr: n.ovr + (x.role === "GK" ? 0 : restGain(2700)) }; }) }), [was, tac, subs, squad.bench]);
  const l = useMemo(() => second(now, opp2, [plan, ai.plan]), [now, opp2, plan, ai]), l0 = useMemo(() => second(was, opp2, ["keep", ai.plan]), [was, opp2, ai]), moved = tac.some((v, i) => v !== t0[i]), t1 = tacOf(run.opp), turn = ai.tac.findIndex((v, i) => v !== t1[i]), n0 = used(run).length, inn = f.swaps.filter((x) => x.side === 1 && x.t <= 2700);
  const diff = (i: 0 | 1) => { const v = l[i] - l0[i]; return Math.abs(v) < 0.005 ? null : <em data-tone={(i ? v < 0 : v > 0) ? "up" : "down"}>{v > 0 ? "+" : "−"}{Math.abs(v).toFixed(2)}</em>; }, turnTac = (t: Tac) => { const i = t.findIndex((v, j) => v !== tac[j]); if (i >= 0) setView(i < 2 ? "defend" : "attack"); setTac(t); };
  return (
    <div className={m.ht}>
      <header><small>HALF TIME</small><h2><span>{k.names[0]}</span><b>{gs[0]}</b><i>–</i><b>{gs[1]}</b><span>{k.names[1]}</span></h2>{gs[0] + gs[1] > 0 && <Feed cs={h.chances} names={k.names} colors={k.colors} full />}</header>
      <section><h3>TEAM TALK <span>후반 지시</span></h3>
        <div className={a.plans}>{(Object.keys(PLAN) as Plan[]).map((p) => { const [x, y] = planOf(p); return <button key={p} type="button" aria-pressed={plan === p} onClick={() => setPlan(p)}><b>{PLAN[p].en}</b><span>{PLAN[p].ko}</span><small>득점 {pct(x)} · 실점 {pct(y)}</small></button>; })}</div></section>
      <div className={m.hgrid}>
        <section><h3>SECOND HALF TACTICS <span>후반 전술{moved ? " · 변경" : ""}</span>{TACTIC_RULES}</h3><Board me={now} opp={opp2} form={form} foe={k.foe} mine={k.colors[0]} theirs={k.colors[1]} view={view} onView={setView} /><TacticPad lite style={run.me.style} tac={tac} onStyle={(s) => setTac(tacOf({ style: s }))} onTac={turnTac} /></section>
        <section><h3>SUBSTITUTIONS <span>교체 {n0 + subs.length}/{SUBS}{run.auto ? " · 벤치에 맡김" : ""}</span>{COND_RULES}</h3>
          {run.auto ? <p className={m.hint}>하프타임 · 58′ · 68′ · 78′ — 지친 자리부터 자동 교체</p> : <Dugout xi={was.xi} wear={squad.wear(44)} bench={squad.bench} left={squad.left} picks={subs} onPicks={setSubs} color={k.colors[0]} />}
          <h3 className={m.opp}>{k.names[1]} <span>후반 전술 · {PLAN[ai.plan].ko}</span></h3><Dials tac={ai.tac} was={t1} />{inn.length > 0 && <p className={m.hint}>교체 투입 — {inn.map((x) => `${surname(x.in.name)}(${surname(x.out.name)})`).join(" · ")}</p>}
          <h3 className={m.opp}>FIRST HALF <span>전반 기록</span></h3><Sheet s={h.stat} /></section>
      </div>
      <div className={m.dock}>
        <div><small>후반 기대 득점</small><p><b style={{ color: k.colors[0] }}>{l[0].toFixed(2)}{diff(0)}</b><i>:</i><b style={{ color: k.colors[1] }}>{l[1].toFixed(2)}{diff(1)}</b></p><span>{k.names[1]} — {PLAN[ai.plan].ko}{turn >= 0 ? ` · ${DIALS[turn].ko} ${DIALS[turn].steps[ai.tac[turn]]}` : ""}</span></div>
        <button type="button" className={a.cta} onClick={() => onGo(plan, subs, moved ? tac : undefined)}>SECOND HALF</button>
      </div>
    </div>
  );
}
