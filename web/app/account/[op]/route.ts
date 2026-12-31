import { NextResponse, type NextRequest } from "next/server";
import { act, carried, dayOf, record, type Act } from "@/lib/arena/act";
import { answered, call, outside, squadIds, within } from "@/lib/arena/men";
import { raw } from "@/lib/arena/ovr";
import { good, lastOf, rivalAt, roll, type Save } from "@/lib/arena/store";
import { behind, parseNight, withOld, type Night, type Pick, type RawOld } from "@/lib/arena/tonight";
import { parse, type Card, type Data } from "@/lib/arena/types";
import { isAdmin, store, type Daily, type Profile, type User } from "@/lib/account/server";
import { NICK, RESERVED, type Slot } from "@/lib/account/types";

// 계정 요청 — me(누구) · join(가입) · act(게임 행동) · nick · remove. 전부 POST + 로그인 열쇠(Authorization).
// 게임 행동은 화면이 보낸 저장본을 믿지 않는다: 서버에 있는 저장본을 읽어 lib/arena/act.ts 로 계산하고 그 결과만 저장·응답한다.
export const dynamic = "force-dynamic";
const API = process.env.API_BASE!, FRESH = 6e5, MAX = 400_000;            // 백엔드 주소 — next.config.mjs 가 정해 빌드 때 박아 준다(/api 프록시와 같은 곳)
let pool: { at: number; d: Data; n: Night | null } | null = null, busy: Promise<void> | null = null;
const no = (err: string, status = 400) => NextResponse.json({ err }, { status });

const got = async (p: string) => { const r = await fetch(`${API}${p}`, { cache: "no-store", signal: AbortSignal.timeout(25_000) }); if (!r.ok) throw new Error(`${p} ${r.status}`); return r.json(); };
/** 카드·경기 정보 — 10분 동안 같은 것. 다시 받지 못하면 갖고 있던 것으로. */
async function data(): Promise<{ d: Data; n: Night | null }> {
  if (!pool || Date.now() - pool.at > FRESH) {
    busy ??= (async () => {
      const [a, t] = await Promise.all([got("/api/arena"), got("/api/tonight").catch(() => null)]), d = parse(a); if (d.cards.length < 300) throw new Error("cards"); pool = { at: Date.now(), d, n: t ? parseNight(t) : pool?.n ?? null };
      await store()?.keepCards(new Date().toISOString().slice(0, 10), d.cards).catch(() => {});
    })().finally(() => { busy = null; });
    try { await busy; } catch (e) { if (!pool) throw e; }
  }
  return pool!;
}
/** 두세 주 쉬었다 온 사람 — 봉인한 경기가 열흘치 자료보다 오래됐을 때만 오래된 결과를 더한다. 못 받으면 봉인은 그대로, 다음 요청에서 다시. */
let late: { at: number; x: RawOld } | null = null;
async function nightOf(s: Save | null, n: Night | null): Promise<Night | null> { if (!n || !behind(s?.tn, n)) return n; try { if (!late || Date.now() - late.at > 6 * FRESH) late = { at: Date.now(), x: await got("/api/tonight/old") }; return withOld(n, late.x); } catch { return n; } }
/** 카드 목록(팩, OVR 72+) 밖의 선수 — 이 사람이 가진 카드와, 킥오프면 그 상대 구단의 선수까지 번호로 받아 둔다(10분 동안 여러 요청이 같이 쓴다). 길어야 5초, 못 받으면 갖고 있는 것으로 이어 간다.
    목록 밖의 카드는 날마다 하는 보관(keepCards)에 안 들어가므로, 처음 본 것은 따로 보관한다 — 나중에 명단에서 사라져도 카드는 남게. */
