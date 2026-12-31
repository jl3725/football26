"use client";
import { createContext, useContext, type ReactNode } from "react";
import { abilities, abilMean, habits, known, liveOf, peers, PHASES, plain, poolOf, signature, suitOf, type Habit } from "@/lib/arena/style";
import { AB } from "@/lib/arena/tactics";
import type { Card, Data } from "@/lib/arena/types";
import Info from "../Info";
import t from "./traits.module.css";

// PLAYER STYLE — 이 카드가 어떤 선수인가. 말과 순위는 전부 lib/arena/style, 여기는 그림과 배치만.
/** 카드표 — 교체 화면처럼 카드가 아니라 경기 선수(Man)만 가진 곳도 번호로 같은 답을 받는다. */
export const Deck = createContext<Data | null>(null);

const tip = (x: number, y: number, deg: number, k?: string) => <path data-e="tip" data-k={k} d="M-6-4 0 0-6 4" transform={`translate(${x} ${y}) rotate(${deg})`} />, me = (x: number, y: number) => <circle data-e="me" cx={x} cy={y} r="4.6" />, foe = (x: number, y: number) => <circle data-e="foe" cx={x} cy={y} r="4.2" />, ball = (x: number, y: number) => <circle data-e="ball" cx={x} cy={y} r="2.8" />, aim = (x: number, y: number) => <circle data-e="aim" cx={x} cy={y} r="6" />, way = (d: string, k?: string) => <path data-e="way" data-k={k} d={d} />;
/** 잔디 세 가지 — up 상대 진영(위가 상대 골문) · own 자기 진영(아래가 이쪽 골문) · all 경기장 전체. 1m = 1.4(전체는 .667) */
const TURF = { up: <path data-e="turf" d="M1 1H95V71H1ZM19.8 1V24H76.2V1M35.2 1V8.7H60.8V1M37.7 24A12.8 12.8 0 0 0 58.3 24M35.2 71A12.8 12.8 0 0 1 60.8 71" />, own: <path data-e="turf" d="M1 1H95V71H1ZM19.8 71V48H76.2V71M35.2 71V63.3H60.8V71M37.7 48A12.8 12.8 0 0 1 58.3 48M35.2 1A12.8 12.8 0 0 0 60.8 1" />, all: <path data-e="turf" d="M25.3 1H70.7V71H25.3ZM25.3 36H70.7M34.6 1V12H61.4V1M34.6 71V60H61.4V71M41.9 36A6.1 6.1 0 1 0 54.1 36 6.1 6.1 0 1 0 41.9 36" />, none: <path data-e="turf" d="M12 64H84" /> };
/** 성향마다 그림 하나 — 그 일이 경기장 어디서 어떤 움직임으로 일어나는지. 값이 아니라 뜻을 그린다. '-' 가 붙은 것은 적은 쪽도 하나의 방식인 성향, 나머지 적은 쪽은 같은 그림을 점선으로. */
const DRAW: Record<string, [keyof typeof TURF, ReactNode]> = {
  run: ["up", <>{way("M10 32H86", "line")}{foe(26, 32)}{foe(45, 31)}{foe(74, 32)}{way("M26 60Q50 44 62 17", "pass")}{ball(26, 60)}{way("M58 48C56 40 58 28 62 15")}{tip(62.6, 12, -76)}{me(58, 49)}</>],
  shoot: ["up", <>{way("M37 43 47 8")}{tip(48, 4.5, -74)}{me(35, 49)}{ball(38, 40)}{way("M42 1H54", "goal")}</>],
  range: ["up", <>{way("M8 28A46 46 0 0 0 88 28", "line")}{way("M31 58 46 8")}{tip(47, 4.5, -73)}{me(29, 64)}{ball(32, 55)}{way("M42 1H54", "goal")}</>], "range-": ["up", <>{way("M29 5A21 21 0 0 0 67 5", "line")}{way("M53 15 50 7")}{tip(49, 4.5, -110)}{me(56, 21)}{ball(53, 14)}{way("M42 1H54", "goal")}</>],
  take: ["up", <>{way("M36 62C34 48 60 52 61 38 62 26 46 27 46 14")}{tip(46, 11, -90)}{foe(48, 38)}{me(36, 63)}{ball(41, 54)}</>],
  cross: ["up", <>{way("M84 22C72 6 58 6 50 13")}{tip(47.5, 15.5, 136)}{aim(42, 18)}{me(87, 27)}{ball(83, 20)}</>],
  long: ["up", <>{way("M14 62 78 18", "pass")}{way("M14 60C20 26 48 8 74 13")}{tip(77, 14, 14)}{aim(84, 17)}{me(13, 64)}</>], "long-": ["up", <>{way("M24 58 42 62 54 48 38 38 58 28")}{tip(60.5, 26.8, -26)}{me(24, 58)}{ball(42, 62)}{ball(54, 48)}{ball(38, 38)}</>],
  key: ["up", <>{foe(34, 34)}{foe(62, 33)}{way("M46 58 49 19")}{tip(49.3, 16, -86)}{aim(50, 9.5)}{me(45, 62)}</>],
  press: ["up", <>{way("M1 1H95V34H1Z", "zone")}{foe(48, 20)}{ball(48, 28)}{way("M22 46 36 30")}{tip(38, 27.6, -50)}{way("M74 46 60 30")}{tip(58, 27.6, -130)}{way("M48 56V40")}{tip(48, 37, -90)}</>],
  bite: ["own", <>{foe(60, 24)}{ball(54, 31)}{way("M30 50 47 36", "bold")}{tip(50, 33.6, -39)}{me(27, 52)}{way("M46 24 48 28M60 36 56.5 34.5M52 20 52.6 24.4", "hit")}</>],
  air: ["none", <>{ball(48, 11)}<rect data-e="body" x="31" y="28" width="11" height="26" rx="5.5" /><circle data-e="me" cx="38" cy="20.5" r="5.4" /><rect data-e="rival" x="55" y="40" width="11" height="24" rx="5.5" /><circle data-e="foe" cx="59.5" cy="32.5" r="5" />{way("M22 58V44")}{tip(22, 41, -90)}</>],
  touch: ["up", <>{way("M48 38 20 20M48 38 76 20M48 38 16 52M48 38 80 52M48 38 48 12M48 38 48 63")}{ball(20, 20)}{ball(76, 20)}{ball(16, 52)}{ball(80, 52)}{ball(48, 12)}{ball(48, 63)}<circle data-e="aim" cx="48" cy="38" r="10" />{me(48, 38)}</>],
  high: ["all", <>{way("M25.3 6H70.7V28H25.3Z", "zone")}{way("M14 36H82", "line")}{way("M48 34V24")}{tip(48, 21, -90)}{me(48, 15)}</>], "high-": ["all", <>{way("M25.3 44H70.7V66H25.3Z", "zone")}{way("M14 36H82", "line")}{way("M48 38V48")}{tip(48, 51, 90)}{me(48, 57)}</>],
  wide: ["all", <>{way("M25.3 1H34V71H25.3ZM62 1H70.7V71H62Z", "zone")}{way("M44 28H38")}{tip(36, 28, 180)}{way("M52 28H58")}{tip(60, 28, 0)}{me(29.6, 28)}{me(66.4, 28)}</>], "wide-": ["all", <>{way("M39 1H57V71H39Z", "zone")}{way("M28 28H34")}{tip(37, 28, 0)}{way("M68 28H62")}{tip(59, 28, 180)}{me(48, 28)}</>],
  box: ["up", <>{way("M19.8 1H76.2V24H19.8Z", "zone")}{me(37, 13)}{me(50, 16)}{me(62, 11)}{way("M48 50V32")}{tip(48, 29, -90)}</>],
  claim: ["own", <>{way("M88 16C80 18 72 24 66 32")}{tip(64.4, 34.6, 122)}{ball(88, 16)}{way("M44 62 52 50")}{tip(53.6, 47.6, -56)}{aim(59, 41)}{me(42, 65)}</>],
  sweep: ["own", <>{way("M48 58 53 31")}{tip(53.6, 28, -80)}{aim(55, 20)}{ball(55, 20)}{me(47, 63)}{foe(74, 14)}</>],
  gklong: ["own", <>{way("M47 60C44 30 58 12 78 9")}{tip(81, 8.6, -4)}{aim(87, 9)}{me(47, 64)}</>], "gklong-": ["own", <>{way("M48 63 27 46")}{tip(24.6, 44, -141)}{way("M48 63 69 46")}{tip(71.4, 44, -39)}{ball(20, 40)}{ball(76, 40)}{me(48, 64)}</>],
  feet: ["own", <>{way("M48 62 22 50 40 30 70 38")}{tip(73, 38.8, 15)}{ball(22, 50)}{ball(40, 30)}{ball(79, 40.5)}{me(48, 63)}</>] };
