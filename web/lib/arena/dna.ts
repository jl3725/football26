import type { Role } from "../xi";

// PLAYER DNA — 선수가 '무엇을 자주 하나'(성향). 얼마나 잘하는지는 능력(tactics.AB)과 OVR 이 말한다.
// 성향은 공짜가 아니다: 알맞은 상대에게는 이득, 안 맞는 상대에게는 손해(style.SUIT 가 화면의 말, 엔진의 상수는 sim.TUNE 의 d… · n…).
// 값 = 같은 자리 카드 선수끼리 견준 표준점수 × 10(−25~25), 순서는 서버 src/arena_dna.TRAITS · KEEPER 와 같다.
// 기록이 없는 선수(라이트 리그·출전 부족)는 전부 0 = 같은 자리 평균이고, 화면에는 '추정'으로 적는다.
export const TRAIT = [
  { k: "run", en: "RUNS BEHIND", ko: "뒷공간 침투" }, { k: "shoot", en: "SHOOTS", ko: "슛 선택" }, { k: "range", en: "LONG RANGE", ko: "먼 거리 슛" }, { k: "take", en: "TAKES ON", ko: "1대1 시도" },
  { k: "cross", en: "CROSSES", ko: "크로스" }, { k: "long", en: "GOES LONG", ko: "롱패스" }, { k: "key", en: "KILLER PASS", ko: "결정적 패스" }, { k: "press", en: "PRESSES", ko: "전방 탈취" },
  { k: "bite", en: "BITES IN", ko: "적극적 태클" }, { k: "air", en: "AERIAL", ko: "공중 경합" }, { k: "touch", en: "INVOLVED", ko: "공 관여" }, { k: "high", en: "PLAYS HIGH", ko: "높은 위치" },
  { k: "wide", en: "HUGS THE LINE", ko: "측면 위치" }, { k: "box", en: "IN THE BOX", ko: "박스 안 활동" }] as const;
export const KEEPER = [{ k: "claim", en: "CLAIMS", ko: "크로스 처리" }, { k: "sweep", en: "SWEEPS", ko: "뒷공간 처리" }, { k: "long", en: "GOES LONG", ko: "길게 차기" }, { k: "feet", en: "FEET", ko: "발밑" }] as const;
export const RUN = 0, SHOOT = 1, RANGE = 2, TAKE = 3, CROSS = 4, LONG = 5, KEY = 6, PRESS = 7, BITE = 8, AIR = 9, TOUCH = 10, HIGH = 11, WIDE = 12, BOX = 13;
export const CLAIM = 0, SWEEP = 1, KLONG = 2, FEET = 3;

/** 능력의 자리 차이(OVR 점수) — 능력값은 같은 자리 선수끼리 견준 것이라, 센터백 88 의 결정력과 공격수 88 의 결정력을 같은 눈금에 놓는다. 순서 [배급, 창조, 운반, 수비, 경합, 결정력]. 게임 규칙. */
export const BASE: Record<Role, readonly number[]> = {
  GK: [-7, -22, -26, 0, 0, -40], CB: [0, -12, -12, 3, 3, -13], LB: [0, -3, -1, 0, -3, -11], RB: [0, -3, -1, 0, -3, -11], DM: [2, -5, -5, 1, 0, -9],
  CM: [2, 0, -2, -4, -3, -6], AM: [0, 3, 2, -11, -7, -2], LW: [-3, 1, 3, -12, -8, -1], RW: [-3, 1, 3, -12, -8, -1], ST: [-5, -3, -1, -15, 1, 2] };
