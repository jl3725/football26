import { hash } from "./rng";

// 내 구단의 문장 — 모양·무늬·표식·두 색을 골라 만든다. 실제 구단 엠블럼은 쓰지 않고, 저장본에는 번호만 남긴다.
// 그림 재료만 여기에 둔다. 이름 길이·표식이 풀리는 레벨 같은 규칙은 lib/arena/act.ts.
export type Badge = { s: number; p: number; m: number; a: number; b: number };      // 모양 · 무늬 · 표식 · 바탕색 · 무늬색 (아래 표의 번호)
export type Ident = { name: string; badge: Badge };

/** 모양 — 100×100 안의 바깥선. cy = 표식을 놓는 높이. */
export const SHAPES = [
  { en: "ROUND", ko: "원형", d: "M50 4A46 46 0 1 1 49.99 4Z", cy: 50 },
  { en: "SHIELD", ko: "방패", d: "M50 4L90 15V50C90 74 71 89 50 97C29 89 10 74 10 50V15Z", cy: 46 },
  { en: "CREST", ko: "물결 방패", d: "M10 9Q30 17 50 5Q70 17 90 9V54C90 77 69 90 50 97C31 90 10 77 10 54Z", cy: 48 },
  { en: "HEX", ko: "육각", d: "M50 3L91 26V74L50 97L9 74V26Z", cy: 50 },
  { en: "DIAMOND", ko: "마름모", d: "M50 2L95 50L50 98L5 50Z", cy: 50 },
  { en: "PENNANT", ko: "깃발", d: "M13 5H87V68L50 96L13 68Z", cy: 42 },
  { en: "BLOCK", ko: "사각", d: "M20 7H80Q93 7 93 20V80Q93 93 80 93H20Q7 93 7 80V20Q7 7 20 7Z", cy: 50 },
  { en: "HERALD", ko: "문장 방패", d: "M9 6Q22 12 34 6Q42 2 50 8Q58 2 66 6Q78 12 91 6Q85 20 90 34V52C90 76 70 89 50 98C30 89 10 76 10 52V34Q15 20 9 6Z", cy: 48 },
  { en: "OCTAGON", ko: "팔각", d: "M31 4H69L96 31V69L69 96H31L4 69V31Z", cy: 50 },
] as const;
/** 무늬 — 바탕색 위에 무늬색으로 칠하는 자리(모양 안쪽만 보인다). */
export const PATTERNS = [
  { en: "PLAIN", ko: "단색", d: "" },
  { en: "HALF", ko: "반반", d: "M50 0H100V100H50Z" },
  { en: "STRIPES", ko: "세로줄", d: "M-4 0H8V100H-4ZM20 0H32V100H20ZM44 0H56V100H44ZM68 0H80V100H68ZM92 0H104V100H92Z" },
  { en: "HOOPS", ko: "가로줄", d: "M0 8H100V20H0ZM0 32H100V44H0ZM0 56H100V68H0ZM0 80H100V92H0Z" },
  { en: "SASH", ko: "사선 띠", d: "M0 66L100 16V40L0 90Z" },
  { en: "CHEVRON", ko: "갈매기", d: "M0 30L50 56L100 30V52L50 78L0 52Z" },
  { en: "QUARTERS", ko: "사분할", d: "M0 0H50V50H0ZM50 50H100V100H50Z" },
  { en: "CHIEF", ko: "윗단", d: "M0 0H100V34H0Z" },
  { en: "PALE", ko: "가운데 띠", d: "M36 0H64V100H36Z" },
] as const;