/** 성향 그림 — off 는 '적은 쪽'. */
export function Glyph({ h, gk }: { h: Pick<Habit, "k" | "v">; gk?: boolean }) {
  const k = gk && h.k === "long" ? "gklong" : h.k, own = h.v < 0 ? DRAW[`${k}-`] : undefined, [turf, art] = own ?? DRAW[k] ?? DRAW.touch;
  return <svg className={t.glyph} viewBox="0 0 96 72" aria-hidden="true" data-off={h.v < 0 && !own ? "1" : undefined}>{TURF[turf]}<g>{art}</g></svg>;
}

/** 대표 성향 몇 개를 짧은 글로 — 스쿼드 후보·선택한 선수·벤치·카드 기록 머리. pct = 상위 % 까지, fit = 한 줄에 들어가는 만큼만(뒤엣것부터 통째로 빠진다 — 말줄임은 '적음'을 지워 뜻을 뒤집는다). */
export function Traits({ id, n = 2, pct, fit }: { id: string | undefined; n?: number; pct?: boolean; fit?: boolean }) {
  const d = useContext(Deck), own = id ? d?.byId.get(id) : undefined; if (!d || !own) return null; const c = liveOf(own, d), s = signature(c, poolOf(d.cards), n);
  return <span className={t.chips} data-trait="chips" data-fit={fit ? "1" : undefined}>{s.length ? s.map((h) => <span key={h.k} data-less={h.v < 0 && !h.own ? "1" : undefined}>{h.ko}{pct && <i> {h.pct}</i>}{" "}</span>) : <span data-none="1">{plain(c)}</span>}</span>;
}
/** 읽어 주는 글 — 버튼 이름에 덧붙인다. */
export const traitText = (c: Card, d: Data, n = 1) => signature(liveOf(c, d), poolOf(d.cards), n).map((h) => h.ko).join(" · ") || plain(liveOf(c, d));

