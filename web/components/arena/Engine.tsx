"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { clubOf, levelOf, xpOf } from "@/lib/arena/act";
import { rest, runMany } from "@/lib/arena/crew";
import { KEEPER, TRAIT } from "@/lib/arena/dna";
import { benchOf, into } from "@/lib/arena/bench";
import { goals, SUBS, type Side } from "@/lib/arena/engine";
import { kits as kitsOf } from "@/lib/arena/kit";
import { REAL, REAL_ROLE } from "@/lib/arena/real";
import { foeOf, mySide, swap, type Foe } from "@/lib/arena/rivals";
import { formOf, slotsOf } from "@/lib/arena/shape";
import type { Order, Stat, Team } from "@/lib/arena/sim";
import { autoXI, slotOvr } from "@/lib/arena/squad";
import type { Save } from "@/lib/arena/store";
import { PRESET, ROUTES, tacOf, type Tac } from "@/lib/arena/tactics";
import type { Nums, Sum } from "@/lib/arena/tally";
import { STYLE, type Card, type Data, type Style } from "@/lib/arena/types";
import { dress, film, squadOf } from "@/lib/arena/v3";
import { surname } from "@/lib/names";
import { FORMATIONS, type Role } from "@/lib/xi";
import Info from "../Info";
import { clubBg, inkOn } from "../player/format";
import { Face } from "../v2/kit";
import { COND_RULES, Dugout } from "./Dugout";
import Play, { Feed, Flow, type Kits, type Squad } from "./Play";
import { TacticPad } from "./Tactics";
import { Crest, Full, Versus } from "./ui";
import a from "./arena.module.css";
import e from "./engine.module.css";

// ENGINE LAB — 새 경기 엔진(lib/arena/sim)을 운영 경기와 따로 시험하는 화면. 저장·보상과 무관하고 TEST MODE 에서만 열린다.
const ROWS: [string, string, number, string?][] = [["goals", "골", 2], ["shots", "슛", 1], ["sot", "유효 슛", 1], ["blocked", "막힌 슛", 1], ["saves", "선방", 1], ["pass", "패스", 0], ["passP", "패스 성공률", 1, "%"], ["f3", "파이널 서드 패스", 0], ["long", "롱패스", 0], ["longP", "롱패스 성공률", 1, "%"], ["cross", "크로스", 1], ["crossP", "크로스 성공률", 1, "%"], ["take", "1대1 시도", 1], ["takeP", "1대1 성공률", 1, "%"], ["tackle", "태클", 1], ["cut", "가로채기", 1], ["corner", "코너킥", 1], ["foul", "파울", 1], ["offside", "오프사이드", 1], ["draw", "무승부", 1, "%"], ["g0", "0–0 경기", 1, "%"], ["g5", "5골 이상 경기", 1, "%"]];
const RATE: Record<string, [string, string]> = { passP: ["passOk", "pass"], longP: ["longOk", "long"], crossP: ["crossOk", "cross"], takeP: ["takeOk", "take"] };
const ROLES: [keyof (typeof REAL_ROLE)["ST"], string, number, string?][] = [["pass", "패스", 0], ["passP", "성공률", 0, "%"], ["shots", "슛", 1], ["goals", "골", 2], ["key", "기회 창출", 1], ["take", "1대1", 1], ["win", "볼 탈취", 1]];
const ST = Object.keys(STYLE) as Style[], KIT_SPOT: Role[] = ["ST", "LW", "RW", "AM", "CM", "DM", "LB", "CB", "RB", "GK"];
/** 합에서 한 경기 · 한 팀 값. */
function val(z: Sum, k: string, side?: 0 | 1): number | null {
  if (!z.n) return null; if (k === "draw") return (100 * z.d) / z.n; if (k === "g0") return (100 * z.g0) / z.n; if (k === "g5") return (100 * z.g5) / z.n; const of = (x: string) => (side == null ? [0, 1] : [side]).reduce((n, i) => n + (z.s[i][x] ?? 0), 0), has = (x: string) => z.s[0][x] != null;
  if (RATE[k]) return has(RATE[k][1]) ? (100 * of(RATE[k][0])) / Math.max(1, of(RATE[k][1])) : null; return has(k) ? of(k) / z.n / (side == null ? 2 : 1) : null;
}
const wdl = (z: Sum): [number, number, number] => { const w = Math.round((100 * z.w) / z.n), l = Math.round((100 * z.l) / z.n); return [w, 100 - w - l, l]; };

/** 고칠 때마다 다시 계산 — 앞의 계산은 버린다. */
function useSum(key: string, make: () => Promise<void> | void, wait = 260) { const f = useRef(make); f.current = make; useEffect(() => { const t = setTimeout(() => void f.current(), wait); return () => clearTimeout(t); }, [key, wait]); }

