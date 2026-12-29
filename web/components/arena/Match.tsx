"use client";
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { beats, EDGE, goals, lambdas, PLAN, playHalf, ratings, reply, scenes, SUBS, TIRED, units, type Chance, type Man, type Plan, type Rated, type Side } from "@/lib/arena/engine";
import { foeOf, mySide, swap, type Foe, type Rival } from "@/lib/arena/rivals";
import { slotOvr } from "@/lib/arena/squad";
import type { Act } from "@/lib/arena/act";
import { REWARD, type Live, type Save } from "@/lib/arena/store";
import type { Run } from "@/lib/arena/useSave";
import { pidOf, STYLE, type Card, type Data } from "@/lib/arena/types";
import { surname } from "@/lib/names";
import type { Move } from "@/lib/arena/play";
import { FORMATIONS } from "@/lib/xi";
import Info from "../Info";
import { clubBg, inkOn } from "../player/format";
import GoalScene from "../schedule/GoalScene";
import { Face } from "../v2/kit";
import Pitch, { type Ctl, type Say } from "./Pitch";
import { Coin, Crest, Full, Up, Versus } from "./ui";
import a from "./arena.module.css";

export const RULES = (
  <Info label="경기 계산 기준" wide><p>기대 득점 = 1.45 × e^(0.6 × 전력 차 ÷ 10). SCOUT.AI가 리그가 다른 두 팀을 예측할 때 쓰는 식과 같고, 이쪽 공격과 상대 수비, 상대 공격과 이쪽 수비를 따로 비교</p>
    <p>전술 상성(+{Math.round((EDGE - 1) * 100)}%), 하프타임 지시, 교체 효과, 같은 구단·같은 나라 호흡은 게임 규칙. 실제 데이터로 확인한 효과가 아님</p><p>상대는 이번 시즌 가장 자주 쓴 선발. 결과는 시작할 때 정해지며 새로고침해도 같은 경기</p></Info>
);
/** 이쪽 색은 붉은색 — 상대도 붉은 구단이면 흰색으로 바꿔 두 팀이 늘 갈린다. */
const RED = "#ff4d5e";
function mineOf(opp: string): string { const [r, g, b] = [1, 3, 5].map((i) => parseInt(opp.slice(i, i + 2), 16) || 0), hi = Math.max(r, g, b), lo = Math.min(r, g, b); return hi === r && hi - lo > 50 && Math.max(g, b) < r * 0.62 ? "#eef2f5" : RED; }
const line = (c: Chance) => { const way = c.rec.start === "pen" ? "페널티킥" : c.rec.how === "header" ? "헤더" : c.rec.start === "freekick" ? "프리킥" : "슛"; return c.result === "goal" ? `${way} 득점${c.helper ? ` · 도움 ${surname(c.helper.name)}` : ""}` : c.result === "save" ? `${way} · ${surname(c.keeper)} 선방` : c.result === "post" ? `${way} · 골대` : c.result === "wide" ? `${way} · 빗나감` : `${way} · 수비 차단`; };
const xgOf = (cs: Chance[], s: 0 | 1) => cs.filter((c) => c.side === s).reduce((n, c) => n + c.xg, 0), on = (cs: Chance[], s: 0 | 1) => cs.filter((c) => c.side === s && (c.result === "goal" || c.result === "save")).length, all = (cs: Chance[], s: 0 | 1) => cs.filter((c) => c.side === s).length;

function Stats({ cs, poss }: { cs: Chance[]; poss: number }) {
  return <div className={a.stats}><Versus label="기대 득점" l={xgOf(cs, 0)} r={xgOf(cs, 1)} fix={2} /><Versus label="슛" l={all(cs, 0)} r={all(cs, 1)} /><Versus label="유효 슛" l={on(cs, 0)} r={on(cs, 1)} /><Versus label="점유율" l={poss} r={100 - poss} max={100} unit="%" /></div>;
}
const Team = ({ s, foe, right }: { s: Side; foe?: Foe; right?: boolean }) => <div className={a.team} data-right={right ? "1" : undefined}>{foe ? <Crest src={foe.crest} name={foe.name} color={foe.color} size={54} /> : <span className={a.mine} aria-hidden="true">XI</span>}<b>{s.name}</b></div>;

