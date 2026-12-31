"use client";
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { lineOf, pressFrom, shape, spots, type Phase, type Pt } from "@/lib/arena/board";
import type { Foe } from "@/lib/arena/rivals";
import { forecast, lanes } from "@/lib/arena/odds";
import type { Team } from "@/lib/arena/sim";
import { DIALS, ROUTES, tacOf, type Route } from "@/lib/arena/tactics";
import { surname } from "@/lib/names";
import { slotsOf, type Form } from "@/lib/arena/shape";
import Info from "../Info";
import { clubBg } from "../player/format";
import { Face } from "../v2/kit";
import { FieldGround, MIDTV, TV } from "../v2/field";
import b from "./board.module.css";

// 전술판 — 다이얼을 돌리면 압박 구역·수비 라인·공격 길·상대 약점이 잔디 위에서 바로 움직인다. 길의 비중과 우위는 새 엔진으로 맞춘 예상(odds.forecast).
const word = (d: number) => (d >= 4 ? "뚜렷한 우위" : d >= 1.5 ? "우위" : d > -1.5 ? "비슷" : d > -4 ? "열세" : "뚜렷한 열세");
export const useTall = () => { const [t, set] = useState(false); useEffect(() => { const m = matchMedia("(max-width: 760px)"), f = () => set(m.matches); f(); m.addEventListener("change", f); return () => m.removeEventListener("change", f); }, []); return t; };