const Odds = ({ z, label, ko }: { z: Sum | null; label: string; ko: string }) => { const v = z && z.n ? wdl(z) : null; return <div className={e.odds}><p><b>{label}</b><span>{ko}</span>{z && z.n > 0 && <em>{(z.s[0].goals / z.n).toFixed(2)} : {(z.s[1].goals / z.n).toFixed(2)}</em>}</p><div role="img" aria-label={v ? `승 ${v[0]}%, 무 ${v[1]}%, 패 ${v[2]}%` : "계산 중"} data-wait={v ? undefined : "1"}>{v && <><i style={{ flexGrow: v[0] }}><b>승 {v[0]}%</b></i><i style={{ flexGrow: v[1] }}><b>무 {v[1]}%</b></i><i style={{ flexGrow: v[2] }}><b>패 {v[2]}%</b></i></>}</div></div>; };

/** 두 팀 고르기 — 내 선발과 모든 구단. */
function Pick({ v, on, d, mine, label }: { v: string; on: (v: string) => void; d: Data; mine: boolean; label: string }) {
  const by = useMemo(() => { const m = new Map<string, string[]>(); for (const c of d.clubs) m.set(c.league, [...(m.get(c.league) ?? []), c.team]); return [...m].sort((p, q) => q[1].length - p[1].length || p[0].localeCompare(q[0])); }, [d]);
  return <select value={v} onChange={(x) => on(x.target.value)} aria-label={label}>{mine && <option value="">내 선발 11명</option>}{by.map(([lg, xs]) => <optgroup key={lg} label={lg}>{[...xs].sort().map((t) => <option key={t} value={`${lg}|${t}`}>{t}</option>)}</optgroup>)}</select>;
}

/** 새 엔진의 경기 기록 — 화면의 숫자는 전부 경기 중에 실제로 일어난 사건의 수. */
function Sheet({ s }: { s: [Stat, Stat] }) {
  const v = (k: keyof Stat) => [s[0][k] as number, s[1][k] as number] as const, p = (x: keyof Stat, y: keyof Stat) => s.map((t) => (100 * (t[x] as number)) / Math.max(1, t[y] as number)) as [number, number], ball = (100 * s[0].ball) / Math.max(1, s[0].ball + s[1].ball), R = (label: string, x: readonly [number, number], fix = 0, unit = "", max?: number) => <Versus label={label} l={x[0]} r={x[1]} fix={fix} unit={unit} max={max} />;
  return <div className={e.sheet}><div>{R("기대 득점", v("xg"), 2)}{R("슛", v("shots"))}{R("유효 슛", v("sot"))}{R("점유율", [ball, 100 - ball], 0, "%", 100)}{R("패스", v("pass"))}{R("패스 성공률", p("passOk", "pass"), 0, "%", 100)}{R("파이널 서드", v("f3"))}</div><div>{R("침투 성공", v("throughOk"))}{R("크로스 성공", v("crossOk"))}{R("1대1 돌파", v("takeOk"))}{R("전방 탈취", v("high"))}{R("태클", v("tackle"))}{R("공중 경합 승", v("airWon"))}{R("뛴 거리(km)", s.map((t) => t.dist / 1000) as [number, number], 1)}</div></div>;
}
const Ways = ({ q, colors }: { q: [Nums, Nums]; colors: [string, string] }) => { const m = Math.max(0.01, ...ROUTES.flatMap((r) => [q[0][r.k] ?? 0, q[1][r.k] ?? 0])); return <ul className={e.ways}>{ROUTES.map((r) => <li key={r.k}><b>{(q[0][r.k] ?? 0).toFixed(2)}</b><i><u style={{ width: `${(100 * (q[0][r.k] ?? 0)) / m}%`, background: colors[0] }} /></i><span>{r.ko}</span><i><u style={{ width: `${(100 * (q[1][r.k] ?? 0)) / m}%`, background: colors[1] }} /></i><b>{(q[1][r.k] ?? 0).toFixed(2)}</b></li>)}</ul>; };

