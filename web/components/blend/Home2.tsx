"use client";
import type { ReactNode } from "react";
import SectionHead from "../SectionHead";
import Jump from "./Jump";

// 전체 홈 2.0 — v1 의 정보는 그대로, '오늘 뭘 봐야 하나'가 첫 화면에 오게 순서를 바꾼다.
//   오늘의 경기(표지) → 볼 경기 → 지난 경기 → 리그 → 리그 집중 → 선수 동향·부상 → 예측 → 이적·감독
export type HomeParts = Record<"opener" | "head" | "window" | "map" | "ticker" | "cover" | "tracking" | "big" | "recap" | "predict" | "watch" | "focus" | "movers" | "injury" | "market", ReactNode>;
const JUMP: [string, string, string][] = [["ho-now", "TODAY", "오늘"], ["ho-watch", "WATCH", "볼 경기"], ["ho-recap", "RECAP", "지난 경기"], ["ho-map", "LEAGUES", "리그"], ["ho-focus", "FOCUS", "리그 집중"], ["ho-move", "PLAYERS", "선수"], ["ho-market", "MARKET", "이적·감독"]];

export default function Home2({ p, has }: { p: HomeParts; has: { watch: boolean; recap: boolean; map: boolean; focus: boolean } }) {
  const skip = [...(has.watch ? [] : ["ho-watch"]), ...(has.recap ? [] : ["ho-recap"]), ...(has.map ? [] : ["ho-map"]), ...(has.focus ? [] : ["ho-focus"])];
  return (
    <div className="h5 ho2 fade">
      {p.opener}{p.head}{p.window}
      <div id="ho-now">{p.cover}</div>
      <Jump items={JUMP} skip={skip} />
      {p.ticker}{p.tracking}
      {has.watch && <div id="ho-watch" className="ho2-g">{p.big}{p.watch}</div>}
      {has.recap && <div id="ho-recap">{p.recap}</div>}
      {has.map && <section id="ho-map" className="h5-sec"><SectionHead title="LEAGUES" kr="리그 고르기" />{p.map}</section>}
      {has.focus && <div id="ho-focus">{p.focus}</div>}
      <div id="ho-move" className="ho2-g">{p.movers}{p.injury}</div>
      {p.predict}
      <div id="ho-market" className="ho2-g">{p.market}</div>
    </div>
  );
}
