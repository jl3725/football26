"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { play as beep, setSound, soundOn } from "@/lib/arena/sfx";
import { mountHolo } from "@/lib/holo";
import type { Act } from "@/lib/arena/act";
import { prints } from "@/lib/arena/copies";
import { LAB, labDoor, labOn, labSet, slotOf } from "@/lib/arena/lab";
import { useAccount } from "@/lib/account/client";
import type { Config } from "@/lib/account/types";
import { answered, call, outside, REST, squadIds, within } from "@/lib/arena/men";
import { NM } from "@/lib/arena/rivals";
import { fresh3, LATE, rivalAt, type Drawn } from "@/lib/arena/store";
import { guest, keep, useSave, type Acct } from "@/lib/arena/useSave";
import { behind, parseNight, withOld, type Night, type Pick } from "@/lib/arena/tonight";
import { parse, type Card, type Data, type Sp } from "@/lib/arena/types";
import Icon from "../Icon";
import { PeekProvider } from "../PlayerPeek";
import { CrestFilter } from "../v2/kit";
import { AccountBox, TestBar } from "./Account";
import Cards from "./Cards";
import Form, { FormPack, Scouted } from "./Form";
import History from "./History";
import Home, { Move } from "./Home";
import Match from "./Match";
import Nemesis from "./Nemesis";
import { Foil, PackOpen } from "./Pack";
import Shop from "./Shop";
import Squad from "./Squad";
import { NightPlay, NightPractice, NightResult, NightTab, NightWord, unseen } from "./Tonight";
import { Coin, Crests, Marks, PCard, Prints } from "./ui";
import type { Got } from "./card";
import { Deck } from "./Traits";
import a from "./arena.module.css";
import ac from "./account.module.css";
const Engine = dynamic(() => import("./Engine"), { ssr: false });                                     // 시험 모드에서 열 때만 내려받는다

// ARENA — 분석 사이트와 떨어진 메뉴(주소 /arena). 카드는 사이트 OVR 그대로, 결과는 브라우저가 계산하고 이 기기에만 저장한다.
type Tab = "home" | "tonight" | "form" | "squad" | "packs" | "cards";
const TABS: [Tab, string, string, string][] = [["home", "ARENA", "홈", "trophy"], ["tonight", "TONIGHT", "실제 경기", "zap"], ["form", "HOT FORM", "주간 베스트", "flame"], ["squad", "SQUAD", "스쿼드", "users"], ["packs", "PACKS", "카드팩", "plus"], ["cards", "CARDS", "보유 카드", "inbox"]];
/** 주소의 ?test 는 한 번 읽고 지운다 — 주소를 복사해 보내도 받는 사람 화면에 시험 단추가 생기지 않게. */
const tidy = () => { const u = new URL(window.location.href); if (u.searchParams.has("test")) { u.searchParams.delete("test"); window.history.replaceState(window.history.state, "", u); } };
/** 주소 — #탭 또는 #form/month(월간 베스트). */
const read = (): Tab => { const h = window.location.hash.slice(1).split("/")[0]; return TABS.some((t) => t[0] === h) ? (h as Tab) : "home"; }, series = (): Sp["kind"] => (window.location.hash === "#form/month" ? "month" : "form");