/** 경기 전 — 두 팀의 라인별 전력과 예상 결과(같은 계산을 400번). */
function Pre({ me, foe, i, mine, onGo, onSquad }: { me: Side; foe: Foe; i: number; mine: string; onGo: () => void; onSquad: () => void }) {
  const x = units(me), y = units(foe.side), odds = useMemo(() => { let w = 0, d = 0; const N = 400; for (let k = 0; k < N; k++) { const g = [1, 2].map((n) => playHalf(n as 1 | 2, me, foe.side, k * 131 + 7).chances), p = goals(g[0], 0) + goals(g[1], 0), q = goals(g[0], 1) + goals(g[1], 1); if (p > q) w++; else if (p === q) d++; } return [w, d, N - w - d].map((v) => Math.round((v / N) * 100)); }, [me, foe]);
  const edge = beats(me.style, foe.side.style) ? 1 : beats(foe.side.style, me.style) ? -1 : 0, best = [...foe.side.xi].sort((p, q) => q.ovr - p.ovr)[0], top = (s: Side) => [...s.xi].sort((p, q) => q.ovr - p.ovr).slice(0, 3);
  const L = 60, bar = (n: string, l: number, r: number) => <div className={a.unit} data-lead={Math.abs(l - r) < 0.5 ? "" : l > r ? "l" : "r"}><b>{l.toFixed(0)}</b><span><i style={{ width: `${Math.max(4, ((l - L) / 35) * 100)}%` }} /></span><em>{n}</em><span><i style={{ width: `${Math.max(4, ((r - L) / 35) * 100)}%` }} /></span><b>{r.toFixed(0)}</b></div>;
  return (
    <div className={a.pre}>
      <div className={a.bill}>
        {[me, foe.side].map((s, k) => <div key={k} className={a.half} data-right={k ? "1" : undefined}>
          <div className={a.trio}>{top(s).map((m, j) => <Face key={m.name} club={m.club} league={m.league} name={m.name} color={k ? clubBg(foe.color) : mine} size={j ? 84 : 118} />)}</div>
          <div className={a.who}>{k ? <Crest src={foe.crest} name={foe.name} color={foe.color} size={46} /> : null}<h2>{s.name}</h2></div>
          <p><b>{units(s).all.toFixed(1)}</b><span>{STYLE[s.style].en} <i>{STYLE[s.style].ko}</i></span></p></div>)}
        <strong aria-hidden="true">VS</strong>
      </div>
      <div className={a.board}>
        <div>{bar("공격", x.att, y.att)}{bar("중원", x.mid, y.mid)}{bar("수비", x.def, y.def)}{bar("골키퍼", x.gk, y.gk)}</div>
        <div className={a.odds}><h3>EXPECTED RESULT <span>같은 조건 400경기</span>{RULES}</h3>
          <div role="img" aria-label={`승 ${odds[0]}%, 무 ${odds[1]}%, 패 ${odds[2]}%`}><i data-k="w" style={{ flexGrow: odds[0] }}><b>승 {odds[0]}%</b></i><i data-k="d" style={{ flexGrow: odds[1] }}><b>무 {odds[1]}%</b></i><i data-k="l" style={{ flexGrow: odds[2] }}><b>패 {odds[2]}%</b></i></div>
          <ul><li><small>전술 상성</small><b data-tone={edge > 0 ? "up" : edge < 0 ? "down" : ""}>{edge > 0 ? "이쪽 우위" : edge < 0 ? "상대 우위" : "영향 없음"}</b></li><li><small>상대 핵심</small><b>{surname(best.name)} {best.ovr}</b></li><li><small>승리 보상</small><b><Coin n={REWARD[i].w} /></b></li></ul></div>
      </div>
      <p className={a.acts}><button type="button" className={a.cta} onClick={onGo}>KICK OFF</button><button type="button" className={a.sub} onClick={onSquad}>스쿼드 변경</button></p>
    </div>
  );
}

