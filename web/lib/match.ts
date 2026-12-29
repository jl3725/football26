// 경기 카드·매치 프리뷰 공용 계산(화면 문구) — 데이터는 /api/fixtures(src/match_center.py).
import type { Fixture, FixtureSide, OtherApps } from "./api";
import { LEAGUE_LIST, isLeagueCode } from "./leagues";

export const BIG = 35;   // 빅매치 기준 점수(서버 BIG_MIN 과 같음)

// 리그 이름은 lib/leagues.ts — 경기 카드 영문은 예전 짧은 표기를 지킨다(LALIGA·PORTUGAL)
const LG_KO: Record<string, string> = Object.fromEntries(LEAGUE_LIST.map((l) => [l.key, l.ko]));
export const lgKo = (lg?: string | null) => (lg && LG_KO[lg]) || "";
const LG_EN: Record<string, string> = {
  ...Object.fromEntries(LEAGUE_LIST.map((l) => [l.key, l.label])),
  LaLiga: "LALIGA", LigaPortugal: "PORTUGAL",
};
export const lgEn = (lg?: string | null) => (lg && LG_EN[lg]) || "";

// 승·무·패 확률 → 합이 늘 100 인 정수(src/match_center.py pct3 과 같은 셈) — 칸마다 Math.round 하면 44·28·29 처럼 101 이 된다.
// 화면에 찍는 예측 %는 모두 이걸로. 막대 너비는 원래 값 그대로.
export const pct3 = (p: { h: number; d: number; a: number }) => {
  const v = (["h", "d", "a"] as const).map((k) => ({ k, x: Math.round((p[k] || 0) * 1000) })), out = { h: 0, d: 0, a: 0 };
  for (const { k, x } of v) out[k] = Math.floor(x / 10);
  if (v.some((c) => c.x)) for (const { k } of [...v].sort((a, b) => (b.x % 10) - (a.x % 10) || b.x - a.x).slice(0, Math.max(0, 100 - out.h - out.d - out.a))) out[k] += 1;
  return out;
};

export const ddayLabel = (d: number) => (d <= 0 ? "TODAY" : `D-${d}`);

// '10/15(목) 04:00' → 날짜·시각
export function splitKst(kst: string) {
  const [date = "", time = ""] = String(kst || "").split(" ");
  return { date, time };
}

export function compTone(code: string): "ucl" | "uel" | "neutral" {
  if (code?.startsWith("uefa.champions")) return "ucl";
  if (code?.startsWith("uefa.europa")) return "uel";
  return "neutral";
}

// 대회 꼬리표 — 영어 약칭(UCL·EPL·FA CUP …), 모르는 컵은 원래 이름
const COMP_EN: Record<string, string> = {
  "uefa.champions": "UCL", "uefa.europa": "UEL", "uefa.europa.conf": "UECL",
  "eng.fa": "FA CUP", "eng.league_cup": "EFL CUP", "esp.copa_del_rey": "COPA DEL REY", "ita.coppa_italia": "COPPA ITALIA",
  "ger.dfb_pokal": "DFB-POKAL", "fra.coupe_de_france": "COUPE DE FRANCE", "por.taca.portugal": "TAÇA", "ned.cup": "KNVB BEKER",
  "bel.cup": "BELGIAN CUP", "uefa.champions_qual": "UCL Q", "uefa.europa_qual": "UEL Q", "uefa.europa.conf_qual": "UECL Q",
  "aut.cup": "ÖFB CUP", "den.cup": "DBU POKALEN", "sui.cup": "SWISS CUP", "tur.cup": "TÜRKİYE KUPASI",
};
export const compEn = (code?: string | null) => (code && (COMP_EN[code] || (code.endsWith(".playoffs") ? "PLAYOFFS" : ""))) || "";
// 리그 밖 출전 한 줄 — 'EFL CUP 90′ · A매치 4경기'. 리그 출전이 없는 선수를 '출전 없음'으로만 보이던 것
// (2026-11-03 사용자: 메슬리에 EFL컵 출전인데 출전 없음). max = 보일 대회 수(나머지는 '외 N')
export function otherAppsParts(o?: OtherApps | null, max = 2): string[] {
  if (!o) return [];
  const one = (c: OtherApps["club"][number]) =>
    `${compEn(c.code) || c.name?.toUpperCase() || (c.kind === "euro" ? "EUROPE" : "CUP")} ${c.apps > 1 ? `${c.apps}경기 ` : ""}${c.min}′`;
  const parts = o.club.slice(0, max).map(one);
  if (o.club.length > max) parts.push(`외 ${o.club.length - max}개 대회`);
  if (o.nt) parts.push(`A매치 ${o.nt.apps}경기`);
  return parts;
}
export const otherAppsText = (o?: OtherApps | null, max = 2) => otherAppsParts(o, max).join(" · ");
// 좁은 칸용 클럽 이름 — 앞뒤의 흔한 단체 약자(FC·1.·VfL·SK … KV·CF)만 뗀다. PSV·NEC·ADO 처럼 그 자체가 이름인 약자는 남긴다. 첫 낱말만 쓰면 'FC Internazionale' 이 'FC',
// 'Manchester City' 가 'Manchester' 였다(2026-12-23) — 그래도 넘치면 칸(CSS)이 말줄임
const CLUB_ORG = "(?:\\d+\\.|FC|CF|AFC|AC|AS|SC|SV|SK|ŠK|FK|KV|RC|RSC|CD|SD|UD|UE|US|SS|SSC|SG|TSG|TSV|VfB|VfL|GNK|HNK|NK|BK|IF|K\\.)";
const CLUB_HEAD = new RegExp(`^(?:${CLUB_ORG}\\s+)+(?=\\S{3})`), CLUB_TAIL = new RegExp(`(?:\\s+${CLUB_ORG})+$`);
export const clubShort = (name: string) => (name.length <= 11 ? name : name.replace(CLUB_HEAD, "").replace(CLUB_TAIL, "") || name);
// 일정 표의 한글 대회명 → 영어 약칭(화면 라벨은 영어 위주 — 'EPL · UCL · EFL CUP'). 리그는 그 리그 약칭
const COMP_EN_BY_KO: Record<string, string> = {
  "챔피언스리그": "UCL", "유로파리그": "UEL", "컨퍼런스리그": "UECL", "FA컵": "FA CUP", "EFL컵": "EFL CUP",
  "코파델레이": "COPA DEL REY", "코파 이탈리아": "COPPA ITALIA", "DFB-포칼": "DFB-POKAL", "쿠프 드 프랑스": "COUPE DE FRANCE",
  "Taça de Portugal": "TAÇA", "KNVB Beker": "KNVB BEKER", "DBU Pokalen": "DBU POKALEN", "EFL Cup": "EFL CUP", "플레이오프": "PLAYOFFS",
  "Champions League Qualification": "UCL Q", "Europa League Qualification": "UEL Q", "Conference League Qualification": "UECL Q",
};
export const compEnKo = (ko: string, league?: string | null) =>
  ko === "리그" ? (lgEn(league) || "LEAGUE") : (COMP_EN_BY_KO[ko] || ko);