export default function Arena({ login = null }: { login?: Config }) {
  const [d0, setD] = useState<Data | null>(null), [err, setErr] = useState(false), [tab, setTab] = useState<Tab>("home"), [pack, setPack] = useState<{ xs: Drawn[]; premium: boolean; n: number } | null>(null), [play, setPlay] = useState<number | null>(null), [start, setStart] = useState<Drawn[] | null>(null), [move, setMove] = useState(false), [nem, setNem] = useState(false), [look, setLook] = useState(false);
  const [night, setNight] = useState<Night | null>(null), [nerr, setNerr] = useState(false), [tn, setTn] = useState<"play" | "result" | "practice" | null>(null), acc = useAccount(login), [who, setWho] = useState(false), [test, setTest] = useState(false), [note, setNote] = useState(""), [hist, setHist] = useState(""), [eng, setEng] = useState(false), [trio, setTrio] = useState<false | "new" | "back">(false), [lab0, setLab0] = useState(false), [snd, setSnd] = useState(false), [door, setDoor] = useState(LAB), [kind, setKind] = useState<Sp["kind"]>("form");
  const acct = useMemo<Acct | null | undefined>(() => (acc.state === "wait" ? undefined : acc.state === "in" && acc.me ? { id: acc.me.id, slot: test && acc.me.admin ? "test" : "main", act: (x: Act) => acc.act(test && acc.me!.admin ? "test" : "main", x) } : null), [acc.state, acc.me, acc.act, test]);
  // 로그인 없는 시험 모드(lib/arena/lab.ts) — 단추를 연 브라우저에서, 아무도 로그인하지 않았을 때만. 로그인하면 계정의 시험용 기록(관리자)이 그대로 맡는다
  const free = acc.state === "off" || acc.state === "out", lab = door && lab0 && free, tester = acct?.slot === "test" || lab, swap = (on: boolean) => { labSet(on); setLab0(on); setNote(""); };
  const { save, put, run, ok, err: serr } = useSave(d0, night, acct, lab);
  // 카드 목록 밖의 선수(lib/arena/men.ts) — 오늘 상대할 구단의 선발·벤치와 목록 밖의 보유 카드를 로비에서 미리 받는다. 받으면 d 를 새것으로 바꿔 화면이 다시 읽고(경기 중이면 끝난 뒤에 — 그라운드를 다시 짓지 않게), 못 받았으면 쉬었다 다시 묻는다
  const [come, setCome] = useState(0), [men, setMen] = useState(0), inPlay = play != null && !!save?.live, d = useMemo(() => d0 && { ...d0 }, [d0, men]);          // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!inPlay) setMen(come); }, [inPlay, come]);
  const ask = useCallback((ids: string[]) => (d0 && ids.length ? call(d0, ids).then((x) => { if (x) setCome((n) => n + 1); return x; }) : Promise.resolve(false)), [d0]);
  useEffect(() => { if (come && d0 && save && !acct) keep(d0, save, slotOf(lab)); }, [come]);          // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!d0 || !save) return; const ids = [...outside(d0, save.own), ...save.rivals.flatMap((v) => squadIds(d0, v))]; let t = 0, on = true; const go = () => void ask(ids).then(() => { if (on && !answered(d0, ids)) t = window.setTimeout(go, REST + 1000); }); go(); return () => { on = false; clearTimeout(t); }; }, [d0, save?.own, save?.rivals, ask]);          // eslint-disable-line react-hooks/exhaustive-deps
  /** 킥오프 — 아직 못 받은 상대 선수가 있으면 잠깐만 기다리고, 그래도 없으면 목록의 선수만으로 시작한다. 계정은 서버가 같은 일을 한다 */
  const kick = useCallback(async (x: Act) => { if (x.t === "start" && d0 && save && !acct) await within(ask(squadIds(d0, rivalAt(save, x.i)))); return run(x); }, [d0, save, acct, ask, run]);
  const load = useCallback(() => { setErr(false); fetch("/api/arena").then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((x) => setD(parse(x))).catch(() => setErr(true)); }, []);
  useEffect(() => { load(); setTab(read()); setKind(series()); setDoor(labDoor(window.location.search)); setLab0(labOn()); tidy(); const f = () => { setTab(read()); setKind(series()); }; window.addEventListener("hashchange", f); const off = mountHolo(), tap = (e: MouseEvent) => { if ((e.target as Element | null)?.closest?.("[role=radio],[role=tab],nav button,[aria-pressed]")) beep("tap"); }; setSnd(soundOn()); document.addEventListener("click", tap); return () => { window.removeEventListener("hashchange", f); document.removeEventListener("click", tap); off(); }; }, [load]);
  // TONIGHT PACK — 경기 정보를 받으면 끝난 경기의 등급부터 확정하고 오늘의 세 라운드를 나눈다. 10분 넘게 떠났다 오면 다시 받는다
  useEffect(() => {
    if (!d0) return; let at = 0, on = true; const get = () => { if (Date.now() - at < 6e5) return; at = Date.now(); fetch("/api/tonight").then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((x) => { if (on) { setNight(parseNight(x)); setNerr(false); } }).catch(() => { at = 0; if (on) setNerr(true); }); };
    get(); const vis = () => { if (document.visibilityState === "visible") get(); }; document.addEventListener("visibilitychange", vis); return () => { on = false; document.removeEventListener("visibilitychange", vis); };
  }, [d0]);
  // 두세 주 쉬었다 온 사람 — 봉인한 경기가 자료(열흘)보다 오래됐을 때만 오래된 결과까지 받는다. 로그인 기록은 서버가 같은 일을 한다
  const lost = !!night && behind(save?.tn, night);
  useEffect(() => { if (!lost || !night) return; let on = true; fetch("/api/tonight/old").then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((x) => { if (on) setNight(withOld(night, x)); }).catch(() => {}); return () => { on = false; }; }, [lost, night]);
  // 처음 로그인하면 닉네임·동의 창부터
  useEffect(() => { if (acc.state === "join") setWho(true); if (acc.state !== "in") setTest(false); }, [acc.state]);
  const marks = useMemo(() => { const m = new Map<string, Got>(); for (const p of save?.tn?.picks ?? []) if (!p.grade || !p.seen) m.set(p.trio[p.me].id, { g: "sealed", at: p.trio[p.me].ko }); for (const [id, b] of Object.entries(save?.tn?.best ?? {})) if (!unseen(save?.tn).some((p) => p.trio[p.me].id === id)) m.set(id, { g: b.g, r: b.r, at: b.at }); return m; }, [save?.tn]);
  const fins = useMemo(() => prints(save?.own ?? {}), [save?.own]), seen = useCallback((p: Pick) => void run({ t: "seen", of: [p.day, p.round] }), [run]);
  const nt = { n: night, err: nerr, onPlay: () => setTn("play"), onResult: () => setTn("result"), onPractice: () => setTn("practice") };
  const go = useCallback((t: Tab, k: Sp["kind"] = "form") => { const h = t === "home" ? "" : t === "form" && k === "month" ? "form/month" : t; if (h !== window.location.hash.slice(1)) window.location.hash = h; setTab(t); setKind(k); window.scrollTo({ top: 0 }); }, []);
  const xi = useMemo(() => (save && d ? save.xi.map((id) => (id ? d.byId.get(id) ?? null : null)) : []), [save, d]);
  const open = async (premium: boolean) => { const o = await run({ t: "pack", premium }); if (!("err" in o) && o.drawn) setPack((p) => ({ xs: o.drawn!, premium, n: (p?.n ?? 0) + 1 })); };
  const special = async (key: string) => { const back = save?.offer?.issue === key; if (!back) { const o = await run({ t: "form", issue: key }); if ("err" in o) { setNote(o.err); return; } } setTrio(back ? "back" : "new"); };
  const first = async () => { const o = await run({ t: "begin" }); if ("err" in o) setNote(o.err); else if (o.cards) setStart(o.cards.map((card) => ({ card, isNew: true, coin: 0 }))); };
  const full = xi.length === 11 && xi.every(Boolean);
  return (
    <Crests.Provider value={d?.crests ?? {}}><Marks.Provider value={marks}><Prints.Provider value={fins}><Deck.Provider value={d}>
      <PeekProvider onOpenPlayer={(club, lg, p) => { window.location.href = `/?${new URLSearchParams({ league: lg, team: club, tab: "player", player: p })}`; }} onOpenTeam={(club, lg) => { window.location.href = `/?${new URLSearchParams({ league: lg, team: club })}`; }}>
        <div className={a.arena}>
          <CrestFilter /><div className={a.sky} aria-hidden="true" />
          <header className={a.head}><a className={a.home} href="/" aria-label="SCOUT.AI로 돌아가기">‹ <span>SCOUT.AI</span></a><strong>ARENA</strong>
            {save && <nav aria-label="ARENA 메뉴">{TABS.map(([k, en, ko, icon]) => <button key={k} type="button" onClick={() => go(k)} aria-current={tab === k ? "page" : undefined}><Icon name={icon} size={20} color="currentColor" />{k === "tonight" ? <NightWord tn={save.tn} n={night} /> : <><b>{en === "ARENA" ? "HOME" : en}</b><span>{ko}</span></>}{k === "packs" && !save.free && <i aria-label="무료 팩 도착" />}{k === "tonight" && unseen(save.tn).length > 0 && <i aria-label="등급 확정" />}</button>)}</nav>}
            {acc.state !== "off" && <button type="button" className={ac.who} data-new={acc.state === "join" ? "1" : undefined} onClick={() => setWho(true)}>{acc.me ? acc.me.nick : acc.state === "wait" ? "확인 중" : "로그인"}</button>}
            {door && free && <button type="button" className={ac.lab} aria-pressed={lab} onClick={() => swap(!lab)}><b>TEST<i> MODE</i></b><span>{lab ? "켜짐 · 끝내기" : "시험용 기록"}</span></button>}<button type="button" className={a.sound} aria-pressed={snd} aria-label={snd ? "효과음 끄기" : "효과음 켜기"} title={snd ? "효과음 켜짐" : "효과음 꺼짐"} onClick={() => { setSound(!snd); setSnd(!snd); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5V14.5H7.5L12.5 18.5V5.5L7.5 9.5Z" />{snd ? <path data-w="1" d="M15.5 9Q17.4 12 15.5 15M18 6.6Q21.4 12 18 17.4" /> : <path data-w="1" d="M16 9.4L21 14.6M21 9.4L16 14.6" />}</svg></button>{save && <Coin n={tester ? Infinity : save.coins} />}</header>
          <main className={a.main}>
            {tester && d && <TestBar run={run} d={d} save={save ?? null} onEnd={() => (lab ? swap(false) : setTest(false))} onLab={() => setEng(true)} />}
            {(serr || note) && <p className={a.warn} role="alert">{serr || note}</p>}
            {!ok && <p className={a.warn} role="alert">이 브라우저는 기록을 저장할 수 없음. 비공개 창이거나 저장 공간이 가득 찬 상태</p>}
            {err ? <div className={a.wait}><p>선수 카드를 받지 못한 상태</p><button type="button" className={a.cta} onClick={load}>다시 받기</button></div>
              : !d || save === undefined ? <div className={a.wait} aria-busy="true"><Foil kind="daily" /><p>선수 카드 준비 중</p></div>
              : !save ? <section className={a.intro}>
                  <div className={a.fan} aria-hidden="true">{["elite", "gold", "silver"].map((t, i) => { const c = d.cards.filter((x) => (i === 0 ? x.ovr >= 90 : i === 1 ? x.ovr >= 86 && x.ovr < 90 : x.ovr >= 82 && x.ovr < 86))[i * 3]; return c ? <span key={t}><PCard c={c} /></span> : null; })}</div>
                  <div><h1>ARENA</h1><p>실제 선수 카드로 짜는 열한 명</p><ul><li><b>18</b>처음 받는 선수</li><li><b>1</b>매일 무료 팩</li><li><b>3</b>하루 경기</li></ul><button type="button" className={a.cta} onClick={first}>STARTER PACK 받기</button><button type="button" className={a.link} onClick={() => setMove(true)}>기록 코드로 이어하기</button><small>{d.cards.length.toLocaleString()}명 · OVR은 SCOUT.AI 값 그대로 · 결제 없음</small></div></section>
              : tab === "tonight" ? <NightTab save={save} d={d} {...nt} />
              : tab === "form" ? <Form save={save} d={d} run={run} kind={kind} onKind={(k) => { window.history.replaceState(window.history.state, "", k === "month" ? "#form/month" : "#form"); setKind(k); }} onHistory={setHist} onPack={(k) => void special(k)} />
              : tab === "squad" ? <Squad save={save} run={run} d={d} onNemesis={() => setNem(true)} />
              : tab === "cards" ? <Cards save={save} d={d} onHistory={setHist} go={go} />
              : tab === "packs" ? <Shop save={save} d={d} night={nt} onPack={open} onSpecial={(k) => void special(k)} go={go} />
              : <Home save={save} run={run} onMove={() => setMove(true)} d={d} xi={xi} go={go} onPack={open} onPlay={setPlay} onNemesis={() => setNem(true)} onHistory={setHist} night={nt} />}
          </main>
          {start && save && d && <PackOpen kind="starter" drawn={start} save={save} d={d} run={run} onClose={() => setStart(null)} />}
          {pack && save && d && <PackOpen key={pack.n} kind={pack.premium ? "star" : "daily"} drawn={pack.xs} save={save} d={d} run={run} onClose={() => setPack(null)} onAgain={() => open(true)} />}
          {nem && play == null && save && d && <Nemesis save={save} d={d} run={run} onClose={() => setNem(false)} onPlay={(x) => { setLook(!!x); setPlay(NM); }} onSquad={() => { setNem(false); go("squad"); }} />}
          {play != null && save && d && (full || play === LATE || fresh3(save.live) || fresh3(play === NM ? save.nm?.rep : save.games[play]?.rep)) && <Match key={play} save={save} run={kick} d={d} i={play} look={look} xi={xi as Card[]} onClose={() => { if (play === NM) setNem(true); setPlay(null); }} onSquad={() => { setPlay(null); setNem(false); go("squad"); }} onNext={setPlay} />}
          {tn === "play" && save && d && <NightPlay save={save} run={run} d={d} onClose={() => setTn(null)} />}
          {tn === "result" && save && d && <NightResult picks={unseen(save.tn)} d={d} onSeen={seen} onClose={() => setTn(null)} />}
          {tn === "practice" && night && d && <NightPractice n={night} d={d} onClose={() => setTn(null)} />}
          {trio && save && d && <FormPack save={save} d={d} run={run} intro={trio === "new"} onClose={() => setTrio(false)} />}
          {!trio && !pack && !tn && play == null && save?.gift?.length && d ? <Scouted save={save} d={d} run={run} /> : null}
          {eng && tester && save && d && <Engine d={d} save={save} xi={xi} ask={ask} onClose={() => setEng(false)} />}
          {hist && save && d && <History key={hist} id={hist} save={save} d={d} onClose={() => setHist("")} />}
          {move && d && <Move save={lab ? undefined : save ?? undefined} put={acct ? undefined : put} onClose={() => setMove(false)} />}
          {who && <AccountBox acc={acc} local={guest()} test={test} setTest={setTest} onClose={() => setWho(false)} />}
        </div>
      </PeekProvider>
    </Deck.Provider></Prints.Provider></Marks.Provider></Crests.Provider>
  );
}
