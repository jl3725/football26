"use client";
import { useMemo, useRef, useState, type CSSProperties } from "react";
import { goals, MU, PLAN, playHalf, ratings, reply, rethink, shares, units, type Plan, type Side } from "@/lib/arena/engine";
import { DIALS, manage, styleOf, tacOf, type Read, type Tac } from "@/lib/arena/tactics";
import { foeOf, mySide, swap, type Foe, type Rival } from "@/lib/arena/rivals";
import { clubOf, levelOf, offOf, xpOf, type Act } from "@/lib/arena/act";
import type { Ident } from "@/lib/arena/club";
import { feats as featsOf, type Feat } from "@/lib/arena/feats";
import { kits as kitsOf } from "@/lib/arena/kit";
import { formOf, slotsOf } from "@/lib/arena/shape";
import { REWARD, seedOf, type Live, type Save } from "@/lib/arena/store";
import type { Run } from "@/lib/arena/useSave";
import { pidOf, STYLE, type Card, type Data } from "@/lib/arena/types";
import { mark, seenTo } from "@/lib/arena/view";
import { surname } from "@/lib/names";
import type { Phase } from "@/lib/arena/board";
import Info from "../Info";
import { clubBg, inkOn } from "../player/format";
import { Face } from "../v2/kit";
import ClubBadge from "./Badge";
import Board from "./Board";
import Half from "./Half";
import Play, { type Kits } from "./Play";
import Report from "./Report";
import { Scout, TacticPad, TACTIC_RULES } from "./Tactics";
import { Coin, Crest, Full } from "./ui";
import a from "./arena.module.css";

export const RULES = (
  <Info label="경기 계산 기준" wide><p>공격력 = Σ 길의 비중 × e^(0.6 × 그 길의 차 ÷ 10). 길은 중앙 전개 · 측면 · 전환 · 세트피스 네 가지, 차는 이쪽 공격 능력 − 상대 수비 능력 + 전술 보정. 기대 득점 = {MU} × 공격력 ÷ 두 팀 평균 — 전술은 골 수를 늘리지 않고 누가 가져가는지를 정함. 식의 꼴은 SCOUT.AI가 리그가 다른 두 팀을 예측할 때 쓰는 것과 같음</p>
    <p>전술 보정의 크기, 하프타임 지시, 교체 효과, 같은 구단·같은 나라 호흡은 게임 규칙. 실제 데이터로 확인한 효과가 아님</p><p>상대는 이번 시즌 가장 자주 쓴 선발. 결과는 시작할 때 정해지며 새로고침해도 같은 경기</p></Info>
);
const tacName = (s: Side) => { const x = styleOf(tacOf(s)); return { en: STYLE[x.style].en, ko: x.exact ? STYLE[x.style].ko : `${STYLE[x.style].ko} 바탕` }; };
const Team = ({ s, foe, right, club, lv }: { s: Side; foe?: Foe; right?: boolean; club?: Ident; lv?: number }) => <div className={a.team} data-right={right ? "1" : undefined}>{foe ? <Crest src={foe.crest} name={foe.name} color={foe.color} size={54} /> : <span className={a.own} aria-hidden="true"><ClubBadge b={club!.badge} name={club!.name} lv={lv} /></span>}<b>{foe ? s.name : club?.name || s.name}</b></div>;

