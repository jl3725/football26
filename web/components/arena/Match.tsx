"use client";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { PLAN, shares, SUBS, units, type Plan, type Side } from "@/lib/arena/engine";
import { answer, filmOf, foeIn, mine, ready, tacNow, theirs, used } from "@/lib/arena/bout";
import { FIT } from "@/lib/arena/fit";
import { outlook, wdl } from "@/lib/arena/odds";
import type { Team as Eleven } from "@/lib/arena/sim";
import { DIALS, styleOf, tacOf, type Read, type Tac } from "@/lib/arena/tactics";
import { foeOf, NM, type Foe } from "@/lib/arena/rivals";
import { clubOf, levelOf, xpOf, type Act, type End } from "@/lib/arena/act";
import type { Ident } from "@/lib/arena/club";
import { feats as featsOf, type Feat } from "@/lib/arena/feats";
import { kits as kitsOf } from "@/lib/arena/kit";
import { formOf, slotsOf } from "@/lib/arena/shape";
import { airs, fresh3, LATE, lastOf, REWARD, rivalAt, seedOf, type Live, type Save } from "@/lib/arena/store";
import type { Run } from "@/lib/arena/useSave";
import { STYLE, type Card, type Data } from "@/lib/arena/types";
import { autoOf, keepAuto, mark, seenTo } from "@/lib/arena/view";
import { surname } from "@/lib/names";
import type { Phase } from "@/lib/arena/board";
import Info from "../Info";
import { clubBg, inkOn } from "../player/format";
import { Face } from "../v2/kit";
import ClubBadge from "./Badge";
import Board from "./Board";
import Half from "./Half";
import Play, { type Kits, type Squad } from "./Play";
import Report from "./Report";
import { Scout, TacticPad, TACTIC_RULES } from "./Tactics";
import { Coin, Crest, Full } from "./ui";
import a from "./arena.module.css";
import n from "./nemesis.module.css";

export const RULES = (
  <Info label="경기 계산 기준" wide><p>패스 · 돌파 · 크로스 · 슛 하나하나를 계산하는 경기. 골 수를 먼저 정하지 않고, 그 순간 22명의 위치와 맞붙은 두 선수의 능력에서 성공과 실패가 갈림. 화면의 움직임도 같은 기록</p>
    <p>전술은 어디에 서고 언제 압박하고 얼마나 빨리 앞으로 보내는지를 바꿈. 같은 구단 · 같은 나라 호흡은 게임 규칙이며 실제 데이터로 확인한 효과가 아님</p>
    <p>예상 결과는 같은 엔진으로 미리 치른 {FIT.games.toLocaleString()}경기에서 뽑은 값. 실제 승률과 평균 3~4%p 차이</p><p>상대 구단은 이번 시즌 가장 자주 쓴 선발. 결과는 시작할 때와 지시를 낼 때 정해지며 새로고침해도 같은 경기</p></Info>
);
const tacName = (s: Side) => { const x = styleOf(tacOf(s)); return { en: STYLE[x.style].en, ko: x.exact ? STYLE[x.style].ko : `${STYLE[x.style].ko} 바탕` }; };
const Team = ({ s, foe, right, club, lv }: { s: Side; foe?: Foe; right?: boolean; club?: Ident; lv?: number }) => <div className={a.team} data-right={right ? "1" : undefined}>{foe ? <Crest src={foe.crest} name={foe.name} color={foe.color} size={54} /> : <span className={a.own} aria-hidden="true"><ClubBadge b={club!.badge} name={club!.name} lv={lv} /></span>}<b>{foe ? s.name : club?.name || s.name}</b></div>;

