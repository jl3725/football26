"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { CUTS, deedKo, emptyTN, facts, GRADES, gradeInfo, gradeKo, gradeOf, HINTS, kick, left, lineIn, LINES, MIN_PLAY, NIGHT_ODDS, one, PACK_AWAY, practice, ROUNDS, stage, tally, when, why, WIN, type Line, type Night, type Pick, type Res, type Seal, type TN } from "@/lib/arena/tonight";
import type { Save } from "@/lib/arena/store";
import type { Run } from "@/lib/arena/useSave";
import { fresh } from "@/lib/arena/rng";
import { TIERS, type Card, type Data } from "@/lib/arena/types";
import { play } from "@/lib/arena/sfx";
import { sweep } from "@/lib/holo";
import { getGoalScenes, type GoalRec } from "@/lib/goalScene";
import { surname } from "@/lib/names";
import { foldName } from "@/lib/api";
import { still } from "@/lib/motion";
import Info from "../Info";
import { clubBg } from "../player/format";
import GoalScene from "../schedule/GoalScene";
import { SCENE_NOTE } from "../schedule/GoalReel";
import gs from "../schedule/goalScene.module.css";
import Fx, { FX_IN } from "./Fx";
import { PackIntro } from "./Pack";
import { Coin, Crest, Full, PCard, useCrest } from "./ui";
import a from "./arena.module.css";
import t from "./tonight.module.css";

// TONIGHT PACK 화면 — 가린 세 장 → 한 장 고르기 → 봉인 → 실제 경기 뒤 등급 공개. 규칙은 lib/arena/tonight.ts.
const vsWord = { w: "AI 상대 승리", d: "AI와 동률", l: "AI 승리" } as const;
/** 지금 — 화면을 켜 둔 채 자정이나 킥오프가 지나도 '오늘 밤'이 거짓말이 되지 않게 가끔 다시 본다. */
export function useNow(ms = 3e4) { const [x, setX] = useState(() => Date.now()); useEffect(() => { const k = setInterval(() => setX(Date.now()), ms); return () => clearInterval(k); }, [ms]); return x; }
const cut = (g: number, l: Line) => (g < 4 ? `${CUTS[l][g].toFixed(1)}+` : `${CUTS[l][3].toFixed(1)} 미만`);
export const NightInfo = () => (
  <Info label="등급 기준과 확률" wide><p>곧 경기하는 선수 셋 중 한 명 선택. 이름은 고른 뒤 공개, 등급은 그 선수가 {MIN_PLAY}분 이상 뛴 첫 경기의 평점으로 확정</p>
    <ul>{GRADES.map((g) => <li key={g.key}>{g.en} — {g.rule} · 고른 카드 100장 중 {g.p < 10 ? g.p : Math.round(g.p)}장 · {g.coin}코인</li>)}</ul>
    <p>포지션마다 평점이 나오는 폭이 달라 기준도 따로(HISTORIC / PHENOMENAL / ON FIRE)</p>
    <ul>{(["ATT", "MID", "DEF", "GK"] as const).map((l) => <li key={l}>{LINES[l]} — {CUTS[l].slice(0, 3).map((x) => x.toFixed(1)).join(" / ")}</li>)}</ul>
    <p>등급은 카드 겉모습과 코인에만 반영, OVR은 분석 화면 값 그대로. 클럽 경기만 집계, 대표팀 경기 제외. 결장이나 {MIN_PLAY}분 미만 출전이면 다음 경기까지 봉인 유지, 열흘 동안 출전이 없으면 BASE(휴식기·평점 집계 지연은 제외). AI 카드보다 평점이 높거나 AI 카드가 결장이면 {WIN}코인 추가</p>
    <p>확률은 26/27 시즌 경기를 되돌려 무작위로 골랐을 때의 값(결장 포함). 평점은 365Scores·Sofascore 등 여러 출처의 평균, 소수 한 자리로 비교. AI 선택은 시즌 평점·홈·전력 차로 계산한 예상 평점 1위. 후보 구성은 {TIERS.map((x) => `${x.ko} ${NIGHT_ODDS[x.key]}%`).join(" · ")}</p></Info>
);
/** 메뉴의 말 — 오늘 밤 경기가 있으면 TONIGHT, 아니면 MATCHDAY 와 그 날짜. */
export function NightWord({ tn, n }: { tn?: TN; n: Night | null }) { const s = stage(tn, n, useNow()); return <><b>{s.pack.split(" ")[0]}</b><span>{s.k === "news" ? "등급 도착" : s.w?.sm ?? "다음 경기"}</span></>; }
/** 등급 사다리 — 고르기 전에 이 라운드의 기준을. 수비 라운드에 골키퍼가 섞이면 골키퍼 기준도. */
function Ladder({ line, gk, on }: { line: Line; gk?: boolean; on?: string }) {
  return <ol className={t.ladder} aria-label={`${LINES[line]} 등급 기준`}>{GRADES.map((g, i) => <li key={g.key} data-g={g.key} data-on={on === g.key ? "1" : undefined}><b>{g.en}</b><span>{cut(i, line)}{i === 0 && <i>또는 3골</i>}</span>{gk && i < 3 && <span data-gk="1">GK {cut(i, "GK")}</span>}<Coin n={g.coin} plus /></li>)}</ol>;
}
const Ghost = () => <svg className={t.ghost} viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="33" r="17" /><path d="M12 100c1-28 17-42 38-42s37 14 38 42z" /></svg>;

