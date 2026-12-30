"use client";
import { useState, type CSSProperties } from "react";
import { GOALS, over, ready, startOf, ticket, VISITS, type Goal } from "@/lib/arena/mission";
import { SERIES, shelf } from "@/lib/arena/special";
import type { Save } from "@/lib/arena/store";
import type { Data } from "@/lib/arena/types";
import type { Run } from "@/lib/arena/useSave";
import Info from "../Info";
import { PackArt } from "./Pack";
import { play } from "@/lib/arena/sfx";
import { Coin } from "./ui";
import a from "./arena.module.css";
import m from "./mission.module.css";

/** 창단 목표와 방문 보상 — 처음 시작한 구단이 한 번만. 다 받으면 이 자리는 사라진다. */
export default function Mission({ save, run, d, go }: { save: Save; run: Run; d: Data; go: (to: Goal["to"] | "form" | "month") => void }) {
  const [msg, setMsg] = useState(""), [busy, setBusy] = useState(""), x = startOf(save), r = ready(save), last = VISITS[VISITS.length - 1].day, days = Math.min(x.days, last), done = GOALS.filter((g) => x.got.includes(g.id)).length, tk = VISITS.some((v) => ticket(save, v.kind) > 0);
  if (over(save) && !tk) return null;
  const take = async (id: string) => { if (busy) return; setBusy(id); setMsg(""); const o = await run({ t: "claim", id }); setBusy(""); if ("err" in o) setMsg(o.err); else play("coin"); };
  return (
    <section className={m.wrap} aria-label="창단 목표와 방문 보상">
      {done < GOALS.length && <div className={m.goals}>
        <h2>CLUB OBJECTIVES <span>창단 목표 {done} / {GOALS.length}</span><Info label="창단 목표 안내"><p>처음 한 번만 받는 보상 다섯 가지, 모두 {GOALS.reduce((n, g) => n + g.coin, 0)} 코인. 경기 보상과는 별도</p></Info></h2>
        <ul>{GOALS.map((g) => { const got = x.got.includes(g.id), can = r.goals.includes(g), at = Math.min(g.need, g.at(save)); return (
          <li key={g.id} data-s={got ? "got" : can ? "can" : undefined}><button type="button" disabled={got || busy === g.id} onClick={() => (can ? void take(g.id) : go(g.to))}>
            <b>{g.en}</b><span>{g.ko}</span><u aria-hidden="true"><i style={{ "--p": at / g.need } as CSSProperties} /></u><small>{got ? "완료" : `${at} / ${g.need}`}</small><em>{can ? <>받기 <Coin n={g.coin} plus /></> : <Coin n={g.coin} plus />}</em></button></li>); })}</ul></div>}
      {(!VISITS.every((v) => x.got.includes(v.id)) || tk) && <div className={m.visits}>
        <h2>VISIT REWARDS <span>방문 {days}일째</span><Info label="방문 보상 안내"><p>들어온 날을 세며, 하루 쉬어도 이어짐. {VISITS.map((v) => `${v.day}일째 ${SERIES[v.kind].en} 무료 개봉권`).join(" · ")}. 한 번만 지급</p></Info></h2>
        <ol>{Array.from({ length: last }, (_, i) => i + 1).map((n) => { const v = VISITS.find((y) => y.day === n), on = days >= n, i = v ? shelf(d, v.kind)[0] : undefined, got = v && x.got.includes(v.id), use = v && got && ticket(save, v.kind) > 0, can = v && r.visits.includes(v); return (
          <li key={n} data-on={on ? "1" : undefined} data-gift={v ? "1" : undefined} data-can={can || use ? "1" : undefined}>{v ? <button type="button" disabled={!can && !use} onClick={() => (can ? void take(v.id) : go(v.kind))} aria-label={`${n}일째 ${SERIES[v.kind].en} 무료 개봉권`}><span><PackArt kind={v.kind} tag={i?.tag} m={i ? +i.to.slice(5, 7) : undefined} /></span><b>{SERIES[v.kind].en}</b><small>{can ? "받기" : use ? "개봉하러 가기" : got ? "사용 완료" : `${n}일째 · 무료 개봉`}</small></button> : <i>{n}</i>}</li>); })}</ol></div>}
      {msg && <p role="alert" className={a.warn}>{msg}</p>}
    </section>
  );
}
