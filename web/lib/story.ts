import type { Overview, TableRow, TeamSeason } from "./api";

// 팀의 한 줄 이야기 — 전력(OVR) → 찬스(xG) → 득점 → 수비 → 순위 다섯 단계의 리그 순위를 이어, 어디서 순위가 새거나 버티는지 찾는다.
// 전부 리그 표(/api/team-season table)와 시즌 기록에서 계산 — 구단별 문구는 없다.
export type StageKey = "ovr" | "xg" | "gf" | "ga" | "pts";
export type Stage = { key: StageKey; en: string; ko: string; ranks: Record<string, number>; mine: number; value: string };
export type LeakBar = { label: string; v: number; text: string; on?: boolean; sub?: string };
export type Leak = { key: string; en: string; ko: string; good: boolean; big: string; unit: string; note: string; short: string; bars: LeakBar[]; sev: number; scale?: number };
export type TeamStory = { n: number; stages: Stage[]; head: [string, string]; tone: "good" | "bad" | "even"; leaks: Leak[]; played: number };

/** 같은 값은 같은 순위(1 + 나보다 나은 팀 수) — 화면의 다른 순위 표기와 맞는다. */
const rankBy = (t: TableRow[], f: (r: TableRow) => number | null, high = true) => {
  const xs = t.map((r) => [r.team, f(r)] as const).filter((x): x is readonly [string, number] => x[1] != null);
  return Object.fromEntries(xs.map(([team, v]) => [team, 1 + xs.filter(([, w]) => (high ? w > v + 1e-9 : w < v - 1e-9)).length]));
};
const per = (v: number, r: TableRow) => v / Math.max(1, r.played);