/** 가린 카드 — 자리·나이·홈/원정·킥오프와 힌트 막대 넷. 정확한 값은 보여 주지 않는다. */
function Blind({ s, c, line }: { s: Seal; c: Card; line: string }) {
  const k = kick(s.ko);
  return <span className={t.blind}><span className={t.bt}><b>{c.pos}</b><i>{c.age ? `${c.age}세` : ""}</i></span><Ghost /><em className={t.q} aria-hidden="true">?</em>
    <span className={t.hints}>{HINTS(line).map(([en, ko], i) => <span key={en} aria-label={`${ko} ${s.hint[i] ? `5단계 중 ${s.hint[i]}` : "정보 없음"}`}><i>{ko}</i><u>{[1, 2, 3, 4, 5].map((n) => <s key={n} data-on={n <= s.hint[i] ? s.hint[i] : undefined} />)}</u></span>)}</span>
    <span className={t.bf}>{s.home ? "홈" : "원정"} · {k.d} {k.t}</span></span>;
}
type Show = { trio: Seal[]; round: number; me: number | null; ai: number; open: boolean; res?: (Res | null)[] };
/** 세 장 — 고르기 전에는 가린 카드, 고르면 셋 다 뒤집힌다. */
function Board({ d, v, sel, onSel }: { d: Data; v: Show; sel: number | null; onSel: (i: number) => void }) {
  return (
    <ul className={t.board} data-open={v.open ? "1" : undefined}>{v.trio.map((s, i) => { const c = d.byId.get(s.id); if (!c) return null; const mine = v.open && v.me === i, r = v.res?.[i], ln = lineIn(v.round, c); return (
      <li key={s.id} data-sel={sel === i && !v.open ? "1" : undefined} data-me={mine ? "1" : undefined} style={{ "--i": i } as CSSProperties}>
        <button type="button" onClick={() => onSel(i)} disabled={v.open} aria-pressed={sel === i} aria-label={v.open ? c.name : `${i + 1}번 카드 · ${c.pos} · ${s.home ? "홈" : "원정"}`}>
          <span className={t.turn}><span><Blind s={s} c={c} line={ROUNDS[v.round].key} /></span><span ref={(e) => { if (mine && e && !e.dataset.lit) { e.dataset.lit = "1"; setTimeout(() => sweep(e.querySelector<HTMLElement>("[data-holo]")), 700); } }}>{v.open && <PCard c={c} g={r ? gradeOf(r.r, r.g, ln) : mine ? "sealed" : null} r={r?.r} />}</span></span></button>
        <span className={t.who}>{mine && <em data-k="me">MY PICK</em>}{v.open && v.ai === i && <em data-k="ai">AI PICK</em>}{!v.open && sel === i && <em data-k="me">선택</em>}</span>
        {v.open && <p><b>{c.name}</b><i>{c.club}</i>{r ? <span><strong>{r.r.toFixed(1)}</strong>{[`${r.min}분`, deedKo(r, ln, s.home)].filter(Boolean).join(" · ")}</span> : v.res ? <span>출전 기록 없음</span> : <span>예상 {s.exp.toFixed(2)}</span>}</p>}
      </li>); })}</ul>
  );
}

