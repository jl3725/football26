"use client";
import { useMemo, useState } from "react";
import type { Save } from "@/lib/arena/store";
import { pidOf, TIERS, tierOf, type Data, type Tier } from "@/lib/arena/types";
import { LEAGUES_ACTIVE } from "@/lib/leagues";
import { LINE } from "@/lib/xi";
import { PCard } from "./ui";
import a from "./arena.module.css";

const LINES = [["", "전체"], ["GK", "골키퍼"], ["DEF", "수비"], ["MID", "미드필더"], ["ATT", "공격"]] as const;
/** 모은 카드 — 등급·리그·자리로 좁히고, 아직 없는 카드는 뒤집힌 실루엣으로. */
export default function Cards({ save, d, onHistory }: { save: Save; d: Data; onHistory: (pid: string) => void }) {
  const [tier, setTier] = useState<Tier | "">(""), [lg, setLg] = useState(""), [ln, setLn] = useState(""), [all, setAll] = useState(false), [n, setN] = useState(60), [sp, setSp] = useState(false);
  const every = useMemo(() => [...d.cards, ...Object.keys(save.own).flatMap((id) => { const c = d.byId.get(id); return c && !c.sp && !d.cards.includes(c) ? [c] : []; })], [d, save.own]), rare = useMemo(() => d.issues.flatMap((i) => i.cards), [d]), total = every.length, have = every.filter((c) => save.own[c.id]).length, per = useMemo(() => TIERS.map((t) => { const xs = every.filter((c) => tierOf(c.ovr).key === t.key); return { t, all: xs.length, have: xs.filter((c) => save.own[c.id]).length }; }), [every, save.own]);
  const list = useMemo(() => (sp ? rare : every).filter((c) => (all || save.own[c.id]) && (!tier || tierOf(c.ovr).key === tier) && (!lg || c.lg === lg) && (!ln || LINE[c.pos] === ln)), [every, rare, sp, save.own, tier, lg, ln, all]), leagues = LEAGUES_ACTIVE.filter((l) => d.cards.some((c) => c.lg === l.key)), set = <T,>(f: (v: T) => void) => (v: T) => { f(v); setN(60); };
  return (
    <div className={a.album}>
      <header><h2>CARDS <span>{have.toLocaleString()} / {total.toLocaleString()} · {((have / total) * 100).toFixed(1)}%</span></h2></header>
      <ul className={a.tiers}>{per.map(({ t, all: m, have: h }) => <li key={t.key}><button type="button" data-tier={t.key} aria-pressed={tier === t.key} onClick={() => set(setTier)(tier === t.key ? "" : t.key)}><small>{t.max > 100 ? `${t.min}+` : t.min ? `${t.min}–${t.max}` : `–${t.max}`}</small><b>{t.en}</b><span>{h}<i> / {m}</i></span><u><i style={{ width: `${(h / Math.max(1, m)) * 100}%` }} /></u></button></li>)}</ul>
      <div className={a.filter}>
        {rare.length > 0 && <div className={a.chips}>{([[false, "LIVE"], [true, `SPECIAL ${rare.filter((c) => save.own[c.id]).length}`]] as const).map(([k, t]) => <button key={t} type="button" aria-pressed={sp === k} onClick={() => { set(setSp)(k); if (k) setTier(""); }}>{t}</button>)}</div>}
        <div className={a.chips}>{LINES.map(([k, t]) => <button key={k} type="button" aria-pressed={ln === k} onClick={() => set(setLn)(k)}>{t}</button>)}</div>
        <label><span className={a.sr}>리그</span><select value={lg} onChange={(e) => set(setLg)(e.target.value)}><option value="">전 리그</option>{leagues.map((l) => <option key={l.key} value={l.key}>{l.name}</option>)}</select></label>
        <div className={a.chips}>{([[false, "보유"], [true, "미보유 포함"]] as const).map(([k, t]) => <button key={t} type="button" aria-pressed={all === k} onClick={() => set(setAll)(k)}>{t}</button>)}</div>
      </div>
      {list.length ? <ul className={a.grid}>{list.slice(0, n).map((c) => { const o = save.own[c.id], up = o && !c.sp ? c.ovr - o.ovr : 0; return <li key={c.id}><button type="button" onClick={() => onHistory(pidOf(c.id))} aria-label={`${c.name} ${c.ovr}${o ? "" : " 미보유"}`}><PCard c={c} off={!o} tag={!o ? undefined : save.fresh.includes(c.id) ? "NEW" : up ? <span data-up={up > 0 ? "1" : "0"}>{up > 0 ? "▲" : "▼"}{Math.abs(up)}</span> : undefined} /></button></li>; })}</ul> : <p className={a.none}>조건에 맞는 카드 없음</p>}
      {list.length > n && <button type="button" className={a.sub} onClick={() => setN((x) => x + 60)}>더 보기 {(list.length - n).toLocaleString()}</button>}
    </div>
  );
}
