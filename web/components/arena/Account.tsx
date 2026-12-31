"use client";
import { useMemo, useState } from "react";
import type { Account } from "@/lib/account/client";
import { NICK } from "@/lib/account/types";
import { GRADES, type Grade } from "@/lib/arena/tonight";
import type { Save } from "@/lib/arena/store";
import type { Run } from "@/lib/arena/useSave";
import { foldName } from "@/lib/api";
import type { Data } from "@/lib/arena/types";
import { Full } from "./ui";
import a from "./arena.module.css";
import c from "./account.module.css";

// 계정 창 — 로그인 → 처음 한 번 닉네임·동의 → 내 계정. 관리자는 여기서 시험용 기록으로 바꾼다.
const NAME: Record<string, string> = { google: "Google로 계속", kakao: "카카오로 계속", player: "시험 계정 · 일반", admin: "시험 계정 · 관리자" };
const Privacy = () => <a href="/privacy" target="_blank" rel="noreferrer">개인정보 처리방침</a>;
export function AccountBox({ acc, local, test, setTest, onClose }: { acc: Account; local: Save | null; test: boolean; setTest: (x: boolean) => void; onClose: () => void }) {
  const [nick, setNick] = useState(acc.me?.nick ?? ""), [old, setOld] = useState(false), [yes, setYes] = useState(false), [bring, setBring] = useState(true), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), [bye, setBye] = useState(false), n = local ? Object.keys(local.own).length : 0;
  const go = async (f: () => Promise<string | void>, done = "") => { setBusy(true); setMsg(""); const e = await f().catch(() => "연결 실패 · 잠시 뒤 다시"); setBusy(false); setMsg(e || done); return !e; };
  return (
    <Full label="계정" onClose={onClose} className={a.modal}><div className={c.box}>
      <header><h2>ACCOUNT <span>{acc.state === "in" ? "내 계정" : acc.state === "join" ? "처음 한 번" : "기록 보관"}</span></h2><button type="button" className={a.x} onClick={onClose} aria-label="닫기">×</button></header>
      {acc.state === "wait" && <p>로그인 확인 중</p>}
      {acc.state === "out" && <><p>기기를 바꿔도 카드·코인·전적 유지. 로그인 없이도 계속 이용 가능</p>
        <div className={c.ways}>{acc.providers.map((p) => <button key={p} type="button" data-p={p} disabled={busy} onClick={() => void go(() => acc.login(p))}>{NAME[p] ?? p}</button>)}</div><small>비밀번호는 받지 않음 · 다른 사람에게는 닉네임만 공개 · <Privacy /></small></>}
      {acc.state === "join" && <form onSubmit={(e) => { e.preventDefault(); void go(() => acc.join(nick.trim(), bring && local ? local : null)).then((ok) => { if (ok) onClose(); }); }}>
        <label className={c.nick}>닉네임<input value={nick} onChange={(e) => setNick(e.target.value)} maxLength={12} autoComplete="off" placeholder="한글·영문·숫자 2~12자" /></label>
        {n > 0 && <label className={c.tick}><input type="checkbox" checked={bring} onChange={(e) => setBring(e.target.checked)} /><span>이 브라우저 기록 가져오기<small>카드 {n}장 · 코인 {local!.coins.toLocaleString()}. 공식 전적은 가입한 날부터 집계</small></span></label>}
        <label className={c.tick}><input type="checkbox" checked={old} onChange={(e) => setOld(e.target.checked)} /><span>만 14세 이상<small>만 14세 미만은 로그인 없이 이용</small></span></label>
        <label className={c.tick}><input type="checkbox" checked={yes} onChange={(e) => setYes(e.target.checked)} /><span><span className={c.line}><Privacy /> 동의</span><small>로그인 정보와 게임 기록 보관</small></span></label>
        <button type="submit" className={a.cta} disabled={busy || !old || !yes || !NICK.test(nick.trim())}>{busy ? "저장 중" : "시작"}</button><button type="button" className={a.link} onClick={() => void acc.logout()}>다른 계정으로</button></form>}
      {acc.state === "in" && acc.me && <>
        <form className={c.row} onSubmit={(e) => { e.preventDefault(); void go(() => acc.rename(nick.trim()), "닉네임 변경 완료"); }}><label className={c.nick}>닉네임<input value={nick} onChange={(e) => setNick(e.target.value)} maxLength={12} autoComplete="off" /></label><button type="submit" className={a.sub} disabled={busy || nick.trim() === acc.me.nick || !NICK.test(nick.trim())}>변경</button></form>
        {acc.me.admin && <section className={c.adm}><h3>ADMIN <span>관리자</span></h3><p>시험용 기록은 따로 저장. 실제 기록·통계와 섞이지 않음</p><button type="button" className={a.cta} onClick={() => { setTest(!test); onClose(); }}>{test ? "내 기록으로" : "TEST MODE 시작"}</button></section>}
        <p className={c.foot}><button type="button" className={a.sub} onClick={() => { void acc.logout(); onClose(); }}>로그아웃</button><button type="button" className={a.link} onClick={() => setBye(!bye)}>계정 삭제</button><Privacy /></p>
        {bye && <section className={c.bye}><p>카드·코인·전적·닉네임을 모두 지우며 되돌릴 수 없음</p><button type="button" className={a.sub} disabled={busy} onClick={() => void go(() => acc.remove()).then((ok) => { if (ok) onClose(); })}>계정과 기록 모두 삭제</button></section>}</>}
      {(msg || acc.err) && <p role="status" className={c.msg}>{msg || acc.err}</p>}
    </div></Full>
  );
}

