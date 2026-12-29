"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { mountHolo } from "@/lib/holo";
import { PITY, PRICE } from "@/lib/arena/pack";
import type { Act } from "@/lib/arena/act";
import { LAB, labOn, labSet } from "@/lib/arena/lab";
import { useAccount } from "@/lib/account/client";
import type { Config } from "@/lib/account/types";
import type { Drawn } from "@/lib/arena/store";
import { guest, useSave, type Acct } from "@/lib/arena/useSave";
import { parseNight, type Night } from "@/lib/arena/tonight";
import { parse, type Card, type Data } from "@/lib/arena/types";
import Icon from "../Icon";
import { PeekProvider } from "../PlayerPeek";
import { CrestFilter } from "../v2/kit";
import { AccountBox, TestBar } from "./Account";
import Cards from "./Cards";
import Form, { FormPack, Scouted } from "./Form";
import History from "./History";
import Home, { Move } from "./Home";
import Match from "./Match";
import { Foil, Odds, PackOpen } from "./Pack";
import Squad from "./Squad";
import { NightPlay, NightPractice, NightResult, NightTab, unseen } from "./Tonight";
import { Coin, Crests, Full, Marks, PCard } from "./ui";
import type { Got } from "./card";
import a from "./arena.module.css";
import ac from "./account.module.css";

// ARENA — 분석 사이트와 떨어진 메뉴(주소 /arena). 카드는 사이트 OVR 그대로, 결과는 브라우저가 계산하고 이 기기에만 저장한다.
type Tab = "home" | "tonight" | "form" | "squad" | "packs" | "cards";
const TABS: [Tab, string, string, string][] = [["home", "ARENA", "홈", "trophy"], ["tonight", "TONIGHT", "오늘 밤", "zap"], ["form", "HOT FORM", "주간 베스트", "flame"], ["squad", "SQUAD", "스쿼드", "users"], ["packs", "PACKS", "카드팩", "plus"], ["cards", "CARDS", "보유 카드", "inbox"]];
const read = (): Tab => { const h = window.location.hash.slice(1); return TABS.some((t) => t[0] === h) ? (h as Tab) : "home"; };

