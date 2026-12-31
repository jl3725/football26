import type { OvrPart, PlayerDetail } from "./api";

// OVR 구성 — 시장가치 기준점에서 지금 OVR 까지의 단계. 전부 /api/player ovr_parts 에서 계산(말로 된 결론은 만들지 않는다).
export const STEP_KO: Record<string, string> = {
  base: "시장가치", base_fallback: "출전", jump: "가치 급등", pos: "포지션", perf: "경기력", gk_base: "골키퍼", gk_perf: "선방", gk_stage: "큰 무대", vet: "베테랑 보정", age: "나이", vet_pe: "베테랑 폼",
  big: "큰 경기", youth: "잠재력", gate: "표본 부족", underperf: "평점 저조", slump: "시즌 부진", rise: "시즌 상승", rise_cap: "상승 상한", team: "팀 성적", cap: "상위권 압축", league: "리그 수준", youth_cap: "나이 상한", position: "자리 적합", hold: "값 유지", rest: "반올림",
};
export type Step = { key: string; en: string; ko: string; full: string; v: number; from: number; to: number };
export type PlayerStory = { base: Step; steps: Step[]; ovr: number; lo: number; hi: number };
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
  return { base, steps, ovr: d.ovr, lo, hi };
}
