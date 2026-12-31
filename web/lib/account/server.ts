import { promises as fs } from "fs";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { record } from "@/lib/arena/act";
import type { Save } from "@/lib/arena/store";
import type { Card } from "@/lib/arena/types";
import { config, googleEmail, listed, nickKey, type Slot } from "./types";

// 계정 저장소 — 서버(app/account)에서만 부른다. 비밀 열쇠(SUPABASE_SECRET_KEY)는 여기 밖으로 나가지 않는다.
// 표는 화면에서 직접 못 읽는다(supabase/schema.sql: 줄 단위 보안 켜고 규칙 없음). 모든 길은 이 파일을 거친다.
export type User = { id: string; email: string; provider: string };
export type Profile = { id: string; nick: string; role: "user" | "admin" };
export type Picked = ReturnType<typeof record>;
export type Daily = { visits?: number; packs?: number; premium?: number; games?: number; wins?: number; earned?: number; coins?: number };
export interface Store {
  who(token: string): Promise<User | null>;
  /** Google 이 확인해 준 이메일(없으면 빈 글자). */
  google(id: string): Promise<string>;
  profile(id: string): Promise<Profile | null>;
  join(id: string, nick: string): Promise<Profile | "taken">;
  rename(id: string, nick: string): Promise<Profile | "taken">;
  load(id: string, slot: Slot): Promise<{ rev: number; save: Save } | null>;
  /** 읽은 뒤로 아무도 안 바꿨을 때만 쓴다(rev). 저장본·고른 기록·하루 집계가 한 번에 되거나 하나도 안 된다. */
  commit(id: string, slot: Slot, rev: number, save: Save, picks: Picked[], day: string, daily: Daily): Promise<boolean>;
  remove(id: string): Promise<void>;
  /** 명단에서 빠진 선수 카드 — 하루 한 번 전체 카드를 겹쳐 둔다. day 가 null 이면 그날 이미 했어도 이 카드들을 더한다. */
  cards(): Promise<Record<string, Card>>;
  keepCards(day: string | null, xs: Card[]): Promise<void>;
}
/** 관리자 = 표에 직접 적힌 admin, 또는 ADMIN_EMAILS 에 있는 주소를 Google 이 확인해 준 계정. 토큰 이메일이 맞을 때만 계정 원본을 한 번 더 읽는다(10분 기억). */
const known = new Map<string, { at: number; ok: boolean }>();
export async function isAdmin(u: User, p: Profile | null): Promise<boolean> {
  if (p?.role === "admin") return true; if (!listed(u.email, process.env.ADMIN_EMAILS)) return false;
  const k = known.get(u.id); if (k && Date.now() - k.at < 6e5) return k.ok; const ok = listed(await store()!.google(u.id), process.env.ADMIN_EMAILS); known.set(u.id, { at: Date.now(), ok }); return ok;
}