/** 경기 전 — 두 팀의 라인별 전력과 예상 결과(같은 계산을 400번). */
function Pre({ me, foe, opp, reads, i, mine, theirs, save, run, onGo, onSquad }: { me: Side; foe: Foe; opp: Side; reads: Read[]; i: number; mine: string; theirs: string; save: Save; run: Run; onGo: () => void; onSquad: () => void }) {
  const x = units(me), y = units(opp), odds = useMemo(() => { let w = 0, d = 0; const N = 400; for (let k = 0; k < N; k++) { const s = k * 131 + 7, h1 = playHalf(1, me, opp, s).chances, g1 = [goals(h1, 0), goals(h1, 1)], h2 = playHalf(2, me, rethink(opp, me, i, s), s, ["keep", reply(g1[1], g1[0])]).chances, p = g1[0] + goals(h2, 0), q = g1[1] + goals(h2, 1); if (p > q) w++; else if (p === q) d++; } return shares([w, d, N - w - d]); }, [me, opp, i]);
  const club = clubOf(save), [view, setView] = useState<Phase>("attack"), first = useRef(odds[0]), gap = odds[0] - first.current;
  const best = [...foe.side.xi].sort((p, q) => q.ovr - p.ovr)[0], top = (s: Side) => [...s.xi].sort((p, q) => q.ovr - p.ovr).slice(0, 3);
  const L = 60, bar = (n: string, l: number, r: number) => <div className={a.unit} data-lead={Math.abs(l - r) < 0.5 ? "" : l > r ? "l" : "r"}><b>{l.toFixed(0)}</b><span><i style={{ width: `${Math.max(4, ((l - L) / 35) * 100)}%` }} /></span><em>{n}</em><span><i style={{ width: `${Math.max(4, ((r - L) / 35) * 100)}%` }} /></span><b>{r.toFixed(0)}</b></div>;
  return (
    <div className={a.pre}>
      <div className={a.bill}>
        {[me, opp].map((s, k) => <div key={k} className={a.half} data-right={k ? "1" : undefined}>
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
        <div className={a.gp}><Board me={me} opp={opp} form={formOf(save)} foe={foe} mine={mine} theirs={theirs} view={view} onView={setView} /><TacticPad style={save.style} tac={save.tac} onStyle={(s) => void run({ t: "style", style: s })} onTac={(t) => { const was = tacOf(save), k = t.findIndex((v, j) => v !== was[j]); if (k >= 0) setView(k < 2 ? "defend" : "attack"); void run({ t: "tac", tac: t }); }} /></div></section>
      <Scout me={me} foe={foe} opp={opp} reads={reads} level={i} />
      <div className={a.fix}>
        <div className={a.odds}><h3>EXPECTED RESULT <span>예상 결과{gap ? "" : " · 지금 전술로 400경기"}</span>{gap !== 0 && <em data-tone={gap > 0 ? "up" : "down"}>승 {gap > 0 ? "+" : "−"}{Math.abs(gap)}%p</em>}{RULES}</h3>
          <div role="img" aria-label={`승 ${odds[0]}%, 무 ${odds[1]}%, 패 ${odds[2]}%`}><i data-k="w" style={{ flexGrow: odds[0] }}><b>승 {odds[0]}%</b></i><i data-k="d" style={{ flexGrow: odds[1] }}><b>무 {odds[1]}%</b></i><i data-k="l" style={{ flexGrow: odds[2] }}><b>패 {odds[2]}%</b></i></div></div>
      <p className={a.acts}><button type="button" className={a.cta} onClick={onGo}>KICK OFF</button><button type="button" className={a.sub} onClick={onSquad}>스쿼드 변경</button></p>
      </div>
    </div>
  );
}

export default function Match({ save, run: act, d, i, xi, onClose, onSquad, onNext }: { save: Save; run: Run; d: Data; i: number; xi: Card[]; onClose: () => void; onSquad: () => void; /** 남은 경기 열기 */ onNext: (i: number) => void }) {
  // 이어 하던 경기 · 끝난 경기 다시 보기(rep) · 새 경기
  const [live] = useState<Live | null>(save.live?.i === i ? save.live : save.games[i]?.rep ?? null), [old] = useState(() => save.live?.i !== i && !!save.games[i]), [run, setRun] = useState<Live | null>(live), rv: Rival = save.rivals[i], rk = JSON.stringify(rv), foe = useMemo(() => foeOf(d, rv), [d, rk]), pre = useMemo(() => (live ? live.me : mySide(xi, formOf(save), save.style, save.tac)), [live, xi, save.form, save.xy, save.style, save.tac]), plan0 = useMemo(() => (foe && !old ? manage(foe.side, pre, i, seedOf(save, i)) : null), [foe, pre, i, old, save.key, save.day]);          // eslint-disable-line react-hooks/exhaustive-deps
  const [at] = useState(() => (live && !old ? seenTo(live.seed) : 0)), [phase, setPhase] = useState<"pre" | "h1" | "ht" | "h2" | "ft">(old ? "ft" : live ? (live.plan ? "h2" : at >= 45 ? "ht" : "h1") : "pre"), me = run?.me ?? pre, opp = run?.opp ?? plan0?.side ?? pre, seed = run?.seed ?? 0, base = useRef(save), [busy, setBusy] = useState(false), [msg, setMsg] = useState(""), form = useMemo(() => formOf(run ?? save), [run, save.form, save.xy]), won = useRef<{ coin: number; xp?: { got: number; now: number }; feats: Feat[] } | null>(old ? { coin: save.games[i]!.coin, feats: [] } : null);
  const h1 = useMemo(() => playHalf(1, me, opp, seed), [me, opp, seed]), g1 = [goals(h1.chances, 0), goals(h1.chances, 1)], plan = run?.plan ?? "keep", after = useMemo(() => run?.after ?? swap(me, run?.subs ?? [], d), [me, run?.after, run?.subs, d]), opp2 = useMemo(() => rethink(opp, me, run?.i ?? i, seed), [opp, me, run?.i, i, seed]), ai = reply(g1[1], g1[0]), h2 = useMemo(() => playHalf(2, after, opp2, seed, [plan, ai]), [after, opp2, seed, plan, ai]);
  const rated = useMemo(() => ratings(after, opp, [...h1.chances, ...h2.chances], seed, run ? offOf(run) : []), [after, opp, h1, h2, seed, run]), sides1 = useMemo<[Side, Side]>(() => [me, opp], [me, opp]), sides2 = useMemo<[Side, Side]>(() => [after, opp2], [after, opp2]), club = clubOf(save), key = JSON.stringify(club);
  const k = useMemo<Kits | null>(() => { if (!foe) return null; const w = kitsOf(club.badge, clubBg(foe.color)); return { foe, club, lv: levelOf(xpOf(save)).lv, kits: w.kit, colors: w.color, names: [club.name || "MY XI", foe.name], xy: [slotsOf(form).map((s) => [s.x, s.y]), foe.xy], d }; }, [foe, key, form, d]);          // eslint-disable-line react-hooks/exhaustive-deps
  if (!foe || !k) return null;
  const send = async (x: Act, ok: (s: Save, coin: number, xp: number) => void) => { if (busy) return; setBusy(true); setMsg(""); const o = await act(x); setBusy(false); if ("err" in o) setMsg(o.err); else { base.current = o.save; ok(o.save, o.coin ?? 0, o.xp ?? 0); } };
  const go = () => void send({ t: "start", i }, (s) => { if (s.live) mark(s.live.seed, 0); setRun(s.live); setPhase("h1"); });
  const second = (p: Plan, subs: [number, string][], tac?: Tac) => void send({ t: "second", plan: p, subs, ...(tac ? { tac } : null) }, (s) => { setRun(s.live); setPhase("h2"); });
  const full = () => { if (won.current) { setPhase("ft"); return; } const was = base.current.own; void send({ t: "full" }, (s, coin, xp) => { won.current = { coin, xp: { got: xp, now: xpOf(s) }, feats: featsOf(was, rated) }; setPhase("ft"); }); };
  // 벤치 = 킥오프 때 적어 둔 일곱 명(이 규칙 전에 시작한 경기는 가진 카드 전부)
  const bench = (run?.bench ?? Object.keys(base.current.own)).flatMap((id) => { const c = d.byId.get(id); return c && !me.xi.some((m) => pidOf(m.id ?? "") === pidOf(id)) ? [c] : []; }), nx = save.games.findIndex((g, j) => !g && j !== i && !!save.rivals[j]), close = phase === "pre" || phase === "ft" || !!msg;          // 저장이 안 되면 닫을 수 있게 — 진행 중인 경기는 남아 있다
  // 하프타임에 무엇이 바뀌었는지 — 후반 기록 첫머리에
  const t0 = tacOf(me), t1 = tacOf(after), o0 = tacOf(opp), o1 = tacOf(opp2), diff = (p: Tac, q: Tac) => DIALS.flatMap((x, j) => (p[j] !== q[j] ? [`${x.ko} ${x.steps[q[j]]}`] : [])), say = (p: Plan, xs: string[]) => [p === "keep" ? "" : PLAN[p].ko, ...xs].filter(Boolean).join(" · "), note = run?.plan ? [{ min: 45.5, tag: k.names[1], ko: say(ai, diff(o0, o1)) }, { min: 45.5, tag: k.names[0], ko: say(plan, [...diff(t0, t1), ...(run.subs ?? []).map(([j]) => `${surname(me.xi[j].name)} → ${surname(after.xi[j].name)}`)]) }].filter((x) => x.ko) : [];
  return (
    <Full label={`${foe.name} 경기`} onClose={close ? onClose : undefined} className={a.match} style={{ "--h": k.colors[0], "--ho": inkOn(k.colors[0]), "--a": k.colors[1] } as CSSProperties}>
      <div className={a.mhead} data-x={close ? "1" : undefined} data-live={phase === "h1" || phase === "h2" ? "1" : undefined}><Team s={me} club={club} lv={k.lv} /><span>{REWARD[i].key} <i>{phase === "pre" ? "경기 전" : phase === "h1" ? "전반" : phase === "ht" ? "하프타임" : phase === "h2" ? "후반" : "경기 종료"}</i></span><Team s={opp} foe={foe} right />{close && <button type="button" className={a.x} onClick={onClose} aria-label="닫기">×</button>}</div>
      {msg && <p className={a.warn} role="alert">{msg}{run?.plan && phase === "h2" ? <button type="button" className={a.sub} onClick={full}>다시 저장</button> : null}</p>}
      {phase === "pre" && <Pre me={pre} foe={foe} opp={plan0?.side ?? foe.side} reads={plan0?.reads ?? []} i={i} mine={k.colors[0]} theirs={k.colors[1]} save={save} run={act} onGo={go} onSquad={onSquad} />}
      {phase === "h1" && <Play key="1" k={k} sides={sides1} cs={h1.chances} prev={[]} evs={h1.events} old={[]} from={1} to={45} start={Math.min(45, at)} poss={h1.poss} seed={seed} onDone={() => setPhase("ht")} />}
      {phase === "ht" && <Half me={me} opp={opp} opp2={opp2} cs={h1.chances} evs={h1.events} poss={h1.poss} bench={bench} k={k} form={form} onGo={second} />}
      {phase === "h2" && <Play key="2" k={k} sides={sides2} cs={h2.chances} prev={h1.chances} evs={h2.events} old={h1.events} from={46} to={90} start={Math.max(45, live?.plan ? at : 45)} poss={h2.poss} seed={seed} note={note} onDone={full} />}
      {phase === "ft" && <Report k={k} sides={[sides1, sides2]} halves={[h1, h2]} rated={rated} gain={won.current?.coin ?? 0} xp={won.current?.xp} feats={won.current?.feats ?? []} seed={seed} onClose={onClose} next={!old && nx >= 0 ? { name: save.rivals[nx].name, go: () => onNext(nx) } : undefined} />}
    </Full>
  );
}
