"use client";
import { useMemo, useState, type CSSProperties } from "react";
import { goals, type Chance, type Ev, type Rated, type Side } from "@/lib/arena/engine";
import type { Line, Swap } from "@/lib/arena/sim";
import type { Film } from "@/lib/arena/v3";
import type { Feat } from "@/lib/arena/feats";
import { levelOf } from "@/lib/arena/act";
import { surname } from "@/lib/names";
import { inkOn } from "../player/format";
import { Face } from "../v2/kit";
import ClubBadge from "./Badge";
import Play, { Flow, type Kits, type Squad } from "./Play";
import { Sheet, Ways } from "./Sheet";
import { Coin, Crest, PCard, Up } from "./ui";
import a from "./arena.module.css";
import m from "./match.module.css";

const WORD = { w: ["VICTORY", "승리"], d: ["DRAW", "무승부"], l: ["DEFEAT", "패배"] } as const;
const deeds = (x: Rated) => [x.goals ? `득점 ${x.goals}` : "", x.assists ? `도움 ${x.assists}` : ""].filter(Boolean).join(" · ");
/** 한 일 가운데 눈에 띄는 것 — 골 · 도움 다음으로 둘까지. */
const did = (x: Rated, l: Line) => [deeds(x), ...([["선방", l.saves, 1], ["기회 창출", l.key - x.assists, 1.6], ["돌파", l.takeOk, 1.2], ["볼 회수", l.win, 0.45], ["공중 경합", l.airWon, 0.5]] as [string, number, number][]).filter((v) => v[1] > 0 && v[1] * v[2] >= 2).sort((p, q) => q[1] * q[2] - p[1] * p[2]).slice(0, 2).map(([n, v]) => `${n} ${v}`)].filter(Boolean);
const when = (x: Rated, ws: Swap[]) => { const w = ws.find((v) => v.side === x.side && (x.out ? v.out : v.in).name === x.name), m = w ? `${Math.max(1, Math.ceil(w.t / 60))}′ ` : ""; return x.out ? `${m}교체 아웃` : x.sub ? `${m}투입` : ""; };
function Table({ f, side, name, colors }: { f: Film; side: 0 | 1; name: string; colors: [string, string] }) {
  const xs = f.rated.map((x, i) => ({ x, l: f.lines[i] })).filter((v) => v.x.side === side).sort((p, q) => q.x.rating - p.x.rating);
  return <section><h3>{name} <span>선수 평점</span></h3><ul className={a.rate}>{xs.map(({ x, l }) => <li key={`${x.name}${x.out ? "o" : ""}`} data-out={x.out ? "1" : undefined}><Face club={x.club} league={x.league} name={x.name} color={colors[x.side]} size={32} /><span><b>{surname(x.name)}</b><small>{[x.role, when(x, f.swaps), ...did(x, l)].filter(Boolean).join(" · ")}</small></span><em data-lv={x.rating >= 8 ? "3" : x.rating >= 7 ? "2" : x.rating < 6 ? "0" : "1"}>{x.rating.toFixed(1)}</em></li>)}</ul></section>;
}
/** 경기 종료 — 결과와 보상, 골 장면 다시 보기, 최우수 선수, 남은 기록, 두 팀 평점. 끝난 경기를 다시 열어도 같은 화면. */
export default function Report({ k, f, sides, squad, gain, xp, feats, seed, onClose, back = "ARENA로", next }: { /** 닫는 단추의 글 */ back?: string; k: Kits; f: Film; sides: [Side, Side]; squad?: Squad; gain: number; /** 이번 경기로 오른 경험치와 오른 뒤의 합 — 다시 볼 때는 없음 */ xp?: { got: number; now: number }; feats: Feat[]; seed: number; onClose: () => void; next?: { name: string; go: () => void } }) {
  const { halves, rated } = f, cs: Chance[] = [...halves[0].chances, ...halves[1].chances], evs: Ev[] = [...halves[0].events, ...halves[1].events], gs = cs.filter((c) => c.result === "goal"), gf = goals(cs, 0), ga = goals(cs, 1), r = gf > ga ? "w" : gf === ga ? "d" : "l", mom = [...rated].sort((p, q) => q.rating - p.rating)[0], card = mom.id ? k.d.byId.get(mom.id) : undefined, [reel, setReel] = useState<0 | 1 | 2>(0), lv = xp ? levelOf(xp.now) : null, up = xp && levelOf(xp.now - xp.got).lv < lv!.lv;
  const reels = useMemo(() => halves.map((h) => h.chances.filter((c) => c.result === "goal")), [halves[0], halves[1]]), reelOf = (h: 0 | 1) => reels[h], begin = () => setReel(reelOf(0).length ? 1 : 2), by = (s: 0 | 1) => { const x = new Map<string, number[]>(); gs.filter((c) => c.side === s).forEach((c) => x.set(c.shooter.name, [...(x.get(c.shooter.name) ?? []), c.min])); return [...x]; };
  if (reel) { const h = (reel - 1) as 0 | 1, end = () => setReel(h === 0 && reelOf(1).length ? 2 : 0); return <div className={m.reel}><p>HIGHLIGHTS <span>골 장면 {gs.length}</span><button type="button" onClick={() => setReel(0)}>경기 결과로</button></p><Play key={reel} only k={k} sides={sides} cs={reelOf(h)} prev={h ? reelOf(0) : []} evs={[]} old={[]} from={h ? 46 : 1} to={h ? 90 : 45} start={h ? 45 : 0} poss={halves[h].poss} seed={seed} tape={halves[h].tape} free squad={squad} onDone={end} /></div>; }
  return (
    <div className={m.ft} data-r={r}>
      <header style={{ "--h": k.colors[0], "--a": k.colors[1] } as CSSProperties}>
        <div className={m.word}><strong>{WORD[r][0]}</strong><span>{WORD[r][1]}</span></div>
        <div className={m.final}>
          <div><span className={m.big} aria-hidden="true"><ClubBadge b={k.club.badge} name={k.club.name} lv={k.lv} /></span><b>{k.names[0]}</b><ul>{by(0).map(([n, t]) => <li key={n}>{surname(n)} <i>{t.map((x) => `${x}′`).join(" ")}</i></li>)}</ul></div>
          <h2><small>FULL TIME</small><b>{gf}</b><i>–</i><b>{ga}</b></h2>
          <div><Crest src={k.foe.crest} name={k.foe.name} color={k.foe.color} size={84} /><b>{k.names[1]}</b><ul>{by(1).map(([n, t]) => <li key={n}>{surname(n)} <i>{t.map((x) => `${x}′`).join(" ")}</i></li>)}</ul></div>
        </div>
        <div className={m.prize}><p><small>REWARD <span>경기 보상</span></small><b className={m.coins}><Coin n={0} big />+<Up n={gain} /></b></p>
          {xp && lv && <p className={m.xp}><small>CLUB LEVEL <span>구단 레벨</span></small><b>LV {lv.lv}{up && <em>LEVEL UP</em>}<i>+{xp.got} XP</i></b><span className={m.lvbar}><i style={{ "--w": lv.need ? lv.at / lv.need : 1, "--from": lv.need && !up ? Math.max(0, lv.at - xp.got) / lv.need : 0 } as CSSProperties} /></span></p>}
          <div>{gs.length > 0 && <button type="button" className={m.watch} onClick={begin}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z" /></svg>골 장면 보기 <i>{gs.length}</i></button>}{next && <button type="button" className={`${a.cta} ${m.nx}`} onClick={next.go}>다음 경기 <i>{next.name}</i></button>}<button type="button" className={next ? a.sub : a.cta} onClick={onClose}>{back}</button></div></div>
      </header>
      <div className={m.fgrid}>
        <section className={m.motm} style={{ "--c": k.colors[mom.side], "--ci": inkOn(k.colors[mom.side]) } as CSSProperties}><h3>PLAYER OF THE MATCH</h3><div>{card ? <span><PCard c={card} g={null} /></span> : <Face club={mom.club} league={mom.league} name={mom.name} color={k.colors[mom.side]} size={128} />}<p><em>{mom.rating.toFixed(1)}</em><b>{surname(mom.name)}</b><span>{k.names[mom.side]} · {mom.role}</span>{deeds(mom) && <span>{deeds(mom)}</span>}</p></div>
          {feats.length > 0 && <><h3>CLUB RECORDS <span>이번 경기로 남은 기록</span></h3><ul className={m.feats}>{feats.map((f) => <li key={f.id}><b>{f.who}</b><span>{f.ko}</span></li>)}</ul></>}
          <Flow cs={cs} evs={evs} now={90} colors={k.colors} name={k.names[1]} /><h3 className={m.opp}>CHANCES BY ROUTE <span>공격 경로별 기대 득점</span></h3><Ways q={[{ ...f.stat[0].route }, { ...f.stat[1].route }]} colors={k.colors} /></section>
        <section><h3>MATCH STATS <span>경기 중 일어난 사건의 수</span></h3><Sheet s={f.stat} /></section>
        <Table f={f} side={0} name={k.names[0]} colors={k.colors} /><Table f={f} side={1} name={k.names[1]} colors={k.colors} />
      </div>
    </div>
  );
}
