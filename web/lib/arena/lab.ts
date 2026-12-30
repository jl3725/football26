// 로그인 없는 시험 모드 — 관리자 시험용 기록(act.ts Env.test: 코인 무한·시험 도구)을 로그인 준비 전에도 써 보게 한다.
// 단추가 보이는 곳: 이 PC·미리보기 배포는 늘(next.config.mjs ARENA_TEST), 운영은 /arena?test 로 한 번 연 브라우저만(/arena?test=off 면 다시 숨김).
// 비밀은 아니다 — 주소를 아는 사람은 누구나 켤 수 있고, 바뀌는 것은 그 브라우저의 시험용 기록뿐이다(계정·서버 기록은 act 의 관리자 확인을 따로 거친다).
// 시험용은 저장본·카드 모습 모두 다른 열쇠에 둔다. 실제 기록(arena:v1)은 읽지도 쓰지도 않고, 계정으로 가져가는 길(useSave guest)도 실제 열쇠만 읽는다.
export const LAB = !!process.env.ARENA_TEST;
export type Slot = { key: string; snap: string };                      // key = 저장본 · snap = 가진 카드의 마지막 모습
export const REAL: Slot = { key: "arena:v1", snap: "arena:cards" }, TEST: Slot = { key: "arena:test:v1", snap: "arena:test:cards" };
const ON = "arena:test:on", DOOR = "arena:test:door";
/** 지금 쓸 열쇠. */
export const slotOf = (lab: boolean): Slot => (lab ? TEST : REAL);
/** 시험 모드 단추를 보일 브라우저인지 — 주소의 ?test 를 읽어 기억하고(?test=off 는 숨기고 켜 둔 표시도 삭제), 저장할 수 없으면 이번 화면에서만. */
export const labDoor = (search = ""): boolean => {
  const v = new URLSearchParams(search).get("test"), ask = v === null ? null : v !== "off";
  try { if (ask) localStorage.setItem(DOOR, "1"); else if (ask === false) { localStorage.removeItem(DOOR); localStorage.removeItem(ON); } return LAB || localStorage.getItem(DOOR) === "1"; } catch { return LAB || !!ask; }
};
/** 시험 모드를 켜 둔 브라우저인지(새로고침해도 이어지게). 단추가 없는 브라우저에서는 적혀 있어도 무시. */
export const labOn = (): boolean => { try { return labDoor() && localStorage.getItem(ON) === "1"; } catch { return false; } };
export const labSet = (on: boolean): void => { try { if (on) localStorage.setItem(ON, "1"); else localStorage.removeItem(ON); } catch { /* 저장 공간이 없으면 이번 화면에서만 */ } };
