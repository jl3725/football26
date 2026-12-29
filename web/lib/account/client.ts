"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Act, No, Out } from "@/lib/arena/act";
import type { Save } from "@/lib/arena/store";
import type { Card } from "@/lib/arena/types";
import type { Config, Me, Slot } from "./types";

// 로그인 — Supabase(Google·카카오). 비밀번호는 받지 않는다. 라이브러리는 로그인하려 하거나 이미 로그인한 사람에게만 내려보낸다.
const KEY = "arena-auth", DEV = "arena-dev";
export type State = "off" | "wait" | "out" | "join" | "in";            // off = 로그인 기능 꺼짐 · join = 로그인했지만 가입(닉네임·동의) 전
export type Account = { state: State; me: Me | null; err: string; providers: string[]; dev: boolean; login: (p: string) => Promise<void>; logout: () => Promise<void>; join: (nick: string, save: Save | null) => Promise<string>; rename: (nick: string) => Promise<string>; remove: () => Promise<string>; act: (slot: Slot, a: Act) => Promise<(Out | No) & { extra?: Card[] }> };
let sb: Promise<SupabaseClient> | null = null;
const client = (c: { url: string; key: string }) => (sb ??= import("@supabase/supabase-js").then((m) => m.createClient(c.url, c.key, { auth: { flowType: "pkce", detectSessionInUrl: true, storageKey: KEY, persistSession: true, autoRefreshToken: true } })));
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };

export function useAccount(cfg: Config): Account {
  const [state, setState] = useState<State>(cfg ? "wait" : "off"), [me, setMe] = useState<Me | null>(null), [err, setErr] = useState(""), live = useRef(true);
  const token = useCallback(async (): Promise<string | null> => { if (!cfg) return null; if (cfg.kind === "dev") return get(DEV); const { data } = await (await client(cfg)).auth.getSession(); return data.session?.access_token ?? null; }, [cfg]);
  const call = useCallback(async <T,>(op: string, body?: unknown): Promise<T & { status: number }> => {
    const t = await token(); if (!t) return { status: 401, err: "로그인이 풀린 상태" } as unknown as T & { status: number };
    const r = await fetch(`/account/${op}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${t}` }, body: JSON.stringify(body ?? {}), cache: "no-store" }), x = await r.json().catch(() => ({ err: "서버 응답 오류" })); if (r.status === 401 && live.current) setState("out"); return { ...x, status: r.status };
  }, [token]);
  const load = useCallback(async () => { try { if (!(await token())) { setState("out"); return; } const r = await call<{ me?: Me | null; err?: string }>("me"); if (!live.current) return; if (r.me) { setMe(r.me); setState("in"); } else if (r.me === null) setState("join"); else { setErr(r.err ?? ""); setState("out"); } } catch { if (live.current) { setErr("로그인 확인 실패 · 새로고침 뒤 다시"); setState("out"); } } }, [call, token]);
  useEffect(() => {
    live.current = true; if (!cfg) return; const q = new URLSearchParams(window.location.search), back = q.has("code") || q.has("error");
    if (cfg.kind === "supabase" && !back && !get(KEY)) { setState("out"); return () => { live.current = false; }; }
    void load().then(() => { if (!back) return; if (q.has("error")) setErr("로그인 취소 또는 실패"); window.history.replaceState(null, "", window.location.pathname + window.location.hash); }); return () => { live.current = false; };
  }, [cfg, load]);
  const login = useCallback(async (p: string) => {
    if (!cfg) return; setErr(""); if (cfg.kind === "dev") { localStorage.setItem(DEV, `dev:${p}`); setState("wait"); await load(); return; }
    const { error } = await (await client(cfg)).auth.signInWithOAuth({ provider: p as "google" | "kakao", options: { redirectTo: `${window.location.origin}/arena`, ...(p === "kakao" ? { scopes: "profile_nickname" } : {}) } }); if (error) setErr("로그인 화면을 열지 못한 상태");
  }, [cfg, load]);
  const logout = useCallback(async () => { if (cfg?.kind === "dev") localStorage.removeItem(DEV); else if (cfg) await (await client(cfg)).auth.signOut({ scope: "local" }).catch(() => {}); setMe(null); setState("out"); }, [cfg]);
  const join = useCallback(async (nick: string, save: Save | null) => { const r = await call<{ me?: Me; err?: string }>("join", { nick, age14: true, agree: true, save }); if (r.me) { setMe(r.me); setState("in"); return ""; } return r.err ?? "가입 실패"; }, [call]);
  const rename = useCallback(async (nick: string) => { const r = await call<{ me?: Me; err?: string }>("nick", { nick }); if (r.me) { setMe(r.me); return ""; } return r.err ?? "변경 실패"; }, [call]);
  const remove = useCallback(async () => { const r = await call<{ ok?: boolean; err?: string }>("remove"); if (r.ok) { await logout(); return ""; } return r.err ?? "삭제 실패"; }, [call, logout]);
  const act = useCallback((slot: Slot, a: Act) => call<(Out | No) & { extra?: Card[] }>("act", { slot, act: a }), [call]);
  return useMemo(() => ({ state, me, err, providers: cfg?.kind === "supabase" ? cfg.providers : ["player", "admin"], dev: cfg?.kind === "dev", login, logout, join, rename, remove, act }), [state, me, err, cfg, login, logout, join, rename, remove, act]);
}
