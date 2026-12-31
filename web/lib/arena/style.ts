import { KEEPER, TRAIT } from "./dna";
import { abilOf } from "./tactics";
import { pidOf, type Card, type Data } from "./types";

// PLAYER STYLE — 성향 숫자(카드의 dna)를 읽는 말로 바꾸는 곳. 스쿼드·교체 화면·카드 기록이 전부 여기서 같은 답을 받는다(서버·점검에서도 돈다).
// 드문 정도(상위·하위 %)는 정한 표가 아니라 지금 받은 카드 가운데 같은 자리 선수를 실제로 세어 낸다 — 카드표가 바뀌면 같이 바뀐다.
// 막대와 '뚜렷한가'는 엔진이 쓰는 값 그대로다. 서버가 출전이 적거나 시즌마다 흔들리는 기록을 평균 쪽으로 당겨 두었으므로, 세어 본 순위가 높아도 값이 작으면 평균으로 읽는다.

export type Phase = "attack" | "build" | "defend" | "place";
export const PHASES: { k: Phase; en: string; ko: string }[] = [{ k: "attack", en: "ATTACK", ko: "공격" }, { k: "build", en: "BUILD-UP", ko: "전개" }, { k: "defend", en: "DEFENCE", ko: "수비" }, { k: "place", en: "POSITION", ko: "위치" }];
/** 한 성향의 말 — ko 는 이름, yes 는 많은 쪽(없으면 ko), no·noEn 은 적은 쪽. own = 적은 쪽도 그 자체로 하나의 방식(짧은 패스·중앙 위치)이라 '하위'가 아니라 '상위'로 센다. 나머지는 '적음' — 좋고 나쁨을 붙이지 않는다.
 *  침투만 적은 쪽의 말이 다르다: 잰 것이 오프사이드 횟수뿐이라, 많으면 뒤를 노린 것이 맞지만 적다고 침투를 안 한다고는 말할 수 없다. */
type Word = { k: string; ph: Phase; ko: string; yes?: string; no: string; noEn: string; own?: true };
const FIELD: Word[] = [
  { k: "run", ph: "attack", ko: "뒷공간 침투", no: "오프사이드 적음", noEn: "FEW OFFSIDES" }, { k: "shoot", ph: "attack", ko: "슛 시도", no: "슛 시도 적음", noEn: "FEW SHOTS" },
  { k: "range", ph: "attack", ko: "먼 거리 슛", no: "가까운 거리 슛", noEn: "CLOSE RANGE", own: true }, { k: "take", ph: "attack", ko: "1대1 시도", no: "1대1 시도 적음", noEn: "FEW TAKE-ONS" },
  { k: "cross", ph: "build", ko: "크로스", no: "크로스 적음", noEn: "FEW CROSSES" }, { k: "long", ph: "build", ko: "롱패스", no: "짧은 패스", noEn: "KEEPS IT SHORT", own: true },
  { k: "key", ph: "build", ko: "결정적 패스", no: "결정적 패스 적음", noEn: "FEW KILLER PASSES" }, { k: "press", ph: "defend", ko: "전방 탈취", no: "전방 탈취 적음", noEn: "FEW HIGH REGAINS" },
  { k: "bite", ph: "defend", ko: "적극적 태클", no: "태클 적음", noEn: "FEW TACKLES" }, { k: "air", ph: "defend", ko: "공중 경합", no: "공중 경합 적음", noEn: "FEW AERIALS" },
  { k: "touch", ph: "build", ko: "공 관여", yes: "공 관여 많음", no: "공 관여 적음", noEn: "FEW TOUCHES" }, { k: "high", ph: "place", ko: "높은 위치", no: "낮은 위치", noEn: "PLAYS DEEP", own: true },
  { k: "wide", ph: "place", ko: "측면 위치", no: "중앙 위치", noEn: "STAYS CENTRAL", own: true }, { k: "box", ph: "place", ko: "박스 안 활동", no: "박스 활동 적음", noEn: "FEW BOX TOUCHES" }];
const GLOVES: Word[] = [{ k: "claim", ph: "defend", ko: "크로스 처리", no: "크로스 처리 적음", noEn: "FEW CLAIMS" }, { k: "sweep", ph: "defend", ko: "뒷공간 처리", no: "뒷공간 처리 적음", noEn: "FEW SWEEPS" },
  { k: "long", ph: "build", ko: "길게 차기", no: "짧게 차기", noEn: "KEEPS IT SHORT", own: true }, { k: "feet", ph: "build", ko: "발밑 전개", no: "발밑 전개 적음", noEn: "LESS WITH FEET" }];
export const wordsOf = (gk: boolean): readonly Word[] => (gk ? GLOVES : FIELD);
const EN = [TRAIT, KEEPER] as const;