type Pair = { A: Team; B: Team; k: Kits; names: [string, string]; tacs: [Tac, Tac]; set: (i: 0 | 1, t: Tac) => void };
/** 경기 보기 — 사건 하나하나를 계산한 경기를 그 기록과 좌표 그대로. */
function Watch({ A, B, k, names, tacs, set, onLive }: Pair & { /** 경기가 시작되면 팀 고르기 줄을 접는다 */ onLive: (on: boolean) => void }) {
  const [at, setAt] = useState<"set" | "h1" | "ht" | "h2" | "ft" | "r1" | "r2">("set"), [seed, setSeed] = useState(1), [late, setLate] = useState<Tac | null>(null), [subs, setSubs] = useState<Order[]>([]), [picks, setPicks] = useState<[number, string][]>([]), [auto, setAuto] = useState(false), [odds, setOdds] = useState<{ n: Sum | null; o: Sum | null }>({ n: null, o: null }), turn = useRef(0);
  const f = useMemo(() => (at === "set" ? null : film(A, B, seed, [...(late ? [{ t: 2700, side: 0 as const, tac: late }] : []), ...subs], [auto, true])), [A, B, seed, late, subs, auto, at === "set"]), sides = useMemo<[Side, Side]>(() => [A, B], [A, B]), reels = useMemo(() => f?.halves.map((h) => h.chances.filter((c) => c.result === "goal")) ?? [[], []], [f]);          // eslint-disable-line react-hooks/exhaustive-deps
  useSum(`${names}|${JSON.stringify(tacs)}|${at === "set"}`, async () => { if (at !== "set") return; const me = ++turn.current, off = () => me !== turn.current, job = { teams: [A, B], pairs: [[0, 1]] as [number, number][], seed: 7 }; setOdds({ n: null, o: null }); await runMany({ ...job, engine: "new", coach: [true, true] }, 240, (s) => { if (!off() && s.n >= 80) setOdds((x) => ({ ...x, n: { ...s } })); }, off); if (!off()) await runMany({ ...job, engine: "old" }, 400, (s) => { if (!off() && s.n >= 200) setOdds((x) => ({ ...x, o: { ...s } })); }, off); });
  useEffect(() => () => { turn.current++; }, []); useEffect(() => { document.querySelector(`.${e.lab}`)?.scrollTo(0, 0); }, [at]); useEffect(() => { onLive(at !== "set"); return () => onLive(false); }, [at === "set"]);          // eslint-disable-line react-hooks/exhaustive-deps
  const go = () => { turn.current++; setSeed(1 + Math.floor(Math.random() * 1e9)); setLate(null); setSubs([]); setPicks([]); setAt("h1"); };
  // 벤치 — 이쪽은 직접(또는 자동), 상대는 언제나 규칙대로. 교체는 그 시각 뒤로만 경기를 바꾼다
  const bench = useMemo(() => { const gone = new Set(subs.map((o) => o.sub?.[1].id)); return (A.bench ?? []).filter((b) => !gone.has(b.m.id)); }, [A, subs]), left = SUBS - subs.length, send = (t: number, ps: [number, string][], xi: Side["xi"]) => setSubs((v) => [...v, ...ps.flatMap(([slot, id]): Order[] => { const b = A.bench?.find((x) => x.m.id === id); return b ? [{ t, side: 0, sub: [slot, into(b, xi[slot].role)] }] : []; })]);
  const squad = useMemo<Squad | undefined>(() => (f ? { cast: f.cast, swaps: f.swaps, wear: (min) => f.halves[0].tape.cond[Math.max(0, Math.min(f.halves[0].tape.cond.length - 1, Math.round(min)))], bench, left, ...(auto ? null : { onSub: (t, ps) => send(t, ps, f.cast(1e9)[0].xi) }) } : undefined), [f, bench, left, auto]);          // eslint-disable-line react-hooks/exhaustive-deps
  if (at === "set" || !f) return (
    <div className={e.set}>
      <div className={e.pads}>{([0, 1] as const).map((i) => <section key={i} style={{ "--c": k.colors[i] } as CSSProperties}><h3>{names[i]} <span>{i ? "상대 전술" : "이쪽 전술"}</span></h3><TacticPad lite style="balanced" tac={tacs[i]} onStyle={(s) => set(i, PRESET[s])} onTac={(t) => set(i, t)} /><div className={`${a.dials} ${e.seat}`}><div><p><b>BENCH</b><span>{i ? "상대 교체" : "이쪽 교체"}</span></p>{i ? <p className={e.note}>하프타임 · 58′ · 68′ · 78′ 자동, 지친 자리부터</p> : <span role="radiogroup" aria-label="교체 방식">{([[false, "직접"], [true, "자동"]] as const).map(([v, n]) => <button key={n} type="button" role="radio" aria-checked={auto === v} onClick={() => setAuto(v)}>{n}</button>)}</span>}</div></div></section>)}</div>
      <div className={e.fix}><div><Odds z={odds.n} label="NEW ENGINE" ko="새 엔진 240경기 · 양 팀 자동 교체" /><Odds z={odds.o} label="CURRENT" ko="지금 엔진 400경기" /></div><button type="button" className={a.cta} onClick={go}>KICK OFF</button></div>
    </div>);
  const [h1, h2] = f.halves, all = [...h1.chances, ...h2.chances], evs = [...h1.events, ...h2.events], sc = [goals(all, 0), goals(all, 1)], ht = [goals(h1.chances, 0), goals(h1.chances, 1)], key = `${seed}-${at}`;
  if (at === "h1" || at === "h2") { const h = at === "h1" ? h1 : h2, two = at === "h2"; return <Play key={key} k={k} sides={sides} cs={h.chances} prev={two ? h1.chances : []} evs={h.events} old={two ? h1.events : []} from={two ? 46 : 1} to={two ? 90 : 45} start={two ? 45 : 0} poss={h.poss} seed={seed} tape={h.tape} free squad={squad} onDone={() => setAt(two ? "ft" : "ht")} />; }
  if (at === "r1" || at === "r2") { const i = at === "r1" ? 0 : 1; return <div className={e.reel}><p><b>HIGHLIGHTS</b><span>골 장면 {reels[0].length + reels[1].length}</span><button type="button" className={a.sub} onClick={() => setAt("ft")}>경기 결과로</button></p><Play key={key} only k={k} sides={sides} cs={reels[i]} prev={i ? reels[0] : []} evs={[]} old={[]} from={i ? 46 : 1} to={i ? 90 : 45} start={i ? 45 : 0} poss={f.halves[i].poss} seed={seed} tape={f.halves[i].tape} free squad={squad} onDone={() => setAt(!i && reels[1].length ? "r2" : "ft")} /></div>; }
  const half = at === "ht", per = (s: Stat): Nums => ({ ...s.route }), top = [...f.rated].map((x, i) => ({ x, l: f.lines[i] })).sort((p, q) => q.x.rating - p.x.rating).slice(0, 8);
  return (
    <div className={e.after}>
      <header><small>{half ? "HALF TIME" : "FULL TIME"}</small><h2><span>{names[0]}</span><b>{half ? ht[0] : sc[0]}</b><i>–</i><b>{half ? ht[1] : sc[1]}</b><span>{names[1]}</span></h2><Feed cs={half ? h1.chances : all} names={k.names} colors={k.colors} full /></header>
      <div className={e.cols}>
        <section><h3>MATCH STATS <span>경기 중 일어난 사건의 수</span></h3><Sheet s={half ? h1.stat : f.stat} /></section>
        <section><h3>CHANCES BY ROUTE <span>공격 경로별 기대 득점</span></h3><Ways q={(half ? h1.stat : f.stat).map(per) as [Nums, Nums]} colors={k.colors} /><Flow cs={half ? h1.chances : all} evs={half ? h1.events : evs} now={half ? 45 : 90} colors={k.colors} name={k.names[1]} /></section>
      </div>
      {half && !auto && squad && <section><h3>SUBSTITUTIONS <span>교체 {subs.length + picks.length}/{SUBS} · 벤치 {bench.length}명</span>{COND_RULES}</h3><Dugout xi={f.cast(1e9)[0].xi} wear={squad.wear(44)} bench={bench} left={left} picks={picks} onPicks={setPicks} color={k.colors[0]} /></section>}
      {half ? <section><h3>SECOND HALF TACTICS <span>후반 전술</span></h3><TacticPad lite style="balanced" tac={late ?? tacs[0]} onStyle={(s) => setLate(PRESET[s])} onTac={setLate} /></section>
        : <section><h3>TOP PERFORMERS <span>평점 상위 · 경기에서 한 일</span></h3><ol className={e.top}>{top.map(({ x, l }) => <li key={`${x.side}${x.name}`} style={{ "--c": k.colors[x.side] } as CSSProperties}><Face club={x.club} league={x.league} name={x.name} color={k.colors[x.side]} size={38} /><span><b>{surname(x.name)}</b><small>{[x.role, x.out ? "교체 아웃" : x.sub ? "교체 투입" : "", l.goals && `골 ${l.goals}`, l.assists && `도움 ${l.assists}`, l.saves && `선방 ${l.saves}`, l.takeOk && `돌파 ${l.takeOk}`, l.key && `기회 창출 ${l.key}`, `패스 ${l.passOk}/${l.pass}`, l.win && `볼 탈취 ${l.win}`].filter(Boolean).slice(0, 5).join(" · ")}</small></span><em>{x.rating.toFixed(1)}</em></li>)}</ol></section>}
      {!half && f.swaps.length > 0 && <section><h3>SUBSTITUTIONS <span>교체 {f.swaps.filter((w) => w.side === 0).length} : {f.swaps.filter((w) => w.side === 1).length}</span></h3><ul className={e.subs}>{f.swaps.map((w) => <li key={`${w.side}${w.slot}${w.t}`} style={{ "--c": k.colors[w.side] } as CSSProperties}><time>{Math.ceil(w.t / 60)}′</time><span>{surname(w.out.name)}</span><i aria-hidden="true">→</i><b>{surname(w.in.name)}</b></li>)}</ul></section>}
      <p className={e.acts}>{half ? <button type="button" className={a.cta} onClick={() => { if (picks.length) send(2700, picks, f.cast(1e9)[0].xi); setPicks([]); setAt("h2"); }}>SECOND HALF</button> : <><button type="button" className={a.cta} onClick={go}>다른 경기 한 판 더</button>{sc[0] + sc[1] > 0 && <button type="button" className={a.sub} onClick={() => setAt(reels[0].length ? "r1" : "r2")}>골 장면 보기 {sc[0] + sc[1]}</button>}<button type="button" className={a.sub} onClick={() => setAt("set")}>전술 고치기</button></>}</p>
    </div>);
}

