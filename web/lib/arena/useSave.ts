"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { act, type Act, type No, type Out } from "./act";
import { REAL, slotOf, TEST, type Slot } from "./lab";
import { good, type Save } from "./store";
import type { Night } from "./tonight";
import type { Card, Data } from "./types";

// 저장본을 화면에 잇는다 — 로그인하지 않으면 이 브라우저(localStorage), 로그인하면 서버. 바꾸는 규칙은 둘 다 lib/arena/act.ts.
// 브라우저 열쇠는 둘(lib/arena/lab.ts) — 실제 기록 arena:v1, 시험 모드는 arena:test:v1.
/** 로그인한 사람의 저장본 — slot 이 test 면 관리자의 시험용. */
export type Acct = { id: string; slot: "main" | "test"; act: (a: Act) => Promise<(Out | No) & { extra?: Card[] }> };
export type Run = (a: Act) => Promise<Out | No>;
/** 가진 카드의 마지막 모습 — 카드로 나오는 기준(OVR 72) 아래로 내려가거나 명단에서 빠진 선수도 카드는 남긴다(새로 뽑히지는 않는다). */
export function keep(d: Data, s: Save | null, k: Slot): void {
  if (!s) return;
  try { const old = JSON.parse(localStorage.getItem(k.snap) ?? "{}") as Record<string, Card>, out: Record<string, Card> = {}; for (const id of Object.keys(s.own)) { const c = d.byId.get(id) ?? old[id]; if (!c) continue; if (!d.byId.has(id)) d.byId.set(id, c); out[id] = c; } localStorage.setItem(k.snap, JSON.stringify(out)); } catch { /* 저장 공간이 없으면 이번 화면에서만 */ }
}
export const read = (k: Slot): Save | null => { try { const x = JSON.parse(localStorage.getItem(k.key) ?? "null"); return good(x) ? x : null; } catch { return null; } };
const write = (s: Save | null, k: Slot) => { try { if (s) localStorage.setItem(k.key, JSON.stringify(s)); else localStorage.removeItem(k.key); return true; } catch { return false; } };
/** 브라우저에만 있던 기록 — 처음 로그인할 때 계정으로 옮긴다. 시험 모드 중이어도 실제 기록만 읽는다. */
export const guest = () => read(REAL);

/** run = 하나 하겠다고 말하기. 브라우저 기록은 바로 끝나고, 계정은 서버 답을 받는다(선발·전술·고르기는 먼저 그려 두고 답으로 맞춘다). lab = 로그인 없는 시험 모드. */
export function useSave(d: Data | null, night: Night | null, acct: Acct | null | undefined, lab = false) {
  const [s, setS] = useState<Save | null | undefined>(undefined), [ok, setOk] = useState(true), [err, setErr] = useState(""), ref = useRef<Save | null>(null), at = useRef(0), line = useRef<Promise<unknown>>(Promise.resolve()), wait = useRef(0), n = useRef(night), who = useRef(acct); n.current = night; who.current = acct;
  // 실제 ↔ 시험을 바꾸는 순간 앞 기록을 손에서 놓는다 — 한 장면도 섞여 보이지 않고, 저장 못 하는 브라우저에서도 앞 기록에 이어 쓰지 않게
  const slot = slotOf(lab), k = useRef(slot); if (k.current !== slot) { k.current = slot; ref.current = null; setS(undefined); }
  const show = useCallback((x: Save | null) => { ref.current = x; setS(x); }, []);
  const put = useCallback((x: Save | null) => { show(x); setOk(write(x, k.current)); if (d) keep(d, x, k.current); }, [d, show]);
  const run = useCallback(async (a: Act): Promise<Out | No> => {
    if (!d) return { err: "선수 카드 준비 중" }; const me = who.current, env = { now: Date.now(), night: n.current, test: me ? me.slot === "test" : k.current === TEST };
    if (!me) { const was = read(k.current) ?? ref.current, o = act(was, d, a, env); if (o.save && o.save !== was) put(o.save); return o; }
    const before = ref.current; if (before && ["xi", "bench", "style", "tac", "seen", "choose", "club"].includes(a.t)) { const o = act(before, d, a, env); if (!("err" in o)) show(o.save); }
    wait.current++; const job = line.current.then(() => me.act(a)).catch((): No => ({ err: "서버 연결 실패 · 잠시 뒤 다시" })); line.current = job;
    const o = await job as (Out | No) & { extra?: Card[] }; wait.current--; if (who.current?.id !== me.id || who.current.slot !== me.slot) return o;
    for (const c of o.extra ?? []) if (!d.byId.has(c.id)) d.byId.set(c.id, c);
    at.current = Date.now(); if (o.save) { if (!wait.current) show(o.save); } else if ("err" in o && !wait.current) show(before); setErr("err" in o ? o.err : ""); return o;
  }, [d, put, show]);
  const id = acct === undefined ? undefined : acct ? `${acct.id}/${acct.slot}` : "";
  useEffect(() => {
    if (!d || id === undefined) return; setErr("");
    if (id) { ref.current = null; setS(undefined); const get = () => run({ t: "sync" }).then((o) => { if ("err" in o && !ref.current) show(null); }); get(); const vis = () => { if (document.visibilityState === "visible" && Date.now() - at.current > 3e5) get(); }; document.addEventListener("visibilitychange", vis); return () => document.removeEventListener("visibilitychange", vis); }
    const load = () => { const x = read(slot); keep(d, x, slot); if (!x) show(null); else { const o = act(x, d, { t: "sync" }, { now: Date.now(), night: n.current, test: slot === TEST }); if ("err" in o || o.save === x) show(x); else put(o.save); } };
    load(); navigator.storage?.persist?.().catch(() => {});
    const st = (e: StorageEvent) => { if (e.key === slot.key) load(); }, vis = () => { if (document.visibilityState === "visible" && ref.current) load(); };
    window.addEventListener("storage", st); document.addEventListener("visibilitychange", vis); return () => { window.removeEventListener("storage", st); document.removeEventListener("visibilitychange", vis); };
  }, [d, id, slot, put, run, show]);
  // 경기 정보가 도착하면 — 끝난 경기의 등급과 오늘의 세 라운드(계정은 서버가 이미 했다)
  useEffect(() => { if (night && id === "" && ref.current) void run({ t: "sync" }); }, [night, id, run]);
  return { save: s, put, run, ok, err };
}