/** 중계 한 반 — 2D 경기장에서 시계가 흐르고, 기회가 나면 전개부터 슛까지 이어 보여 준다. 골은 골문 앞에서 한 번 더. */
function Play({ sides, foe, xy, colors, cs, prev, from, to, poss, seed, onDone }: { sides: [Side, Side]; foe: Foe; xy: [[number, number][], [number, number][]]; colors: [string, string]; cs: Chance[]; prev: Chance[]; from: number; to: number; poss: number; seed: number; onDone: () => void }) {
  const [min, setMin] = useState(from - 1), [k, setK] = useState(0), [act, setAct] = useState<Move | null>(null), [hit, setHit] = useState(false), [say, setSay] = useState<Say | null>(null), [again, setAgain] = useState<Chance | null>(null), [fast, setFast] = useState(false), show = useMemo(() => new Set(scenes({ chances: cs, poss, lambda: [0, 0] })), [cs, poss]), ctl = useRef<Ctl>({ skip: false }), bar = useRef<HTMLElement | null>(null), done = useRef(false);
  const over = () => { if (done.current) return; done.current = true; setK(cs.length); setAct(null); onDone(); };
  const wing = (c: Chance) => { const s = sides[c.side].xi.indexOf(c.helper as Man), p = s >= 0 ? xy[c.side][s] : null; return p ? Math.max(-1, Math.min(1, (p[0] - 50) / 38)) : 0; };
  const goal = act && hit && act.chance.result === "goal" ? act.chance : null, seen = [...prev, ...cs.slice(0, k), ...(act && hit && !cs.slice(0, k).includes(act.chance) ? [act.chance] : [])], sc = [goals(seen, 0), goals(seen, 1)], club = (s: 0 | 1) => (s ? { team: foe.name, league: foe.kind === "club" ? foe.league : null, color: colors[1] } : { team: "MY XI", league: null, color: colors[0] });
  const skip = () => { if (again) setAgain(null); else ctl.current.skip = true; };
  return (
    <div className={a.live}>
      <div className={a.box}><div className={a.stage} data-goal={goal ? goal.side : undefined}>
        <Pitch sides={sides} xy={xy} colors={colors} chances={cs} show={show} poss={poss} from={from} to={to} seed={seed} fast={fast} paused={!!again} ctl={ctl} bar={bar}
          on={{ onMin: setMin, onAct: (m) => { setAct(m); setHit(false); if (m) setMin(m.chance.min); }, onSay: setSay, onHit: () => setHit(true), onSeen: setK, onLeave: (c) => { if (c.result === "goal") setAgain(c); }, onDone: over }} />
        {again && <GoalScene key={again.rec.id} rec={again.rec} wing={wing(again)} att={club(again.side)} def={club(again.side ? 0 : 1)} keeper={again.keeper} paused={false} men={{ s: again.shooter, a: again.helper ?? undefined, k: sides[again.side ? 0 : 1].xi.find((m) => m.role === "GK") }} onGoal={() => undefined} onEnd={() => setAgain(null)} />}
        {again && <b className={a.again}>REPLAY <i>골문 앞 다시 보기</i></b>}
        {goal && <div className={a.gcard} style={{ "--c": colors[goal.side] } as CSSProperties}><strong>GOAL</strong><em>{goal.min}′</em><p>{surname(goal.shooter.name)} 득점{goal.helper ? <span>{surname(goal.helper.name)} 도움</span> : null}</p></div>}
        <div className={a.bug} data-hot={goal ? "1" : undefined}><span data-side="0">MY XI</span><b>{sc[0]}</b><i>–</i><b>{sc[1]}</b><span data-side="1">{foe.crest ? <Crest src={foe.crest} name={foe.name} size={24} /> : foe.name.slice(0, 3).toUpperCase()}</span><em>{Math.max(0, min)}′</em></div>
      </div>
        <div className={a.caption} data-side={say?.side ?? 0} data-goal={goal ? "1" : undefined} style={{ "--c": colors[say?.side ?? 0], "--gc": inkOn(colors[say?.side ?? 0]) } as CSSProperties}>
          <p><b>{again ? "REPLAY" : say?.tag ?? "KICK OFF"}</b><span>{again ? `${surname(again.shooter.name)} 득점 · ${again.min}′` : say?.ko ?? (from === 1 ? "전반 시작" : "후반 시작")}</span></p>
          <div className={a.speed}><button type="button" aria-pressed={fast} onClick={() => setFast((x) => !x)}>{fast ? "2배속 중" : "2배속"}</button><button type="button" disabled={!act && !again} onClick={skip}>장면 넘기기</button><button type="button" onClick={over}>{to === 45 ? "전반 종료로" : "경기 종료로"}</button></div>
          <div className={a.prog} data-on={act ? "1" : undefined} ref={(e) => { bar.current = e; }} aria-hidden="true">{act?.steps.map((x, i) => <i key={i} data-on={(say?.step ?? -1) >= i ? "1" : undefined} style={{ left: `${((x.at / act.hit) * 100).toFixed(1)}%` }} />)}</div>
        </div>
      </div>
      <div className={a.side}><Feed cs={seen} foe={foe} colors={colors} /></div>
      <Stats cs={seen} poss={poss} />
    </div>
  );
}
const Feed = ({ cs, foe, colors, full }: { cs: Chance[]; foe: Foe; colors: [string, string]; full?: boolean }) => {
  const xs = full ? cs.filter((c) => c.result === "goal") : [...cs].reverse().slice(0, 7);
  return <ol className={a.feed} aria-live="polite" aria-label="경기 기록">{xs.length ? xs.map((c) => <li key={c.rec.id} data-r={c.result} data-side={c.side} style={{ "--c": colors[c.side] } as CSSProperties}><time>{c.min}′</time><b>{surname(c.shooter.name)}</b><span>{line(c)}</span></li>) : <li data-r="none"><span>{full ? "득점 없음" : `${foe.name} 상대 경기 시작`}</span></li>}</ol>;
};

