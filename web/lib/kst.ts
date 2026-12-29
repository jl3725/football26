// 오늘과 D-day 한 곳 — 한국 날짜끼리 뺀다(지금 '시각'에서 빼지 않는다). 예전엔 헤더가 시각으로 반올림해 낮 12시부터 하루 작았고,
// 이적시장 칸은 현지 날짜로 세어 오전 9시까지 하루 컸다 — 같은 창이 D-3 과 D-4 로 나란히 보였다(2026-12-29).
const H9 = 9 * 36e5, DAY = 864e5;
export const kstDate = (t: number | Date = Date.now()) => new Date(Number(t) + H9).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / DAY);
/** 오늘(한국)부터 그날까지. 0 = 오늘, 음수 = 지난 날. */
export const daysUntil = (iso: string) => daysBetween(kstDate(), iso);
/** 한국 날짜의 월·일·요일 — 서버가 준 'YYYY-MM-DD' 나 지금 시각을 화면 글자로. */
export const kstParts = (t: number | Date = Date.now()) => { const d = new Date(Number(t) + H9); return { m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: "일월화수목금토"[d.getUTCDay()], en: ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][d.getUTCDay()], hm: d.toISOString().slice(11, 16) }; };
