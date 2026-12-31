"use client";
import { useMemo } from "react";
import type { Foe } from "@/lib/arena/rivals";
import { explain } from "@/lib/arena/odds";
import type { Team } from "@/lib/arena/sim";
import { AB, DIALS, PRESET, READS, styleOf, tacOf, type Point, type Read, type Tac } from "@/lib/arena/tactics";
import { STYLE, type Dna, type Style } from "@/lib/arena/types";
import { pctMeaning } from "@/lib/meaning";
import Info from "../Info";
import a from "./arena.module.css";

/** 전술 기준 — 데이터에서 온 값과 게임 규칙을 갈라 적는다. */
export const TACTIC_RULES = (
  <Info label="전술 기준" wide>
    <p><b>데이터에서 온 값</b> — 구단 성향(점유 · 압박 · 수비 라인 · 직접성 · 측면 · 세트피스)은 이번 시즌 경기 기록의 리그 안 순위. 선수 능력 여섯 가지({AB.map((x) => x.ko).join(" · ")})는 이번 시즌 세부 기록(출전이 적은 동안은 지난 시즌 일부 포함)에서 잰 같은 포지션 안의 강점과 약점으로, OVR에서 위아래로 최대 7</p>
    <p><b>다이얼이 바꾸는 것</b> — 수비 줄의 높이, 압박을 시작하는 곳과 인원, 앞으로 보내는 빠르기, 좌우 폭. 점수를 더하지 않고 22명의 위치와 선택만 바꾸며, 유불리는 경기 안에서 생김. 강한 압박일수록 빨리 지침</p>
    <p><b>통하는 점 · 위험한 점</b> — 다이얼은 보통일 때와, 선수는 능력이 고른 팀일 때와 견준 기대 득점의 차. 같은 엔진으로 미리 치른 경기에서 뽑은 예상값이며 실제 경기로 잰 효과가 아님</p>
    <p>상대 감독은 자기 성향에서 출발해 이쪽 선발의 약한 국면을 읽고 다이얼을 한 칸씩 조정. EASY 0곳 · EVEN {READS[1].n}곳 · HARD {READS[2].n}곳까지이며 능력치 보너스 없음</p>
  </Info>
);
const DNA: [keyof Dna, string][] = [["poss", "점유"], ["press", "압박"], ["line", "수비 라인"], ["direct", "직접성"], ["wide", "측면 활용"], ["set", "세트피스"]];

/** 다이얼 네 개의 지금 값 — 읽기 전용 한 줄. */
export const Dials = ({ tac, was }: { tac: Tac; was?: Tac }) => <ul className={a.dset}>{DIALS.map((d, i) => <li key={d.key} data-v={tac[i]} data-moved={was && was[i] !== tac[i] ? "1" : undefined}><small>{d.ko}</small><b>{d.steps[tac[i]]}</b></li>)}</ul>;

/** 전술 고르기 — 기본 전술 하나를 누르면 다이얼이 따라가고, 다이얼은 따로 한 칸씩 손볼 수 있다. */
export function TacticPad({ style, tac, onStyle, onTac, lite }: { style: Style; tac?: Tac; onStyle: (s: Style) => void; onTac: (t: Tac) => void; lite?: boolean }) {
  const now = tacOf({ style, tac }), near = styleOf(now);
  return (
    <div className={a.tpad} data-lite={lite ? "1" : undefined}>
      <div className={a.chips} data-wide="1">{(Object.keys(STYLE) as Style[]).map((k) => <button key={k} type="button" aria-pressed={near.exact && near.style === k} onClick={() => onStyle(k)}><b>{STYLE[k].en}</b><small>{STYLE[k].ko} · {PRESET[k].map((v, i) => DIALS[i].steps[v]).slice(0, 2).join(" · ")}</small></button>)}</div>
      <div className={a.dials} role="group" aria-label="전술 다이얼">{DIALS.map((d, i) => <div key={d.key}><p><b>{d.en}</b><span>{d.ko}</span></p><span role="radiogroup" aria-label={d.ko}>{d.steps.map((n, v) => <button key={n} type="button" role="radio" aria-checked={now[i] === v} onClick={() => { if (now[i] !== v) { const t = [...now] as Tac; t[i] = v; onTac(t); } }}>{n}</button>)}</span></div>)}</div>
      {!near.exact && <p className={a.tnote}>맞춤 전술 <span>{STYLE[near.style].ko} 바탕</span></p>}
    </div>
  );
}
const WHY: Record<Read["why"], string> = { build: "후방 빌드업 약점", escape: "빌드업 우위에 압박 완화", flank: "중앙보다 측면 대결 유리", middle: "측면보다 중앙 대결 유리", pace: "빠른 공격진 경계", slow: "느린 공격진 상대로 전진", behind: "수비 뒤 공간 약점", pressed: "강한 압박 회피" };
const Pts = ({ xs, none }: { xs: Point[]; none: string }) => <ul className={a.pts}>{xs.length ? xs.map((p) => <li key={p.key} data-src={p.src}><b>{p.title}</b><small>{p.src === "data" ? "능력" : "전술"} · {p.note}</small><em>{p.mine ? "이쪽" : "상대"} 득점 {p.pct > 0 ? "+" : "−"}{Math.abs(p.pct)}%</em></li>) : <li data-none="1"><small>{none}</small></li>}</ul>;

/** 경기 전 상대 분석 — 상대 성향(데이터)·이 경기 다이얼·감독이 읽은 것, 그리고 통하는 점과 위험한 점. */
export function Scout({ me, foe, opp, reads, level }: { me: Team; foe: Foe; opp: Team; reads: Read[]; level: number }) {
  const ex = useMemo(() => explain(me, opp), [me, opp]), t = tacOf(opp), dna = foe.dna, has = dna && DNA.some(([k]) => dna[k] != null);
  return (
    <section className={a.scout}>
      <h3>SCOUT REPORT <span>상대 분석</span>{TACTIC_RULES}</h3>
      <div className={a.sgrid}>
        <div>
          <h4>{foe.name} <span>{has ? "이번 시즌 성향 · 리그 안 순위" : foe.kind === "nemesis" ? "공개 당시 선발에 맞춰 고른 전술" : "선발 11명 능력 분포로 정한 성향"}</span></h4>
          {has && <ul className={a.dna}>{DNA.map(([k, ko]) => { const v = dna![k]; if (v == null) return null; return <li key={k}><small>{ko}</small><span><i style={{ width: `${v}%` }} /></span><b>{pctMeaning(v).label}</b></li>; })}</ul>}
          <h4>이 경기 전술 <span>{STYLE[styleOf(t).style].ko}{styleOf(t).exact ? "" : " 바탕"}</span></h4>
          <Dials tac={t} was={foe.tac} />
          <p className={a.reads}>{reads.length ? reads.map((r) => <span key={r.dial}><b>{DIALS[r.dial].ko} {DIALS[r.dial].steps[r.from]} → {DIALS[r.dial].steps[r.to]}</b>{WHY[r.why]}</span>) : <span><b>감독 조정 없음</b>{foe.kind === "nemesis" ? "공개한 전술 그대로 · 하프타임에만 대응" : READS[level]?.n ? "읽힌 약점 없음" : "EASY · 성향 그대로"}</span>}</p>
        </div>
        <div><h4 data-k="up">WHAT WORKS <span>통하는 점</span></h4><Pts xs={ex.works} none="뚜렷한 우위 없음" /></div>
        <div><h4 data-k="down">WATCH OUT <span>위험한 점</span></h4><Pts xs={ex.risks} none="뚜렷한 위험 없음" /></div>
      </div>
    </section>
  );
}
