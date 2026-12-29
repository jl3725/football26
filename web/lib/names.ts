// 짧은 이름(성) — 포메이션·벤치·순위·리더·네트워크·TRACKING 등 화면 곳곳이 쓰는 한 곳.
// 예전엔 화면마다 '마지막 낱말'만 떼어 'van Dijk' → 'Dijk', 'Mac Allister' → 'Allister', 'De Bruyne' → 'Bruyne' 였다(2026-10-27 사용자).
//   · 성 앞 낱말(van·de·da·dos·Mac·von·Ben …)은 성에 붙인다 — 첫 낱말(이름)은 빼고('Ben White' → 'White')
//   · 꼬리말(Jr.·II)이 붙은 두 낱말 이름은 그대로('Vinícius Júnior'), 세 낱말 이상이면 앞 성에 꼬리말을 붙인다
//   · 성이 앞에 오는 한국식 표기('Son Heung-min' · 'Kim Min-jae' — 하이픈 뒤 소문자)는 첫 낱말
const PARTICLES = new Set([
  "van", "von", "der", "den", "de", "del", "della", "dello", "degli", "dei", "di", "da", "das", "do", "dos", "du",
  "le", "la", "les", "ter", "ten", "te", "op", "het", "'t", "mac", "mc", "st", "st.", "san", "santa", "bin", "ibn",
  "ben", "kolo", "al", "el", "ul", "abu", "y", "zu", "vom", "af", "av",
]);
const SUFFIX = new Set(["jr", "jr.", "junior", "júnior", "jnr", "ii", "iii", "iv"]);
const KOREAN_ORDER = /^[A-Z][a-z]+-[a-z]+$/;   // 'Heung-min' · 'Min-jae' · 'Kang-in'

export function surname(name?: string | null): string {
  const n = String(name ?? "").trim();
  if (!n || n === "—") return n;
  const t = n.split(/\s+/);
  if (t.length === 1) return n;
  if (t.length === 2 && KOREAN_ORDER.test(t[1])) return t[0];
  if (SUFFIX.has(t[t.length - 1].toLowerCase())) {
    if (t.length === 2) return n;
    return `${surname(t.slice(0, -1).join(" "))} ${t[t.length - 1]}`;
  }
  let s = t.length - 1;
  while (s - 1 >= 1 && PARTICLES.has(t[s - 1].toLowerCase())) s -= 1;
  return t.slice(s).join(" ");
}

/** 한 그림에 성이 같은 선수가 둘이면 이름 첫 글자를 붙인다 — 인테르 'L. Martínez'(라우타로) · 'J. Martínez'(골키퍼). */
export function surnames(names: string[]): (name: string) => string {
  const key = (x: string) => surname(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(), n = new Map<string, number>();      // 'Martínez' = 'Martinez'
  for (const x of new Set(names)) n.set(key(x), (n.get(key(x)) ?? 0) + 1);
  return (x) => { const s = surname(x); return (n.get(key(x)) ?? 0) > 1 && s !== x ? `${x.trim()[0]}. ${s}` : s; };
}

// 짧은 구단 이름 — 좁은 표·차트 라벨. 예전엔 '14자 넘으면 마지막 낱말'이라 'Newcastle United' → 'United',
// 'Manchester City' → 'City' 였다(2026-11-03 팬 관점 점검: 예측 리그 '최근 결과'에 'United 0-1 Everton').
//   · 구단 약어 낱말(FC·AC·AS·SV·VfB·1. …)을 빼고, 그래도 길면 United → Utd, 끝의 흔한 구단 낱말(Hotspur·Albion·Town …)을 뺀다
//   · Manchester 는 Man, Nottingham 은 Nott'm(영국 매체 표기). City 는 같은 도시 다른 구단이 있으면 그대로, 같이 보이는 구단(ctx)과 겹치면 빼지 않는다
const CLUB_AFFIX = new Set(["FC", "AFC", "CF", "SC", "AC", "AS", "SV", "SS", "US", "CD", "UD", "SD", "CA", "RC", "VfB", "VfL",
  "FK", "BK", "SK", "KV", "1.", "Club"]);
const CLUB_TAIL = new Set(["Town", "Hotspur", "Albion", "Athletic", "Wanderers", "Rovers", "County", "Calcio"]);

export function clubShort(name?: string | null, ctx: (string | null | undefined)[] = [], max = 12): string {
  const n = String(name ?? "").trim();
  const strip = (s: string) => s.split(/\s+/).filter((w) => !CLUB_AFFIX.has(w)).join(" ") || s;
  let base = strip(n);
  if (base.length <= max) return base;
  base = base.replace(/ United$/, " Utd");
  if (base.length <= max) return base;
  base = base.replace(/^Manchester /, "Man ").replace(/^Nottingham /, "Nott'm ");   // 영국 매체 표기 — City·Utd 는 남긴다
  if (/ City$/.test(base) && !/^(Man|Bristol|New York|Sporting Kansas) /.test(base) && !ctx.some((o) => o && o !== n && String(o).startsWith(base.slice(0, -4)))) return base.slice(0, -5);
  if (base.length <= max) return base;
  const w = base.split(" ");
  if (w.length > 1 && CLUB_TAIL.has(w[w.length - 1])) {
    const cut = w.slice(0, -1).join(" ");
    const clash = ctx.some((o) => o && o !== n && (strip(String(o)) === cut || strip(String(o)).startsWith(`${cut} `)));
    if (!clash) return cut;
  }
  return base;
}

/** 매체 이름 — 주소 꼴(www.footballtransfers.com)은 이름만, 한자 이름은 그 매체의 로마자 표기로 */
export const outletName = (s?: string | null) => String(s ?? "").replace("懂球帝", "Dongqiudi").replace(/^www\./i, "").replace(/^([\w-]{4,})\.(?:com|net|org|co\.uk)(?= |$)/i, (_, n) => n[0].toUpperCase() + n.slice(1));

export const titleCase = (s: string) => s.split(" ").map((w) => (w ? w[0].toUpperCase() + w.slice(1) : w)).join(" ");
/** 감독 이름 — 서버의 공석 표시(Vacant)는 한글로, 임시 표기는 뗀다 */
export const mgrName = (s?: string | null) => (!s || /^vacant$/i.test(s) ? "공석" : s.replace(/\s*\(interim\)/i, ""));
