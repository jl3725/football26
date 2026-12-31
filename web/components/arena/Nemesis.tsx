"use client";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { clubOf, levelOf, xpOf } from "@/lib/arena/act";
import { mine, theirs } from "@/lib/arena/bout";
import { shares } from "@/lib/arena/engine";
import { kits } from "@/lib/arena/kit";
import { beaten, clues, moves, open, rivalOf, SHY, STEP, TRIES, weekOf, type Move, type Nm } from "@/lib/arena/nemesis";
import { outlook, wdl } from "@/lib/arena/odds";
import { DARK, foeOf, NM } from "@/lib/arena/rivals";
import { atOf, formOf, shownOf, slotsOf } from "@/lib/arena/shape";
import { better, mean } from "@/lib/arena/squad";
import { fresh3, REWARD, type Save } from "@/lib/arena/store";
import { DIALS, styleOf, tacOf } from "@/lib/arena/tactics";
import { pidOf, STYLE, type Card, type Data } from "@/lib/arena/types";
import type { Run } from "@/lib/arena/useSave";
import { surname } from "@/lib/names";
import Info from "../Info";
import { inkOn } from "../player/format";
import { FieldGround, spread, TALLTV, TV } from "../v2/field";
import { Face } from "../v2/kit";
import ClubBadge from "./Badge";
import { useTall } from "./Board";
import { Coin, Crest, Full } from "./ui";
import a from "./arena.module.css";
import n from "./nemesis.module.css";

// THE NEMESIS — 이쪽 카드로 이쪽을 이기려고 짠 상대. 잔디 가운데가 거울이고, 건너편은 같은 선수의 흑백 모습. 무엇을 바꿔서 이기려 하는지 · 단서 · 이번 주 도전.
const md = (s: string) => `${+s.slice(5, 7)}.${+s.slice(8, 10)}`, sunday = (wk: string) => new Date(Date.parse(`${wk}T00:00:00Z`) + 6 * 864e5).toISOString().slice(0, 10);
export const NEM_RULES = (
  <Info label="THE NEMESIS 기준" wide><p>매주 월요일 새 상대. 보유 카드만으로, 공개할 때의 선발과 전술을 보고 짠 팀이며 능력치 보너스 없음</p>
    <p>고르는 법 — 여섯 포메이션과 다이얼 81가지를 모두 예상해 보고, 벤치 카드를 한 명씩 바꿔 끼워 승률이 가장 높은 팀. 공개한 뒤에는 한 주 동안 고정, 이쪽은 선발과 전술을 자유롭게 변경 가능</p>
    <p>상대의 수와 단서 — 같은 경기 엔진으로 맞춘 예상 승률의 차. 그 수 하나만 되돌렸을 때 상대 승률이 빠지는 만큼</p>
    <p>한 주에 {TRIES}번 도전, 이기면 그 주는 종료. 승 {REWARD[NM].w} · 무 {REWARD[NM].d} · 패 {REWARD[NM].l} 코인. 시즌 승점에는 넣지 않으며 카드의 출전 · 골 기록에는 포함</p></Info>
);
/** 지금 선발과 이번 주 상대 — 예상 결과까지. 선발이 비었거나 상대 카드가 명단에 없으면 null. */
export function useNemesis(save: Save, d: Data) {
  const own = useMemo(() => Object.keys(save.own).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; }), [save.own, d]), xi = useMemo(() => save.xi.map((id) => (id ? d.byId.get(id) ?? null : null)), [save.xi, d]), nm = save.nm, set = nm ? JSON.stringify(nm.foe) : "";
  const foe = useMemo(() => (nm ? foeOf(d, rivalOf(nm)) : null), [set, d]), opp = useMemo(() => (foe ? theirs(foe, d) : null), [foe, d]);                                                          // eslint-disable-line react-hooks/exhaustive-deps
  const me = useMemo(() => (xi.length === 11 && xi.every(Boolean) ? mine(xi as Card[], formOf(save), save, own, save.bench, d) : null), [xi, own, save.form, save.xy, save.style, save.tac, save.bench, d]);                     // eslint-disable-line react-hooks/exhaustive-deps
  const goals = useMemo(() => (me && opp ? outlook(me, opp, NM) : null), [me, opp]), odds = goals && shares(wdl(goals).map((v) => Math.round(v * 1000)));
  return { own, xi, nm, foe, opp, me, goals, odds };
}
const label = (m: { form: string; xy?: Save["xy"] }, t: ReturnType<typeof tacOf>) => { const s = styleOf(t); return `${shownOf(m)} · ${STYLE[s.style].ko}${s.exact ? "" : " 바탕"}`; };