/** 엔진 값(−25~25)이 이만큼은 벗어나야 '뚜렷한 성향' — 그 아래는 순위가 높아도 평균. */
export const CLEAR = 5;
/** '적음'을 대표로 내세우려면 — 센터백의 오프사이드 0회처럼 바닥에 여럿이 몰린 기록은 순위만 낮고 뜻이 없다. */
export const LESS = 8;
/** 그리고 같은 자리에서 네 명 중 한 명 안에 들어야 한다 — 가운데 절반은 평균. */
export const RARE = 0.25;
/** 견줄 사람이 이보다 적으면 세지 않고 표준점수(값 ÷ 10)로 어림한다. */
const FEW = 12;

type Who = Pick<Card, "pos" | "dna">;
/** 특별판 → 지금 그 선수의 카드. 성향 값은 지금 카드의 자리 안에서 잰 표준점수라, 발행 때 자리(AM)가 지금(CM)과 다른 특별판을 제 자리 선수들과 견주면 순위가 틀린다. */
export const liveOf = (c: Card, d: Pick<Data, "byId">): Card => d.byId.get(pidOf(c.id)) ?? c;
/** 견주는 묶음 — 서버 src/arena_dna.GROUP 과 같다(좌우 풀백 · 좌우 윙은 한 묶음). */
export const groupOf = (pos: Card["pos"]) => (pos === "LB" || pos === "RB" ? "FB" : pos === "LW" || pos === "RW" ? "W" : pos);
/** 성향이 있나 — 0(기록 없음)과 전부 0(같은 자리 평균으로 둔 것)은 없는 것이다. */
export const known = (c: Who): c is Who & { dna: number[] } => Array.isArray(c.dna) && c.dna.some((v) => v !== 0);
export type Pool = Map<string, number[][]>;
const made = new WeakMap<object, Pool>();
/** 같은 자리 선수들의 값을 성향마다 줄 세운 표 — 카드표 하나에 한 번만 만든다. */
export function poolOf(cards: readonly Who[]): Pool {
  let p = made.get(cards); if (p) return p; p = new Map();
  for (const c of cards) if (known(c)) { const g = groupOf(c.pos), t = p.get(g) ?? wordsOf(g === "GK").map(() => [] as number[]); c.dna.forEach((v, i) => t[i]?.push(v)); p.set(g, t); }
  p.forEach((t) => t.forEach((v) => v.sort((a, b) => a - b))); made.set(cards, p); return p;
}
export const peers = (pos: Card["pos"], pool: Pool) => pool.get(groupOf(pos))?.[0]?.length ?? 0;
/** 표준정규분포에서 z 보다 위에 있는 몫(z ≥ 0) — 견줄 사람이 모자랄 때만. */
const tail = (z: number) => { const t = 1 / (1 + 0.2316419 * z); return Math.exp((-z * z) / 2) * 0.3989423 * t * (0.3193815 + t * (-0.3565638 + t * (1.7814779 + t * (-1.8212560 + t * 1.3302744)))); };
/** v 만큼 그쪽으로 기운 선수의 몫(0~1, 같은 값은 함께 센다) — 양수면 v 이상, 음수면 v 이하인 사람. */
export function rarity(v: number, line?: readonly number[]): number {
  if (!line || line.length < FEW) return v ? tail(Math.abs(v) / 10) : 1;
  let lo = 0, hi = line.length; while (lo < hi) { const m = (lo + hi) >> 1; if (v > 0 ? line[m] < v : line[m] <= v) lo = m + 1; else hi = m; }      // 양수: v 보다 작은 사람 수 · 음수: v 이하인 사람 수
  return Math.max(1, v > 0 ? line.length - lo : lo) / line.length;
}
export type Habit = { k: string; i: number; ph: Phase; /** 엔진 값 −25~25 */ v: number; /** 드문 정도 0~1 */ p: number; clear: boolean; ko: string; en: string; /** '상위 4%' · '하위 4%' */ pct: string; own: boolean };
/** 성향 전부(필드 14 · 골키퍼 4), dna 순서대로. 기록이 없으면 빈 목록. */
export function habits(c: Who, pool: Pool): Habit[] {
  if (!known(c)) return []; const gk = c.pos === "GK", line = pool.get(groupOf(c.pos)), en = EN[gk ? 1 : 0];
  return wordsOf(gk).map((w, i) => { const v = c.dna[i] ?? 0, p = rarity(v, line?.[i]), clear = Math.abs(v) >= CLEAR && p <= RARE, no = clear && v < 0, own = !!w.own; return { k: w.k, i, ph: w.ph, v, p, clear, own, ko: no ? w.no : clear ? w.yes ?? w.ko : w.ko, en: no ? w.noEn : en[i].en, pct: `${v < 0 && !own ? "하위" : "상위"} ${Math.max(1, Math.round(p * 100))}%` }; });
}
/** 성향이 살아나는 경기와 힘을 못 쓰는 경기 — 엔진에서 잰 것 가운데 뚜렷한 것만(성향 +15 일 때 승−패로 유리는 +3%p 이상, 불리는 −1%p 아래). 손해가 뚜렷하지 않은 성향은 불리를 적지 않는다(off 없음). me = 이쪽 다이얼, foe = 상대 다이얼 [압박 0 · 라인 1 · 템포 2 · 방향 3, 단계].
 *  말과 엔진이 어긋나면 scripts/arena-check.cjs 가 멈춘다. 적은 쪽(음수)은 거꾸로다. */
