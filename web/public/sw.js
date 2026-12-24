/* SCOUT.AI 서비스 워커 — 다시 열 때 바로 보이고, 서버가 잠들었거나 연결이 끊겨도 마지막으로 본 기록을 보여 준다.
   · /_next/static  이름에 해시가 있어 바뀌지 않는다 → 저장본 먼저
   · /cutouts       저장본 먼저, 뒤에서 새로 받기
   · 화면(HTML)      서버 먼저(4초) → 안 되면 저장본
   · /api GET       서버 먼저(2.5초) → 늦거나 실패면 저장본 + 화면에 알림(components/Pwa.tsx), 새 기록이 오면 다시 알림
   실시간 경로·질문(POST)·다른 사이트 사진은 건드리지 않는다. 끄기: NEXT_PUBLIC_SW=off 로 배포(등록 해제 + 저장본 삭제). */
const V = "1", STATIC = `sc-static-${V}`, PAGE = `sc-page-${V}`, API = `sc-api-${V}`, ALL = [STATIC, PAGE, API];
const WAIT = 2500, WAIT_SLOW = 500, MAX_AGE = 3 * 864e5, KEEP = { [API]: 160, [STATIC]: 260, [PAGE]: 6 };
const LIVE = /^\/api\/(standings-live|scout|ops|health|refresh)/;
let slowUntil = 0;                                        // 서버가 늦은 걸 한 번 알았으면 1분은 오래 기다리지 않는다

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith("sc-") && !ALL.includes(k)) await caches.delete(k);
  await self.clients.claim();
})()));

const late = (ms) => new Promise((r) => setTimeout(r, ms, null));
async function save(name, key, res) {
  try {
    const c = await caches.open(name), h = new Headers(res.headers); h.set("x-saved-at", String(Date.now()));
    const copy = new Response(await res.blob(), { status: 200, headers: h });
    await c.delete(key); await c.put(key, copy);          // 다시 넣어 가장 최근으로
    const ks = await c.keys(); for (const k of ks.slice(0, Math.max(0, ks.length - KEEP[name]))) await c.delete(k);
  } catch { /* 저장 공간 부족 — 저장만 건너뛴다 */ }
}
const tell = async (id, msg) => { const c = id && await self.clients.get(id); if (c) c.postMessage({ from: "sw", ...msg }); };

async function asset(e, fixed) {
  const c = await caches.open(STATIC), old = await c.match(e.request);
  const net = () => fetch(e.request).then((r) => { if (r.ok) e.waitUntil(save(STATIC, e.request, r.clone())); return r; });
  if (old) { if (!fixed) e.waitUntil(net().catch(() => {})); return old; }
  return net();
}

async function page(e, url) {
  const key = url.origin + url.pathname, net = fetch(e.request).then((r) => { if (r.ok && r.type === "basic" && !r.redirected) e.waitUntil(save(PAGE, key, r.clone())); return r; });
  const old = await (await caches.open(PAGE)).match(key);
  if (!old) return net;
  const r = await Promise.race([net.catch(() => null), late(4000)]);
  e.waitUntil(net.catch(() => {}));
  return r && r.status < 500 ? r : old;
}

async function api(e) {
  const key = e.request.url, c = await caches.open(API), old = await c.match(key), at = Number(old?.headers.get("x-saved-at")) || 0;
  const net = fetch(e.request);
  if (!old || Date.now() - at > MAX_AGE) { const r = await net; if (r.ok) e.waitUntil(save(API, key, r.clone())); return r; }
  const r = await Promise.race([net.catch(() => null), late(Date.now() < slowUntil ? WAIT_SLOW : WAIT)]);
  if (r && r.ok) { slowUntil = 0; e.waitUntil(save(API, key, r.clone())); return r; }
  if (r && r.status < 500) return r;                      // 404 등은 서버의 답 그대로
  slowUntil = Date.now() + 60000;
  const shown = old.clone();
  e.waitUntil((async () => {
    await tell(e.clientId, { type: "saved", key, at });
    try {
      const f = await net; if (!f.ok) throw 0;
      const [a, b] = await Promise.all([old.text(), f.clone().text()]);
      await save(API, key, f); await tell(e.clientId, { type: a === b ? "same" : "fresh", key });
    } catch { await tell(e.clientId, { type: "down", key }); }
  })());
  return shown;
}

self.addEventListener("fetch", (e) => {
  const q = e.request, u = new URL(q.url);
  if (q.method !== "GET" || u.origin !== self.location.origin) return;
  if (q.mode === "navigate") return e.respondWith(page(e, u));
  if (u.pathname.startsWith("/_next/static/")) return e.respondWith(asset(e, true));
  if (u.pathname.startsWith("/cutouts/") || u.pathname.startsWith("/icons/")) return e.respondWith(asset(e, false));
  if (u.pathname.startsWith("/api/") && !LIVE.test(u.pathname)) e.respondWith(api(e));
});
