// 계정 — 화면과 서버가 같이 쓰는 모양. 서버 열쇠가 필요한 것은 lib/account/server.ts 에만.
export type Slot = "main" | "test";
/** 화면에 넘겨도 되는 설정만 — 없으면(null) 로그인 단추가 아예 안 보인다. dev = 이 PC 에서만 쓰는 시험 계정. */
export type Config = { kind: "supabase"; url: string; key: string; providers: string[] } | { kind: "dev" } | null;
export type Me = { id: string; nick: string; admin: boolean };
export const NICK = /^[0-9A-Za-z가-힣_.-]{2,12}$/;
/** 관리자처럼 보이는 이름은 못 쓴다. */
export const RESERVED = /admin|administrator|관리자|운영자|운영진|scout\.?ai|arena/i;
export const nickKey = (s: string) => s.normalize("NFKC").toLowerCase();
/** Google 이 직접 확인해 준 이메일만. 토큰의 email 은 로그인 뒤 본인이 바꿀 수 있어 관리자 판정에 쓰지 않는다. */
export const googleEmail = (ids?: { provider: string; identity_data?: Record<string, unknown> }[] | null) => { const g = ids?.find((x) => x.provider === "google")?.identity_data; return g?.email_verified === true && typeof g.email === "string" ? g.email.toLowerCase() : ""; };
export const listed = (email: string, list = "") => !!email && list.toLowerCase().split(",").map((x) => x.trim()).filter(Boolean).includes(email.toLowerCase());
export function config(): Config {
  if (process.env.ACCOUNTS_DEV_FILE && !process.env.VERCEL) return { kind: "dev" };
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
  return url && key && process.env.SUPABASE_SECRET_KEY && process.env.PRIVACY_CONTACT ? { kind: "supabase", url, key, providers: (process.env.LOGIN_PROVIDERS || "google").split(",").map((x) => x.trim()).filter(Boolean) } : null;
}