/** 두 팀이 마주 선 잔디 — 건너편 반은 색을 뺀다. pick = 짚은 수의 [나온 선수, 빠진 선수]. */
function Mirror({ save, d, xi, nm, my, pick, reveal }: { save: Save; d: Data; xi: (Card | null)[]; nm?: Nm; my: string; pick?: [string, string] | null; reveal: boolean }) {
  const tall = useTall(), F = tall ? TALLTV : TV, form = formOf(save), base = useMemo(() => new Set((nm?.me.xi ?? []).map(pidOf)), [nm]), foe = new Set((nm?.foe.xi ?? []).map(pidOf));
  // 골키퍼와 스리백 가운데가 겹치지 않게 — 골키퍼는 골문에, 나머지 열 명은 그 앞에서 하프라인까지 고르게
  const at = (home: boolean, S: { x: number; y: number }[]) => { const out: [number, number][] = []; spread(S.map((s, i) => ({ x: s.x, y: s.y, i }))).forEach((p) => { const own = p.i ? 0.125 + ((80 - p.y) / 67) * 0.33 : 0.03, across = 0.5 + (p.x / 100 - 0.5) * 0.98, [x, y] = F.at(home ? own : 1 - own, home ? across : 1 - across); out[p.i] = [(x / F.W) * 100, (y / F.H) * 100]; }); return out; };
  const L = at(true, slotsOf(form)), R = at(false, slotsOf(nm ? nm.foe.form : form)), side = nm ? nm.foe.xi.map((x) => d.byId.get(x) ?? null) : xi, home = (c: Card | null): [number, number] => { const i = c ? xi.findIndex((x) => x && pidOf(x.id) === pidOf(c.id)) : -1; return i >= 0 ? L[i] : tall ? [50, -8] : [104, 50]; }, size = tall ? 31 : 44;
  const man = (c: Card | null, i: number, k: 0 | 1, p: [number, number]) => { const key = `${k}${i}`, fresh = !!k && !!nm && !!c && !base.has(pidOf(c.id)), out = !k && !!nm && !!c && !foe.has(pidOf(c.id)), hit = pick && c && pidOf(pick[k ? 0 : 1]) === pidOf(c.id), from = home(c);
    return <li key={key} data-k={k} data-new={fresh ? "1" : undefined} data-out={out ? "1" : undefined} data-hit={pick ? (hit ? "1" : "0") : undefined} style={{ left: `${p[0]}%`, top: `${p[1]}%`, zIndex: Math.round(p[1]), "--fx": `${from[0]}%`, "--fy": `${from[1]}%`, "--i": i } as CSSProperties}>{c ? <Face club={c.club} league={c.lg} name={c.name} color={k ? "#39414f" : my} size={size} /> : <i />}{c && (nm || !k) && <b>{surname(c.name)}</b>}</li>; };
  return (
    <div className={n.field} data-veil={nm ? undefined : "1"} data-reveal={reveal ? "1" : undefined} style={{ aspectRatio: `${F.W} / ${F.H}` }}>
      <FieldGround f={F} /><span className={n.mono} style={{ "--cut": tall ? `${100 - (F.at(0.5, 0.5)[1] / F.H) * 100}%` : "50%" } as CSSProperties} data-tall={tall ? "1" : undefined} aria-hidden="true" />
      <ul>{L.map((p, i) => man(xi[i] ?? null, i, 0, p))}{R.map((p, i) => man(side[i] ?? null, i, 1, p))}</ul>
    </div>
  );
}
const TURN = ["첫 번째 도전", "두 번째 도전", "마지막 도전"];
const MORE: Record<string, [string, string]> = { 배급: ["높음", "낮음"], 창조: ["높음", "낮음"], 운반: ["높음", "낮음"], 수비: ["높음", "낮음"], 경합: ["높음", "낮음"], 결정력: ["높음", "낮음"] };
/** 수 하나의 이름과 까닭. */
function say(m: Move, d: Data): { kind: string; title: string; note: string } {
  if (m.k === "dial") return { kind: "TACTIC", title: STEP[m.dial][m.to ? 1 : 0], note: `${DIALS[m.dial].ko} · ${DIALS[m.dial].steps[m.to]}` };
  if (m.k === "form") return { kind: "SHAPE", title: `${m.from} → ${m.to}`, note: "포메이션과 그에 맞는 배치" };
  const w = m.why, step = m.on && STEP[m.on.dial][m.on.step ? 1 : 0], why = !w ? "여러 능력의 합" : w.what === "OVR" ? `이 자리 OVR ${w.ovr! > 0 ? "+" : "−"}${Math.abs(w.ovr!)}` : `${w.what} ${(MORE[w.what] ?? ["많음", "적음"])[w.more ? 0 : 1]}`;
  return { kind: "PLAYER", title: `${surname(d.byId.get(m.out)?.name ?? "")} → ${surname(d.byId.get(m.in)?.name ?? "")}`, note: step ? `${why} · ${m.on!.mine ? `이쪽 ${step}에 유효` : `상대 ${step}과 맞물림`}` : why };
}