/** 카드 기록의 두 구역 — 성향(대표 셋은 그림, 나머지는 국면별 막대)과 능력 여섯 가지. 무엇을 하나와 얼마나 잘하나는 다른 말이라 구역을 나눈다. */
export function PlayerStyle({ c, d }: { c: Card; d: Data }) {
  const me = liveOf(c, d), pool = poolOf(d.cards), gk = me.pos === "GK", all = habits(me, pool), top = signature(me, pool), rest = all.filter((h) => !top.some((x) => x.k === h.k)), who = `${me.pos === "LB" || me.pos === "RB" ? "좌우 풀백" : me.pos === "LW" || me.pos === "RW" ? "좌우 윙어" : me.pos} ${peers(me.pos, pool)}명`;
  return (<>
    <section className={t.style} data-trait="section"><h3>PLAYER STYLE <span>플레이 성향{known(me) ? ` · ${who}과 비교` : ""}</span>
      <Info label="플레이 성향 기준" wide>
        <p><b>기준</b> — 이번 · 지난 시즌 실제 경기 기록. 기록이 있는 {who}과의 비교{gk ? "" : ". 뒷공간 침투는 오프사이드 횟수, 적극적 태클은 태클과 파울 횟수, 먼 거리 슛은 슛 하나의 기대 득점, 위치와 박스 활동은 활동 지도로 어림한 값"}</p>
        <p><b>상위 · 하위 %</b> — 그 성향이 이 선수만큼 또는 그보다 뚜렷한 선수의 비율. 하위는 적게 하는 쪽이며 좋고 나쁨이 아님</p>
        <p><b>막대</b> — 경기 계산에 쓰는 값. 가운데 선이 포지션 평균이고, 가운데 절반이거나 차이가 작으면 평균으로 표기. 출전이 적거나 시즌마다 크게 달라지는 기록은 평균 쪽으로 당겨져 짧게 표시</p>
        <p><b>게임 규칙</b> — 성향은 무엇을 자주 시도하고 어디에 서는지를 정함{gk ? "" : "(오프사이드가 적으면 침투 시도도 적음)"}. 전술과 상대에 따라 득이 되거나 손해가 되고, 그 차이가 뚜렷한 성향에는 유리 · 불리를 함께 표시. 모든 경기를 통틀면 득실이 비슷하며 기본 실력은 OVR과 능력의 몫</p>
        <p>속도 · 전력 질주는 모든 리그를 덮는 기록이 없어 제외</p>
      </Info></h3>
      {!known(me) ? <div className={t.none}><svg className={t.glyph} viewBox="0 0 96 72" aria-hidden="true">{TURF.all}<circle data-e="aim" cx="48" cy="36" r="10" /><circle data-e="foe" cx="48" cy="36" r="4.6" /></svg><p><b>기록 부족</b><span>포지션 평균으로 계산</span><small>세부 기록이 없는 리그 또는 출전 부족</small></p></div>
        : <>{top.length ? <ul className={t.top} data-n={top.length}>{top.map((h) => <li key={h.k}><Glyph h={h} gk={gk} /><p><small>{h.en}</small><b>{h.ko}</b><em>{h.pct}</em></p>{(() => { const w = suitOf(h, me.pos); return w && <dl>{w[0] && <div><dt>유리</dt><dd>{w[0]}</dd></div>}{w[1] && <div data-bad="1"><dt>불리</dt><dd>{w[1]}</dd></div>}</dl>; })()}</li>)}</ul> : <p className={t.even}><b>고른 성향</b><span>크게 두드러지는 성향 없음 · 포지션 평균에 가까움</span></p>}
          <div className={t.rest}>{PHASES.map((p) => { const l = rest.filter((h) => h.ph === p.k); return l.length ? <div key={p.k}><h4>{p.en} <span>{p.ko}</span></h4><ul>{l.map((h) => <li key={h.k} data-clear={h.clear ? "1" : undefined}><span>{h.ko}</span><i aria-hidden="true"><u data-left={h.v < 0 ? "1" : undefined} data-less={h.v < 0 && !h.own ? "1" : undefined} style={{ width: `${Math.min(50, Math.abs(h.v) * 2)}%` }} /></i><em>{h.clear ? h.pct : "평균"}</em></li>)}</ul></div> : null; })}</div></>}
    </section>
    <section className={t.style} data-trait="ability"><h3>ATTRIBUTES <span>능력 · 세로선은 포지션 평균</span><Info label="능력 기준"><p><b>계산</b> — OVR에 두 가지를 더한 값. 하나는 포지션 사이의 차이로, 모든 필드 선수를 한 줄로 세워 그 능력을 가장 잘하는 포지션이 기준(공격수의 수비와 센터백의 창조는 낮음). 배급 · 창조 · 운반 · 결정력은 기록이 좋은 선수일수록 덜 낮춤</p><p>다른 하나는 같은 포지션 안에서 이 선수의 강점과 약점. 모두 이번 시즌 세부 기록으로, 출전이 적은 동안은 지난 시즌 일부 포함</p><p><b>막대</b> — 파란색은 OVR에 가깝거나 그보다 높은 능력, 세로선은 같은 포지션 카드의 평균</p><p><b>경기</b> — 그 자리 OVR과 이 선수의 강점 · 약점으로 계산. 포지션 사이의 차이는 화면보다 작게 반영</p></Info></h3>
      {gk ? <p className={t.flat}>골키퍼는 여섯 가지로 나누지 않고 OVR {c.ovr} 하나로 계산</p> : <><ul className={t.ab}>{abilities(c, d).map((v, k) => { const m = abilMean(me.pos, d.cards)[k], w = (x: number) => Math.max(0, Math.min(100, ((x - 30) / 69) * 100)); return <li key={AB[k].k} data-top={v >= c.ovr - 3 ? "1" : undefined} aria-label={`${AB[k].ko} ${v}${m ? `, 포지션 평균 ${Math.round(m)}` : ""}`}><small>{AB[k].ko}</small><b>{v}</b><i aria-hidden="true"><u style={{ width: `${w(v)}%` }} />{m ? <s style={{ left: `${w(m)}%` }} /> : null}</i></li>; })}</ul>{!c.ab && <p className={t.flat}>기록 부족 · 포지션 평균의 모양으로 추정</p>}</>}
    </section>
  </>);
}