export default function Arena({ login = null }: { login?: Config }) {
  const [d, setD] = useState<Data | null>(null), [err, setErr] = useState(false), [tab, setTab] = useState<Tab>("home"), [pack, setPack] = useState<{ xs: Drawn[]; premium: boolean; n: number } | null>(null), [play, setPlay] = useState<number | null>(null), [start, setStart] = useState<Card[] | null>(null), [move, setMove] = useState(false);
  const [night, setNight] = useState<Night | null>(null), [nerr, setNerr] = useState(false), [tn, setTn] = useState<"play" | "result" | "practice" | null>(null), acc = useAccount(login), [who, setWho] = useState(false), [test, setTest] = useState(false), [note, setNote] = useState(""), [hist, setHist] = useState(""), [trio, setTrio] = useState(false), [lab0, setLab0] = useState(false);
  const acct = useMemo<Acct | null | undefined>(() => (acc.state === "wait" ? undefined : acc.state === "in" && acc.me ? { id: acc.me.id, slot: test && acc.me.admin ? "test" : "main", act: (x: Act) => acc.act(test && acc.me!.admin ? "test" : "main", x) } : null), [acc.state, acc.me, acc.act, test]);
  // 로그인 없는 시험 모드(lib/arena/lab.ts) — 운영이 아닌 빌드에서, 아무도 로그인하지 않았을 때만. 로그인하면 계정의 시험용 기록(관리자)이 그대로 맡는다
  const free = acc.state === "off" || acc.state === "out", lab = LAB && lab0 && free, tester = acct?.slot === "test" || lab, swap = (on: boolean) => { labSet(on); setLab0(on); setNote(""); };
  const { save, put, run, ok, err: serr } = useSave(d, night, acct, lab);
  const load = useCallback(() => { setErr(false); fetch("/api/arena").then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((x) => setD(parse(x))).catch(() => setErr(true)); }, []);
  useEffect(() => { load(); setTab(read()); setLab0(labOn()); const f = () => setTab(read()); window.addEventListener("hashchange", f); const off = mountHolo(); return () => { window.removeEventListener("hashchange", f); off(); }; }, [load]);
  // TONIGHT PACK — 경기 정보를 받으면 끝난 경기의 등급부터 확정하고 오늘의 세 라운드를 나눈다. 10분 넘게 떠났다 오면 다시 받는다
  useEffect(() => {
    if (!d) return; let at = 0, on = true; const get = () => { if (Date.now() - at < 6e5) return; at = Date.now(); fetch("/api/tonight").then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((x) => { if (on) { setNight(parseNight(x)); setNerr(false); } }).catch(() => { at = 0; if (on) setNerr(true); }); };
    get(); const vis = () => { if (document.visibilityState === "visible") get(); }; document.addEventListener("visibilitychange", vis); return () => { on = false; document.removeEventListener("visibilitychange", vis); };
  }, [d]);
  // 처음 로그인하면 닉네임·동의 창부터
  useEffect(() => { if (acc.state === "join") setWho(true); if (acc.state !== "in") setTest(false); }, [acc.state]);
  const marks = useMemo(() => { const m = new Map<string, Got>(); for (const p of save?.tn?.picks ?? []) if (!p.grade || !p.seen) m.set(p.trio[p.me].id, { g: "sealed", at: p.trio[p.me].ko }); for (const [id, b] of Object.entries(save?.tn?.best ?? {})) if (!unseen(save?.tn).some((p) => p.trio[p.me].id === id)) m.set(id, { g: b.g, r: b.r, at: b.at }); return m; }, [save?.tn]);
  const seen = useCallback(() => void run({ t: "seen" }), [run]);
  const nt = { n: night, err: nerr, onPlay: () => setTn("play"), onResult: () => setTn("result"), onPractice: () => setTn("practice") };
  const go = useCallback((t: Tab) => { if (t !== read()) window.location.hash = t === "home" ? "" : t; setTab(t); window.scrollTo({ top: 0 }); }, []);
  const xi = useMemo(() => (save && d ? save.xi.map((id) => (id ? d.byId.get(id) ?? null : null)) : []), [save, d]);
  const open = async (premium: boolean) => { const o = await run({ t: "pack", premium }); if (!("err" in o) && o.drawn) setPack((p) => ({ xs: o.drawn!, premium, n: (p?.n ?? 0) + 1 })); };
  const special = async (key: string) => { if (save?.offer?.issue !== key) { const o = await run({ t: "form", issue: key }); if ("err" in o) { setNote(o.err); return; } } setTrio(true); };
  const first = async () => { const o = await run({ t: "begin" }); if ("err" in o) setNote(o.err); else if (o.cards) setStart(o.cards); };
  const full = xi.length === 11 && xi.every(Boolean);
  return (
    <Crests.Provider value={d?.crests ?? {}}><Marks.Provider value={marks}>
      <PeekProvider onOpenPlayer={(club, lg, p) => { window.location.href = `/?${new URLSearchParams({ league: lg, team: club, tab: "player", player: p })}`; }} onOpenTeam={(club, lg) => { window.location.href = `/?${new URLSearchParams({ league: lg, team: club })}`; }}>
        <div className={a.arena}>
          <CrestFilter /><div className={a.sky} aria-hidden="true" />
          <header className={a.head}><a className={a.home} href="/" aria-label="SCOUT.AI로 돌아가기">‹ <span>SCOUT.AI</span></a><strong>ARENA</strong>
            {save && <nav aria-label="ARENA 메뉴">{TABS.map(([k, en, ko, icon]) => <button key={k} type="button" onClick={() => go(k)} aria-current={tab === k ? "page" : undefined}><Icon name={icon} size={20} color="currentColor" /><b>{en === "ARENA" ? "HOME" : en}</b><span>{ko}</span>{k === "packs" && !save.free && <i aria-label="무료 팩 도착" />}{k === "tonight" && unseen(save.tn).length > 0 && <i aria-label="등급 확정" />}</button>)}</nav>}
            {LAB && free && <button type="button" className={ac.lab} aria-pressed={lab} onClick={() => swap(!lab)}><b>TEST MODE</b><span>{lab ? "켜짐 · 끝내기" : "시험용 기록"}</span></button>}
            {acc.state !== "off" && <button type="button" className={ac.who} data-new={acc.state === "join" ? "1" : undefined} onClick={() => setWho(true)}>{acc.me ? acc.me.nick : acc.state === "wait" ? "확인 중" : "로그인"}</button>}{save && <Coin n={tester ? Infinity : save.coins} />}</header>
          <main className={a.main}>
            {tester && d && <TestBar run={run} d={d} save={save ?? null} onEnd={() => (lab ? swap(false) : setTest(false))} />}
            {(serr || note) && <p className={a.warn} role="alert">{serr || note}</p>}
            {!ok && <p className={a.warn} role="alert">이 브라우저는 기록을 저장할 수 없음. 비공개 창이거나 저장 공간이 가득 찬 상태</p>}
            {err ? <div className={a.wait}><p>선수 카드를 받지 못한 상태</p><button type="button" className={a.cta} onClick={load}>다시 받기</button></div>
              : !d || save === undefined ? <div className={a.wait} aria-busy="true"><Foil kind="daily" /><p>선수 카드 준비 중</p></div>
              : !save ? <section className={a.intro}>
                  <div className={a.fan} aria-hidden="true">{["elite", "gold", "silver"].map((t, i) => { const c = d.cards.filter((x) => (i === 0 ? x.ovr >= 90 : i === 1 ? x.ovr >= 86 && x.ovr < 90 : x.ovr >= 82 && x.ovr < 86))[i * 3]; return c ? <span key={t}><PCard c={c} /></span> : null; })}</div>
                  <div><h1>ARENA</h1><p>실제 선수 카드로 짜는 열한 명</p><ul><li><b>18</b>처음 받는 선수</li><li><b>1</b>매일 무료 팩</li><li><b>3</b>하루 경기</li></ul><button type="button" className={a.cta} onClick={first}>STARTER PACK 받기</button><button type="button" className={a.link} onClick={() => setMove(true)}>기록 코드로 이어하기</button><small>{d.cards.length.toLocaleString()}명 · OVR은 SCOUT.AI 값 그대로 · 결제 없음</small></div></section>
              : tab === "tonight" ? <NightTab save={save} d={d} {...nt} />
              : tab === "form" ? <Form save={save} d={d} run={run} onHistory={setHist} onPack={(k) => void special(k)} />
              : tab === "squad" ? <Squad save={save} run={run} d={d} />
              : tab === "cards" ? <Cards save={save} d={d} onHistory={setHist} />
              : tab === "packs" ? <div className={a.packs}><header><h2>PACKS <span>코인은 경기로만 획득</span><Odds /></h2></header><ul>
                  <li><Foil kind="daily" /><div><b>DAILY PACK</b><p>매일 자정 하나 · 5장</p><button type="button" className={a.cta} disabled={save.free} onClick={() => open(false)}>{save.free ? "내일 다시 도착" : "무료 개봉"}</button></div></li>
                  <li><Foil kind="star" /><div><b>STAR PACK</b><p>82 이상 한 장 확정 · 5장</p><button type="button" className={a.cta} disabled={save.coins < PRICE} onClick={() => open(true)}><Coin n={PRICE} /> 개봉</button><small>86 이상 확정까지 {PITY - save.miss}팩</small></div></li></ul></div>
              : <Home save={save} run={run} onMove={() => setMove(true)} d={d} xi={xi} go={go} onPack={open} onPlay={setPlay} night={nt} />}
          </main>
          {start && <Full label="처음 받은 카드" className={a.open} onClose={() => setStart(null)}><div className={a.sum} data-start="1"><h2>STARTER PACK <span>카드 {start.length}장 · 최고 전력으로 자동 구성</span></h2><ul>{[...start].reverse().map((c, i) => <li key={c.id} style={{ "--i": start.length - i } as React.CSSProperties}><PCard c={c} /></li>)}</ul><p><button type="button" className={a.cta} onClick={() => setStart(null)}>ARENA 입장</button></p></div></Full>}
          {pack && save && <PackOpen key={pack.n} drawn={pack.xs} premium={pack.premium} coins={save.coins} onClose={() => setPack(null)} onAgain={() => open(true)} />}
          {play != null && save && d && (full || save.live) && <Match key={`${save.day}-${play}`} save={save} run={run} d={d} i={play} xi={xi as Card[]} onClose={() => setPlay(null)} onSquad={() => { setPlay(null); go("squad"); }} />}
          {tn === "play" && save && d && <NightPlay save={save} run={run} d={d} onClose={() => setTn(null)} />}
          {tn === "result" && save && d && <NightResult picks={unseen(save.tn)} d={d} onSeen={seen} onClose={() => setTn(null)} />}
          {tn === "practice" && night && d && <NightPractice n={night} d={d} onClose={() => setTn(null)} />}
          {trio && save && d && <FormPack save={save} d={d} run={run} onClose={() => setTrio(false)} />}
          {!trio && !pack && !tn && play == null && save?.gift?.length && d ? <Scouted save={save} d={d} run={run} /> : null}
          {hist && save && d && <History pid={hist} save={save} d={d} onClose={() => setHist("")} />}
          {move && d && <Move save={lab ? undefined : save ?? undefined} put={acct ? undefined : put} onClose={() => setMove(false)} />}
          {who && <AccountBox acc={acc} local={guest()} test={test} setTest={setTest} onClose={() => setWho(false)} />}
        </div>
      </PeekProvider>
    </Marks.Provider></Crests.Provider>
  );
}