export function compLabel(m: Fixture): string {
  if (isLeagueCode(m.comp_code)) return lgEn(m.home.league) || lgEn(m.away.league) || m.comp;
  return COMP_EN[m.comp_code] ?? m.comp;
}

// 다른 리그 팀끼리면 '라리가 1위', 같은 리그면 '1위'
export function rankLabel(s: FixtureSide, other: FixtureSide): string {
  if (!s.rank) return "";
  return s.league && other.league && s.league !== other.league ? `${lgKo(s.league)} ${s.rank}위` : `${s.rank}위`;
}

// '왜 빅매치?' 한 줄 — 서버 점수(big_score)의 근거를 사람 말로
// short: 카드처럼 순위가 이미 팀 이름 아래 보이면 순위 대결은 빼고 나머지만
export function whyBig(m: Fixture, short = false): string {
  const h = m.home, a = m.away, parts: string[] = [];
  if (h.rank && a.rank && !short) parts.push(`${rankLabel(h, a)} vs ${rankLabel(a, h)}`);
  if (h.ovr && a.ovr) {
    const lo = Math.min(h.ovr, a.ovr);
    parts.push(lo >= 84 ? `두 팀 모두 OVR ${lo}+` : `전력 차 OVR ${Math.abs(h.ovr - a.ovr)}`);
  }
  for (const t of m.tags) if (t !== "강팀 대결" && !parts.includes(t)) parts.push(t);
  return parts.join(" · ");
}

// 팀 OVR 비율(4제곱 — 차이를 눈에 보이게)
export function powerShare(m: Fixture): number | null {
  const ho = m.home.ovr, ao = m.away.ovr;
  return ho && ao ? Math.round((ho ** 4 / (ho ** 4 + ao ** 4)) * 100) : null;
}

const rgb = (h: string) => { const x = h.replace("#", ""); return [0, 2, 4].map((i) => parseInt(x.slice(i, i + 2), 16) || 0); };

// 두 팀 색이 비슷하면(노팅엄·아스날 모두 빨강) 원정 쪽을 중립색으로
export function colorsClose(a: string, b: string): boolean {
  const [p, q] = [rgb(a), rgb(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 90;
}

// 어두운 팀 색(PSG 남색 등)은 어두운 배경에서 안 보여 밝힌다
export function liftHex(hex: string, k = 0.38): string {
  if (!/^#?[0-9a-f]{6}$/i.test(hex)) return hex;
  let [r, g, b] = rgb(hex);
  if ((0.299 * r + 0.587 * g + 0.114 * b) / 255 < 0.34) {
    r = Math.round(r + (255 - r) * k); g = Math.round(g + (255 - g) * k); b = Math.round(b + (255 - b) * k);
  }
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

// 최근 결과 연속 — 오래된 → 최근 순서
export function streak(form: string[], r: "W" | "L"): number {
  let n = 0;
  for (let i = form.length - 1; i >= 0 && form[i] === r; i--) n++;
  return n;
}