type When = { ko: string; me?: [number, number]; foe?: [number, number] };
export const SUIT: { k: string; at: readonly Card["pos"][]; on: When; off?: When }[] = [
  { k: "run", at: ["ST", "LW", "RW"], on: { ko: "빠르게 직접 푸는 전술", me: [2, 2] }, off: { ko: "짧게 푸는 전술", me: [2, 0] } },
  { k: "key", at: ["AM", "CM", "DM"], on: { ko: "빠르게 직접 푸는 전술", me: [2, 2] }, off: { ko: "짧게 푸는 전술", me: [2, 0] } },
  { k: "cross", at: ["LW", "RW", "LB", "RB"], on: { ko: "내려선 상대", foe: [1, 0] }, off: { ko: "라인을 올린 상대", foe: [1, 2] } },
  { k: "long", at: ["CB", "LB", "RB"], on: { ko: "라인을 올린 상대", foe: [1, 2] }, off: { ko: "내려선 상대", foe: [1, 0] } },
  { k: "press", at: ["ST", "LW", "RW"], on: { ko: "짧게 푸는 상대", foe: [2, 0] } },
  { k: "air", at: ["ST", "LW", "RW"], on: { ko: "측면 공격 전술", me: [3, 2] } },
  { k: "sweep", at: ["GK"], on: { ko: "빠르게 직접 푸는 상대", foe: [2, 2] }, off: { ko: "짧게 푸는 상대", foe: [2, 0] } },
  { k: "long", at: ["GK"], on: { ko: "라인을 올린 상대", foe: [1, 2] }, off: { ko: "내려선 상대", foe: [1, 0] } }];
/** 이 선수의 이 성향이 [유리한 경기, 불리한 경기] — 뚜렷하지 않은 쪽은 없다(null). 적은 쪽(음수)은 거꾸로. */
export function suitOf(h: Habit, pos: Card["pos"]): [string | null, string | null] | null { const s = SUIT.find((x) => x.k === h.k && x.at.includes(pos)); return s ? (h.v < 0 ? [s.off?.ko ?? null, s.on.ko] : [s.on.ko, s.off?.ko ?? null]) : null; }
/** 대표 성향 — 뚜렷하고 드문 것부터 셋까지. 적은 쪽은 세 배 흔한 것으로 쳐서(하는 일이 그 선수를 더 잘 말한다) 정말 드물 때만 오르고,
 *  '적음'이 맨 앞에 서지 않게 하는 일 하나를 앞으로 뺀다. 같은 카드면 늘 같은 답. */
export function signature(c: Who, pool: Pool, n = 3): Habit[] {
  const cost = (h: Habit) => h.p * (h.v < 0 ? 3 : 1), top = habits(c, pool).filter((h) => h.clear && (h.v > 0 || h.own || h.v <= -LESS)).sort((a, b) => cost(a) - cost(b) || Math.abs(b.v) - Math.abs(a.v) || a.i - b.i).slice(0, 3), k = top.findIndex((h) => h.v > 0 || h.own);
  if (k > 0) top.unshift(...top.splice(k, 1)); return top.slice(0, n);
}
/** 대표 성향이 없을 때의 말 — 기록이 없는 것과 고른 것은 다르다. */
export const plain = (c: Who) => (known(c) ? "고른 성향" : "기록 부족");

/** 화면에 적는 능력 여섯 — 특별판은 숫자(OVR)만 그 호의 것, 능력의 모양은 지금 카드의 것. */
export const abilities = (c: Card, d: Pick<Data, "byId">): number[] => { const live = liveOf(c, d); return abilOf({ ovr: c.ovr, pos: live.pos, ab: live.ab, lv: live.lv }); };
/** 같은 포지션 카드들의 능력 평균 — 카드 기록의 세로선. 카드표마다 한 번만 센다. */
const usual = new WeakMap<readonly Card[], Map<string, number[]>>();
export function abilMean(pos: Card["pos"], cards: readonly Card[]): number[] {
  let m = usual.get(cards); if (!m) { const s = new Map<string, number[][]>(); for (const c of cards) if (c.ab && c.pos !== "GK") { const k = groupOf(c.pos), l = s.get(k); if (l) l.push(abilOf(c)); else s.set(k, [abilOf(c)]); } usual.set(cards, m = new Map([...s].map(([k, v]) => [k, v[0].map((_, i) => v.reduce((n, x) => n + x[i], 0) / v.length)]))); }
  return m.get(groupOf(pos)) ?? [];
}