/** 하프타임 — 지시 하나, 교체 세 명까지. 고르는 대로 후반 기대 득점이 바뀐다. */
function Half({ me, foe, cs, poss, bench, d, onGo }: { me: Side; foe: Foe; cs: Chance[]; poss: number; bench: Card[]; d: Data; onGo: (p: Plan, subs: [number, string][]) => void }) {
  const [plan, setPlan] = useState<Plan>("keep"), [subs, setSubs] = useState<[number, string][]>([]), [out, setOut] = useState<number | null>(null), gs = [goals(cs, 0), goals(cs, 1)], ai = reply(gs[1], gs[0]), now = swap(me, subs, d), l = lambdas(now, foe.side, [plan, ai], true).map((v) => v * 0.54), role = out != null ? me.xi[out].role : null;
  const cand = role ? bench.filter((c) => !subs.some((s) => pidOf(s[1]) === pidOf(c.id) && s[0] !== out)).map((c) => ({ c, v: slotOvr(c, role) })).sort((p, q) => q.v - p.v).slice(0, 6) : [];
  return (
    <div className={a.ht}>
      <header><small>HALF TIME</small><h2><span>MY XI</span><b>{gs[0]}</b><i>–</i><b>{gs[1]}</b><span>{foe.name}</span></h2></header>
      <div className={a.cols}>
        <section><h3>TEAM TALK <span>후반 지시</span></h3>
          <div className={a.plans}>{(Object.keys(PLAN) as Plan[]).map((p) => <button key={p} type="button" aria-pressed={plan === p} onClick={() => setPlan(p)}><b>{PLAN[p].en}</b><span>{PLAN[p].ko}</span><small>득점 {PLAN[p].own === 1 ? "그대로" : `${PLAN[p].own > 1 ? "+" : ""}${Math.round((PLAN[p].own - 1) * 100)}%`} · 실점 {PLAN[p].opp === 1 ? "그대로" : `${PLAN[p].opp > 1 ? "+" : ""}${Math.round((PLAN[p].opp - 1) * 100)}%`}</small></button>)}</div>
          <div className={a.next}><small>후반 기대 득점</small><b>{l[0].toFixed(2)}</b><i>:</i><b>{l[1].toFixed(2)}</b><span>{foe.name} 지시 — {PLAN[ai].ko}</span></div><Stats cs={cs} poss={poss} /></section>
        <section><h3>SUBSTITUTIONS <span>교체 {subs.length}/{SUBS} · 숫자는 후반 OVR, 선발은 체력 저하 −{TIRED}</span></h3>
          <ul className={a.eleven}>{now.xi.map((m, i) => <li key={i}><button type="button" aria-pressed={out === i} data-in={m.sub ? "1" : undefined} disabled={m.role === "GK" ? false : !m.sub && subs.length >= SUBS} onClick={() => setOut(out === i ? null : i)}><Face club={m.club} league={m.league} name={m.name} color="#ff4d5e" size={34} /><span><b>{surname(m.name)}</b><small>{m.role}{m.sub ? ` · ${surname(me.xi[i].name)} 대신` : ""}</small></span><em>{m.sub || m.role === "GK" ? m.ovr : m.ovr - TIRED}</em></button></li>)}</ul>
          {out != null && <div className={a.bench}><p>{surname(me.xi[out].name)} 자리({role}) 교체 선수</p>{now.xi[out].sub && <button type="button" onClick={() => { setSubs((s) => s.filter((x) => x[0] !== out)); setOut(null); }}>교체 취소</button>}<ul>{cand.map(({ c, v }) => <li key={c.id}><button type="button" onClick={() => { setSubs((s) => [...s.filter((x) => x[0] !== out), [out, c.id]]); setOut(null); }}><Face club={c.club} league={c.lg} name={c.name} color="#5b6a80" size={34} /><span><b>{surname(c.name)}</b><small>{c.pos}</small></span><em>{v}</em></button></li>)}</ul></div>}</section>
      </div>
      <p className={a.acts}><button type="button" className={a.cta} onClick={() => onGo(plan, subs)}>SECOND HALF</button></p>
    </div>
  );
}
function Table({ xs, name }: { xs: Rated[]; name: ReactNode }) { return <section><h3>{name}</h3><ul className={a.rate}>{[...xs].sort((p, q) => q.rating - p.rating).map((m) => <li key={m.name}><Face club={m.club} league={m.league} name={m.name} color={m.side ? "#5b6a80" : "#ff4d5e"} size={32} /><span><b>{surname(m.name)}</b><small>{m.role}{m.goals ? ` · 득점 ${m.goals}` : ""}{m.assists ? ` · 도움 ${m.assists}` : ""}</small></span><em data-lv={m.rating >= 8 ? "3" : m.rating >= 7 ? "2" : m.rating < 6 ? "0" : "1"}>{m.rating.toFixed(1)}</em></li>)}</ul></section>; }