/** 오늘의 세 라운드 고르기 — 켜 둔 채 킥오프가 지나면 그 자리에서 새 후보로. */
export function NightPlay({ save, run, d, onClose }: { save: Save; run: Run; d: Data; onClose: () => void }) {
  const tn = save.tn ?? emptyTN, todo = left(tn), [i, setI] = useState(todo[0] ?? 0), [sel, setSel] = useState<number | null>(null), [end, setEnd] = useState(false), [msg, setMsg] = useState(""), [pre, setPre] = useState(() => !still() && todo.length > 0), shut = useCallback(() => setPre(false), []), now = useNow(15e3);
  const pick = tn.picks.find((p) => p.day === tn.day && p.round === i), trio = pick?.trio ?? tn.offers[i], r = ROUNDS[i], next = todo.find((x) => x !== i), mine = tn.picks.filter((p) => p.day === tn.day);
  const w = trio && when(trio.map((s) => s.ko), now), all = when(mine.map((p) => p.trio[p.me].ko), now), gone = !pick && !!trio?.some((s) => Date.parse(s.ko) <= now), whole = when(todo.flatMap((x) => tn.offers[x]!.map((s) => s.ko)), now) ?? w ?? all, pack = whole?.pack ?? PACK_AWAY;      // 이름은 남은 라운드 전체로 — 메뉴와 봉투가 다른 말을 하지 않게
  useEffect(() => { if (gone) void run({ t: "sync" }).then(() => { setSel(null); setMsg("경기 시작으로 새 후보"); }); }, [gone, run]);
  const take = async () => { if (sel == null) return; setMsg(""); const o = await run({ t: "choose", round: i, me: sel }); if ("err" in o) { setSel(null); setMsg(o.err); } else play("seal"); };
  if (end || !trio) return (
    <Full label="오늘의 선택" onClose={onClose} className={`${a.open} ${t.night}`}><div className={t.done}><h2>{mine.length ? "SEALED" : "NO MATCH"} <span>{mine.length ? `오늘의 카드 ${mine.length}장 봉인` : "지금 고를 수 있는 경기 없음"}</span></h2>
      <ul>{mine.map((p) => <Slot key={p.round} p={p} d={d} big />)}</ul>{all && <p>{all.ko} 경기 · 끝나고 평점이 모이면 등급 공개, 보통 다음 날 아침</p>}<button type="button" className={a.cta} onClick={onClose}>확인</button></div></Full>);
  return (
    <Full label={pack} onClose={onClose} className={`${a.open} ${t.night}`}>
      <button type="button" className={a.skip} onClick={onClose}>닫기</button>
      {pre && <><div {...envelope(pack)}><PackIntro kind="tonight" onEnd={shut} /></div>{whole && <p className={t.date}><b>{whole.en}</b>{whole.ko} 경기</p>}</>}
      <div className={t.play} key={i}><header><small>ROUND {i + 1} / {ROUNDS.length}{w ? ` · ${w.ko} 경기` : ""}</small><h2>{r.en} <span>{r.ko}</span></h2><p>{msg ? msg : pick ? (pick.me === pick.ai ? "AI와 같은 선택" : `AI의 이유 — ${why(trio[pick.ai], r.key)}`) : "셋 중 평점이 가장 높을 선수"}</p></header>
        <Ladder line={r.key} gk={trio.some((s) => lineIn(i, d.byId.get(s.id)) === "GK")} />
        {!pre && <Board d={d} v={{ trio, round: i, me: pick?.me ?? null, ai: pick?.ai ?? -1, open: !!pick }} sel={sel} onSel={setSel} />}
        <footer>{!pick ? <button type="button" className={a.cta} disabled={sel == null} onClick={take}>{sel == null ? "카드 선택" : "이 카드로 결정"}</button>
          : next != null ? <button type="button" className={a.cta} onClick={() => { setSel(null); setI(next); }}>다음 라운드</button> : <button type="button" className={a.cta} onClick={() => setEnd(true)}>봉인 완료</button>}</footer></div>
    </Full>
  );
}
/** 지난 경기로 연습 — 고르면 결과가 바로 나온다. 코인·전적 없음. */
export function NightPractice({ n, d, onClose }: { n: Night; d: Data; onClose: () => void }) {
  const [seed, setSeed] = useState(() => Math.floor(fresh()() * 1e9)), q = useMemo(() => practice(n, d, seed), [n, d, seed]), [sel, setSel] = useState<number | null>(null), [me, setMe] = useState<number | null>(null), [rec, setRec] = useState({ n: 0, me: 0, ai: 0 });
  if (!q) return <Full label="연습" onClose={onClose} className={`${a.open} ${t.night}`}><div className={t.done}><p>연습할 지난 경기 없음</p><button type="button" className={a.cta} onClick={onClose}>확인</button></div></Full>;
  const { trio, ai, res } = q.pick, r = ROUNDS[q.pick.round], top = Math.max(...res!.map((x) => (x ? one(x.r) : 0))), won = (i: number) => one(res![i]?.r ?? 0) === top, k = kick(`${q.day}T12:00Z`);
  const go = () => { if (sel == null) return; setMe(sel); setRec((x) => ({ n: x.n + 1, me: x.me + +won(sel), ai: x.ai + +won(ai) })); };
  return (
    <Full label="지난 경기로 연습" onClose={onClose} className={`${a.open} ${t.night}`}><button type="button" className={a.skip} onClick={onClose}>닫기</button>
      <div className={t.play} key={seed}><header><small>REWIND · {k.d}({k.wd}) 경기</small><h2>{r.en} <span>{r.ko}</span></h2><p>{me == null ? "그날 가장 높은 평점을 받은 선수" : won(me) ? (won(ai) ? "나와 AI 모두 적중" : "적중 · AI는 다른 선수") : won(ai) ? "AI 적중" : "나와 AI 모두 빗나감"}</p></header>
        <Ladder line={r.key} gk={trio.some((s) => lineIn(q.pick.round, d.byId.get(s.id)) === "GK")} />
        <Board d={d} v={{ trio, round: q.pick.round, me, ai, open: me != null, res }} sel={sel} onSel={setSel} />
        <footer>{me == null ? <button type="button" className={a.cta} disabled={sel == null} onClick={go}>{sel == null ? "카드 선택" : "결과 보기"}</button> : <button type="button" className={a.cta} onClick={() => { setSel(null); setMe(null); setSeed(Math.floor(fresh()() * 1e9)); }}>다음 문제</button>}
          <span className={t.tally}>{rec.n ? <>적중 <b>{rec.me}</b> · AI <b>{rec.ai}</b> / {rec.n}문제</> : "연습은 코인·전적 없음"}</span></footer></div></Full>
  );
}

