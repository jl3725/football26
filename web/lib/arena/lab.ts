// 로그인 없는 시험 모드 — 관리자 시험용 기록(act.ts Env.test: 코인 무한·시험 도구)을 로그인 준비 전에도 써 보게 한다.
// 운영 빌드가 아닐 때만 켜진다(next.config.mjs ARENA_TEST — 빌드할 때 박히는 값이라 운영 배포본에서는 아래가 전부 '실제 기록'으로 줄어든다).
// 시험용은 저장본·카드 모습 모두 다른 열쇠에 둔다. 실제 기록(arena:v1)은 읽지도 쓰지도 않고, 계정으로 가져가는 길(useSave guest)도 실제 열쇠만 읽는다.
export const LAB = !!process.env.ARENA_TEST;
export type Slot = { key: string; snap: string };                      // key = 저장본 · snap = 가진 카드의 마지막 모습
export const REAL: Slot = { key: "arena:v1", snap: "arena:cards" }, TEST: Slot = { key: "arena:test:v1", snap: "arena:test:cards" };
const ON = "arena:test:on";
/** 지금 쓸 열쇠 — 스위치가 꺼진 빌드에서는 무엇을 넘겨도 실제 기록. */
export const slotOf = (lab: boolean): Slot => (LAB && lab ? TEST : REAL);
/** 시험 모드를 켜 둔 브라우저인지(새로고침해도 이어지게). 스위치가 꺼진 빌드에서는 적혀 있어도 무시. */
export const labOn = (): boolean => { try { return LAB && localStorage.getItem(ON) === "1"; } catch { return false; } };
export const labSet = (on: boolean): void => { try { if (on) localStorage.setItem(ON, "1"); else localStorage.removeItem(ON); } catch { /* 저장 공간이 없으면 이번 화면에서만 */ } };