const ask = (ids: string[]) => fetch(`${API}/api/arena/players?ids=${encodeURIComponent(ids.join(","))}`, { cache: "no-store", signal: AbortSignal.timeout(4_000) }), held = new Set<string>();
async function fill(d: Data, s: Save | null, i?: number): Promise<void> {
  if (!s) return; const own = outside(d, s.own).slice(0, 2000); if (own.length || i != null) await within(call(d, [...own, ...(i == null ? [] : squadIds(d, rivalAt(roll(s, d, dayOf(s, Date.now())), i)))], ask), 5_000);
  const more = own.flatMap((id) => (held.has(id) ? [] : d.byId.get(id) ?? [])); if (!more.length) return; for (const c of more) held.add(c.id); await store()?.keepCards(null, more).catch(() => {});
}
/** 명단에서 빠진 카드를 가진 사람 — 보관해 둔 마지막 모습을 더한다. 다른 사람 요청과 섞이지 않게 새 표로. */
async function withKept(d: Data, s: Save | null): Promise<{ d: Data; extra: Card[] }> {
  const miss = Object.keys(s?.own ?? {}).filter((id) => !d.byId.has(id)); if (!miss.length) return { d, extra: [] }; const old = await store()!.cards(), extra = miss.flatMap((id) => (old[id] ? [old[id]] : [])); const byId = new Map(d.byId); for (const c of extra) byId.set(c.id, c); return { d: { ...d, byId }, extra };
}
const key = (p: Pick) => `${p.day}/${p.round}/${p.grade ?? ""}`;
function daily(a: Act, was: Save | null, now: Save, coin: number): Daily {
  const paid = (s: Save | null) => (s?.tn?.picks ?? []).reduce((n, p) => n + (p.grade ? p.coin ?? 0 : 0), 0), g = a.t === "full" ? lastOf(now, was?.live?.i ?? 0) : null;
  return { visits: was?.day !== now.day ? 1 : 0, packs: a.t === "pack" || (a.t === "form" && !was?.offer) ? 1 : 0, premium: (a.t === "pack" && a.premium) || (a.t === "form" && !was?.offer) ? 1 : 0, games: g ? 1 : 0, wins: g && g.gf > g.ga ? 1 : 0, earned: coin + Math.max(0, paid(now) - paid(was)), coins: now.coins };
}
async function play(u: User, p: Profile, slot: Slot, a: Act) {
  const st = store()!, { d: d0, n } = await data();
  for (let k = 0; k < 4; k++) {
    const row = await st.load(u.id, slot), was = row?.save ?? null; await fill(d0, was, a.t === "start" ? a.i : undefined); const { d, extra } = await withKept(d0, was), test = slot === "test";
    const o = act(was, d, a, { now: Date.now(), night: await nightOf(was, n), test }), save = o.save ?? null;
    if (save && save !== was) {
      const seen = new Set((was?.tn?.picks ?? []).map(key)), picks = test ? [] : (save.tn?.picks ?? []).filter((x) => !x.guest && !seen.has(key(x))).map(record), coin = "err" in o ? 0 : (o.coin ?? 0) + (o.drawn ?? []).reduce((x, c) => x + c.coin, 0);
      if (!(await st.commit(u.id, slot, row?.rev ?? 0, save, picks, save.day || dayOf(save, Date.now()), test ? {} : { ...daily(a, was, save, coin), ...(!("err" in o) && o.end ? { games: 1, wins: +(o.end.gf > o.end.ga) } : null) }))) continue;           // 다른 기기에서 먼저 바꿈 — 새로 읽어 다시
    }
    return NextResponse.json({ ...o, save, extra });
  }
  return no("다른 기기와 겹친 요청 · 다시 시도", 409);
}
/** 브라우저에서 가져온 기록 — 모양을 확인하고, 시험용 표시와 진행 중 경기는 뺀다. 가져온 선택(guest)은 공식 전적에 안 넣는다. 구단 이름·문장·경험치는 act.ts 규칙으로 다시 보고, 훈련으로 키웠다는 값은 가져오지 않는다(ovr.ts). 목록 밖의 카드를 확인하지 못했으면 버리지 않고 다음에 다시 — 옮기는 일은 한 번뿐이다. */
async function brought(x: unknown, d: Data): Promise<Save | null> { if (!good(x)) return null; await fill(d, x); if (!answered(d, outside(d, x.own))) throw new Error("players"); const s = x as Save, own = Object.fromEntries(Object.entries(s.own).filter(([id]) => d.byId.has(id)).slice(0, 2000).map(([id, o]) => [id, raw(o)])), has = (id: string | null) => (id && own[id] ? id : null); return Object.keys(own).length < 11 ? null : { ...s, ...carried(s), own, xi: s.xi.map(has), live: null, off: undefined, tn: s.tn && { ...s.tn, picks: s.tn.picks.map((p) => ({ ...p, guest: true })) }, coins: Math.min(s.coins, 20_000) }; }

export async function POST(req: NextRequest, { params }: { params: { op: string } }) {
  const st = store(); if (!st) return no("로그인 준비 중", 503);
  const t = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1], u = t ? await st.who(t).catch(() => null) : null; if (!u) return no("로그인 필요", 401);
  const text = await req.text(); if (text.length > MAX) return no("너무 큰 요청", 413); let b: Record<string, unknown>; try { b = JSON.parse(text || "{}"); } catch { return no("잘못된 요청"); } if (!b || typeof b !== "object") return no("잘못된 요청");
  try {
    const p = await st.profile(u.id), boss = await isAdmin(u, p), me = async (q: Profile) => NextResponse.json({ me: { id: q.id, nick: q.nick, admin: await isAdmin(u, q) } }), nick = String(b.nick ?? "").trim(), badNick = () => (!NICK.test(nick) ? "닉네임은 한글·영문·숫자 2~12자" : RESERVED.test(nick) && !boss ? "쓸 수 없는 닉네임" : "");
    if (params.op === "join") {
      if (p) return me(p); if (b.age14 !== true || b.agree !== true) return no("나이 확인과 처리방침 동의 필요"); const e = badNick(); if (e) return no(e);
      const save = b.save ? await brought(b.save, (await data()).d) : null, q = await st.join(u.id, nick); if (q === "taken") return no("이미 있는 닉네임", 409);
      if (save) await st.commit(u.id, "main", 0, save, [], save.day, {}); return me(q);
    }
    if (params.op === "remove") { await st.remove(u.id); return NextResponse.json({ ok: true }); }
    if (params.op === "me") return p ? me(p) : NextResponse.json({ me: null });
    if (!p) return no("가입 전", 404);
    if (params.op === "nick") { const e = badNick(); if (e) return no(e); const q = await st.rename(u.id, nick); return q === "taken" ? no("이미 있는 닉네임", 409) : me(q); }
    if (params.op === "act") { const slot: Slot = b.slot === "test" ? "test" : "main", a = b.act as Act; if (!a || typeof a !== "object" || typeof a.t !== "string") return no("잘못된 요청"); if ((slot === "test" || a.t === "adm") && !boss) return no("관리자 전용", 403); return await play(u, p, slot, a); }
    return no("없는 주소", 404);
  } catch (e) { console.error("account", params.op, e instanceof Error ? e.message : "error"); return no("서버 오류 · 잠시 뒤 다시", 500); }
}