export default function Nemesis({ save, d, run, onClose, onPlay, onSquad }: { save: Save; d: Data; run: Run; onClose: () => void; onPlay: (look?: boolean) => void; onSquad: () => void }) {
  const { own, xi, nm, foe, opp, me, goals, odds } = useNemesis(save, d), club = clubOf(save), lv = levelOf(xpOf(save)).lv, K = useMemo(() => kits(club.badge, DARK.color), [JSON.stringify(club.badge)]), my = K.color[0];          // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => (nm ? moves(nm, own, d) : []), [nm?.wk, nm?.foe, own, d]), done = nm?.games.length ?? 0, won = nm ? beaten(nm) : 0, can: boolean = open(nm, save.day), live = fresh3(save.live) && save.live.i === NM, busyOther = fresh3(save.live) && !live, hint = useMemo(() => (nm && done && me && opp ? clues(me, opp, own, d) : null), [done, me, opp, own, d]);          // eslint-disable-line react-hooks/exhaustive-deps
  const [at, setAt] = useState<number | null>(null), [reveal, setReveal] = useState(false), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), sel = at != null ? list[at] : null, pick = sel?.k === "man" ? ([sel.in, sel.out] as [string, string]) : null, wk = nm?.wk ?? weekOf(save.day), log = save.nmLog ?? [];
  useEffect(() => { if (!reveal) return; const t = setTimeout(() => setReveal(false), 2600); return () => clearTimeout(t); }, [reveal]);
  const show = async () => { if (busy) return; setBusy(true); setMsg(""); const o = await run({ t: "nemesis" }); setBusy(false); if ("err" in o) setMsg(o.err); else setReveal(true); };
  const big = list.reduce((m, x) => Math.max(m, x.pct), 1), full = xi.length === 11 && xi.every(Boolean), left = TRIES - done, short = useMemo(() => (full ? better(own, xi, formOf(save)).gain : 0), [full, own, xi, save.form, save.xy]);          // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Full label="THE NEMESIS" onClose={onClose} className={n.page} style={{ "--my": my, "--h": my, "--ho": inkOn(my), "--a": K.color[1] } as CSSProperties}>
      <header className={n.head}><img src={DARK.crest} alt="" width={44} height={44} /><h2>THE NEMESIS <span>같은 카드, 다른 감독</span></h2>{NEM_RULES}<p><b>{md(wk)} – {md(sunday(wk))}</b><span>{log.length ? `지난 ${log.length}주 중 ${log.filter((x) => x[1]).length}주 격파` : "매주 월요일 새 상대"}</span></p><button type="button" className={a.x} onClick={onClose} aria-label="닫기">×</button></header>
      {msg && <p className={a.warn} role="alert">{msg}</p>}
      <section className={n.stage}>
        <div className={n.bill}>
          <div><span className={n.badge} aria-hidden="true"><ClubBadge b={club.badge} name={club.name} lv={lv} /></span><p><b>{club.name || "MY XI"}</b><span>{full ? label({ form: save.form, xy: atOf(save) }, tacOf(save)) : "선발 빈 자리"}</span></p>{full && <em>{mean(xi as Card[], formOf(save)).toFixed(1)}<small>OVR</small></em>}</div>
          <i aria-hidden="true">VS</i>
          <div data-r="1">{foe && <em>{foe.ovr.toFixed(1)}<small>OVR</small></em>}<p><b>NEMESIS</b><span>{nm ? label({ form: nm.foe.form }, nm.foe.tac) : "공개 전"}</span></p><Crest src={DARK.crest} name="NEMESIS" size={56} /></div>
        </div>
        <Mirror save={save} d={d} xi={xi} nm={nm} my={my} pick={pick} reveal={reveal} />
        {!nm && <div className={n.veil}><p>보유 카드 {own.length}장으로 짠<br />지금 선발을 이길 열한 명</p><ul><li><b>0</b>능력치 보너스</li><li><b>{TRIES}</b>한 주 도전</li><li><b>{REWARD[NM].w}</b>첫 승 코인</li></ul>{short > SHY && <small>지금 선발은 보유 카드 최고 구성보다 {short.toFixed(1)} 낮음 · 상대는 최고 구성을 기준으로 준비</small>}<button type="button" className={a.cta} onClick={show} disabled={!full || busy}>{busy ? "상대 구성 중" : full ? "이번 주 상대 공개" : "선발 빈 자리"}</button></div>}
        {nm && <p className={n.key}><i data-k="new" />상대가 벤치에서 꺼낸 선수<i data-k="out" />상대가 뺀 이쪽 선발{nm.best && <span>보유 카드 최고 구성을 기준으로 준비한 상대</span>}</p>}
      </section>
      {nm && <div className={n.cols}>
        <section><h3>ITS MOVES <span>상대의 수 · 되돌리면 빠지는 상대 승률</span></h3>
          {list.length ? <ul className={n.moves}>{list.slice(0, 7).map((m, i) => { const s = say(m, d), man = m.k === "man", A = man ? d.byId.get(m.out) : null, B = man ? d.byId.get(m.in) : null, body = <><small>{s.kind}</small>{A && B ? <span className={n.pair}><Face club={A.club} league={A.lg} name={A.name} color={my} size={38} /><Face club={B.club} league={B.lg} name={B.name} color="#39414f" size={38} /></span> : null}<p><b>{s.title}</b><span>{s.note}</span></p><em>−{m.pct.toFixed(1)}<small>%p</small></em><u style={{ width: `${(m.pct / big) * 100}%` }} /></>; return <li key={i} data-k={m.k}>{man ? <button type="button" aria-pressed={at === i} onClick={() => setAt(at === i ? null : i)}>{body}</button> : <div>{body}</div>}</li>; })}</ul> : <p className={n.none}>하나로는 갈리지 않는 상대. 전체 구성의 합으로 앞서는 팀</p>}</section>
        <div>
          <section><h3>CLUES <span>단서 · 도전할 때마다 하나씩</span></h3>
            <ul className={n.clues}>
              <li data-on={done > 0 || won ? "1" : undefined}><small>1</small>{done > 0 ? hint?.dial ? <p><b>{DIALS[hint.dial.i].ko}</b><span>지금 전술의 가장 큰 빈틈 · 알맞은 단계로 옮기면 승률 최대 +{hint.dial.pct.toFixed(1)}%p</span></p> : <p><b>다이얼 이상 없음</b><span>어느 다이얼을 옮겨도 승률 상승 1%p 미만</span></p> : <p><b>전술의 빈틈</b><span>첫 도전 뒤 공개</span></p>}</li>
              <li data-on={done > 1 ? "1" : undefined}><small>2</small>{done > 1 ? hint?.man ? (() => { const c = d.byId.get(hint.man!.id)!; return <><Face club={c.club} league={c.lg} name={c.name} color={my} size={44} /><p><b>{surname(c.name)}</b><span>{slotsOf(formOf(save))[hint.man!.slot].role} 자리에 넣으면 승률 +{hint.man!.pct.toFixed(1)}%p</span></p></>; })() : <p><b>벤치 이상 없음</b><span>어느 카드를 넣어도 승률 상승 0.5%p 미만</span></p> : <p><b>벤치의 답</b><span>두 번째 도전 뒤 공개</span></p>}</li>
            </ul></section>
          <section><h3>THIS WEEK <span>{won ? `${won}번째 도전에서 격파` : left ? `남은 도전 ${left}` : "도전 완료"}</span></h3>
            <ol className={n.tries}>{Array.from({ length: TRIES }, (_, i) => { const g = nm.games[i], r = g ? (g.gf > g.ga ? "w" : g.gf === g.ga ? "d" : "l") : "", c = g?.pick && d.byId.get(g.pick[0]); return <li key={i} data-r={r || undefined}><small>{i + 1}</small>{g ? <><b>{g.gf}–{g.ga}</b><Coin n={g.coin} plus />{c && <span>{surname(c.name)} {g.pick![1] ? `${g.pick![1]}골 ` : g.pick![2] ? `${g.pick![2]}도움 ` : ""}{g.pick![3].toFixed(1)}</span>}</> : <b>–</b>}</li>; })}</ol>
            {nm.games.some((g) => g.pick) && <p className={n.foot}>경기마다 상대가 벤치에서 꺼낸 선수 중 평점이 가장 높은 한 명</p>}</section>
        </div>
      </div>}
      {nm && <div className={`${a.fix} ${n.go}`}>
        {goals && odds ? <div className={a.odds}><h3>EXPECTED RESULT <span>지금 선발로 예상 결과 · 기대 득점 {goals[0].toFixed(2)} : {goals[1].toFixed(2)}</span></h3><div role="img" aria-label={`승 ${odds[0]}%, 무 ${odds[1]}%, 패 ${odds[2]}%`}><i data-k="w" style={{ flexGrow: odds[0] }}><b>승 {odds[0]}%</b></i><i data-k="d" style={{ flexGrow: odds[1] }}><b>무 {odds[1]}%</b></i><i data-k="l" style={{ flexGrow: odds[2] }}><b>패 {odds[2]}%</b></i></div></div> : <p className={n.none}>선발 빈 자리</p>}
        <p className={a.acts}>{live ? <button type="button" className={a.cta} onClick={() => onPlay()}>이어서 보기</button> : can ? <button type="button" className={a.cta} onClick={() => onPlay()} disabled={!full || busyOther}>{busyOther ? "다른 경기 진행 중" : TURN[done] ?? `${done + 1}번째 도전`}</button> : <button type="button" className={a.cta} onClick={() => onPlay(true)} disabled={!fresh3(nm.rep)}>마지막 경기 보기</button>}<button type="button" className={a.sub} onClick={onSquad}>스쿼드 변경</button></p></div>}
    </Full>
  );
}
/** 홈의 띠 — 이번 주 상대의 얼굴 셋과 지금 상태. */
export function NemesisBand({ save, d, onOpen }: { save: Save; d: Data; onOpen: () => void }) {
  const nm = save.nm, done = nm?.games.length ?? 0, won = nm ? beaten(nm) : 0, ids = nm ? nm.foe.xi : (save.xi.filter(Boolean) as string[]), top = ids.flatMap((x) => { const c = d.byId.get(x); return c && c.pos !== "GK" ? [c] : []; }).sort((p, q) => q.ovr - p.ovr).slice(0, 3), live = fresh3(save.live) && save.live.i === NM, word = live ? "이어서 보기" : !nm ? "상대 공개" : won ? "격파 완료" : done < TRIES ? "도전" : "이번 주 종료";
  return <button type="button" className={n.band} data-veil={nm ? undefined : "1"} onClick={onOpen}><span className={n.faces}>{[top[1], top[0], top[2]].filter(Boolean).map((c, i) => <Face key={c.id} club={c.club} league={c.lg} name={c.name} color="#2b323e" size={i === 1 ? 132 : 104} />)}</span><span className={n.say}><small>이번 주 상대 · {md(nm?.wk ?? weekOf(save.day))} – {md(sunday(nm?.wk ?? weekOf(save.day)))}</small><b>THE NEMESIS</b><i>{nm ? `보유 카드로 짠 ${nm.foe.form} · ${STYLE[styleOf(nm.foe.tac).style].ko}` : "지금 선발을 이길 열한 명"}</i><u>{Array.from({ length: TRIES }, (_, i) => { const g = nm?.games[i]; return <s key={i} data-r={g ? (g.gf > g.ga ? "w" : g.gf === g.ga ? "d" : "l") : undefined}>{g ? `${g.gf}–${g.ga}` : i + 1}</s>; })}</u></span><span className={n.cta}><em>{word}</em><Coin n={REWARD[NM].w} plus /></span></button>;
}
/** 스쿼드 화면의 한 줄 — 선발을 바꾸는 대로 이번 주 상대와의 예상 결과. */
export function NemesisLine({ save, d, onOpen }: { save: Save; d: Data; onOpen: () => void }) {
  const { nm, odds } = useNemesis(save, d); if (!open(nm, save.day)) return null;
  return <button type="button" className={n.line} onClick={onOpen}><img src={DARK.crest} alt="" width={30} height={30} /><b>THE NEMESIS <span>남은 도전 {TRIES - nm.games.length}</span></b>{odds ? <em>승 {odds[0]}% <i>무 {odds[1]} · 패 {odds[2]}</i></em> : <em><i>선발 빈 자리</i></em>}</button>;
}
