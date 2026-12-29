// 오늘과 D-day 한 곳 — 한국 날짜끼리 뺀다(지금 '시각'에서 빼지 않는다). 예전엔 헤더가 시각으로 반올림해 낮 12시부터 하루 작았고,
// 이적시장 칸은 현지 날짜로 세어 오전 9시까지 하루 컸다 — 같은 창이 D-3 과 D-4 로 나란히 보였다(2026-12-29).
const H9 = 9 * 36e5, DAY = 864e5;
export const kstDate = (t: number | Date = Date.now()) => new Date(Number(t) + H9).toISOString().slice(0, 10);
/** 연도 없는 '12월 초'의 연도 — 석 달 안에 지난 달이면 지난 것, 아니면 앞으로 올 달(api _month_year 와 같은 규칙). */
export const monthYear = (mo: number, now = kstDate()) => { const y = +now.slice(0, 4), m = +now.slice(5, 7), k = (mo - m + 12) % 12; return y + Math.floor((m - 1 + (k >= 9 ? k - 12 : k)) / 12); };
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / DAY);
/** 오늘(한국)부터 그날까지. 0 = 오늘, 음수 = 지난 날. */
export const daysUntil = (iso: string) => daysBetween(kstDate(), iso);
/** 한국 날짜의 월·일·요일 — 서버가 준 'YYYY-MM-DD' 나 지금 시각을 화면 글자로. */
export const kstParts = (t: number | Date = Date.now()) => { const d = new Date(Number(t) + H9); return { m: d.getUTCMonth() + 1, d: d.getUTCDate(), wd: "일월화수목금토"[d.getUTCDay()], en: ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][d.getUTCDay()], hm: d.toISOString().slice(11, 16) }; };
/** 다음 경기 번호 — 끝나지 않았고 날짜가 오늘(한국)부터인 첫 경기. 결과를 못 받은 옛 경기(11월 컵·연기)가 'NEXT'였다(29개 구단, 2026-12-29).
 *  현지 날짜라 하루는 봐준다(미국 밤 경기는 한국 날짜로 어제). */
export const nextIndex = (xs: { status?: string; date: string }[]) => xs.findIndex((m) => m.status !== "completed" && !noResult(m));
/** 날짜가 지났는데 점수가 없는 경기. */
export const noResult = (m: { status?: string; date: string }) => m.status !== "completed" && m.date.slice(0, 10) < kstDate(Date.now() - DAY);
