import type { ReactNode } from "react";

/** 목록을 쌓은 묶음으로 — 휴대폰에서는 묶음 하나가 옆으로 넘기는 한 장, 넓은 화면에서는 묶음이 안 보이고(display: contents) 원래 격자.
 *  줄 맞춤 격자로 넘기면 옆 칸의 긴 카드에 높이가 맞춰져 빈 공간이 생긴다. 묶음은 개수가 아니라 높이로 나눈다: tall(줄) = 그 줄의 대략
 *  높이(px), cap = 한 장의 높이. 맨 앞 묶음은 lead 만큼 이미 차 있는 것으로 친다(큰 사진 기사). */
export function stacks<T>(xs: T[], id: (x: T) => string, row: (x: T, first: boolean) => ReactNode, cap: number, tall: (x: T) => number, lead = 0) {
  const cuts: T[][] = [];
  let h = 0;
  for (const x of xs) {
    const t = tall(x), last = cuts[cuts.length - 1];
    if (last && h + t <= cap) { last.push(x); h += t; } else { cuts.push([x]); h = t + (cuts.length === 1 ? lead : 0); }
  }
  return cuts.map((g, i) => <li key={id(g[0])} className="ui-stack"><ul>{g.map((x, k) => row(x, i === 0 && k === 0))}</ul></li>);
}
