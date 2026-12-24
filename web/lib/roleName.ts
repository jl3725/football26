import type { PlayerDetail } from "./api";

// 역할명 — 같은 포지션 선수들과 비교한 지표 백분위(/api/player categories)에서 가장 두드러진 쪽의 이름을 붙인다.
// 선수별 예외는 두지 않는다. 표본이 모자라거나(template.enough = false) 두드러진 쪽이 없으면 포지션 이름 그대로.
type Rule = { en: string; ko: string; by: string; keys: string[] };
export type RoleName = { en: string; ko: string; by?: { label: string; pct: number } };
const R: Record<string, Rule[]> = {
  GK: [{ en: "Shot-Stopping Goalkeeper", ko: "선방형 골키퍼", by: "선방", keys: ["save"] }, { en: "Sweeper Keeper", ko: "스위퍼 키퍼", by: "박스 지배", keys: ["claim", "sweep"] }, { en: "Ball-Playing Goalkeeper", ko: "빌드업형 골키퍼", by: "빌드업", keys: ["pass", "long"] }],
  CB: [{ en: "Ball-Playing Defender", ko: "빌드업형 센터백", by: "빌드업", keys: ["pass", "long", "f3"] }, { en: "Stopper", ko: "대인 방어형 센터백", by: "경합", keys: ["aerp", "aer", "grdp"] }, { en: "Covering Defender", ko: "커버형 센터백", by: "수비 행동", keys: ["int", "blk", "rec"] }],
  FB: [{ en: "Attacking Wing-Back", ko: "공격형 풀백", by: "측면 공격", keys: ["cross", "kp", "xa"] }, { en: "Playmaking Wing-Back", ko: "전진형 풀백", by: "전진", keys: ["f3", "drib"] }, { en: "Defensive Full-Back", ko: "수비형 풀백", by: "수비", keys: ["tkl", "int", "rec", "grdp"] }],
  DM: [{ en: "Ball-Winning Midfielder", ko: "볼 탈취형 미드필더", by: "끊기", keys: ["tkl", "int", "rec"] }, { en: "Anchor", ko: "앵커형 미드필더", by: "경합", keys: ["grdp", "aerp", "duelp"] }, { en: "Deep-Lying Playmaker", ko: "후방 플레이메이커", by: "배급", keys: ["pass", "long", "f3"] }],
  CM: [{ en: "Deep-Lying Playmaker", ko: "후방 플레이메이커", by: "전진 배급", keys: ["f3", "pass", "long"] }, { en: "Advanced Playmaker", ko: "전방 플레이메이커", by: "창조", keys: ["kp", "xa", "bigc"] }, { en: "Ball-Carrying Midfielder", ko: "볼 운반형 미드필더", by: "운반", keys: ["drib"] }, { en: "Ball-Winning Midfielder", ko: "볼 탈취형 미드필더", by: "수비 기여", keys: ["rec", "tkl", "int"] }],
  AM: [{ en: "Advanced Playmaker", ko: "전방 플레이메이커", by: "찬스 메이킹", keys: ["kp", "bigc", "xa"] }, { en: "Shadow Striker", ko: "섀도 스트라이커", by: "득점 위협", keys: ["npxg", "npg", "shots"] }, { en: "Roaming Playmaker", ko: "볼 운반형 플레이메이커", by: "볼 운반", keys: ["drib", "f3"] }],
  W: [{ en: "Touchline Winger", ko: "돌파형 윙어", by: "1대1 돌파", keys: ["drib", "cross"] }, { en: "Inside Forward", ko: "득점형 윙어", by: "득점", keys: ["npxg", "npg", "shots"] }, { en: "Wide Playmaker", ko: "측면 플레이메이커", by: "찬스 메이킹", keys: ["xa", "kp"] }],
  ST: [{ en: "Advanced Forward", ko: "득점형 공격수", by: "득점", keys: ["npg", "npxg", "sot"] }, { en: "Deep-Lying Forward", ko: "연계형 공격수", by: "연계·창조", keys: ["kp", "xa", "bigc"] }, { en: "Target Forward", ko: "타깃형 공격수", by: "공중볼", keys: ["aerp", "aer"] }],
};
/** 두 가지를 다 갖춘 경우의 이름 — [첫 항목, 둘째 항목, 이름]. 둘 다 BOTH 이상일 때. */
const BOTH = 72, MIN = 65;
const PAIR: Record<string, [string, string, string, string][]> = {
  FB: [["측면 공격", "수비", "Complete Wing-Back", "공수 겸비 풀백"]],
  CM: [["창조", "수비 기여", "Box-to-Box Midfielder", "박스투박스 미드필더"]],
  ST: [["득점", "연계·창조", "Complete Forward", "완성형 공격수"]],
};

export function roleName(d: Pick<PlayerDetail, "template" | "categories">): RoleName | null {
  const t = d.template; if (!t) return null;
  const plain = { en: t.en, ko: t.ko }; if (t.enough === false) return plain;
  const pct = new Map<string, number>(); for (const c of d.categories ?? []) for (const m of c.metrics) if (m.key && m.pct != null && !m.low) pct.set(m.key, m.pct);
  const got = (R[t.key] ?? []).map((r) => { const v = r.keys.map((k) => pct.get(k)).filter((x): x is number => x != null); return { ...r, v: v.length * 2 >= r.keys.length && v.length ? v.reduce((a, b) => a + b, 0) / v.length : -1 }; });
  const of = (by: string) => got.find((r) => r.by === by)?.v ?? -1;
  for (const [a, b, en, ko] of PAIR[t.key] ?? []) if (Math.min(of(a), of(b)) >= BOTH) return { en, ko, by: { label: `${a} · ${b}`, pct: Math.round(Math.min(of(a), of(b))) } };
  const top = got.sort((x, y) => y.v - x.v)[0];
  return top && top.v >= MIN ? { en: top.en, ko: top.ko, by: { label: top.by, pct: Math.round(top.v) } } : plain;
}
