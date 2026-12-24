// 선수 화면(v2) 표기 — 숫자·날짜·색 대비.
import type { Meaning } from "@/lib/meaning";

const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
/** 상대 휘도 0(검정)~1(흰색). */
export function luminance(hex: string): number {
  const h = hex.replace("#", "");
  const f = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(f, 16);
  return 0.2126 * lin(((n >> 16) & 255) / 255) + 0.7152 * lin(((n >> 8) & 255) / 255) + 0.0722 * lin((n & 255) / 255);
}
/** 구단 색 위에 놓을 글자색 — 흰 글자가 대비 4.5 를 넘으면 흰색(붉은·파란 구단), 아니면 검정(하늘·노랑·흰색 구단). */
export const inkOn = (hex: string) => (1.05 / (luminance(hex) + 0.05) >= 4.5 ? "#ffffff" : "#0d0f0d");

/** 넓게 까는 구단 색 — 검정에 가까운 색은 화면 바탕에 묻혀 살짝 올린다. */
export const clubBg = (hex: string) => (luminance(hex) < 0.012 ? "#262c2a" : hex);

export const ym = (s?: string | null) => (s ? s.slice(0, 7).replace("-", ".") : "");
export const md = (s: string) => s.slice(5).replace("-", ".");

/** 계약 남은 기간 — '1년 6개월 남음'. */
export function contractLeft(until: string): string {
  const d = new Date(until.slice(0, 10));
  if (Number.isNaN(d.getTime())) return "";
  const m = Math.round((d.getTime() - Date.now()) / (30.44 * 864e5));
  if (m < 0) return "만료";
  return m >= 12 ? `${Math.floor(m / 12)}년${m % 12 ? ` ${m % 12}개월` : ""} 남음` : `${m}개월 남음`;
}

/** 지표 값 — 90분당 값은 소수 둘째, 비율은 첫째 자리 + %. */
export const rawText = (label: string, raw: number) =>
  raw == null || Number.isNaN(raw) ? "" : label.includes("%") ? `${raw.toFixed(1)}%` : raw.toFixed(2);
export const metricName = (label: string) => label.replace(/\/90$/, "");

/** 뜻 다섯 단계 → v2 는 '특히 좋음·나쁨'만 색, 나머지는 먹색. */
export const toneOf = (m: Meaning): "good" | "weak" | undefined =>
  m.tone === "best" ? "good" : m.tone === "weak" || m.tone === "bad" ? "weak" : undefined;

// 이름 너비(글자 수 단위) — 이 서체에서 M·W 는 다른 글자의 약 1.45배
export const glyphs = (t: string) => t.length + 0.45 * (t.match(/[mw]/gi)?.length ?? 0);

/** 어두운 바탕 위 그래프에 쓰는 구단 색 — 남색·검정은 대비 4.5 가 될 때까지 밝히고, 색기가 거의 없으면(흰·검정 구단) 먹색. */
export function lineInk(hex: string): string {
  const n = parseInt(hex.replace("#", ""), 16);
  if (Number.isNaN(n)) return "#eef1eb";
  let c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  if (Math.max(...c) - Math.min(...c) < 28) return "#eef1eb";
  const out = () => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
  for (let i = 0; i < 12 && (luminance(out()) + 0.05) / 0.057 < 4.5; i++) c = c.map((v) => v + (255 - v) * 0.12);
  return out();
}

/** 비슷한 색끼리 붙으면(빨강 대 빨강) 원정은 흰 유니폼. */
const hexRgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) || 0);
export const kits = (h: string, a: string) => { const x = hexRgb(h), y = hexRgb(a); return Math.hypot(...x.map((v, i) => v - y[i])) < 120 ? [h, "#d9ddd6"] : [h, a]; };