export function teamStory(ov: Overview, d: TeamSeason | null | undefined): TeamStory | null {
  const t = d?.table ?? [], me = t.find((r) => r.team === ov.team), n = t.length;
  if (!d || !me || n < 8 || me.played < 4) return null;
  const gfpg = rankBy(t, (r) => per(r.gf, r)), gapg = rankBy(t, (r) => per(r.ga, r), false), xg = rankBy(t, (r) => r.xg_pg), ovr = rankBy(t, (r) => r.ovr);
  const all: (Stage | null)[] = [
    ovr[ov.team] ? { key: "ovr", en: "SQUAD", ko: "전력", ranks: ovr, mine: ov.ovr.unit_rank?.overall?.rank ?? ovr[ov.team], value: `OVR ${me.ovr}` } : null,
    xg[ov.team] ? { key: "xg", en: "CHANCES", ko: "찬스", ranks: xg, mine: xg[ov.team], value: `xG ${me.xg_pg!.toFixed(2)}` } : null,
    { key: "gf", en: "GOALS", ko: "득점", ranks: gfpg, mine: gfpg[ov.team], value: `${me.gf}골` },
    { key: "ga", en: "DEFENCE", ko: "수비", ranks: gapg, mine: gapg[ov.team], value: `${me.ga}실점` },
    { key: "pts", en: "TABLE", ko: "순위", ranks: Object.fromEntries(t.map((r) => [r.team, r.rank])), mine: me.rank, value: `승점 ${me.points}` }];
  const stages = all.filter((x): x is Stage => !!x), r = Object.fromEntries(stages.map((s) => [s.key, s.mine])) as Partial<Record<StageKey, number>>;
  const step = Math.max(5, Math.round(n * 0.25)), top = Math.max(3, Math.round(n * 0.15)), T = me.rank, O = r.ovr ?? T, X = r.xg ?? 99, F = r.gf!, C = r.ga!, best = Math.min(O, X);
  const [head, tone]: [[string, string], TeamStory["tone"]] =
    T - best >= step ? [[`${X <= O ? "찬스는" : "전력은"} ${best}위`, `순위는 ${T}위`], "bad"]
    : O - T >= step ? [[`전력은 ${O}위`, `순위는 ${T}위`], "good"]
    : T <= top && F <= top && C <= top ? [["공수 모두", "선두권"], "good"]
    : C - F >= step ? [[`득점은 ${F}위`, `수비는 ${C}위`], "bad"]
    : F - C >= step ? [[`수비는 ${C}위`, `득점은 ${F}위`], T <= n / 2 ? "even" : "bad"]
    : [[`전력 ${O}위`, `순위 ${T}위`], T <= top ? "good" : "even"];

  const leaks: Leak[] = [], half = (n + 1) / 2, far = (k: number) => Math.abs(k - half) / half;
  if (me.xg_pg != null) {
    const fin = (x: TableRow) => (x.xg_pg == null ? null : (x.gf - x.xg_pg * x.played) / Math.max(1, x.played)), diff = me.gf - me.xg_pg * me.played, k = rankBy(t, fin)[ov.team], a = Math.abs(diff).toFixed(1);
    if (Math.abs(diff) >= 2) leaks.push({ key: "fin", en: "FINISHING", ko: "결정력", good: diff > 0, big: `${diff > 0 ? "+" : "−"}${a}`, unit: "골", note: `찬스 대비 리그 ${k}위`, short: diff > 0 ? `기대보다 ${a}골 더` : `기대보다 ${a}골 부족`,
      bars: [{ label: "기대 득점(xG)", v: me.xg_pg * me.played, text: (me.xg_pg * me.played).toFixed(1) }, { label: "실제 득점", v: me.gf, text: `${me.gf}`, on: true }], sev: Math.min(1.2, Math.abs(diff) / (0.5 * me.played)) });
  }
  const mean = (k: "ga" | "gf") => t.reduce((s, x) => s + per(x[k], x), 0) / n;
  const rec = ov.ovr.record, cur = rec?.current, past = rec?.past ?? [];
  for (const [key, en, ko, k, prev, val] of [["ga", "CONCEDED", "실점", C, past[0]?.ga_rank, (x: { ga_pg: number }) => x.ga_pg], ["gf", "SCORED", "득점", F, past[0]?.gf_rank, (x: { gf_pg: number }) => x.gf_pg]] as const) {
    const v = key === "ga" ? per(me.ga, me) : per(me.gf, me), move = prev ? Math.abs(prev - k) / n : 0;
    const was = past[0] ? (key === "ga" ? past[0].ga_pg : past[0].gf_pg) : null;
    leaks.push({ key, en, ko, good: k <= half, big: v.toFixed(2), unit: "골/경기", note: prev ? `리그 ${prev}위 → ${k}위` : `리그 ${k}위`, short: was != null ? `경기당 ${ko} ${was.toFixed(2)} → ${v.toFixed(2)}` : `경기당 ${ko} ${v.toFixed(2)}`,
      bars: !past.length ? [{ label: "리그 평균", v: mean(key), text: mean(key).toFixed(2) }, { label: "이번 시즌", v, text: v.toFixed(2), on: true }] : [...past].reverse().concat(cur ? [cur] : []).map((x) => ({ label: x.label, v: val(x as never), text: val(x as never).toFixed(2), on: x === cur, sub: `${key === "ga" ? x.ga_rank : x.gf_rank}위` })), sev: far(k) * 0.8 + move * 0.6 });
  }
  const mix = d.goal_mix, a = mix?.prev, b = mix?.cur;
  if (a && b && a.games >= 10 && b.games >= 6) {
    const p = a.set_piece / a.games, q = b.set_piece / b.games;
    if (Math.abs(p - q) >= 0.08) leaks.push({ key: "set", en: "SET PIECES", ko: "세트피스 득점", good: q > p, big: `${b.set_piece}`, unit: `골 / ${b.games}경기`, note: `지난 시즌 ${a.set_piece}골 / ${a.games}경기`, short: `세트피스 경기당 ${p.toFixed(2)} → ${q.toFixed(2)}골`,
      bars: [{ label: "지난 시즌", v: p, text: `경기당 ${p.toFixed(2)}` }, { label: "이번 시즌", v: q, text: `경기당 ${q.toFixed(2)}`, on: true }], sev: Math.abs(p - q) / 0.35 });
  }
  for (const x of d.profile) {
    if (!["attack_creation_index", "midfield_control_index", "pressing_index"].includes(x.key)) continue;
    leaks.push({ key: x.key, en: x.en, ko: x.kr, good: x.rank <= half, big: `${x.rank}`, unit: "위", note: x.prev_rank ? `지난 시즌 ${x.prev_rank}위` : `리그 ${x.n}팀 중`, short: `${x.kr} ${x.rank}위`,
      bars: [{ label: "리그 평균", v: 50, text: "50" }, { label: "지수", v: x.value, text: `${x.value}`, on: true }], scale: 100, sev: far(x.rank) * 0.8 + (x.prev_rank ? Math.abs(x.prev_rank - x.rank) / n : 0) * 0.4 });
  }
  // 처진 팀은 문제 둘 + 버티는 것 하나, 앞선 팀은 그 반대. 결정력이 있으면 득점은 같은 이야기라 뺀다.
  const pool = leaks.filter((x) => !(x.key === "gf" && leaks.some((y) => y.key === "fin" && y.good === x.good))).sort((x, y) => y.sev - x.sev);
  const down = tone === "bad" || (tone === "even" && T > half), lead = pool.filter((x) => x.good !== down), rest = pool.filter((x) => x.good === down);
  const pick = [...lead.slice(0, 2), ...rest.slice(0, 1)];
  for (const x of pool) if (pick.length < 3 && !pick.includes(x)) pick.push(x);
  return { n, stages, head, tone, leaks: pick.slice(0, 3), played: me.played };
}
