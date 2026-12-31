import { clubAt, type Rival } from "./rivals";
import { cardsOf, pidOf, revive, type Card, type Data } from "./types";

// 출전 명단 — 카드 목록(d.cards = 팩에서 나오는 OVR 72+)에 없는 선수를 필요할 때만 번호로 받아 d.byId 에 앉힌다: 곧 상대할 구단의 선발·벤치, 목록 밖의 보유 카드.
// 팩 · 수집률 · 올스타는 d.cards 만, 선발 · 벤치 · 교체 · 경기 기록은 d.byId 를 본다. 전원(약 7천 명)은 받지 않는다(서버 src/arena_men.py, GET /api/arena/players).
// 못 받아도 경기를 막지 않는다 — 목록에 있는 선수만으로 그대로 치르고, 다음에 다시 묻는다. 명단이 없는 옛 배포본(404)에는 더 묻지 않는다.
/** 한 번에 묻는 선수 수(서버의 한도와 같다) · 킥오프를 늦출 수 있는 가장 긴 시간(ms) · 실패한 뒤 다시 묻지 않는 시간(ms) */
export const MANY = 100, WAIT = 2500, REST = 20_000;
export type Got = { fields: string[]; players: unknown[][]; crests?: Data["crests"] };
type Ask = (ids: string[]) => Promise<Pick<Response, "ok" | "status" | "json">>;
type Note = { told: Set<string>; none?: true; rest: number; line: Promise<unknown> };
const notes = new WeakMap<Data["byId"], Note>(), lists = new WeakMap<Card[], Set<string>>(), OK = /^[^,\u0000-\u001f\u007f]{1,80}$/;
const noteOf = (d: Data): Note => { let n = notes.get(d.byId); if (!n) notes.set(d.byId, (n = { told: new Set(), rest: 0, line: Promise.resolve() })); return n; };
/** 팩에서 나오는 선수인가 — 특별판은 그 선수로 본다. */
export const listed = (d: Pick<Data, "cards">, id: string): boolean => { let s = lists.get(d.cards); if (!s) lists.set(d.cards, (s = new Set(d.cards.map((c) => c.id)))); return s.has(pidOf(id)); };
/** 가진 카드 가운데 목록 밖의 선수 — 저장본에 마지막 모습이 있어도 오늘 값을 묻는다. */
export const outside = (d: Data, own: Record<string, unknown>): string[] => [...new Set(Object.keys(own).map(pidOf))].filter((id) => !listed(d, id));
/** 그 구단의 선발·벤치에서 아직 없는 선수 — 옛 배포본(번호 없는 구단)이면 빈 목록. */
export const squadIds = (d: Data, v?: Rival | null): string[] => { const c = v?.kind === "club" ? clubAt(d, v) : undefined; return c ? [...c.xi.flatMap((m) => m.id ?? []), ...(c.bench ?? [])].filter((id) => !d.byId.has(id)) : []; };

/** 받은 줄을 앉힌다 — 카드 목록에 있는 선수는 목록의 값이 먼저. 그 선수의 특별판에도 오늘의 기록을 붙인다. */
export function seat(d: Data, x: Got): number {
  if (!Array.isArray(x?.fields) || !Array.isArray(x.players)) return 0; let n = 0;
  for (const c of cardsOf(x.fields, x.players)) { if (typeof c.id !== "string" || !c.at || listed(d, c.id)) continue; d.byId.set(c.id, c); n++; for (const i of d.issues) for (const s of i.cards) if (s.sp!.pid === c.id) Object.assign(s, revive(s, c)); }
  if (n && x.crests) d.crests = { ...x.crests, ...d.crests }; return n;
}
const web: Ask = async (ids) => { const c = new AbortController(), t = setTimeout(() => c.abort(), 8000); try { const r = await fetch(`/api/arena/players?ids=${encodeURIComponent(ids.join(","))}`, { signal: c.signal }), x = r.ok ? await r.json() : null; return { ok: r.ok, status: r.status, json: async () => x }; } finally { clearTimeout(t); } };
/** 번호로 묻는다 — 새로 앉힌 선수가 있으면 true. 한 번 답을 들은 번호는 다시 묻지 않고, 겹쳐 부르면 앞의 것이 끝난 뒤 남은 것만. 실패해도 던지지 않고, 잠시 동안은 묻지 않는다(서버가 멈춘 동안 줄지어 기다리지 않게). */
export function call(d: Data, ids: string[], ask: Ask = web): Promise<boolean> {
  const n = noteOf(d), job = n.line.then(async () => {
    const xs = [...new Set(ids)].filter((id) => OK.test(id) && !n.told.has(id)); let got = false;
    for (let i = 0; i < xs.length && !n.none && Date.now() >= n.rest; i += MANY) { const part = xs.slice(i, i + MANY), r = await ask(part); if (r.status === 404) n.none = true; if (!r.ok) { n.rest = Date.now() + REST; break; } got = seat(d, (await r.json()) as Got) > 0 || got; for (const id of part) n.told.add(id); }
    return got;
  }).catch(() => { n.rest = Date.now() + REST; return false; });
  n.line = job; return job;
}
/** 이 번호들의 답을 다 들었는가 — 명단이 없는 배포본이면 들을 것이 없다. */
export const answered = (d: Data, ids: string[]): boolean => { const n = noteOf(d); return !!n.none || ids.every((id) => d.byId.has(id) || n.told.has(id) || !OK.test(id)); };
/** 길어야 ms 만 기다린다. */
export const within = (p: Promise<boolean>, ms = WAIT): Promise<boolean> => Promise.race([p, new Promise<boolean>((r) => { setTimeout(() => r(false), ms); })]);
