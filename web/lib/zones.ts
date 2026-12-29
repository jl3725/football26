// 순위표 구간 — 그 리그의 몇 위가 무엇인지 한 곳에서. 예전엔 EPL 규칙(1~5위 UCL · 아래 3팀 강등)을 모든 리그에 칠해
// 챔피언십 2~5위가 UCL 색이었고 MLS 에 강등권이 있었다(2026-12-29 점검). 2026/27 규정 · 27/28 유럽 대항전 기준, 근거는 각 리그 공지·연맹 규정.
// 컵 우승팀도 상위권에 든다고 본 기본 배정(컵 몫이 리그 순위로 내려온 모양). UEFA 추가 1장(EPS)은 시즌 끝에 정해져 넣지 않는다.
// 시즌이 바뀌면 이 표만 고친다.
export type ZoneKind = "ucl" | "uclq" | "uel" | "ecl" | "epo" | "promo" | "ppo" | "top" | "rpo" | "rel";
export type Zone = { kind: ZoneKind; cls: string; ko: string };

const KO: Record<ZoneKind, string> = {
  ucl: "UCL", uclq: "UCL 예선", uel: "UEL", ecl: "UECL", epo: "유럽 PO", promo: "승격", ppo: "승격 PO", top: "상위 그룹", rpo: "강등 PO", rel: "강등",
};
type Rule = { up: [ZoneKind, number][]; rpo?: number; rel: number; note?: string };   // up = 위에서부터 [구간, 마지막 순위] · rpo·rel = 아래에서 세는 팀 수
const BIG4: Rule = { up: [["ucl", 4], ["uel", 6], ["ecl", 7]], rel: 3 };
const SPLIT = (rounds: number) => `${rounds}라운드 뒤 상·하위 6팀씩 나뉘어 마무리. 유럽 대항전과 강등은 그 뒤 확정`;
const RULES: Record<string, Rule> = {
  EPL: BIG4, LaLiga: BIG4, SerieA: BIG4,
  Bundesliga: { ...BIG4, rpo: 1, rel: 2 },
  Ligue1: { up: [["ucl", 3], ["uclq", 4], ["uel", 6], ["ecl", 7]], rpo: 1, rel: 2 },
  Eredivisie: { up: [["ucl", 1], ["uclq", 2], ["uel", 4], ["epo", 8]], rpo: 1, rel: 2 },
  LigaPortugal: { up: [["ucl", 2], ["uclq", 3], ["uel", 5], ["ecl", 6]], rpo: 1, rel: 2 },
  BelgianProLeague: { up: [["ucl", 1], ["uclq", 2], ["uel", 4], ["ecl", 5]], rel: 2 },
  SuperLig: { up: [["ucl", 1], ["uclq", 2], ["uel", 4], ["ecl", 5]], rel: 3 },
  Championship: { up: [["promo", 2], ["ppo", 8]], rel: 3 },
  AustrianBundesliga: { up: [["top", 6]], rel: 1, note: SPLIT(22) },
  DanishSuperliga: { up: [["top", 6]], rel: 2, note: SPLIT(22) },
  SwissSuperLeague: { up: [["top", 6]], rpo: 1, rel: 1, note: SPLIT(33) },
  MLS: { up: [], rel: 0, note: "강등 없음. 1위 = 서포터즈 실드, 우승은 콘퍼런스별 플레이오프로 결정" },
};

const make = (kind: ZoneKind): Zone => ({ kind, cls: `z-${kind}`, ko: KO[kind] });

/** 그 순위의 구간 — 없으면 null */
export function zoneOf(league: string, rank: number, total: number): Zone | null {
  const r = RULES[league]; if (!r || total < 6 || rank < 1) return null;
  if (rank > total - r.rel) return make("rel");
  if (r.rpo && rank > total - r.rel - r.rpo) return make("rpo");
  const hit = r.up.find(([, to]) => rank <= to);
  return hit ? make(hit[0]) : null;
}
/** 범례 — [구간, '1~4위'] */
export function zoneList(league: string, total: number): { z: Zone; at: string }[] {
  const r = RULES[league]; if (!r || total < 6) return [];
  const span = (a: number, b: number) => (a === b ? `${a}위` : `${a}~${b}위`), out: { z: Zone; at: string }[] = [];
  let from = 1;
  for (const [k, to] of r.up) { out.push({ z: make(k), at: span(from, to) }); from = to + 1; }
  if (r.rpo) out.push({ z: make("rpo"), at: span(total - r.rel - r.rpo + 1, total - r.rel) });
  if (r.rel) out.push({ z: make("rel"), at: span(total - r.rel + 1, total) });
  return out;
}
export const zoneNote = (league: string) => RULES[league]?.note ?? "";