export default function Board({ me, opp, form, foe, mine, theirs, view, onView }: { me: Team; opp: Team; form: Form; foe: Foe; mine: string; /** 상대 유니폼 색 — 이쪽과 겹치면 원정색 */ theirs?: string; view: Phase; onView: (v: Phase) => void }) {
  const tall = useTall(), F = tall ? MIDTV : TV, at = view === "attack", tm = tacOf(me), to = tacOf(opp), c = useMemo(() => forecast(me, opp), [me, opp]), A = useMemo(() => lanes(c, at ? 0 : 1), [c, at]), who = at ? tm : to, col = theirs ?? clubBg(foe.color);
  const mx = useMemo(() => shape(slotsOf(form), tm, view), [form, tm, view]), ox = useMemo(() => shape(foe.xy.map(([x, y], i) => ({ role: opp.xi[i]?.role ?? "CM", x, y })), to, at ? "defend" : "attack").map((p) => ({ l: 1 - p.l, t: 1 - p.t })), [foe.xy, opp.xi, to, at]);
  // 두 팀 선수가 같은 자리에 겹치면 상대 표식을 옆으로 비킨다(화면 거리로)
  const oy = useMemo(() => { const m = mx.map((p) => F.at(p.l, p.t)), out: [number, number][] = [], gap = tall ? 58 : 46; for (const p of ox) { let [x, y] = F.at(p.l, p.t); for (let n = 0; n < 6; n++) { const hit = [...m, ...out].find(([a, c]) => Math.hypot(a - x, (c - 12 - y) * 1.1) < gap); if (!hit) break; const dx = x - hit[0] || .01, dy = y - (hit[1] - 12), len = Math.hypot(dx, dy) || 1, k = gap + 2 - len; if (tall) { x += (Math.abs(dx) < 4 ? (n % 2 ? -1 : 1) : dx / len) * k; y += (dy / len) * k * .5; } else { x += (dx / len) * k * .7; y += (Math.abs(dy) < 4 ? (n % 2 ? -1 : 1) : dy / len) * k; } } out.push([x, y]); } return out; }, [mx, ox, F, tall]);
  // 공격하는 쪽 기준 자리 → 화면(상대가 공격하면 뒤집는다)
  const P = (p: Pt): [number, number] => (at ? F.at(p.l, p.t) : F.at(1 - p.l, 1 - p.t)), px = (l: number, t: number) => F.at(l, t).map((n) => n.toFixed(1)).join(","), zone = (l0: number, l1: number, t0 = 0, t1 = 1) => [px(l0, t0), px(l1, t0), px(l1, t1), px(l0, t1)].join(" ");
  const curve = (xs: [number, number][]) => { const q = xs.map(([l, t]) => P({ l, t })); return `M${q[0].map((n) => n.toFixed(1))}` + (q.length === 4 ? `C${q.slice(1).map((x) => x.map((n) => n.toFixed(1)).join(",")).join(" ")}` : q.slice(1).map((x) => `L${x.map((n) => n.toFixed(1)).join(",")}`).join("")); };
  const line = at ? lineOf(to) : lineOf(tm), back = 1 - line, thick = (r: Route) => 1.5 + A.share[r] * (tall ? 20 : 26), short = who[2] === 0, long = who[2] === 2, pct = ([x, y]: [number, number]) => ({ left: `${(x / F.W) * 100}%`, top: `${(y / F.H) * 100}%` }) as CSSProperties;
  const press = pressFrom(at ? to : tm), edge = at ? 1 - press : press, level = (at ? to : tm)[0], blur = (n: number) => Math.max(0, Math.min(1, n / 9));
  const heat = ROUTES.flatMap(({ k }) => (A.diff[k] > .8 ? spots(k, line).map((s, i) => { const [x, y] = P(s), [x1, y1] = P({ l: s.l + s.rl, t: s.t }), [x2, y2] = P({ l: s.l, t: s.t + s.rt }); return { id: `${k}${i}`, x, y, rx: tall ? Math.abs(x2 - x) : Math.abs(x1 - x), ry: tall ? Math.abs(y1 - y) : Math.abs(y2 - y), o: .3 + .7 * blur(A.diff[k]) }; }) : []));
  const ways: { r: Route; d: string; w: number }[] = [
    { r: "wide", d: curve([[.5, .09], [.68, .03], [.86, .03], [.9, .26]]), w: thick("wide") * .62 }, { r: "wide", d: curve([[.5, .91], [.68, .97], [.86, .97], [.9, .74]]), w: thick("wide") * .62 },
    { r: "central", d: short ? curve([[.4, .44], [.5, .6], [.58, .42], [.68, .58], [Math.min(.84, back + .01), .5]]) : curve([[.42, .5], [Math.min(.84, back + .01), .5]]), w: thick("central") * .8 },
    { r: "break", d: curve([[long ? .22 : .34, .3], [.5, .2], [back - .06, .24], [Math.min(.95, back + .08), .38]]), w: thick("break") * .9 }];
  return (
    <div className={b.wrap} data-view={view}>
      <div className={b.bar} role="tablist" aria-label="전술판 보기">{(["attack", "defend"] as Phase[]).map((v) => <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => onView(v)}><b>{v === "attack" ? "IN POSSESSION" : "OUT OF POSSESSION"}</b><span>{v === "attack" ? "공격할 때" : "수비할 때"}</span></button>)}
        <Info label="전술판 기준"><p>붉게 달아오른 곳 = 능력과 전술을 합쳐, 전력이 같은 두 팀일 때보다 기회가 많이 나는 길. 화살표 굵기 = 그 길에서 나는 기회의 비중. 같은 엔진으로 미리 치른 경기에서 뽑은 예상값</p><p>선수 자리와 구역은 다이얼의 뜻을 보여 주는 그림</p></Info></div>
      <div className={b.field} style={{ aspectRatio: `${F.W} / ${F.H}`, "--m": mine, "--o": col } as CSSProperties}>
        <FieldGround f={F} />
        <svg viewBox={`0 0 ${F.W} ${F.H}`} aria-hidden="true">
          <defs>
            <radialGradient id="tb-heat"><stop offset="0" stopColor="#ffe36a" stopOpacity=".95" /><stop offset=".3" stopColor="#ff8a2a" stopOpacity=".8" /><stop offset=".65" stopColor="#ff2f3f" stopOpacity=".42" /><stop offset="1" stopColor="#ff2f3f" stopOpacity="0" /></radialGradient>
            <pattern id="tb-hatch" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(52)"><rect width="5" height="14" fill="currentColor" /></pattern>
            {ROUTES.map(({ k }) => <marker key={k} id={`tb-${k}`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="2.7" markerHeight="2.7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" className={b.tip} data-r={k} /></marker>)}
          </defs>
          <g className={b.press} data-n={level} data-opp={at ? "1" : undefined}><polygon points={at ? zone(0, edge) : zone(edge, 1)} fill="currentColor" /><polygon points={at ? zone(0, edge) : zone(edge, 1)} fill="url(#tb-hatch)" /><polyline points={`${px(edge, 0)} ${px(edge, 1)}`} /></g>
          {heat.map((h) => <ellipse key={h.id} className={b.heat} cx={h.x} cy={h.y} rx={h.rx * 1.36} ry={h.ry * 1.36} fill="url(#tb-heat)" style={{ opacity: h.o }} />)}
          <polyline className={b.line} points={at ? `${px(back, .03)} ${px(back, .97)}` : `${px(line, .03)} ${px(line, .97)}`} />
          <g className={b.ways} data-opp={at ? undefined : "1"}>{ways.map((w, i) => <path key={i} d={w.d} data-r={w.r} data-short={short && w.r === "central" ? "1" : undefined} strokeWidth={w.w} markerEnd={`url(#tb-${w.r})`} />)}</g>
        </svg>
        <span className={b.tag} data-k="line" data-side={tall ? "l" : undefined} style={pct(at ? F.at(tall ? back + .05 : back, tall ? 0 : .98) : F.at(tall ? line - .05 : line, tall ? 0 : .98))}>{at ? "상대 " : ""}수비 라인 <b>{DIALS[1].steps[(at ? to : tm)[1]]}</b></span>
        <span className={b.tag} data-k="press" data-side={tall ? "r" : undefined} style={pct(F.at(tall ? edge + (at ? .045 : -.045) : edge, tall ? 1 : -.17))}>{at ? "상대 " : ""}압박 <b>{DIALS[0].steps[level]}</b></span>
        <ul className={b.men}>{oy.map((_, i) => <li key={`o${i}`} data-o="1" style={pct(oy[i])} title={opp.xi[i]?.name}><i>{opp.xi[i]?.role}</i></li>)}
          {mx.map((p, i) => <li key={`m${i}`} style={pct(F.at(p.l, p.t))} title={me.xi[i].name}><Face club={me.xi[i].club} league={me.xi[i].league} name={me.xi[i].name} color={mine} size={tall ? 28 : 34} /><b>{surname(me.xi[i].name)}</b></li>)}</ul>
      </div>
      <ul className={b.routes} aria-label={at ? "공격 길마다 비중과 우위" : "상대 공격 길마다 비중과 우위"}>{ROUTES.map(({ k, en, ko }) => { const d = A.diff[k]; return <li key={k} data-r={k} data-s={d >= 1.5 ? (at ? "up" : "down") : d <= -1.5 ? (at ? "down" : "up") : undefined}><small>{en}</small><b>{ko}</b><span><i style={{ width: `${Math.min(100, A.share[k] * 170)}%` }} /></span><p>{Math.round(A.share[k] * 100)}%<em>{at || Math.abs(d) < 1.5 ? "" : "상대 "}{word(d)}</em></p></li>; })}</ul>
    </div>
  );
}