const P = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
const star = (x: number, y: number, R: number) => `M${Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? R * 0.42 : R, t = (Math.PI / 5) * i - Math.PI / 2; return P(x + r * Math.cos(t), y + r * Math.sin(t)); }).join("L")}Z`;
const ring = (R: number) => `M0 ${-R}A${R} ${R} 0 1 1 -0.01 ${-R}Z`;
const five = (r: number) => Array.from({ length: 5 }, (_, i) => { const t = ((Math.PI * 2) / 5) * i - Math.PI / 2; return [r * Math.cos(t), r * Math.sin(t)] as const; });
const leaf = (t0: number, sx: 1 | -1, R = 17) => { const rad = Math.PI / 180, t1 = t0 + 24, m = (t0 + t1) / 2, at = (t: number, r: number) => P(sx * r * Math.cos(t * rad), r * Math.sin(t * rad)); return `M${at(t0, R)}Q${at(m, R + 8)} ${at(t1, R)}Q${at(m, R - 2)} ${at(t0, R)}Z`; };
/** 표식 — 가운데 그림. fill = 칠하는 선, line = 긋는 선. lv = 이 레벨부터 고를 수 있다. text = 구단 이름 앞 글자(2 = 겹쳐 엮은 두 글자), beast = 동물·상징(그림은 beasts.ts). 저장본에는 번호가 남으므로 새 표식은 끝에만 붙인다. */
export const MARKS: readonly { en: string; ko: string; lv: number; fill?: string; line?: string; text?: 1 | 2; beast?: string }[] = [
  { en: "NONE", ko: "없음", lv: 1 },
  { en: "INITIAL", ko: "이름 앞 글자", lv: 1, text: 1 },
  { en: "STAR", ko: "별", lv: 1, fill: star(0, 1, 19) },
  { en: "BALL", ko: "공", lv: 1, fill: `M${five(6.5).map(([x, y]) => P(x, y)).join("L")}Z`, line: `${ring(16)}${five(6.5).map(([x, y]) => `M${P(x, y)}L${P((x / 6.5) * 16, (y / 6.5) * 16)}`).join("")}` },
  { en: "BOLT", ko: "번개", lv: 1, fill: "M5 -20L-13 3H-2L-6 20L13 -4H2Z" },
  { en: "TOWER", ko: "성탑", lv: 1, fill: "M-12 18V-3H-15V-18H-9V-12H-3V-18H3V-12H9V-18H15V-3H12V18Z" },
  { en: "GEM", ko: "보석", lv: 1, fill: "M0 -19L15 0L0 19L-15 0Z" },
  { en: "CROWN", ko: "왕관", lv: 5, fill: "M-19 11L-21 -12L-9 -1L0 -18L9 -1L21 -12L19 11ZM-19 15H19V20H-19Z" },
  { en: "THREE STARS", ko: "세 별", lv: 10, fill: `${star(-15, 6, 8)}${star(0, -7, 10.5)}${star(15, 6, 8)}` },
  { en: "LAUREL", ko: "월계관", lv: 20, fill: `${[100, 128, 156, 184, 212].map((t) => leaf(t, 1) + leaf(t, -1)).join("")}${star(0, 1, 8)}` },
  { en: "MONOGRAM", ko: "엮은 두 글자", lv: 1, text: 2 },
  { en: "LION", ko: "사자", lv: 1, beast: "lion" }, { en: "EAGLE", ko: "독수리", lv: 1, beast: "eagle" }, { en: "WOLF", ko: "늑대", lv: 1, beast: "wolf" }, { en: "HORSE", ko: "말", lv: 1, beast: "horse" }, { en: "STAG", ko: "사슴", lv: 1, beast: "stag" }, { en: "ROOSTER", ko: "수탉", lv: 1, beast: "rooster" }, { en: "RAVEN", ko: "까마귀", lv: 1, beast: "raven" }, { en: "ANCHOR", ko: "닻", lv: 1, beast: "anchor" },
  { en: "BEAR", ko: "곰", lv: 5, beast: "bear" }, { en: "TIGER", ko: "호랑이", lv: 5, beast: "tiger" }, { en: "HELMET", ko: "투구", lv: 10, beast: "helmet" }, { en: "DRAGON", ko: "용", lv: 15, beast: "dragon" }, { en: "GRIFFIN", ko: "그리핀", lv: 20, beast: "griffin" },
];
export const COLORS = [["RED", "#d7263d"], ["MAROON", "#7b1e3a"], ["ORANGE", "#f28c28"], ["GOLD", "#f2c14e"], ["GREEN", "#1f9d55"], ["TEAL", "#12a4a4"], ["SKY", "#5bb8f5"], ["BLUE", "#1f5fd1"], ["NAVY", "#16264d"], ["PURPLE", "#6f3cc3"], ["WHITE", "#f1f3f6"], ["BLACK", "#15181e"]] as const;

const idx = (x: unknown, n: number): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < n;
/** 번호가 표 안에 있는 문장인가 — 레벨로 잠긴 표식인지는 act.ts 가 본다. */
export const isBadge = (x: unknown): x is Badge => { const b = x as Badge; return !!b && typeof b === "object" && idx(b.s, SHAPES.length) && idx(b.p, PATTERNS.length) && idx(b.m, MARKS.length) && idx(b.a, COLORS.length) && idx(b.b, COLORS.length); };
/** 정하지 않은 구단의 문장 — 저장본 열쇠로 늘 같은 것. 바탕색과 무늬색은 다르게, 표식은 처음부터 열린 그림에서. */
export function badgeOf(key: string): Badge {
  const h = hash(`badge|${key}`), a = h % COLORS.length, b = (a + 1 + ((h >>> 4) % (COLORS.length - 1))) % COLORS.length, open = MARKS.flatMap((m, i) => (m.lv <= 1 && !m.text && i ? [i] : []));
  return { s: (h >>> 8) % SHAPES.length, p: (h >>> 12) % PATTERNS.length, m: open[(h >>> 16) % open.length], a, b };
}
/** 문장의 격 — 평판(LV 5 · 10 · 20 · 35)마다 테두리 금속이 바뀌고 별이 하나씩, 대륙부터 월계수, 세계는 왕관. */
export const RANKS = [{ lv: 1, rim: ["#f3c7a2", "#8a5230", "#dba377", "#5c341d"], stars: 0 }, { lv: 5, rim: ["#ffffff", "#8b97a8", "#e6ecf4", "#566172"], stars: 1 }, { lv: 10, rim: ["#fff4cc", "#b98a2f", "#ffe18d", "#76500f"], stars: 2 }, { lv: 20, rim: ["#fff4cc", "#b98a2f", "#ffe18d", "#76500f"], stars: 3, laurel: true }, { lv: 35, rim: ["#ffffff", "#93c4f2", "#fff0c4", "#7d74c9"], stars: 3, laurel: true, crown: true }] as const;
export const rankOf = (lv: number) => [...RANKS].reverse().find((r) => lv >= r.lv) ?? RANKS[0];
/** 문장에 넣는 이름 앞 글자 — 낱말이 둘 이상이면 낱말마다 한 글자씩 둘, 아니면 앞 한 글자. */
export const initials = (name: string) => { const w = name.trim().split(/\s+/).filter(Boolean).map((x) => Array.from(x)[0]); return (w.length > 1 ? w.slice(0, 2).join("") : w[0] ?? "").toUpperCase(); };
