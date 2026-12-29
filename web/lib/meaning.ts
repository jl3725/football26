// 숫자의 '뜻' — 사이트 전체가 같은 단어·같은 색으로 읽히게 하는 한 곳.
// 2026-10-15 사용자 지적: SEASON PROFILE 'ATTACK OUTPUT 52' 가 초록색이라 축구를 잘 모르는 사람은 52 가 좋은 건지
// 알 수 없다. 화면마다 색 기준이 달랐다(OVR 등급표 3종, 초록·빨강 계열 5~6가지, OVR 용 tier() 를 '50 = 평균' 지수에 사용).
// 규칙: 숫자 옆에는 이 파일의 단어(MeaningTag)를 붙이고, 색은 TONE 다섯 단계만 쓴다.

import { kstDate, monthYear } from "@/lib/kst";

export type Tone = "best" | "good" | "avg" | "weak" | "bad";
export const TONE: Record<Tone, { c: string; bg: string; bar: string }> = {
  best: { c: "#3ecf8e", bg: "rgba(62,207,142,0.16)", bar: "linear-gradient(90deg,#1f9e6a,#3ecf8e)" },
  good: { c: "#9be0bd", bg: "rgba(155,224,189,0.13)", bar: "linear-gradient(90deg,#3f8f6b,#8fd8b2)" },
  avg: { c: "#aeb7c7", bg: "rgba(174,183,199,0.12)", bar: "linear-gradient(90deg,#5b6576,#9aa4b4)" },
  weak: { c: "#f2b06f", bg: "rgba(242,176,111,0.15)", bar: "linear-gradient(90deg,#a8692c,#f2b06f)" },
  bad: { c: "#ff7a8a", bg: "rgba(255,122,138,0.15)", bar: "linear-gradient(90deg,#b8404f,#ff7a8a)" },
};
export type Meaning = { label: string; tone: Tone; c: string; bg: string; bar: string };
const m = (label: string, tone: Tone): Meaning => ({ label, tone, ...TONE[tone] });

/** 리그 안 상대 지수 0~99 — 50 = 리그 평균(팀 프로필·전술 성향·분석 지수). */
export function idxMeaning(v: number | null | undefined): Meaning {
  if (v == null || Number.isNaN(v)) return m("자료 없음", "avg");
  if (v >= 80) return m("리그 최상위", "best");
  if (v >= 62) return m("평균 이상", "good");
  if (v > 38) return m("평균권", "avg");
  if (v > 20) return m("평균 이하", "weak");
  return m("리그 최하위", "bad");
}
export const IDX_NOTE = "50 = 리그 평균 · 62+ 평균 이상 · 80+ 리그 최상위 · 38 이하 평균 이하";

/** 백분위 0~100(높을수록 좋음) → '상위 N%'. */
export function pctMeaning(p: number | null | undefined): Meaning {
  if (p == null || Number.isNaN(p)) return m("자료 없음", "avg");
  const top = Math.max(1, Math.round(100 - p));
  if (p >= 90) return m(`상위 ${top}%`, "best");
  if (p >= 70) return m(`상위 ${top}%`, "good");
  if (p >= 30) return m("평균권", "avg");
  if (p >= 10) return m(`하위 ${Math.max(1, Math.round(p))}%`, "weak");
  return m(`하위 ${Math.max(1, Math.round(p))}%`, "bad");
}

/** 리그 순위(1 = 최고). */
export function rankMeaning(rank: number | null | undefined, n: number | null | undefined): Meaning {
  if (!rank || !n) return m("자료 없음", "avg");
  const q = (rank - 0.5) / n;
  if (q <= 0.15) return m("리그 최상위", "best");
  if (q <= 0.35) return m("상위권", "good");
  if (q < 0.65) return m("중위권", "avg");
  if (q < 0.85) return m("하위권", "weak");
  return m("리그 최하위", "bad");
}

/** 팀 안 영향력 순위(NETWORK LEADERSHIP) — 상위 3 리더 그룹 · 상위 7 코어(NETWORK 코어와 같은 수) · 절반 안 주축 · 그 밖 로테이션. */
export function influenceMeaning(rank: number | null | undefined, n: number | null | undefined): Meaning {
  if (!rank || !n) return m("자료 없음", "avg");
  if (rank <= 3) return m("리더 그룹", "best");
  if (rank <= 7) return m("코어", "good");
  if (rank <= Math.ceil(n / 2)) return m("주축", "avg");
  return m("로테이션", "weak");
}