class Supa implements Store {
  constructor(private db: SupabaseClient) {}
  async who(token: string) { const { data, error } = await this.db.auth.getClaims(token), c = data?.claims; if (error || !c?.sub || c.aud !== "authenticated") return null; return { id: c.sub, email: String(c.email ?? ""), provider: String((c.app_metadata as { provider?: string } | undefined)?.provider ?? "") }; }
  async google(id: string) { const { data, error } = await this.db.auth.admin.getUserById(id); return error ? "" : googleEmail(data.user?.identities); }
  private one<T>(r: { data: T | null; error: { code?: string; message: string } | null }): T | null { if (r.error) throw new Error(`db ${r.error.code ?? ""}`); return r.data; }
  async profile(id: string) { return this.one(await this.db.from("profiles").select("id,nick,role").eq("id", id).maybeSingle<Profile>()); }
  async join(id: string, nick: string) { const r = await this.db.from("profiles").insert({ id, nick, nick_key: nickKey(nick), agreed_at: new Date().toISOString() }).select("id,nick,role").single<Profile>(); if (r.error?.code === "23505") return (await this.profile(id)) ?? "taken"; return this.one(r)!; }
  async rename(id: string, nick: string) { const r = await this.db.from("profiles").update({ nick, nick_key: nickKey(nick) }).eq("id", id).select("id,nick,role").single<Profile>(); if (r.error?.code === "23505") return "taken"; return this.one(r)!; }
  async load(id: string, slot: Slot) { return this.one(await this.db.from("saves").select("rev,save").eq("user_id", id).eq("slot", slot).maybeSingle<{ rev: number; save: Save }>()); }
  async commit(id: string, slot: Slot, rev: number, save: Save, picks: Picked[], day: string, daily: Daily) { return this.one(await this.db.rpc("commit_save", { p_user: id, p_slot: slot, p_rev: rev, p_save: save, p_picks: picks, p_day: day, p_daily: daily })) === true; }
  async remove(id: string) { const { error } = await this.db.auth.admin.deleteUser(id); if (error) throw new Error("remove"); }
  async cards() { return this.one(await this.db.from("kv").select("val").eq("key", "cards").maybeSingle<{ val: Record<string, Card> }>())?.val ?? {}; }
  async keepCards(day: string | null, xs: Card[]) { const d = day && this.one(await this.db.from("kv").select("val").eq("key", "cards_day").maybeSingle<{ val: string }>()); if (d && d.val === day) return; const all = { ...(await this.cards()), ...Object.fromEntries(xs.map((c) => [c.id, c])) }; this.one(await this.db.from("kv").upsert([{ key: "cards", val: all }, ...(day ? [{ key: "cards_day", val: day }] : [])])); }
}
/** 이 PC 시험용 — 파일 하나. Vercel 에서는 config() 가 절대 고르지 않는다. */
type File = { profiles: Record<string, Profile>; saves: Record<string, { rev: number; save: Save }>; picks: Record<string, Picked & { user: string }>; daily: Record<string, Daily>; cards: Record<string, Card> };
class Dev implements Store {
  constructor(private path: string) {}
  private lock: Promise<unknown> = Promise.resolve();
  private async read(): Promise<File> { return fs.readFile(this.path, "utf-8").then((t) => JSON.parse(t) as File).catch(() => ({ profiles: {}, saves: {}, picks: {}, daily: {}, cards: {} })); }
  private edit<T>(f: (x: File) => T): Promise<T> { const p = this.lock.then(async () => { const x = await this.read(), r = f(x); await fs.writeFile(this.path, JSON.stringify(x)); return r; }); this.lock = p.catch(() => {}); return p; }
  async who(token: string) { const n = /^dev:(player|admin|guest\d*)$/.exec(token)?.[1]; return n ? { id: `dev-${n}`, email: n === "admin" ? "admin@dev.local" : "", provider: "google" } : null; }
  async google(id: string) { return id === "dev-admin" ? "admin@dev.local" : ""; }
  async profile(id: string) { return (await this.read()).profiles[id] ?? null; }
  async join(id: string, nick: string) { return this.edit((x) => { if (x.profiles[id]) return x.profiles[id]; if (Object.values(x.profiles).some((p) => nickKey(p.nick) === nickKey(nick))) return "taken" as const; return (x.profiles[id] = { id, nick, role: id === "dev-admin" ? "admin" : "user" }); }); }
  async rename(id: string, nick: string) { return this.edit((x) => { if (Object.values(x.profiles).some((p) => p.id !== id && nickKey(p.nick) === nickKey(nick))) return "taken" as const; return (x.profiles[id] = { ...x.profiles[id], nick }); }); }
  async load(id: string, slot: Slot) { return (await this.read()).saves[`${id}/${slot}`] ?? null; }
  async commit(id: string, slot: Slot, rev: number, save: Save, picks: Picked[], day: string, daily: Daily) {
    return this.edit((x) => { const k = `${id}/${slot}`; if ((x.saves[k]?.rev ?? 0) !== rev) return false; x.saves[k] = { rev: rev + 1, save }; if (slot === "test") return true;
      for (const p of picks) x.picks[`${id}/${p.day}/${p.round}`] = { ...p, user: id }; const dk = `${id}/${day}`, o = x.daily[dk] ?? {}; x.daily[dk] = { ...Object.fromEntries((["visits", "packs", "premium", "games", "wins", "earned"] as const).map((f) => [f, (o[f] ?? 0) + (daily[f] ?? 0)])), coins: daily.coins }; return true; });
  }
  async remove(id: string) { await this.edit((x) => { delete x.profiles[id]; for (const t of [x.saves, x.picks, x.daily]) for (const k of Object.keys(t)) if (k.startsWith(`${id}/`)) delete t[k]; }); }
  async cards() { return (await this.read()).cards; }
  async keepCards(_: string | null, xs: Card[]) { await this.edit((x) => { for (const c of xs) x.cards[c.id] = c; }); }
}
let one: Store | null | undefined;
export function store(): Store | null {
  if (one !== undefined) return one; const c = config();
  return (one = !c ? null : c.kind === "dev" ? new Dev(process.env.ACCOUNTS_DEV_FILE!) : new Supa(createClient(c.url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false, autoRefreshToken: false } })));
}