/** 0 에서 v 까지 — 소수 자리 고정. */
function Count({ v, fix = 0, on }: { v: number; fix?: number; on: boolean }) {
  const [x, setX] = useState(still() ? v : 0);
  useEffect(() => { if (!on || still()) { if (on) setX(v); return; } let raf = 0; const t0 = performance.now(), f = (n: number) => { const k = Math.min(1, (n - t0) / 900); setX(v * (1 - (1 - k) ** 3)); if (k < 1) raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f); return () => cancelAnimationFrame(raf); }, [v, on]);
  return <>{on ? x.toFixed(fix) : "–"}</>;
}
/** 그 선수의 골 장면 — 경기 기록(ESPN)에서. */
function Goals({ r, c }: { r: Res; c: Card }) {
  const [xs, setXs] = useState<GoalRec[] | null>(null), [i, setI] = useState(0), [n, setN] = useState(0), opp = c.club === r.h ? r.a : r.h, [, col] = useCrest(c.club), [, oc] = useCrest(opp);
  useEffect(() => { let on = true; getGoalScenes(r.eid).then((x) => { if (on) setXs(x.filter((g) => foldName(g.scorer).includes(foldName(surname(c.name))))); }).catch(() => on && setXs([])); return () => { on = false; }; }, [r.eid, c.name]);
  if (!xs) return <p className={t.wait}>골 장면 불러오는 중</p>; if (!xs.length) return <p className={t.wait}>이 경기는 골 장면 기록 없음</p>;
  const g = xs[Math.min(i, xs.length - 1)];
  return <div className={t.goal}><div className={gs.stage}><GoalScene key={`${i}-${n}`} rec={g} wing={0} att={{ team: c.club, league: c.lg, color: clubBg(col) }} def={{ team: opp, league: null, color: clubBg(oc) }} keeper="" paused={false} onGoal={() => {}} onEnd={() => {}} /></div>
    <p>{xs.map((x, k) => <button key={k} type="button" className={a.sub} aria-pressed={k === i} onClick={() => { setI(k); setN((q) => q + 1); }}>{x.minute.replace(/[′']/g, "")}′ 골</button>)}<Info label="골 장면 기준">{SCENE_NOTE}</Info></p></div>;
}
function Match({ r }: { r: Res }) { const [h] = useCrest(r.h), [w] = useCrest(r.a); return <span className={t.match}><b>{r.h}</b><Crest src={h} name={r.h} size={30} /><strong>{r.hs}–{r.as}</strong><Crest src={w} name={r.a} size={30} /><b>{r.a}</b></span>; }

/** 결과 공개 — 봉인 카드 → 경기 점수 → 기록 → 등급. 한 장씩, 등급까지 본 카드만 기록(LOG)에 남긴다. */
export function NightResult({ picks, d, onSeen, onClose }: { picks: Pick[]; d: Data; onSeen: (p: Pick) => void; onClose: () => void }) {
  const [xs] = useState(picks), [i, setI] = useState(0), [step, setStep] = useState(still() ? 3 : 0), [goal, setGoal] = useState(false), p = xs[i], c = p && d.byId.get(p.trio[p.me].id), r = p?.res?.[p.me] ?? null, last = i >= xs.length - 1;
  const box = useRef<HTMLDivElement>(null), told = useRef(-1); useEffect(() => { if (step >= 3 && told.current !== i) { told.current = i; onSeen(p); if (p?.grade === "base") play("flip"); } }, [step, i, onSeen]);                     // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (step >= 3) return; const k = setTimeout(() => setStep(step + 1), [700, 900, 1250][step]); return () => clearTimeout(k); }, [step, i]);
  const next = useCallback(() => { if (last) onClose(); else { setGoal(false); setStep(still() ? 3 : 0); setI(i + 1); } }, [i, last, onClose]);
  if (!p || !c) return null;
  const g = gradeInfo(p.grade!), rd = ROUNDS[p.round], ln = lineIn(p.round, c), fx = g.key === "base" ? null : g.key, at = fx && !still() ? FX_IN[fx] : 0;
  return (
    <Full label="경기 결과 공개" onClose={onClose} className={`${a.open} ${t.night}`}>
      <button type="button" className={a.skip} onClick={() => (step < 3 ? setStep(3) : onClose())}>{step < 3 ? "건너뛰기" : "닫기"}</button>
      <div className={t.reveal} data-step={step} data-g={step >= 3 ? g.key : undefined} style={{ "--in": `${at}ms` } as CSSProperties} key={i}>
        <div className={t.rc} ref={box}><span className={t.turn} data-on={step >= 3 ? "1" : undefined}><span><PCard c={c} g="sealed" /></span><span ref={(e) => { if (step >= 3 && e && !e.dataset.lit) { e.dataset.lit = "1"; setTimeout(() => sweep(e.querySelector<HTMLElement>("[data-holo]")), 520 + at); } }}><PCard c={c} g={p.grade} r={r?.r} /></span></span></div>
        {step >= 3 && fx && <Fx kind={fx} card={box} />}
        <div className={t.rt}>
          <small>{rd.en} · {kick(p.trio[p.me].ko).d} {kick(p.trio[p.me].ko).t} 킥오프{xs.length > 1 ? ` · 카드 ${i + 1}/${xs.length}` : ""}</small><h2>{c.name}</h2>
          {r ? <Match r={r} /> : <span className={t.match}>열흘 동안 출전 기록 없음</span>}
          {r && <dl><div><dt>출전</dt><dd><Count v={r.min} on={step >= 1} />′</dd></div>{facts(r, ln, p.trio[p.me].home).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{typeof v === "number" ? <Count v={v} on={step >= 1} /> : step >= 1 ? v : "–"}</dd></div>)}<div data-big="1"><dt>평점</dt><dd><Count v={one(r.r)} fix={1} on={step >= 2} /></dd></div></dl>}
          <p className={t.gr} data-on={step >= 3 ? "1" : undefined}><b>{g.en}</b><i>{gradeKo(g.key, r)}{r && r.g < 3 ? ` · ${LINES[ln]} ${cut(GRADES.indexOf(g), ln)}` : ""}</i><Coin n={p.coin ?? 0} plus /></p>
          {step >= 3 && r && <Trio p={p} d={d} />}
          {goal && r && <Goals r={r} c={c} />}
          <footer>{r && r.g > 0 && !goal && step >= 3 && <button type="button" className={a.sub} onClick={() => setGoal(true)}>골 장면 보기</button>}<button type="button" className={a.cta} onClick={() => (step < 3 ? setStep(3) : next())}>{step < 3 ? "바로 공개" : last ? "확인" : "다음 카드"}</button></footer>
        </div>
      </div>
    </Full>
  );
}
/** 셋의 실제 평점 — 내 선택·AI 선택·놓친 카드. */
function Trio({ p, d }: { p: Pick; d: Data }) {
  return <div className={t.trio}>{p.vs ? <em data-k={p.vs}>{vsWord[p.vs]}{p.vs === "w" && !p.res?.[p.ai] ? " · AI 카드 결장" : ""}</em> : <em>{p.me === p.ai ? "AI와 같은 선택" : "AI 카드 기록 없음 · 비교 제외"}</em>}<ul>{p.trio.map((s, i) => { const c = d.byId.get(s.id), r = p.res?.[i]; return c ? <li key={s.id} data-me={i === p.me ? "1" : undefined}><span>{i === p.me ? "MY PICK" : i === p.ai ? "AI PICK" : "놓친 카드"}</span><b>{surname(c.name)}</b><strong>{r ? r.r.toFixed(1) : "–"}</strong></li> : null; })}</ul></div>;
}

/** 봉인 카드 한 칸 — 고르기 전이면 빈 칸. */
export function Slot({ p, d, i, big, ready }: { p?: Pick; d: Data; i?: number; big?: boolean; ready?: boolean }) {
  const s = p?.trio[p.me], c = s && d.byId.get(s.id), k = s && kick(s.ko), r = p?.res?.[p.me], rd = ROUNDS[p?.round ?? i ?? 0];
  return <li className={t.slot} data-big={big ? "1" : undefined} data-empty={c ? undefined : "1"}>{c && p ? <><PCard c={c} g={p.grade ?? "sealed"} r={r?.r} quiet={!big} /><span><b>{surname(c.name)}</b><i>{ready ? "등급 도착" : p.grade ? gradeInfo(p.grade).en : Date.parse(s.ko) < Date.now() ? "경기 결과 대기" : `${k!.d} ${k!.t}`}</i></span></>
    : <><span className={t.empty}><Ghost /><b>{rd.en}</b></span><span><b>{rd.ko}</b><i>선택 전</i></span></>}</li>;
}
/** 봉투 그림을 감싸는 자리에 — 오늘 밤 경기가 아니면 봉투의 이름을 MATCHDAY 로. */
export const envelope = (pack: string, also = "") => (pack.startsWith("TONIGHT") ? { className: also } : { className: `${also} ${t.env}`.trim(), style: { "--pk": `"${pack.split(" ")[0]}"` } as CSSProperties });
export const today3 = (tn: TN) => ROUNDS.map((_, i) => tn.picks.find((p) => p.day === tn.day && p.round === i));
export const unseen = (tn?: TN) => (tn?.picks ?? []).filter((p) => p.grade && !p.seen);

/** 홈의 한 줄 — 결과 도착 > 고를 것 남음 > 봉인 완료. */
export function NightBand({ save, d, n, err, onPlay, onResult, onPractice, go }: { save: Save; d: Data; n: Night | null; err: boolean; onPlay: () => void; onResult: () => void; onPractice: () => void; go: () => void }) {
  const tn = save.tn ?? emptyTN, news = unseen(tn), todo = left(tn), three = today3(tn), wait = tn.picks.filter((p) => !p.grade).length, did = three.some(Boolean), s = stage(tn, n, useNow()), on = s.w?.ko;
  return (
    <section className={t.band} data-news={news.length ? "1" : undefined} aria-label={s.pack}>
      <div><small>{news.length ? "MORNING REPORT" : s.w ? <>{s.w.en} <span>{on}{s.games ? ` · ${s.games}경기` : " 경기"}</span></> : "MATCHDAY"}</small><h2>{s.pack} <NightInfo /></h2>
        <p>{err ? "경기 정보를 받지 못한 상태" : !n ? "경기 일정 확인 중" : news.length ? `봉인 카드 ${news.length}장의 등급 확정` : todo.length ? "카드는 지금, 등급은 실제 경기 뒤 확정" : wait ? `봉인 카드 ${wait}장 · ${s.live === wait ? "경기 결과 대기" : `${on} 경기 뒤 등급 공개`}` : did ? "오늘 선택 완료 · 새 세 장은 내일" : on ? `다음 경기 ${on} · ${n.cards.length ? "세 장을 채울 후보 부족" : "사흘 전부터 선택 가능"}` : "예정된 경기 없음"}</p>
        <span>{news.length ? <button type="button" className={a.cta} onClick={onResult}>등급 확인</button> : n && todo.length ? <button type="button" className={a.cta} onClick={onPlay}>{todo.length === ROUNDS.length ? "카드 고르기" : `이어서 고르기 ${todo.length}장`}</button> : n ? <button type="button" className={a.cta} onClick={onPractice}>지난 경기로 연습</button> : null}<button type="button" className={a.link} onClick={go}>전적 보기</button></span></div>
      <ul>{(news.length ? news.slice(0, 3).map((p) => ({ ...p, grade: undefined, res: undefined })) : three).map((p, i) => <Slot key={i} p={p} i={i} d={d} ready={news.length > 0} />)}</ul>
    </section>
  );
}
/** TONIGHT 탭 — 고를 세 장, AI 와의 전적, 등급별 수, 지난 기록. */
export function NightTab({ save, d, n, onPlay, onResult, onPractice, ...rest }: { save: Save; d: Data; n: Night | null; err: boolean; onPlay: () => void; onResult: () => void; onPractice: () => void }) {
  const tn = save.tn ?? emptyTN, news = unseen(tn), past = [...tn.picks].filter((p) => p.grade && p.seen).reverse(), hid = (k: "w" | "d" | "l") => tn.vs[k] - news.filter((p) => p.vs === k).length, vs = { w: hid("w"), d: hid("d"), l: hid("l") }, all = vs.w + vs.d + vs.l, sum = tally(tn), got = (g: string) => (sum.count[g as "base"] ?? 0) - news.filter((p) => p.grade === g && !p.none).length, [m, setM] = useState(12);
  return (
    <div className={t.tab}>
      <NightBand save={save} d={d} n={n} onPlay={onPlay} onResult={onResult} onPractice={onPractice} go={() => document.getElementById("tn-log")?.scrollIntoView({ behavior: "smooth" })} {...rest} />
      <div className={a.duo}>
        <section className={a.block}><header><h2>VS AI <span>같은 세 장에서 누구의 카드가 더 빛났나</span></h2></header>
          <dl className={a.season}><div><dt>승</dt><dd>{vs.w}</dd></div><div><dt>무</dt><dd>{vs.d}</dd></div><div><dt>패</dt><dd>{vs.l}</dd></div><div><dt>승률</dt><dd>{all ? `${Math.round((vs.w / all) * 100)}%` : "–"}</dd></div></dl>
          <p className={t.note}>{all < 30 ? `${all}번 대결 · 30번은 넘어야 운과 구분 가능` : "AI와 다른 카드를 고른 대결만 집계"}</p></section>
        <section className={a.block}><header><h2>GRADES <span>지금까지 받은 등급</span></h2></header>
          <ul className={t.shelf}>{GRADES.map((g) => <li key={g.key} data-g={g.key}><b>{got(g.key)}</b><span>{g.en}</span><i>{g.cut}</i></li>)}</ul></section>
      </div>
      <section className={a.block} id="tn-log"><header><h2>LOG <span>고른 카드의 실제 경기</span></h2><button type="button" className={a.sub} onClick={onPractice} disabled={!n}>지난 경기로 연습</button></header>
        {news.length > 0 && <ul className={t.log}>{news.map((p) => { const s = p.trio[p.me], c = d.byId.get(s.id), k = kick(s.ko); return c ? <li key={`${p.day}-${p.round}`} data-wait="1"><span className={t.lc}><PCard c={c} g="sealed" quiet /></span><span><b>{c.name}</b><i>{k.d} 경기 종료 · 등급 확정</i></span><button type="button" className={a.sub} onClick={onResult}>등급 확인</button></li> : null; })}</ul>}
        {past.length ? <ul className={t.log}>{past.slice(0, m).map((p) => { const s = p.trio[p.me], c = d.byId.get(s.id), r = p.res?.[p.me], x = p.res?.[p.ai], ac = d.byId.get(p.trio[p.ai].id); return c ? <li key={`${p.day}-${p.round}`}><span className={t.lc}><PCard c={c} g={p.grade} quiet /></span><span><b>{c.name}</b><i>{r ? [`${r.h} ${r.hs}–${r.as} ${r.a}`, deedKo(r, lineIn(p.round, c), s.home)].filter(Boolean).join(" · ") : "출전 기록 없음"}</i></span><strong data-g={p.grade}>{gradeInfo(p.grade!).en}<i>{r ? r.r.toFixed(1) : ""}</i></strong><span className={t.la}>{p.me === p.ai ? "AI와 같은 선택" : `AI ${ac ? surname(ac.name) : ""} ${x ? x.r.toFixed(1) : p.vs ? "결장" : "기록 없음"}`}<em data-k={p.vs}>{p.vs === "w" ? "승" : p.vs === "l" ? "패" : p.vs === "d" ? "무" : "–"}</em></span><Coin n={p.coin ?? 0} plus /></li> : null; })}</ul>
          : news.length ? null : <p className={a.none}>아직 확정된 카드 없음 · 지난 경기 연습으로 규칙 확인 가능</p>}
        {past.length > m && <button type="button" className={a.sub} onClick={() => setM(m + 12)}>더 보기</button>}</section>
    </div>
  );
}