// OVR(현재 기량 45~99) — OVR GUIDE 와 같은 띠. tier()(lib/ui) 도 같은 경계를 쓴다.
export const OVR_BANDS: { min: number; range: string; en: string; ko: string; desc: string; c: string; deep: string }[] = [
  { min: 90, range: "90+", en: "WORLD CLASS", ko: "월드클래스", desc: "세계 최정상 — 전체 리그 통틀어 10명 안팎", c: "#f9dd7e", deep: "#c2902a" },
  { min: 86, range: "86–89", en: "ELITE", ko: "엘리트", desc: "빅클럽 핵심 주전 · 대표팀 주축", c: "#7fe3b0", deep: "#1f8a4c" },
  { min: 82, range: "82–85", en: "TOP STARTER", ko: "상위 주전", desc: "상위권 팀 주전", c: "#8fdde3", deep: "#2a8f97" },
  { min: 77, range: "77–81", en: "STARTER", ko: "주전급", desc: "리그 주전급", c: "#7fb4f0", deep: "#2b62b0" },
  { min: 72, range: "72–76", en: "ROTATION", ko: "로테이션", desc: "로테이션 · 중하위권 주전", c: "#b3bccb", deep: "#5b6576" },
  { min: 65, range: "65–71", en: "SQUAD", ko: "스쿼드", desc: "백업 · 성장 중인 유망주", c: "#8f99aa", deep: "#454d5b" },
  { min: 0, range: "~64", en: "FRINGE", ko: "검증 전", desc: "출전이 적거나 검증 전", c: "#6f7889", deep: "#3a414d" },
];
export function ovrBand(ovr: number) {
  return OVR_BANDS.find((b) => ovr >= b.min) ?? OVR_BANDS[OVR_BANDS.length - 1];
}
export function ovrMeaning(ovr: number | null | undefined): Meaning {
  if (ovr == null) return m("자료 없음", "avg");
  const b = ovrBand(ovr);
  const tone: Tone = ovr >= 86 ? "best" : ovr >= 82 ? "good" : ovr >= 77 ? "avg" : ovr >= 72 ? "weak" : "bad";
  return { ...m(b.ko, tone), c: b.c };
}

/** 폼(이번 시즌 리그·포지션 안 위치 45~99, 중앙 72). */
export function formMeaning(f: number | null | undefined): Meaning {
  if (f == null) return m("기록 부족", "avg");
  if (f >= 90) return m("절정", "best");
  if (f >= 80) return m("좋음", "good");
  if (f >= 64) return m("보통", "avg");
  if (f >= 55) return m("주춤", "weak");
  return m("부진", "bad");
}
export const FORM_NOTE = "SEASON 폼 = 이번 시즌 평점·공격포인트로 본 같은 리그·포지션 안 위치(72 = 중간, 90+ ≈ 상위 17%, 94+ 상위 10%) · 출전이 적으면 중간 쪽으로";
export const RECENT_NOTE = "LAST 5 폼 = 최근 5경기(전 대회 · 최근 60일) 경기 평점(원천 평균 · 출전 시간 가중 — 짧은 교체는 덜)의 같은 리그·포지션 안 위치(72 = 중간) — 시즌 폼과 따로 본다. 2경기 미만이면 없음";

/** Sofascore 평점(리그 평균 6.8~6.9) — Sofascore 앱과 같은 감각: 7.0 부터 '좋음'(초록). */
export function ssMeaning(r: number | null | undefined): Meaning {
  if (r == null || !r) return m("기록 부족", "avg");
  if (r >= 7.5) return m("최상급", "best");
  if (r >= 7.0) return m("좋음", "good");
  if (r >= 6.6) return m("보통", "avg");
  if (r >= 6.3) return m("아쉬움", "weak");
  return m("부진", "bad");
}
export const SS_NOTE = "평점 = 시즌 평점, Sofascore·FotMob·365Scores 세 출처 평균(같은 척도로 맞춤 · 리그 평균 6.8~6.9 · 7.0+ 좋음 · 7.5+ 최상급). "
  + "경기별 평점(최근 폼·SEASON LOG RTG)은 원천 평균을 FotMob 척도로 보여 줘 조금 높게 나온다";

