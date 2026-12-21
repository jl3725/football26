// 이적시장 창 표시 — 홈 TRANSFER WINDOW 띠·팀 WINDOW 카드가 같은 말·같은 날짜 계산을 쓰게 한 곳에.
// 날짜는 서버 src/season_context.current_window()(opens·closes, 지금은 전 리그 공통 기본값).
import type { Window } from "./api";

const DAY = 86_400_000;

// 'YYYY-MM-DD' 를 그 날 0시(브라우저 시간대)로 — 날짜 차이만 센다
const dayOf = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1).getTime();
};
const todayMs = () => {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
};

export type WindowPhase = "open" | "deadline" | "soon" | "closed";

export function windowInfo(w?: Window | null, soonDays = 14) {
  if (!w) return null;
  const en = (w.is_open ? w.window : w.opens?.slice(5, 7) === "01" ? "winter" : "summer") === "winter" ? "WINTER" : "SUMMER";
  const kr = w.is_open ? (w.kr ?? "") : (w.next_kr ?? "");
  if (w.is_open && w.closes) {
    const left = Math.round((dayOf(w.closes) - todayMs()) / DAY);
    return { phase: (left <= 1 ? "deadline" : "open") as WindowPhase, en, kr, days: Math.max(0, left), date: w.closes };
  }
  if (!w.is_open && w.opens) {
    const until = Math.round((dayOf(w.opens) - todayMs()) / DAY);
    return { phase: (until > 0 && until <= soonDays ? "soon" : "closed") as WindowPhase, en, kr, days: until, date: w.opens };
  }
  return { phase: "closed" as WindowPhase, en, kr, days: null as number | null, date: null as string | null };
}

export const mmdd = (iso: string | null | undefined) => (iso ? `${iso.slice(5, 7)}.${iso.slice(8, 10)}` : "");
export const dLabel = (days: number | null) => (days == null ? "" : days <= 0 ? "D-DAY" : `D-${days}`);
