"use client";
import { useMemo, useState } from "react";
import { FINISH, prints, type Fin } from "@/lib/arena/copies";
import { listed } from "@/lib/arena/men";
import { moved } from "@/lib/arena/ovr";
import type { Save } from "@/lib/arena/store";
import { TIERS, tierOf, type Data, type Tier } from "@/lib/arena/types";
import { LEAGUES_ACTIVE } from "@/lib/leagues";
import { LINE } from "@/lib/xi";
import { FinishInfo, Gem } from "./Finish";
import { PCard } from "./ui";
import a from "./arena.module.css";
import k from "./finish.module.css";

const LINES = [["", "전체"], ["GK", "골키퍼"], ["DEF", "수비"], ["MID", "미드필더"], ["ATT", "공격"]] as const;
const SORTS = [["", "OVR 높은 순"], ["fin", "FINISH 높은 순"], ["near", "다음 FINISH 임박"]] as const;
/** 모은 카드 — 등급·수집 단계·리그·자리로 좁히고, 아직 없는 카드는 뒤집힌 실루엣으로. */
export default function Cards({ save, d, onHistory, go }: { save: Save; d: Data; onHistory: (id: string) => void; go: (t: "packs" | "form", k?: "form" | "month") => void }) {
  const [tier, setTier] = useState<Tier | "">(""), [lg, setLg] = useState(""), [ln, setLn] = useState(""), [all, setAll] = useState(false), [n, setN] = useState(60), [sp, setSp] = useState(false), [fin, setFin] = useState<Fin | null>(null), [by, setBy] = useState<(typeof SORTS)[number][0]>("");
  // 수집률은 팩에서 나오는 카드(d.cards)로만 센다 — 목록 밖의 보유 카드(OVR 72 아래로 내려간 선수 등)는 아래 카드들 사이에 그대로 두고 장수만 따로 적는다
  const more = useMemo(() => Object.keys(save.own).flatMap((id) => { const c = d.byId.get(id); return c && !c.sp && !listed(d, id) ? [c] : []; }), [d, save.own]), every = useMemo(() => [...d.cards, ...more], [d, more]), rare = useMemo(() => d.issues.flatMap((i) => i.cards), [d]), total = d.cards.length, have = d.cards.filter((c) => save.own[c.id]).length, per = useMemo(() => TIERS.map((t) => { const xs = d.cards.filter((c) => tierOf(c.ovr).key === t.key); return { t, all: xs.length, have: xs.filter((c) => save.own[c.id]).length }; }), [d, save.own]);
  // FINISH(모은 장수) — 단계별 장수, 단계순·다음 단계가 가까운 순. 같으면 OVR 순서 그대로
  const pr = useMemo(() => prints(save.own), [save.own]), steps = useMemo(() => FINISH.map((_, i) => (sp ? rare : every).filter((c) => pr.get(c.id)?.f === i).length), [every, rare, sp, pr]);
  const list = useMemo(() => { const xs = (sp ? rare : every).filter((c) => (all || save.own[c.id]) && (!tier || tierOf(c.ovr).key === tier) && (!lg || c.lg === lg) && (!ln || LINE[c.pos] === ln) && (fin == null || pr.get(c.id)?.f === fin)), at = (id: string) => { const p = pr.get(id); return !p ? -1e6 : by === "fin" ? p.f * 100 + p.n : p.left ? p.f * 10 - p.left * 100 : -1e5; }; return by ? xs.map((c, i) => ({ c, i, v: at(c.id) })).sort((x, y) => y.v - x.v || x.i - y.i).map((x) => x.c) : xs; }, [every, rare, sp, save.own, tier, lg, ln, all, fin, by, pr]), leagues = LEAGUES_ACTIVE.filter((l) => d.cards.some((c) => c.lg === l.key)), set = <T,>(f: (v: T) => void) => (v: T) => { f(v); setN(60); };
  return (
    <div className={a.album}>
      <header><h2>CARDS <span>{have.toLocaleString()} / {total.toLocaleString()} · {((have / total) * 100).toFixed(1)}%{more.length ? ` · 팩 외 ${more.length.toLocaleString()}장` : ""}</span></h2></header>
      <ul className={a.tiers}>{per.map(({ t, all: m, have: h }) => <li key={t.key}><button type="button" data-tier={t.key} aria-pressed={tier === t.key} onClick={() => set(setTier)(tier === t.key ? "" : t.key)}><small>{t.max > 100 ? `${t.min}+` : t.min ? `${t.min}–${t.max}` : `–${t.max}`}</small><b>{t.en}</b><span>{h}<i> / {m}</i></span><u><i style={{ width: `${(h / Math.max(1, m)) * 100}%` }} /></u></button></li>)}</ul>
      <div className={k.steps}><h3>FINISH <span>수집 단계</span><FinishInfo /></h3>{FINISH.map((x, i) => <button key={x.en} type="button" aria-pressed={fin === i} onClick={() => set(setFin)(fin === i ? null : (i as Fin))}><Gem f={i as Fin} /><b>{x.en}</b><i>{x.ko}</i><strong>{steps[i].toLocaleString()}</strong></button>)}</div>
      <div className={a.filter}>
        {rare.length > 0 && <div className={a.chips}>{([[false, "LIVE"], [true, `SPECIAL ${rare.filter((c) => save.own[c.id]).length}`]] as const).map(([k, t]) => <button key={t} type="button" aria-pressed={sp === k} onClick={() => { set(setSp)(k); if (k) setTier(""); }}>{t}</button>)}</div>}
        <div className={a.chips}>{([[false, "보유"], [true, "미보유 포함"]] as const).map(([k, t]) => <button key={t} type="button" aria-pressed={all === k} onClick={() => set(setAll)(k)}>{t}</button>)}</div>
        <div className={a.chips}>{LINES.map(([k, t]) => <button key={k} type="button" aria-pressed={ln === k} onClick={() => set(setLn)(k)}>{t}</button>)}</div>
        <label><span className={a.sr}>리그</span><select value={lg} onChange={(e) => set(setLg)(e.target.value)}><option value="">전 리그</option>{leagues.map((l) => <option key={l.key} value={l.key}>{l.name}</option>)}</select></label>
        <label><span className={a.sr}>정렬</span><select value={by} onChange={(e) => set(setBy)(e.target.value as typeof by)}>{SORTS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
      </div>
      {list.length ? <ul className={a.grid}>{list.slice(0, n).map((c) => { const o = save.own[c.id], up = moved(c, o); return <li key={c.id}><button type="button" onClick={() => onHistory(c.id)} aria-label={`${c.name} ${c.ovr}${o ? "" : " 미보유"}`}><PCard c={c} off={o ? undefined : c.sp ? "soft" : true} tag={!o ? undefined : save.fresh.includes(c.id) ? "NEW" : up ? <span data-up={up > 0 ? "1" : "0"}>{up > 0 ? "▲" : "▼"}{Math.abs(up)}</span> : undefined} /></button></li>; })}</ul> : sp && !all && !tier && !lg && !ln ? <div className={a.blank}><ul>{d.issues.flatMap((i) => [...i.cards].sort((p, q) => q.ovr - p.ovr).slice(0, 3)).sort((p, q) => q.ovr - p.ovr).slice(0, 6).map((c) => <li key={c.id}><button type="button" onClick={() => onHistory(c.id)} aria-label={`${c.name} ${c.ovr} 미보유`}><PCard c={c} off="soft" /></button></li>)}</ul>
        <h3>SPECIAL <span>보유 0 / {rare.length}</span></h3><p>한 주와 한 달의 베스트에 뽑힌 선수의 특별판. HOT FORM · MONTHLY XI 팩에서 세 장 중 한 장 선택</p><span className={a.pair}><button type="button" className={a.cta} onClick={() => go("packs")}>팩 보기</button><button type="button" className={a.sub} onClick={() => set(setAll)(true)}>전체 {rare.length}장 보기</button></span></div>
        : <p className={a.none}>조건에 맞는 카드 없음</p>}
      {list.length > n && <button type="button" className={a.sub} onClick={() => setN((x) => x + 60)}>더 보기 {(list.length - n).toLocaleString()}</button>}
    </div>
  );
}
