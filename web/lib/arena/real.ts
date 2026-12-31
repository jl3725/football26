import type { Role } from "../xi";

// 실제 경기의 기준값 — 새 엔진(sim.ts)의 상수를 맞춘 바로 그 숫자. 상수와 한 벌이라 함께 고정해 두고, 상수를 다시 맞출 때 같이 새로 뽑는다(scripts/arena-sim.cjs 가 견준다).
/** 한 팀 · 한 경기 평균 — 8개 리그 두 시즌 2,384팀 경기(Sofascore · FotMob). 비율은 %. */
export const REAL: Record<string, number> = { goals: 1.53, xg: 1.5, shots: 13.9, sot: 4.7, blocked: 3.6, saves: 3.1, pass: 438, passP: 82.6, f3: 85, long: 51, longP: 44.9, cross: 17.7, crossP: 24.3, take: 15, takeP: 46.7, tackle: 16.1, cut: 8.65, corner: 5, foul: 11.7, offside: 1.74, draw: 23.9, g0: 5.3, g5: 20.4 };
/** 포지션별 90분 평균 — 같은 리그의 카드 선수 1,475명 시즌(600분 이상). win = 태클 + 가로채기 + 볼 회수. */
export const REAL_ROLE: Record<Role, { pass: number; passP: number; shots: number; goals: number; key: number; take: number; win: number }> = {
  GK: { pass: 32.4, passP: 70, shots: 0.00, goals: 0.00, key: 0.04, take: 0.02, win: 8.3 },
  LB: { pass: 45.5, passP: 85, shots: 0.81, goals: 0.07, key: 1.22, take: 1.38, win: 7.5 },
  CB: { pass: 59.9, passP: 89, shots: 0.63, goals: 0.06, key: 0.34, take: 0.35, win: 6.4 },
  RB: { pass: 45.3, passP: 85, shots: 0.80, goals: 0.06, key: 1.11, take: 1.39, win: 7.3 },
  DM: { pass: 58.0, passP: 88, shots: 1.03, goals: 0.08, key: 1.07, take: 1.02, win: 8.3 },
  CM: { pass: 50.4, passP: 86, shots: 1.36, goals: 0.15, key: 1.41, take: 1.46, win: 7.7 },
  AM: { pass: 39.3, passP: 83, shots: 2.40, goals: 0.31, key: 1.91, take: 2.65, win: 5.9 },
  LW: { pass: 34.0, passP: 82, shots: 2.22, goals: 0.26, key: 1.79, take: 3.29, win: 5.9 },
  RW: { pass: 33.0, passP: 81, shots: 2.35, goals: 0.27, key: 1.78, take: 3.45, win: 5.7 },
  ST: { pass: 20.0, passP: 74, shots: 3.00, goals: 0.55, key: 1.09, take: 1.82, win: 3.2 } };