/** 관리자 시험 도구 — 하루 넘기기 · 등급 바로 확정 · 카드 추가 · 처음부터. 코인은 무한. */
export function TestBar({ run, d, save, onEnd, onLab }: { run: Run; d: Data; save: Save | null; onEnd: () => void; /** 새 경기 엔진 시험 화면 */ onLab?: () => void }) {
  const [msg, setMsg] = useState(""), [g, setG] = useState<Grade | "">(""), [q, setQ] = useState(""), [sure, setSure] = useState(false), sealed = save?.tn?.picks.filter((p) => !p.grade).length ?? 0;
  const hit = useMemo(() => { const k = foldName(q.trim()); return k.length < 2 ? [] : d.cards.filter((x) => foldName(x.name).includes(k)).slice(0, 6); }, [q, d]);
  const go = async (x: Parameters<Run>[0], done: string) => { const o = await run(x); setMsg("err" in o ? o.err : done); return !("err" in o); };
  return (
    <section className={c.bar} aria-label="관리자 시험 도구"><strong>TEST MODE</strong>
      {onLab && <span><button type="button" data-lab="1" onClick={onLab} disabled={!save}>ENGINE LAB</button></span>}
      <span><button type="button" onClick={() => void go({ t: "adm", do: "day" }, "하루 넘김 · 새 경기와 후보 도착")} disabled={!save}>하루 넘기기</button><button type="button" onClick={() => void go({ t: "adm", do: "nemesis" }, "NEMESIS 다시 공개 가능")} disabled={!save?.nm}>NEMESIS 새로</button></span>
      <span><select value={g} onChange={(e) => setG(e.target.value as Grade | "")} aria-label="확정할 등급"><option value="">확률대로</option>{GRADES.map((x) => <option key={x.key} value={x.key}>{x.en}</option>)}</select><button type="button" disabled={!sealed} onClick={() => void go({ t: "adm", do: "grade", grade: g || undefined }, "등급 확정")}>봉인 {sealed}장 확정</button></span>
      <span className={c.find}><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="카드 추가 — 선수 이름" aria-label="추가할 선수" />{hit.length > 0 && <ul>{hit.map((x) => <li key={x.id}><button type="button" onClick={() => void go({ t: "adm", do: "card", id: x.id }, `${x.name} 추가`).then(() => setQ(""))}><b>{x.ovr}</b>{x.name}<i>{x.club}</i></button></li>)}</ul>}</span>
      <span><button type="button" onClick={() => { if (!sure) { setSure(true); return; } setSure(false); void go({ t: "adm", do: "reset" }, "처음 상태로"); }} disabled={!save}>{sure ? "정말 초기화" : "초기화"}</button><button type="button" onClick={onEnd}>끝내기</button></span>
      <i role="status">{msg || "실제 기록과 분리 · 코인 무한"}</i></section>
  );
}
