// 이적시장 창 표시 — 홈 TRANSFER WINDOW 띠·DEADLINE DAY·팀 WINDOW 카드가 같은 말·같은 날짜 계산을 쓰게 한 곳에.
// 날짜는 리그마다 다르다(FIFA 등록 기간 → 서버 src/season_context.league_window). 마감 '시각'은 FIFA 자료에 없어 현지 날짜까지만 센다.
import type { Window } from "./api";

const DAY = 86_400_000;

// 'YYYY-MM-DD' 를 그 날 0시(브라우저 시간대)로 — 날짜 차이만 센다
const dayOf = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1).getTime();
};
// 그 리그 현지의 오늘 — 2/1 마감은 한국 2/2 아침까지 D-DAY 다
const localToday = (tz?: string | null) => {
  try {
    return dayOf(new Date().toLocaleDateString("en-CA", { timeZone: tz || "Europe/London" }));
  } catch {
    const n = new Date();
    return new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  }
};
export const daysTo = (iso: string, tz?: string | null) => Math.round((dayOf(iso) - localToday(tz)) / DAY);

// deadline = 마감 이틀 전부터 · shut = 마감일이 지났고 막판 발표가 들어오는 하루(서버는 아직 열린 창으로 둔다)
export type WindowPhase = "open" | "deadline" | "shut" | "soon" | "closed";
type WinLike = Pick<Window, "is_open" | "opens" | "closes" | "kr" | "next_kr" | "tz"> & { window: string };

export function windowInfo(w?: WinLike | null, soonDays = 14) {
  if (!w) return null;
  const winter = w.is_open ? w.window === "winter" : w.next_kr ? w.next_kr === "겨울" : ["12", "01"].includes(w.opens?.slice(5, 7) ?? "");
  const en = winter ? "WINTER" : "SUMMER", kr = winter ? "겨울" : "여름";
  if (w.is_open && w.closes) {
    const left = daysTo(w.closes, w.tz);
    return { phase: (left < 0 ? "shut" : left <= 2 ? "deadline" : "open") as WindowPhase, en, kr, days: left, date: w.closes };
  }
  if (!w.is_open && w.opens) {
    const until = daysTo(w.opens, w.tz);
    return { phase: (until >= 0 && until <= soonDays ? "soon" : "closed") as WindowPhase, en, kr, days: until, date: w.opens };
  }
  return { phase: "closed" as WindowPhase, en, kr, days: null as number | null, date: null as string | null };
}

export const mmdd = (iso: string | null | undefined) => (iso ? `${iso.slice(5, 7)}.${iso.slice(8, 10)}` : "");
export const dLabel = (days: number | null) => (days == null ? "" : days < 0 ? "CLOSED" : days === 0 ? "D-DAY" : `D-${days}`);
