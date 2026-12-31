// 요청 한 번 실패로 화면이 회색 자리표시에 멈추지 않게 — 무료 서버(Render)가 깨는 중이면 첫 요청이 시간 초과될 수 있어 조금 뒤 한 번 더.
// 예전엔 전체 홈만 다시 받았고, 리그 홈은 한 번 실패하면 끝까지 로딩 화면이었다(2026-12-29 점검)
export function retryOnce<T>(f: () => Promise<T>, waitMs = 15000): Promise<T> {
  return f().catch(() => new Promise<T>((res, rej) => setTimeout(() => f().then(res, rej), waitMs)));
}
/** 될 때까지 다시(최대 5번 — 더 늘리면 바쁜 서버에 기다리는 요청만 쌓인다) — 쉬던 서버가 깨는 동안 회색 칸이 영영 남지 않게. alive = 화면이 아직 있나, slow = 첫 실패 뒤 알림. */
export async function keepTrying<T>(f: () => Promise<T>, alive: () => boolean, slow?: () => void, waitMs = 10000): Promise<T> {
  for (let n = 0; ; n++) {
    try { return await f(); } catch (e) {
      if (n >= 4 || !alive()) throw e;
      slow?.(); await new Promise((r) => setTimeout(r, n ? waitMs * 3 : waitMs));
      if (!alive()) throw e;
    }
  }
}
/** 마지막에 보낸 요청의 답만 — 누를 때마다 보내는 화면에서, 늦게 온 앞 요청의 답이 지금 고른 것을 덮지 않게. const [last] = useState(latest) 로 하나 두고 last(요청).then(…) */
export function latest() {
  let n = 0;
  return <T,>(p: Promise<T>): Promise<T> => { const me = ++n; return new Promise<T>((ok, no) => p.then((x) => { if (me === n) ok(x); }, (e) => { if (me === n) no(e); })); };
}
