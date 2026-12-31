"use client";
import { useRef, useState, type CSSProperties } from "react";
import type { Sub } from "@/lib/arena/bench";
import type { Man, Side } from "@/lib/arena/engine";
import { condOf, wearOff } from "@/lib/arena/v3";
import { surname } from "@/lib/names";
import Info from "../Info";
import { Face } from "../v2/kit";
import { Traits } from "./Traits";
import a from "./arena.module.css";
import g from "./dugout.module.css";

// 새 엔진의 벤치 화면 — 교체 고르기(하프타임·경기 중)와 22명의 지금 몸 상태. 값은 전부 엔진이 적은 지친 정도(sim.cond).
/** 지친 정도 22개(0 = 멀쩡) — 앞 11칸이 이쪽. */
export type Wear = ArrayLike<number> | undefined;
/** 낱말이 긴 성은 폰에서 한 치수 작게 — 두 칸으로 나눈 줄에서 이름이 잘리거나 글자 중간에서 줄이 바뀌지 않게. */
const long = (name: string) => (surname(name).split(/[\s-]/).some((w) => w.length > 8) ? "1" : undefined);
const tone = (v: number) => (v >= 80 ? "2" : v >= 65 ? "1" : "0");
export const COND_RULES = (
  <Info label="컨디션 기준" wide>
    <p>경기 중 뛴 거리와 강도로 줄어드는 몸 상태. 카드의 STAMINA가 높을수록 천천히 줄고, 강한 압박일수록 빨리 줄어듦</p>
    <p>한 시간쯤부터는 상대보다 더 지친 만큼 능력이 떨어짐. 양 팀이 똑같이 지치면 경기 결과에는 차이 없음</p>
    <p>엔진 안에서 계산한 값이며 실제 경기의 측정값이 아님</p>
  </Info>
);

/** 교체 고르기 — 나갈 선수를 누르고 벤치에서 들어갈 선수를 누른다. picks = [자리, 들어갈 카드]. */
export function Dugout({ xi, wear, bench, left, picks, onPicks, color, wait }: { xi: Man[]; wear: Wear; bench: Sub[]; /** 남은 교체 */ left: number; picks: [number, string][]; onPicks: (p: [number, string][]) => void; color: string; /** 투입을 기다리는 자리 */ wait?: Set<number> }) {
  const [out, setOut] = useState<number | null>(null), box = useRef<HTMLDivElement>(null), by = new Map(bench.map((b) => [b.m.id ?? "", b])), role = out != null ? xi[out].role : null, now = (i: number) => Math.round(xi[i].ovr - (wait?.has(i) ? 0 : wearOff(wear?.[i] ?? 0, xi[i].role === "GK")));
  const list = bench.filter((b) => !picks.some((p) => p[1] === b.m.id && p[0] !== out)).map((b) => ({ b, v: role ? b.v[role] : b.m.ovr })).sort((p, q) => q.v - p.v), end = picks.length >= left;
  return (
    <div className={g.dug} style={{ "--c": color } as CSSProperties}>
      <div><p className={g.hint}>나갈 선수 선택 · % 는 컨디션, 숫자는 지친 만큼 뺀 지금 능력</p>
        <ul className={a.eleven}>{xi.map((x, i) => { const p = picks.find((q) => q[0] === i), b = p ? by.get(p[1]) : undefined, c = condOf(wait?.has(i) ? 0 : wear?.[i] ?? 0); return <li key={i}><button type="button" aria-pressed={out === i} data-in={b ? "1" : undefined} disabled={!b && end} onClick={() => { setOut(out === i ? null : i); if (out !== i) setTimeout(() => box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 30); }}><Face club={(b?.m ?? x).club} league={(b?.m ?? x).league} name={(b?.m ?? x).name} color={color} size={34} /><span><b data-long={long((b?.m ?? x).name)}>{surname((b?.m ?? x).name)}</b><small>{x.role} · {b ? `${surname(x.name)} 대신` : wait?.has(i) ? "투입 대기" : `${c}%`}</small>{!b && <i className={g.bar} data-k={tone(c)}><u style={{ width: `${c}%` }} /></i>}</span><em>{b ? b.v[x.role] : now(i)}</em></button></li>; })}</ul></div>
      <div className={`${a.bench} ${g.seats}`} ref={box}><p>{out != null ? `${surname(xi[out].name)} 자리(${role}) 교체 선수` : left > 0 ? `벤치 ${bench.length}명 · 남은 교체 ${Math.max(0, left - picks.length)}명` : "교체 5명 사용 완료"}<span className={g.kind}>{out != null ? <><small>나갈 선수</small><Traits id={xi[out].id} fit /></> : <small>대표 성향 · 같은 포지션과 비교</small>}</span></p>{out != null && picks.some((p) => p[0] === out) && <button type="button" onClick={() => { onPicks(picks.filter((p) => p[0] !== out)); setOut(null); }}>교체 취소</button>}
        <ul>{list.map(({ b, v }) => <li key={b.m.id}><button type="button" disabled={out == null} onClick={() => { if (out == null) return; onPicks([...picks.filter((p) => p[0] !== out), [out, b.m.id ?? ""]]); setOut(null); }}><Face club={b.m.club} league={b.m.league} name={b.m.name} color="#5b6a80" size={34} /><span><b data-long={long(b.m.name)}>{surname(b.m.name)}</b><small>{b.m.role}{b.m.st ? ` · 체력 ${b.m.st}` : ""}</small><Traits id={b.m.id} fit /></span><em data-up={out != null && v > now(out) ? "1" : undefined}>{v}</em></button></li>)}</ul></div>
    </div>
  );
}

/** 지금 몸 상태 — 한 팀씩, 열한 줄. */
export function Condition({ sides, wear, names, colors }: { sides: [Side, Side]; wear: Wear; names: [string, string]; colors: [string, string] }) {
  const [k, setK] = useState<0 | 1>(0);
  return (
    <section className={g.cond} style={{ "--c": colors[k] } as CSSProperties}><h3>CONDITION <span>지금 몸 상태</span>{COND_RULES}</h3>
      <div role="group" aria-label="팀 고르기">{([0, 1] as const).map((i) => <button key={i} type="button" aria-pressed={k === i} onClick={() => setK(i)}>{names[i]}</button>)}</div>
      <ul>{sides[k].xi.map((x, i) => { const v = condOf(wear?.[k * 11 + i] ?? 0); return <li key={i}><small>{x.role}</small><span>{surname(x.name)}{x.sub ? <i>IN</i> : null}</span><i className={g.bar} data-k={tone(v)}><u style={{ width: `${v}%` }} /></i><b>{v}</b></li>; })}</ul>
    </section>
  );
}