export default function Match({ save, run: act, d, i, xi, onClose, onSquad }: { save: Save; run: Run; d: Data; i: number; xi: Card[]; onClose: () => void; onSquad: () => void }) {
  const [live] = useState<Live | null>(save.live?.i === i ? save.live : null), [run, setRun] = useState<Live | null>(live), rv: Rival = save.rivals[i], foe = useMemo(() => foeOf(d, rv), [d, rv]), pre = useMemo(() => mySide(xi, save.form, save.style), [xi, save.form, save.style]);
  const [phase, setPhase] = useState<"pre" | "h1" | "ht" | "h2" | "ft">(live ? (live.plan ? "h2" : "h1") : "pre"), me = run?.me ?? pre, opp = run?.opp ?? foe?.side ?? pre, seed = run?.seed ?? 0, base = useRef(save), [busy, setBusy] = useState(false), [msg, setMsg] = useState(""), form = run?.form ?? save.form, won = useRef<number | null>(null);
  const h1 = useMemo(() => playHalf(1, me, opp, seed), [me, opp, seed]), g1 = [goals(h1.chances, 0), goals(h1.chances, 1)], plan = run?.plan ?? "keep", after = useMemo(() => run?.after ?? swap(me, run?.subs ?? [], d), [me, run?.after, run?.subs, d]), h2 = useMemo(() => playHalf(2, after, opp, seed, [plan, reply(g1[1], g1[0])]), [after, opp, seed, plan, g1[0], g1[1]]);          // eslint-disable-line react-hooks/exhaustive-deps
  const cs = useMemo(() => [...h1.chances, ...h2.chances], [h1, h2]), rated = useMemo(() => ratings(after, opp, cs, seed), [after, opp, cs, seed]);
  if (!foe) return null;
  const colors: [string, string] = [mineOf(clubBg(foe.color)), clubBg(foe.color)], xy: [[number, number][], [number, number][]] = [FORMATIONS[form].map((s) => [s.x, s.y]), foe.xy], sides1: [Side, Side] = [me, opp], sides2: [Side, Side] = [after, opp];
  const send = async (a: Act, ok: (s: Save, coin: number) => void) => { if (busy) return; setBusy(true); setMsg(""); const o = await act(a); setBusy(false); if ("err" in o) setMsg(o.err); else { base.current = o.save; ok(o.save, o.coin ?? 0); } };
  const go = () => void send({ t: "start", i }, (s) => { setRun(s.live); setPhase("h1"); });
  const second = (p: Plan, subs: [number, string][]) => void send({ t: "second", plan: p, subs }, (s) => { setRun(s.live); setPhase("h2"); });
  const gf = goals(cs, 0), ga = goals(cs, 1), mom = [...rated].sort((p, q) => q.rating - p.rating)[0];
  const full = () => { if (won.current == null) void send({ t: "full" }, (_, coin) => { won.current = coin; setPhase("ft"); }); else setPhase("ft"); };
  const bench = Object.keys(base.current.own).flatMap((id) => { const c = d.byId.get(id); return c && !me.xi.some((m) => pidOf(m.id ?? "") === pidOf(id)) ? [c] : []; }), poss = Math.round(h1.poss * 0.5 + h2.poss * 0.5);
  return (
    <Full label={`${foe.name} 경기`} onClose={phase === "pre" || phase === "ft" ? onClose : undefined} className={a.match} style={{ "--h": colors[0], "--ho": inkOn(colors[0]), "--a": colors[1] } as CSSProperties}>
      <div className={a.mhead} data-x={phase === "pre" || phase === "ft" ? "1" : undefined}><Team s={me} /><span>{REWARD[i].key} <i>{phase === "pre" ? "경기 전" : phase === "h1" ? "전반" : phase === "ht" ? "하프타임" : phase === "h2" ? "후반" : "경기 종료"}</i></span><Team s={opp} foe={foe} right />{(phase === "pre" || phase === "ft") && <button type="button" className={a.x} onClick={onClose} aria-label="닫기">×</button>}</div>
      {msg && <p className={a.warn} role="alert">{msg}{run?.plan && phase === "h2" ? <button type="button" className={a.sub} onClick={full}>다시 저장</button> : null}</p>}
      {phase === "pre" && <Pre me={pre} foe={foe} i={i} mine={colors[0]} onGo={go} onSquad={onSquad} />}
      {phase === "h1" && <Play key="1" sides={sides1} foe={foe} xy={xy} colors={colors} cs={h1.chances} prev={[]} from={1} to={45} poss={h1.poss} seed={seed} onDone={() => setPhase("ht")} />}
      {phase === "ht" && <Half me={me} foe={foe} cs={h1.chances} poss={h1.poss} bench={bench} d={d} onGo={second} />}
      {phase === "h2" && <Play key="2" sides={sides2} foe={foe} xy={xy} colors={colors} cs={h2.chances} prev={h1.chances} from={46} to={90} poss={h2.poss} seed={seed} onDone={full} />}
      {phase === "ft" && (
        <div className={a.ftime} data-r={gf > ga ? "w" : gf === ga ? "d" : "l"}>
          <header><small>FULL TIME</small><h2><b>{gf}</b><i>–</i><b>{ga}</b></h2><p>{gf > ga ? "승리" : gf === ga ? "무승부" : "패배"} <span className={a.gain}><Coin n={0} big /><b>+<Up n={won.current ?? 0} /></b></span></p></header>
          <div className={a.cols}>
            <section className={a.mom}><h3>PLAYER OF THE MATCH</h3><div><Face club={mom.club} league={mom.league} name={mom.name} color={mom.side ? colors[1] : colors[0]} size={104} /><p><b>{surname(mom.name)}</b><span>{mom.side ? foe.name : "MY XI"} · {mom.role}{mom.goals ? ` · 득점 ${mom.goals}` : ""}{mom.assists ? ` · 도움 ${mom.assists}` : ""}</span></p><em>{mom.rating.toFixed(1)}</em></div><h3>GOALS</h3><Feed cs={cs} foe={foe} colors={colors} full /></section>
            <section><h3>MATCH STATS</h3><Stats cs={cs} poss={poss} /></section>
            <Table xs={rated.filter((m) => m.side === 0)} name="MY XI" /><Table xs={rated.filter((m) => m.side === 1)} name={foe.name} />
          </div>
          <p className={a.acts}><button type="button" className={a.cta} onClick={onClose}>ARENA로</button></p>
        </div>)}
    </Full>
  );
}