/** 지금 엔진 ↔ 새 엔진 ↔ 실제 리그. */
function Compare({ d }: { d: Data }) {
  const [z, setZ] = useState<{ n: Sum | null; o: Sum | null }>({ n: null, o: null }), [mx, setMx] = useState<{ n: (Sum | null)[]; o: (Sum | null)[] }>({ n: [], o: [] }), [p, setP] = useState<number | null>(null), stop = useRef(false), N = 600, M = 240;
  useEffect(() => { stop.current = false; return () => { stop.current = true; }; }, []);
  const teams = useMemo(() => { const by = new Map<string, number[]>(), ts: Team[] = []; for (const c of d.clubs) { const f = foeOf(d, { kind: "club", name: c.team, league: c.league }); if (f) { by.set(c.league, [...(by.get(c.league) ?? []), ts.length]); ts.push(dress(f.side, f.xy, d.byId)); } } const ps: [number, number][] = []; for (const g of by.values()) for (const x of g) for (const y of g) if (x !== y) ps.push([x, y]); return { ts, ps: ps.map((_, i) => ps[(i * 7919) % ps.length]) }; }, [d]);
  const go = async () => {
    const off = () => stop.current, total = N * 2 + M * 12; let done = 0; setP(0); setZ({ n: null, o: null }); setMx({ n: [], o: [] }); const tick = (s: Sum, base: number) => setP((base + s.n) / total);
    for (const g of ["new", "old"] as const) { const s = await runMany({ engine: g, teams: teams.ts, pairs: teams.ps, seed: 11 }, N, (x) => tick(x, done), off); done += N; if (off()) return; setZ((v) => ({ ...v, [g === "new" ? "n" : "o"]: s })); }
    const F = FORMATIONS["4-3-3"], eq = ST.map((s): Team => ({ name: s, color: "", style: s, tac: PRESET[s], bonus: 0, xy: F.map((q) => [q.x, q.y]), xi: F.map((q, i) => ({ name: `${i}`, role: q.role, ovr: 82, g: 0.1, a: 0.1, photo: "", club: "", league: "" })) }));
    for (const g of ["new", "old"] as const) for (let i = 0, c = 0; i < 4; i++) for (let j = i + 1; j < 4; j++, c++) { const s = await runMany({ engine: g, teams: eq, pairs: [[i, j]], seed: 5 }, M, (x) => tick(x, done), off), at = c; done += M; if (off()) return; setMx((v) => { const k = g === "new" ? "n" : "o", w = [...v[k]]; w[at] = s; return { ...v, [k]: w }; }); }
    setP(null);
  };
  const near = (k: string, v: number | null) => { if (v == null) return undefined; const r = Math.abs(v - REAL[k]) / Math.max(REAL[k], 0.1); return r < 0.12 ? "2" : r < 0.3 ? "1" : "0"; }, cell = (xs: (Sum | null)[], i: number, j: number) => { if (i === j) return null; const [p1, q1] = i < j ? [i, j] : [j, i], c = [[0, 0, 1, 2], [0, 0, 3, 4], [0, 0, 0, 5]][p1][q1], s = xs[c]; return s ? (100 * (i < j ? s.w - s.l : s.l - s.w)) / s.n : undefined; };
  const Grid = ({ xs, title, ko }: { xs: (Sum | null)[]; title: string; ko: string }) => <figure className={e.mx}><figcaption><b>{title}</b> <span>{ko}</span></figcaption><table><thead><tr><td />{ST.map((s) => <th key={s} scope="col">{STYLE[s].ko}</th>)}</tr></thead><tbody>{ST.map((r, i) => <tr key={r}><th scope="row">{STYLE[r].ko}</th>{ST.map((_, j) => { const v = cell(xs, i, j); return <td key={j} data-n={v == null ? "1" : undefined} style={v == null ? undefined : ({ "--v": Math.min(1, Math.abs(v) / 45), "--k": v > 0 ? "var(--positive)" : "var(--danger)" } as CSSProperties)}>{v === null ? "–" : v === undefined ? "" : `${Math.abs(v) < .5 ? "" : v > 0 ? "+" : "−"}${Math.abs(v).toFixed(0)}`}</td>; })}</tr>)}</tbody></table></figure>;
  return (
    <div className={e.cmp}>
      <header><h3>ENGINE CHECK <span>실제 경기와의 거리</span><Info label="비교 기준" wide><p>같은 리그 구단끼리 {N}경기씩 두 엔진으로 치른 한 팀 평균. 실제 값은 8개 리그 두 시즌 2,384팀 경기의 평균</p><p>지금 엔진은 패스 · 크로스 · 1대1을 계산하지 않아 빈칸. 새 엔진의 상수는 이 실제 값에 맞춰 정한 것이므로 비슷한 값은 검증이 아니라 보정의 결과</p></Info></h3><button type="button" className={a.cta} onClick={() => void go()} disabled={p != null}>{p != null ? `계산 중 ${Math.round(p * 100)}%` : z.n ? "다시 계산" : `${(N * 2 + M * 12).toLocaleString()}경기 계산`}</button></header>
      {p != null && <i className={e.bar}><u style={{ width: `${p * 100}%` }} /></i>}
      <div className={e.cols}>
        <table className={e.real}><thead><tr><th scope="col">한 팀 · 경기당</th><th scope="col">실제</th><th scope="col">새 엔진</th><th scope="col">지금 엔진</th></tr></thead><tbody>{ROWS.map(([k, ko, fx, u]) => { const n = z.n ? val(z.n, k) : null, o = z.o ? val(z.o, k) : null, T = (v: number | null) => (v == null ? "–" : `${v.toFixed(fx)}${u ?? ""}`); return <tr key={k}><th scope="row">{ko}</th><td>{T(REAL[k])}</td><td data-g={near(k, n)}>{T(n)}</td><td data-g={near(k, o)}>{T(o)}</td></tr>; })}</tbody></table>
        <div className={e.side}><h3>TACTIC MATCH-UPS <span>전력이 같은 두 팀 · 승률 − 패율(%p)</span></h3><Grid xs={mx.n} title="NEW ENGINE" ko="새 엔진" /><Grid xs={mx.o} title="CURRENT" ko="지금 엔진" /><p className={e.note}>가로줄 전술이 세로줄 전술을 상대한 결과{z.n && z.o ? ` · 경기당 계산 시간 새 엔진 ${(z.n.ms / z.n.n).toFixed(1)}ms, 지금 엔진 ${(z.o.ms / z.o.n).toFixed(1)}ms(이 기기)` : ""}</p></div>
      </div>
      <section className={e.rolebox}><h3>BY POSITION <span>포지션별 90분 기록 · 위 새 엔진, 아래 실제</span></h3><div><table className={e.roles}><thead><tr><th scope="col">포지션</th>{ROLES.map(([k, ko]) => <th key={k} scope="col">{ko}</th>)}</tr></thead><tbody>{KIT_SPOT.map((r) => { const o = z.n?.ro[r]; return <tr key={r}><th scope="row">{r}</th>{ROLES.map(([k, , fx, u]) => { const real = REAL_ROLE[r][k], v = o ? (k === "passP" ? (100 * o.passOk) / Math.max(1, o.pass) : (o[k] ?? 0) / o.n) : null, g = v == null ? undefined : Math.abs(v - real) <= Math.max(0.25 * real, k === "goals" ? 0.05 : 0.3) ? "2" : Math.abs(v - real) <= Math.max(0.6 * real, 0.6) ? "1" : "0"; return <td key={k} data-g={g}><b>{v == null ? "–" : `${v.toFixed(fx)}${u ?? ""}`}</b><small>{real.toFixed(fx)}{u}</small></td>; })}</tr>; })}</tbody></table></div></section>
    </div>);
}

