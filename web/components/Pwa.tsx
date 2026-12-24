"use client";
import { useEffect, useState } from "react";

// 서비스 워커(public/sw.js) 등록 + '저장된 기록' 알림. 서버가 늦거나 연결이 끊겨 저장본을 보여 줄 때만 한 줄이 뜬다.
type Msg = { from?: string; type: "saved" | "same" | "fresh" | "down"; key: string; at?: number };
const OFF = process.env.NEXT_PUBLIC_SW === "off" || process.env.NODE_ENV !== "production";
const when = (t: number) => new Date(t).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });

export default function Pwa() {
  const [old, setOld] = useState<Record<string, number>>({}), [fresh, setFresh] = useState(false), [down, setDown] = useState(false);
  useEffect(() => {
    const sw = navigator.serviceWorker; if (!sw) return;
    if (OFF) {                                            // 끔 — 예전에 깔린 것까지 걷어낸다
      sw.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
      window.caches?.keys().then((ks) => ks.filter((k) => k.startsWith("sc-")).forEach((k) => window.caches.delete(k))).catch(() => {});
      return;
    }
    const hear = (e: MessageEvent<Msg>) => {
      const m = e.data; if (m?.from !== "sw") return;
      if (m.type === "saved") setOld((o) => ({ ...o, [m.key]: m.at ?? 0 }));
      else if (m.type === "down") setDown(true);
      else { setDown(false); setOld((o) => { const n = { ...o }; delete n[m.key]; return n; }); if (m.type === "fresh") setFresh(true); }
    };
    sw.addEventListener("message", hear);
    sw.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
    return () => sw.removeEventListener("message", hear);
  }, []);
  const ts = Object.values(old);
  if (!ts.length && !fresh) return null;
  return (
    <p className="pwa-note" role="status">
      {fresh ? <>새 기록 도착<button type="button" onClick={() => window.location.reload()}>새로 고침</button></>
        : <><b>저장된 기록</b>{when(Math.min(...ts))} 기준 · {down ? "서버 연결 안 됨" : "새 기록 확인 중"}</>}
    </p>
  );
}