/** 경기 전 — 두 팀의 라인별 전력과 예상 결과(새 엔진 수만 경기로 맞춘 식). */
function Pre({ me, foe, opp, reads, i, mine, theirs, save, run, auto, onAuto, onGo, onSquad }: { me: Eleven; foe: Foe; opp: Eleven; auto: boolean; onAuto: (v: boolean) => void; reads: Read[]; i: number; mine: string; theirs: string; save: Save; run: Run; onGo: () => void; onSquad: () => void }) {
  const x = units(me), y = units(opp), goals = useMemo(() => outlook(me, opp, i), [me, opp, i]), odds = shares(wdl(goals).map((v) => Math.round(v * 1000)));
  const club = clubOf(save), [view, setView] = useState<Phase>("attack"), first = useRef(odds[0]), gap = odds[0] - first.current;
  const best = [...foe.side.xi].sort((p, q) => q.ovr - p.ovr)[0], top = (s: Side) => [...s.xi].sort((p, q) => q.ovr - p.ovr).slice(0, 3);
  const L = 60, bar = (n: string, l: number, r: number) => <div className={a.unit} data-lead={Math.abs(l - r) < 0.5 ? "" : l > r ? "l" : "r"}><b>{l.toFixed(0)}</b><span><i style={{ width: `${Math.max(4, ((l - L) / 35) * 100)}%` }} /></span><em>{n}</em><span><i style={{ width: `${Math.max(4, ((r - L) / 35) * 100)}%` }} /></span><b>{r.toFixed(0)}</b></div>;
  return (
    <div className={a.pre}>
      <div className={a.bill}>
        {[me, opp].map((s, k) => <div key={k} className={`${a.half} ${k && foe.kind === "nemesis" ? n.ghost : ""}`} data-right={k ? "1" : undefined}>
          <div className={a.trio}>{top(s).map((m, j) => <Face key={m.name} club={m.club} league={m.league} name={m.name} color={k ? clubBg(foe.color) : mine} size={j ? 84 : 118} />)}</div>
          <div className={a.who}>{k ? <Crest src={foe.crest} name={foe.name} color={foe.color} size={46} /> : <span className={a.own} aria-hidden="true"><ClubBadge b={club.badge} name={club.name} lv={levelOf(xpOf(save)).lv} /></span>}<h2>{k ? s.name : club.name || s.name}</h2></div>
          <p><b>{units(s).all.toFixed(1)}</b><span>{tacName(s).en} <i>{tacName(s).ko}</i></span></p></div>)}
        <strong aria-hidden="true">VS</strong>
      </div>
      <div className={a.board}>
        <div>{bar("공격", x.att, y.att)}{bar("중원", x.mid, y.mid)}{bar("수비", x.def, y.def)}{bar("골키퍼", x.gk, y.gk)}</div>
        <ul className={a.facts}><li><small>상대 전술</small><b>{tacName(opp).ko}</b></li><li><small>상대 핵심</small><b>{surname(best.name)} {best.ovr}</b></li><li><small>승리 보상</small><b><Coin n={REWARD[i].w} /></b></li></ul>
      </div>
      <section className={a.gplan}><h3>GAME PLAN <span>이 경기 전술 · 고치는 대로 전술판과 예상 결과에 반영</span>{TACTIC_RULES}</h3>
        <div className={a.gp}><Board me={me} opp={opp} form={formOf(save)} foe={foe} mine={mine} theirs={theirs} view={view} onView={setView} /><div><TacticPad style={save.style} tac={save.tac} onStyle={(s) => void run({ t: "style", style: s })} onTac={(t) => { const was = tacOf(save), k = t.findIndex((v, j) => v !== was[j]); if (k >= 0) setView(k < 2 ? "defend" : "attack"); void run({ t: "tac", tac: t }); }} />
          <div className={`${a.dials} ${a.seat}`}><div><p><b>SUBSTITUTIONS</b><span>교체</span></p><span role="radiogroup" aria-label="교체 방식">{([[false, "직접"], [true, "자동"]] as const).map(([v, n]) => <button key={n} type="button" role="radio" aria-checked={auto === v} onClick={() => onAuto(v)}>{n}</button>)}</span></div><p className={a.tnote}>{auto ? <>하프타임 · 58′ · 68′ · 78′ <span>지친 자리부터 벤치가 교체</span></> : <>경기 중 · 하프타임 <span>직접 최대 {SUBS}명</span></>}</p></div></div></div></section>
      <Scout me={me} foe={foe} opp={opp} reads={reads} level={i} />
      <div className={a.fix}>
        <div className={a.odds}><h3>EXPECTED RESULT <span>예상 결과 · 기대 득점 {goals[0].toFixed(2)} : {goals[1].toFixed(2)}</span>{gap !== 0 && <em data-tone={gap > 0 ? "up" : "down"}>승 {gap > 0 ? "+" : "−"}{Math.abs(gap)}%p</em>}{RULES}</h3>
          <div role="img" aria-label={`승 ${odds[0]}%, 무 ${odds[1]}%, 패 ${odds[2]}%`}><i data-k="w" style={{ flexGrow: odds[0] }}><b>승 {odds[0]}%</b></i><i data-k="d" style={{ flexGrow: odds[1] }}><b>무 {odds[1]}%</b></i><i data-k="l" style={{ flexGrow: odds[2] }}><b>패 {odds[2]}%</b></i></div></div>
      {airs(save, LATE) && <p className={a.carry}>진행 중인 {save.live!.opp.name} 경기는 KICK OFF와 함께 지금 지시대로 종료 · 보상과 기록 그대로 지급</p>}
      <p className={a.acts}><button type="button" className={a.cta} onClick={onGo}>KICK OFF</button><button type="button" className={a.sub} onClick={onSquad}>스쿼드 변경</button></p>
      </div>
    </div>
  );
}

