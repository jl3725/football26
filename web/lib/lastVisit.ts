"use client";
import { useCallback, useEffect, useState } from "react";

// 지난 방문 뒤 새로 생긴 소식 — 팀마다 마지막으로 본 소식 목록을 이 브라우저에만 저장한다.
// 새로고침하자마자 '새 소식'이 사라지지 않게, 30분 넘게 떠나 있다가 돌아왔을 때만 기준을 옮긴다.
type Visit = { at: string; ids: string[] };
type Saved = { base: Visit | null; last: Visit };
const AWAY_MS = 30 * 60_000;
const keyOf = (team: string) => `visit_${team}`;

export function nextVisit(prev: Saved | null, ids: string[], now: Date): Saved {
  const last = { at: now.toISOString(), ids: ids.slice(0, 200) };
  if (!prev?.last?.at) return { base: null, last };
  const away = now.getTime() - Date.parse(prev.last.at) > AWAY_MS;
  return { base: away ? prev.last : prev.base, last };
}

/** ids = 지금 소식 번호(받는 중이면 null). since = 지난 방문 시각(첫 방문이면 ""). */
export function useSinceVisit(team: string, ids: string[] | null) {
  const [base, setBase] = useState<Visit | null>(null);
  const sig = ids?.join("\n");
  useEffect(() => {
    if (!ids) return;
    let prev: Saved | null = null;
    try { prev = JSON.parse(localStorage.getItem(keyOf(team)) || "null"); } catch { /* 저장소 차단 — 첫 방문처럼 */ }
    const nx = nextVisit(prev, ids, new Date());
    setBase(nx.base);
    try { localStorage.setItem(keyOf(team), JSON.stringify(nx)); } catch { /* 저장소 차단 */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [team, sig]);
  const isNew = useCallback((id: string) => !!base && !base.ids.includes(id), [base]);
  return { since: base?.at ?? "", isNew };
}
