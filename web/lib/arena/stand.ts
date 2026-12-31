import { slotsOf, type Form } from "./shape";

// 로비 — 선발 열한 장을 밤 경기장 잔디에 세우는 자리. 배경 그림(public/arena/night)은 홈 골문 뒤에서 본 시점이라, 멀수록 카드가 작아지고 가운데로 모인다.
// 카드가 서로 이름을 가리지 않게 가까운 줄부터 놓고, 겹치는 자리면 앞 카드의 윗선까지 뒤로 물린다. 그래도 넘치면 카드 폭을 줄인다.
export type Stand = { /** 가운데(%) */ x: number; /** 발 — 칸 바닥에서 높이(%) */ y: number; /** 카드 폭(%) */ w: number };
const RATIO = 1.42, mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** aspect = 칸의 폭 ÷ 높이, big = 가장 가까운 카드의 폭(%), top = 카드 윗선이 넘지 않는 높이(%), base = 가장 가까운 카드의 발(%). */
export function stand(form: Form, aspect: number, big: number, top: number, base: number, far = .72): Stand[] {
  const S = slotsOf(form), ord = S.map((_, i) => i).sort((a, b) => S[b].y - S[a].y), y0 = S[ord[0]].y, y1 = S[ord[ord.length - 1]].y, deep = (y: number) => (y0 - y) / (y0 - y1);
  for (let w0 = big; ; w0 -= big * .02) {
    const out: Stand[] = S.map((s) => { const t = deep(s.y); return { x: 50 + (s.x - 50) * mix(.98, .74, t), y: 0, w: w0 * mix(1, far, t) }; }), h = (i: number) => out[i].w * RATIO * aspect, lines: number[][] = [];
    for (const i of ord) { const l = lines[lines.length - 1]; if (l && S[l[0]].y - S[i].y < 10) l.push(i); else lines.push([i]); }
    const done: number[] = []; let floor = base;
    for (const l of lines) {
      const lift = (i: number) => (S[l[0]].y - S[i].y) * .5; let f = floor;                                         // 같은 줄 안의 앞뒤 차이는 살린다
      for (const i of l) for (const q of done) if (Math.abs(out[i].x - out[q].x) < (out[i].w + out[q].w) * .49) f = Math.max(f, out[q].y + h(q) * 1.03 - lift(i));
      for (const i of l) { out[i].y = f + lift(i); done.push(i); } floor = f + h(l[0]) * .22;
    }
    const peak = Math.max(...out.map((o, i) => o.y + h(i)));
    if (peak > top && w0 > big * .5) continue;
    const last = Math.max(...out.map((o) => o.y)), room = Math.max(0, top - peak), k = last > base ? 1 + Math.min(.35, room / (last - base)) : 1; return out.map((o) => ({ x: +o.x.toFixed(2), y: +(base + (o.y - base) * k).toFixed(2), w: +o.w.toFixed(2) }));
  }
}