export default function Match({ save, run: act, d, i, look, xi, onClose, onSquad, onNext }: { /** THE NEMESIS 의 끝난 경기 다시 보기 */ look?: boolean; save: Save; run: Run; d: Data; i: number; xi: Card[]; onClose: () => void; onSquad: () => void; /** 남은 경기 열기 */ onNext: (i: number) => void }) {
  // 이어 하던 경기 · 끝난 경기 다시 보기(rep) · 새 경기. 새 엔진 전에 시작한 경기는 킥오프부터. i = LATE 면 자정을 넘긴 경기
  const [live] = useState<Live | null>(() => { const l = airs(save, i) ? save.live : i === NM ? (look ? save.nm?.rep : null) : save.games[i]?.rep; return fresh3(l) ? l : null; }), [old] = useState(() => !airs(save, i) && (i === NM ? !!look : !!save.games[i])), [run, setRun] = useState<Live | null>(live), [end, setEnd] = useState<End>(), rv = rivalAt(save, i), rk = JSON.stringify(rv), foe = useMemo(() => (rv && (!run || i === NM) ? foeOf(d, rv) : null) ?? (run ? foeIn(run) : null), [d, rk, run?.seed]);          // eslint-disable-line react-hooks/exhaustive-deps
  const own = useMemo(() => Object.keys(save.own).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; }), [save.own, d]), form = useMemo(() => formOf(run ?? save), [run, save.form, save.xy]), pre = useMemo(() => (live ? live.me : mine(xi, formOf(save), save, own, save.bench, d)), [live, xi, save.form, save.xy, save.style, save.tac, save.bench, own, d]), plan0 = useMemo(() => (foe && !live && !old ? ready(pre, theirs(foe, d), i, seedOf(save, i)) : null), [foe, pre, i, old, live, save.key, save.day, d]);          // eslint-disable-line react-hooks/exhaustive-deps
  const [at] = useState(() => (live && !old ? seenTo(live.seed) : 0)), [phase, setPhase] = useState<"pre" | "h1" | "ht" | "h2" | "ft">(old ? "ft" : live ? (live.plan ? "h2" : at >= 45 ? "ht" : "h1") : "pre"), [auto, setAuto] = useState(false), me = run?.me ?? pre, opp = run?.opp ?? plan0?.side ?? pre, seed = run?.seed ?? 0, base = useRef(save), asked = useRef(""), [msg, setMsg] = useState(""), [lost, setLost] = useState(false), won = useRef<{ coin: number; xp?: { got: number; now: number }; feats: Feat[] } | null>(old ? { coin: lastOf(save, i)?.coin ?? 0, feats: [] } : null);
  useEffect(() => { setAuto(autoOf()); }, []);
  // 경기는 기록 하나 — 지시나 교체가 들어올 때마다 다시 계산하되, 그 시각 앞은 그대로다
  const f = useMemo(() => (run ? filmOf(run) : null), [run]), sides = useMemo<[Side, Side]>(() => [me, opp], [me, opp]), foeHt = useMemo(() => (run && phase === "ht" ? answer(run) : null), [run, phase]), club = clubOf(save), key = JSON.stringify(club);
  const k = useMemo<Kits | null>(() => { if (!foe) return null; const w = kitsOf(club.badge, clubBg(foe.color)); return { foe, club, lv: levelOf(xpOf(save)).lv, kits: w.kit, colors: w.color, names: [club.name || "MY XI", foe.name], xy: [slotsOf(form).map((s) => [s.x, s.y]), foe.xy], d }; }, [foe, key, form, d]);          // eslint-disable-line react-hooks/exhaustive-deps
  // 같은 요청은 답이 올 때까지 한 번만, 다른 요청(교체 저장 중의 경기 종료)은 useSave 가 차례로 보낸다
  const send = async (x: Act, ok: (s: Save, coin: number, xp: number, end?: End) => void) => { if (asked.current === x.t) return; asked.current = x.t; setMsg(""); setLost(false); const o = await act(x); if (asked.current === x.t) asked.current = ""; if ("err" in o) { setMsg(o.err); setLost(x.t === "full"); } else { base.current = o.save; ok(o.save, o.coin ?? 0, o.xp ?? 0, o.end); } };
  // 벤치 — 킥오프 때 앉은 일곱 명 가운데 아직 안 쓴 선수. 경기 중 교체는 저장부터 하고 이어 간다
  const squad = useMemo<Squad | undefined>(() => { if (!f || !run) return undefined; const cond = f.halves[0].tape.cond, gone = new Set(used(run).map((x) => x[1])); return { cast: f.cast, swaps: f.swaps, wear: (min) => cond[Math.max(0, Math.min(cond.length - 1, Math.round(min)))], bench: (run.me.bench ?? []).filter((b) => !gone.has(b.m.id ?? "")), left: SUBS - used(run).length, ...(run.auto || old ? null : { onSub: (t, subs) => send({ t: "sub", at: t, subs }, (s) => setRun(s.live)) }) }; }, [f, run, old]);          // eslint-disable-line react-hooks/exhaustive-deps
  // 단계가 바뀌면 맨 위부터 — 경기 전 화면을 내린 채 KICK OFF 를 누르면 경기장이 화면 밖에 있었다(12/31). 자정을 넘긴 앞 경기 결과도 여기 맨 위에만 나온다
  useEffect(() => { document.querySelector(`.${a.full}.${a.match}`)?.scrollTo(0, 0); }, [phase]);
  if (!foe || !k) return null;
  const go = () => void send({ t: "start", i, auto }, (s, _, __, e) => { if (s.live) mark(s.live.seed, 0); setEnd(e); setRun(s.live); setPhase("h1"); });
  const second = (p: Plan, subs: [number, string][], tac?: Tac) => void send({ t: "second", plan: p, subs, ...(tac ? { tac } : null) }, (s) => { setRun(s.live); setPhase("h2"); });
  const full = () => { if (won.current) { setPhase("ft"); return; } const was = base.current.own; void send({ t: "full" }, (s, coin, xp) => { won.current = { coin, xp: { got: xp, now: xpOf(s) }, feats: featsOf(was, f?.rated ?? []) }; setPhase("ft"); }); };
  const nx = i === NM ? -1 : save.games.findIndex((g, j) => !g && j !== i && !!save.rivals[j]), close = phase === "pre" || phase === "ft" || !!msg;          // 저장이 안 되면 닫을 수 있게 — 진행 중인 경기는 남아 있다
  // 하프타임에 무엇이 바뀌었는지 — 후반 기록 첫머리에(교체는 기록에 따로 남는다)
  const diff = (p: Tac, q: Tac) => DIALS.flatMap((x, j) => (p[j] !== q[j] ? [`${x.ko} ${x.steps[q[j]]}`] : [])), say = (p: Plan, xs: string[]) => [p === "keep" ? "" : PLAN[p].ko, ...xs].filter(Boolean).join(" · "), note = run?.plan && run.ai ? [{ min: 45.5, tag: k.names[1], ko: say(run.ai.plan, diff(tacOf(opp), run.ai.tac)) }, { min: 45.5, tag: k.names[0], ko: say(run.plan, diff(tacOf(me), tacNow(run))) }].filter((x) => x.ko) : [], [h1, h2] = f?.halves ?? [];
  return (
    <Full label={`${foe.name} 경기`} onClose={close ? onClose : undefined} className={a.match} style={{ "--h": k.colors[0], "--ho": inkOn(k.colors[0]), "--a": k.colors[1] } as CSSProperties}>
      <div className={a.mhead} data-x={close ? "1" : undefined} data-live={phase === "h1" || phase === "h2" ? "1" : undefined}><Team s={me} club={club} lv={k.lv} /><span>{REWARD[run?.i ?? i].key} <i>{phase === "pre" ? "경기 전" : phase === "h1" ? "전반" : phase === "ht" ? "하프타임" : phase === "h2" ? "후반" : "경기 종료"}</i></span><Team s={opp} foe={foe} right />{close && <button type="button" className={a.x} onClick={onClose} aria-label="닫기">×</button>}</div>
      {msg && <p className={a.warn} role="alert">{msg}{lost ? <button type="button" className={a.sub} onClick={full}>다시 저장</button> : null}</p>}
      {end && phase === "h1" && <p className={a.carry} role="status">앞 경기 종료 · {end.opp} {end.gf}–{end.ga} <Coin n={end.coin} plus /></p>}
      {phase === "pre" && <Pre me={pre} foe={foe} opp={opp} reads={plan0?.reads ?? []} i={i} mine={k.colors[0]} theirs={k.colors[1]} save={save} run={act} auto={auto} onAuto={(v) => { setAuto(v); keepAuto(v); }} onGo={go} onSquad={onSquad} />}
      {phase === "h1" && h1 && <Play key="1" k={k} sides={sides} cs={h1.chances} prev={[]} evs={h1.events} old={[]} from={1} to={45} start={Math.min(45, at)} poss={h1.poss} seed={seed} tape={h1.tape} squad={squad} onDone={() => setPhase("ht")} />}
      {phase === "ht" && run && f && h1 && squad && foeHt && <Half run={run} f={f} ai={foeHt} squad={squad} k={k} form={form} onGo={second} />}
      {phase === "h2" && h1 && h2 && <Play key="2" k={k} sides={sides} cs={h2.chances} prev={h1.chances} evs={h2.events} old={h1.events} from={46} to={90} start={Math.max(45, live?.plan ? at : 45)} poss={h2.poss} seed={seed} note={note} tape={h2.tape} squad={squad} onDone={full} />}
      {phase === "ft" && f && <Report k={k} f={f} sides={sides} squad={squad} gain={won.current?.coin ?? 0} xp={won.current?.xp} feats={won.current?.feats ?? []} seed={seed} onClose={onClose} back={i === NM ? "NEMESIS로" : undefined} next={!old && nx >= 0 ? { name: save.rivals[nx].name, go: () => onNext(nx) } : undefined} />}
    </Full>
  );
}