const gapOf = (p: Card, q: Card) => { const x = p.dna || [], y = q.dna || []; return x.length && x.length === y.length ? x.reduce((n, v, i) => n + (v - y[i]) ** 2, 0) : -1; };
/** 선수 맞바꾸기 — 나머지 열 명은 그대로, 한 자리만 바꿔 같은 상대와. */
function Swap({ d, A, B, names, role, setRole }: { d: Data; A: Team; B: Team; names: [string, string]; role: Role; setRole: (r: Role) => void }) {
  const pool = useMemo(() => d.cards.filter((c) => slotOvr(c, role) === c.ovr && c.pos === role).sort((p, q) => q.ovr - p.ovr || p.name.localeCompare(q.name)).slice(0, 80), [d, role]), best = useMemo(() => { let m = -1, r: [string, string] = [pool[0]?.id ?? "", pool[1]?.id ?? ""]; const xs = pool.slice(0, 40); xs.forEach((p, i) => xs.slice(i + 1).forEach((q) => { const g = p.ovr === q.ovr ? gapOf(p, q) : -1; if (g > m) { m = g; r = [p.id, q.id]; } })); return r; }, [pool]);
  const [own, setOwn] = useState<{ role: Role; ids: [string, string] } | null>(null), ids = own?.role === role ? own.ids : best, two = ids.map((x) => d.byId.get(x)) as [Card | undefined, Card | undefined], slot = Math.max(0, A.xi.findIndex((m) => m.role === role)), here = A.xi.some((m) => m.role === role), [z, setZ] = useState<(Sum | null)[]>([null, null]), turn = useRef(0), N = 400;
  const put = (c: Card): Team => dress(swap(A, [[slot, c.id]], d), A.xy, d.byId);
  useSum(`${ids}|${role}|${names}|${JSON.stringify([A.tac, B.tac])}`, async () => { const me = ++turn.current, off = () => me !== turn.current; setZ([null, null]); if (!here) return; for (const i of [0, 1]) { const c = two[i]; if (!c) return; await runMany({ engine: "new", teams: [put(c), B], pairs: [[0, 1]], seed: 3, slot }, N, (s) => { if (!off() && s.n >= 100) setZ((v) => v.map((x, j) => (j === i ? { ...s } : x))); }, off); if (off()) return; } });
  useEffect(() => () => { turn.current++; }, []);
  const gk = role === "GK", list = gk ? KEEPER : TRAIT, pl = (i: number, k: string) => { const s = z[i]; return s ? (s.pl[k] ?? 0) / s.n : null; }, per = (i: number, k: string, by: string) => { const s = z[i]; return s && s.pl[by] ? (s.pl[k] ?? 0) / s.pl[by] : null; }, tm = (i: number, k: string, side: 0 | 1 = 0) => { const s = z[i]; return s ? val(s, k, side) : null; }, share = (i: number, k: string) => { const s = z[i]; if (!s) return null; const t = Object.values(s.q[0]).reduce((n, v) => n + v, 0); return t ? (100 * (s.q[0][k] ?? 0)) / t : 0; };
  const rows: [string, (i: number) => number | null, number, string?][] = gk ? [["실점", (i) => tm(i, "goals", 1), 2], ["맞은 유효 슛", (i) => tm(i, "sot", 1), 1], ["선방률", (i) => { const s = z[i]; return s ? 100 * (1 - s.s[1].goals / Math.max(1, s.s[1].sot)) : null; }, 1, "%"], ["승률", (i) => (z[i] ? (100 * z[i]!.w) / z[i]!.n : null), 0, "%"]]
    : [["골", (i) => pl(i, "goals"), 2], ["슛", (i) => pl(i, "shots"), 1], ["슛 하나의 기대 득점", (i) => per(i, "xg", "shots"), 3], ["슛 거리(m)", (i) => per(i, "sx", "shots"), 1], ["머리로 맞힌 슛", (i) => { const v = per(i, "head", "shots"); return v == null ? null : v * 100; }, 0, "%"], ["침투 패스를 받은 슛", (i) => pl(i, "thru"), 2], ["기회 창출", (i) => pl(i, "key"), 2], ["1대1 시도", (i) => pl(i, "take"), 1], ["볼 터치", (i) => pl(i, "touch"), 0], ["볼 탈취", (i) => pl(i, "win"), 1], ["공중 경합", (i) => pl(i, "air"), 1]];
  const team: typeof rows = [["팀 골", (i) => tm(i, "goals"), 2], ["팀 슛", (i) => tm(i, "shots"), 1], ["승률", (i) => (z[i] ? (100 * z[i]!.w) / z[i]!.n : null), 0, "%"], ...ROUTES.map((r): (typeof rows)[number] => [`${r.ko} 골 비중`, (i) => share(i, r.k), 0, "%"])], C = ["#8fbcff", "#f4cf5e"];
  const Tbl = ({ xs, cap }: { xs: typeof rows; cap: string }) => <table className={e.duel}><caption>{cap}</caption><tbody>{xs.map(([ko, f, fx, u]) => { const v = [f(0), f(1)], T = (x: number | null) => (x == null ? "" : `${x.toFixed(fx)}${u ?? ""}`), m = Math.max(1e-6, v[0] ?? 0, v[1] ?? 0); return <tr key={ko}><td>{T(v[0])}</td><td><i><u style={{ width: `${(100 * (v[0] ?? 0)) / m}%`, background: C[0] }} /></i></td><th scope="row">{ko}</th><td><i><u style={{ width: `${(100 * (v[1] ?? 0)) / m}%`, background: C[1] }} /></i></td><td>{T(v[1])}</td></tr>; })}</tbody></table>;
  return (
    <div className={e.swap}>
      <header><h3>SAME RATING, DIFFERENT PLAYER <span>한 자리만 바꿔 {N}경기씩 · {names[0]} 대 {names[1]}</span><Info label="PLAYER DNA 기준" wide><p>성향은 두 시즌 기록과 히트맵에서 잰, 같은 자리 선수와 견준 정도(가운데 = 평균). 무엇을 자주 하는지만 바꾸고 성공률에는 넣지 않음. 성공률은 OVR과 능력이 정함</p><p>기록이 부족하거나 세부 기록이 없는 리그의 선수는 같은 자리 평균으로 두고 추정으로 표시</p></Info></h3>
        <div className={a.chips} role="group" aria-label="바꿀 자리">{KIT_SPOT.filter((r) => A.xi.some((m) => m.role === r)).map((r) => <button key={r} type="button" aria-pressed={r === role} onClick={() => setRole(r)}>{r}</button>)}</div></header>
      <div className={e.who}>{([0, 1] as const).map((i) => { const c = two[i]; return <section key={i} style={{ "--c": C[i] } as CSSProperties}>{c && <Face club={c.club} league={c.lg} name={c.name} color={C[i]} size={74} />}<div><select value={ids[i]} aria-label={`선수 ${i + 1}`} onChange={(x) => setOwn({ role, ids: (i ? [ids[0], x.target.value] : [x.target.value, ids[1]]) as [string, string] })}>{pool.map((p) => <option key={p.id} value={p.id}>{p.ovr} {p.name}{p.dna ? "" : " (추정)"}</option>)}</select><p><b>{c?.ovr}</b><span>{c?.club}{c && !c.dna ? " · 성향 추정(자리 평균)" : ""}</span></p></div></section>; })}</div>
      <div className={e.cols}>
        <section><h3>PLAYER DNA <span>같은 자리 평균과의 차이</span></h3><ul className={e.dna}>{list.map((t, i) => <li key={t.k}><span>{t.ko}</span><i>{two.map((c, j) => { const v = (c?.dna || [])[i] ?? 0; return <u key={j} data-n={v < 0 ? "1" : undefined} style={{ width: `${Math.abs(v) * 2}%`, background: C[j] }} />; })}</i></li>)}</ul></section>
        <section>{here ? <><Tbl xs={rows} cap="선수 기록 · 경기당" /><Tbl xs={team} cap="팀 결과" /></> : <p className={e.note}>이 포메이션에 없는 자리</p>}</section>
      </div>
    </div>);
}

