import type { OvrPart, PlayerDetail } from "./api";

// 선수의 한 줄 이야기 — 시장가치가 정한 기준점에서 지금 OVR 까지 무엇이 올리고 내렸나. 전부 /api/player ovr_parts 에서 계산.
export const STEP_KO: Record<string, string> = {
  base: "몸값", base_fallback: "출전", jump: "몸값 급등", pos: "포지션", perf: "경기력", gk_base: "골키퍼", gk_perf: "선방", vet: "베테랑", age: "나이", vet_pe: "베테랑 폼",
  big: "큰 경기", youth: "잠재력", gate: "검증 전", underperf: "평점 저조", slump: "시즌 부진", rise: "시즌 상승", team: "팀 성적", cap: "상위권 압축", league: "리그 수준", youth_cap: "나이 상한", position: "자리 적합", hold: "값 유지", rest: "반올림",
};
export type Step = { key: string; en: string; ko: string; full: string; v: number; from: number; to: number };
export type PlayerStory = { base: Step; steps: Step[]; ovr: number; lo: number; hi: number; head: [string, string]; tone: "good" | "bad" | "even"; subs: Step[] };
export const signed = (v: number) => `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;

export function playerStory(d: PlayerDetail): PlayerStory | null {
  const ps = d.ovr_parts ?? [];
  if (!ps.length) return null;
  const mk = (p: OvrPart, from: number): Step => ({ key: p.key, en: p.en, ko: STEP_KO[p.key] ?? p.ko.split(" — ")[0].split("(")[0].trim(), full: p.ko, v: p.value, from, to: from + p.value });
  const base = mk(ps[0], 0), steps: Step[] = []; let at = base.to;
  for (const p of ps.slice(1)) { const s = mk(p, at); steps.push(s); at = s.to; }
  // 합계와 화면 OVR 이 1점 넘게 다르면(점수 하한·상한) 숨기지 않고 한 칸으로 보인다
  if (Math.abs(d.ovr - at) > 1) steps.push(mk({ key: "rest", en: "ROUNDING", ko: "반올림·점수 하한과 상한", value: Math.round((d.ovr - at) * 10) / 10 }, at));
  const run = [base.to, d.ovr, ...steps.flatMap((s) => [s.from, s.to])], lo = Math.floor(Math.min(...run)) - 2, hi = Math.max(...run) + 0.6;
  const b = Math.round(base.v), diff = d.ovr - b, tone = diff >= 2 ? "good" : diff <= -2 ? "bad" : "even";
  // 어린 선수 몸값엔 앞날 몫이 들어 있다 — 그만큼 낮은 것은 나쁜 소식이 아니라 빨갛게 칠하지 않는다(야말 몸값 93 · 지금 91)
  const young = tone === "bad" && steps.filter((s) => ["youth", "youth_cap", "gate"].includes(s.key)).reduce((a, s) => a + s.v, 0) <= diff / 2;
  const head: [string, string] = base.key !== "base" ? ["시장가치 없음", `OVR ${d.ovr}`] : tone === "even" ? ["몸값만큼의 실력", `OVR ${d.ovr}`] : [`몸값은 ${b}`, `${tone === "good" ? "실력은" : "지금은"} ${d.ovr}`];
  const dir = tone === "bad" ? -1 : 1, big = [...steps].sort((x, y) => Math.abs(y.v) - Math.abs(x.v)).filter((s) => Math.abs(s.v) >= 0.8);
  return { base, steps, ovr: d.ovr, lo, hi, head, tone: young ? "even" : tone, subs: (tone === "even" ? big : big.filter((s) => s.v * dir > 0)).slice(0, 2) };
}
