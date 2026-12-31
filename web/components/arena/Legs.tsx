import { legsOf, type Card } from "@/lib/arena/types";
import Info from "../Info";
import a from "./arena.module.css";

/** 체력의 뜻 — 잰 것과 재지 못한 것을 갈라 적는다. */
export const LEGS_RULES = (
  <Info label="체력 기준" wide>
    <p><b>잰 값</b> — 이번 · 지난 시즌 선발 경기를 끝까지 뛴 비율(70%)과 팀 경기에서 선발로 뛴 시간의 비중(30%). 같은 포지션 선수, 같은 구단의 교체 습관과 견준 상대값이며 50이 포지션 평균. 부상 교체 경기는 제외</p>
    <p><b>≈ 추정</b> — 선발 10경기 미만은 포지션 평균 쪽으로 당긴 값</p>
    <p>뛴 거리 · 전력 질주 기록이 아님. 감독의 기용 방식과 팀 내 비중도 섞인 값</p>
    <p><b>게임 규칙</b> — 새 경기 엔진에서 체력이 낮을수록 후반에 능력이 더 떨어짐. 강한 압박일수록 차이가 커짐</p>
  </Info>
);
/** 한 선수의 체력 한 줄 — 막대 · 값 · 근거. */
export function Legs({ c, bare }: { c: Card; /** 제목이 따로 있을 때 */ bare?: boolean }) {
  const x = legsOf(c);
  return <p className={a.legs} data-bare={bare ? "1" : undefined}>{!bare && <b>STAMINA</b>}<span><i style={{ width: `${x.v}%` }} /></span><em>{x.est ? "≈" : ""}{x.v}</em><small>{x.n ? `선발 ${x.n}경기 중 ${x.all}경기 풀타임${x.est ? " · 추정" : ""}` : c.pos === "GK" ? "골키퍼 · 비교 제외" : "기록 없음 · 포지션 평균"}</small>{!bare && LEGS_RULES}</p>;
}