const TABS = [["watch", "WATCH", "경기 보기"], ["check", "COMPARE", "두 엔진 비교"], ["swap", "PLAYERS", "선수 맞바꾸기"]] as const;
export default function Engine({ d, save, xi, onClose }: { d: Data; save: Save; xi: (Card | null)[]; onClose: () => void }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("watch"), [L, setL] = useState(""), [R, setR] = useState(() => { const r = save.rivals.find((x) => x.kind === "club"); return r ? `${r.league}|${r.name}` : d.clubs[0] ? `${d.clubs[0].league}|${d.clubs[0].team}` : ""; }), [ta, setTa] = useState<Tac | null>(null), [tb, setTb] = useState<Tac | null>(null), [role, setRole] = useState<Role>("ST"), [live, setLive] = useState(false);
  useEffect(() => rest, []);
  const mine = useMemo(() => (xi.length === 11 && xi.every(Boolean) ? (xi as Card[]) : (autoXI(d.cards.slice(200), formOf(save)).map((x) => d.byId.get(x ?? "")!) as Card[])), [xi, d, save.form, save.xy]), split = (v: string) => { const i = v.indexOf("|"); return foeOf(d, { kind: "club", league: v.slice(0, i), name: v.slice(i + 1) }); };
  const left = useMemo(() => (L ? split(L) : null), [L, d]), right = useMemo(() => split(R)!, [R, d]), club = clubOf(save);          // eslint-disable-line react-hooks/exhaustive-deps
  const club0 = (f: Foe) => dress(f.side, f.xy, d.byId, benchOf(squadOf(d.cards, f.name, f.league ?? ""), f.side.xi.map((m) => m.id ?? null)));
  const A0 = useMemo<Team>(() => { if (left) return club0(left); const form = formOf(save), own = Object.keys(save.own).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; }); return dress(mySide(mine, form, save.style, save.tac), slotsOf(form).map((s) => [s.x, s.y]), d.byId, benchOf(own, mine.map((c) => c.id), save.bench)); }, [left, mine, save.form, save.xy, save.bench, save.own, save.style, save.tac, d]), B0 = useMemo<Team>(() => club0(right), [right, d]);          // eslint-disable-line react-hooks/exhaustive-deps
  const tacs: [Tac, Tac] = [ta ?? tacOf(A0), tb ?? tacOf(B0)], A = useMemo<Team>(() => ({ ...A0, tac: tacs[0] }), [A0, tacs[0].join()]), B = useMemo<Team>(() => ({ ...B0, tac: tacs[1] }), [B0, tacs[1].join()]), names: [string, string] = [left ? left.name : club.name || "MY XI", right.name];          // eslint-disable-line react-hooks/exhaustive-deps
  const k = useMemo<Kits>(() => { const w = kitsOf(club.badge, clubBg(right.color)); return { foe: right, club, lv: levelOf(xpOf(save)).lv, kits: w.kit, colors: w.color, names, xy: [A.xy!, B.xy!], d, ...(left ? { crest: left.crest } : null) }; }, [right, left, club.name, A.xy, B.xy, d]);          // eslint-disable-line react-hooks/exhaustive-deps
  const Ic: ReactNode = left ? <Crest src={left.crest} name={left.name} color={left.color} size={34} /> : null, avg = (t: Team) => (t.xi.reduce((n, m) => n + m.ovr, 0) / 11 + t.bonus).toFixed(1);
  return (
    <Full label="ENGINE LAB" onClose={onClose} className={e.lab} style={{ "--h": k.colors[0], "--ho": inkOn(k.colors[0]), "--a": k.colors[1] } as CSSProperties}>
      <header className={e.head}><h2>ENGINE LAB <span>새 경기 엔진 시험 · 기록과 보상 없음</span></h2><nav aria-label="ENGINE LAB">{TABS.map(([id, en, ko]) => <button key={id} type="button" aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}><b>{en}</b><span>{ko}</span></button>)}</nav><button type="button" className={e.x} onClick={onClose} aria-label="닫기">×</button></header>
      <main>
        {tab !== "check" && !(tab === "watch" && live) && <div className={e.teams}><p>{Ic}<Pick v={L} on={(v) => { setL(v); setTa(null); }} d={d} mine label="이쪽 팀" /><b>{avg(A)}</b></p><i>VS</i><p><b>{avg(B)}</b><Pick v={R} on={(v) => { setR(v); setTb(null); }} d={d} mine={false} label="상대 팀" /><Crest src={right.crest} name={right.name} color={right.color} size={34} /></p></div>}
        {tab === "watch" ? <Watch key={`${L}|${R}`} A={A} B={B} k={k} names={names} tacs={tacs} set={(i, t) => (i ? setTb(t) : setTa(t))} onLive={setLive} /> : tab === "check" ? <Compare d={d} /> : <Swap d={d} A={A} B={B} names={names} role={A.xi.some((m) => m.role === role) ? role : A.xi[A.xi.length - 1].role} setRole={setRole} />}
      </main>
    </Full>);
}