/** 0~100 적합도·유사도·점수(높을수록 좋음, 50 = 보통). */
export function scoreMeaning(v: number | null | undefined): Meaning {
  if (v == null) return m("자료 없음", "avg");
  if (v >= 80) return m("매우 높음", "best");
  if (v >= 65) return m("높음", "good");
  if (v >= 45) return m("보통", "avg");
  if (v >= 30) return m("낮음", "weak");
  return m("매우 낮음", "bad");
}

/** 포지션 뎁스 0~100(2·3번째 옵션의 질 + 인원). */
export function depthMeaning(d: number): Meaning {
  if (d >= 75) return m("탄탄", "best");
  if (d >= 65) return m("양호", "good");
  if (d >= 55) return m("보통", "avg");
  if (d >= 45) return m("얇음", "weak");
  return m("매우 얇음", "bad");
}

/** 승률·확률(%) — 기준(무작위 33% 등) 대비. */
export function vsBaseline(v: number, base: number): Meaning {
  const d = v - base;
  if (d >= 15) return m("기준보다 크게 높음", "best");
  if (d >= 5) return m("기준보다 높음", "good");
  if (d > -5) return m("기준 수준", "avg");
  return m("기준보다 낮음", "weak");
}

/** 차이 값(+면 좋음) 색. */
export function signTone(v: number, eps = 0): Meaning {
  return v > eps ? m("좋아짐", "good") : v < -eps ? m("나빠짐", "weak") : m("변화 없음", "avg");
}

/** 경기당 승점(0~3) — 시즌 페이스(38경기 환산 대략: 2.2 ≈ 84점 우승권 · 1.8 ≈ 68점 유럽권 · 1.0 ≈ 38점 강등권). */
export function ppgMeaning(v: number | null | undefined): Meaning {
  if (v == null || Number.isNaN(v)) return m("자료 없음", "avg");
  if (v >= 2.2) return m("우승권 페이스", "best");
  if (v >= 1.75) return m("유럽권 페이스", "good");
  if (v >= 1.25) return m("중위권 페이스", "avg");
  if (v >= 1.0) return m("하위권 페이스", "weak");
  return m("강등권 페이스", "bad");
}

// 결장 종류 — 부상(✚)과 출장 정지(빨간 카드 모양 SusCard)를 따로. 다우먼 출장 정지가 ✚·'부상'으로 보였다(2026-11-03 사용자)
export type Absence = "injury" | "suspension" | null | undefined;
export const absenceWord = (k: Absence) => (k === "suspension" ? "출장 정지" : "부상");
// '11월 말 복귀 예상'처럼 이미 '복귀'가 든 FotMob 문구에 '복귀 예정'을 또 붙이지 않게
/** 복귀일 — '03/01/2027'(TM, 일/월)·'2027-01-03' → '1/3'. 지난 날짜면 '복귀 시점 미정', 글은 그대로. '~03/01' 이 3월 1일로 읽히고
 *  12/20 복귀 예정이던 선수가 12/29 에도 '~20/12' 였다(2026-12-29). */
export const backBy = (u?: string | null): string => {
  const t = (u ?? "").trim(), a = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t), b = /^(\d{4})-(\d{2})-(\d{2})/.exec(t), iso = a ? `${a[3]}-${a[2]}-${a[1]}` : b ? t.slice(0, 10) : "";
  if (!t || t.toLowerCase() === "nan") return "";
  const q = /^(\d{1,2})월\s*(초|중순|말)?\s*복귀 예상$/.exec(t);                                        // FotMob '12월 초 복귀 예상' — 그 열흘이 지났으면 미정
  if (q) { const now = kstDate(), y = monthYear(+q[1]), end = q[2] === "초" ? 10 : q[2] === "중순" ? 20 : 31; return `${y}-${q[1].padStart(2, "0")}-${end}` < now ? "복귀 시점 미정" : t; }
  return !iso ? t : iso < kstDate() ? "복귀 시점 미정" : `${+iso.slice(5, 7)}/${+iso.slice(8, 10)}`;
};
export const untilText = (u?: string | null) => { const t = backBy(u); return /^\d{1,2}\/\d{1,2}$/.test(t) ? `${t} 복귀 예정` : /^(약|몇|며칠)/.test(t) ? `${t} 결장 예상` : t; };      // 날짜에만 '복귀 예정' — '보도 BBC 복귀 예정'이 있었다
