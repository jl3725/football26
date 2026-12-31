"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { still } from "@/lib/motion";
import { DUP, ODDS, PACK, PITY, PRICE } from "@/lib/arena/pack";
import { FINISH, LAST, NEED } from "@/lib/arena/copies";
import { better, mean } from "@/lib/arena/squad";
import { formOf } from "@/lib/arena/shape";
import type { Drawn, Save } from "@/lib/arena/store";
import { TIERS, tierOf, type Card, type Data, type Tier } from "@/lib/arena/types";
import type { Run } from "@/lib/arena/useSave";
import { play } from "@/lib/arena/sfx";
import { sweep } from "@/lib/holo";
import { surname } from "@/lib/names";
import Info from "../Info";
import Fx, { FX_IN } from "./Fx";
import { roman } from "./card";
import { FinishInfo, Gem, needText, toNext, Track } from "./Finish";
import { Back, Coin, Crest, Full, PCard, useCrest } from "./ui";
import a from "./arena.module.css";
import p from "./pack.module.css";

// 카드팩 — 종류마다 다른 물건이고(모양은 pack.module.css), 여는 장면은 하나다: 뜯기 전 → 빛으로 등급 암시 → 한 장씩 → 결과 정리.
// 규칙(확률·가격·보상)은 lib/arena/pack.ts·special.ts·tonight.ts 그대로. 여기는 겉모습만.
export type PackKind = "starter" | "daily" | "star" | "tonight" | "form" | "month";
const STAR = TIERS.find((t) => t.key === "star")!.min;
const ART: Record<PackKind, [name: string, line: string]> = { starter: ["STARTER", "SQUAD BOX"], daily: ["DAILY", `${PACK} CARDS`], star: ["STAR", `${PACK} CARDS`], tonight: ["TONIGHT", "PICK 1 OF 3"], form: ["HOT FORM", "PICK 1 OF 3"], month: ["MONTHLY XI", "PICK 1 OF 3"] };
/** 카드팩 한 개 — 붉은 종이 봉투(DAILY)·금박 봉투(STAR)·크라프트 덱 상자(STARTER)·남색 봉인 봉투(TONIGHT)·검은 강판 슬리브(HOT FORM)·자개 케이스(MONTHLY XI).
    폭만 정하면 안쪽이 같이 커진다. tag = 호 이름(DEC W3), m = 그 달(로마 숫자), open = 뜯는 중. */
export function PackArt({ kind, tag, m, open }: { kind: PackKind; tag?: string; m?: number; open?: boolean }) {
  const [name, line] = ART[kind];
  return (
    <span className={p.pack} data-kind={kind} data-open={open ? "1" : undefined} aria-hidden="true">
      <span className={p.o}>
        <span className={p.beam} /><span className={p.in}><span /><span /><span /></span>
        <span className={p.bd}><span className={p.mk}>SCOUT.AI ARENA</span><span className={p.nm}>{name}</span>{tag && <span className={p.tg}>{tag}</span>}<span className={p.ln}>{line}</span></span>
        <span className={p.top} /><span className={p.bot} />
        <span className={p.em} data-n={kind === "star" ? `${STAR}+` : undefined}>{kind === "daily" ? "00:00" : kind === "month" ? roman(m ?? 11) : null}</span>
      </span>
    </span>
  );
}
/** 로비가 쓰는 작은 팩 그림 — 크기는 arena.module.css 의 .foil 이 정한다. */
export const Foil = ({ kind, open }: { kind: "daily" | "star"; open?: boolean }) => <span className={a.foil}><PackArt kind={kind} open={open} /></span>;
const range = (t: (typeof TIERS)[number]) => (t.max > 100 ? `${t.min}+` : t.min ? `${t.min}~${t.max}` : `72~${t.max}`);
/** 확률 — 여는 데 쓰는 표(lib/arena/pack.ts)를 그대로 보여 준다. */
export const Odds = () => (
  <Info label="카드팩 확률" wide><p>카드 한 장의 확률</p><ul>{TIERS.map((t) => <li key={t.key}>{range(t)} {t.ko} — {ODDS[t.key]}%</li>)}</ul>
    <p>STAR PACK은 한 장이 82 이상 확정. 86 이상 없이 {PITY - 1}팩을 열면 다음 팩에서 86 이상 한 장 확정. 같은 등급 안에서는 모든 선수가 같은 확률. 이미 가진 카드는 한 장씩 쌓여 {FINISH.slice(1).map((f) => f.en).join(" · ")}로 오르고, {FINISH[LAST].en} 뒤에는 등급에 따라 {DUP.squad}~{DUP.world} 코인으로 전환</p></Info>
);
/** 확률을 펼쳐 놓은 띠 — 재질(동·은·청강·금·흑금)마다 범위·확률·겹친 카드가 오르는 장수와 다 오른 뒤의 전환 코인. */
export const OddsBar = () => (
  <section className={p.odds}>
    <h3>CARD ODDS <span>DAILY·STAR PACK 카드 한 장의 확률</span><Odds /></h3>
    <ol>{TIERS.map((t) => <li key={t.key} data-t={t.key}><i aria-hidden="true" /><b>{t.en}</b><span>{range(t)} · {t.ko}</span><strong>{ODDS[t.key]}%</strong><small><em>FINISH {needText(t.key)}장</em><Coin n={DUP[t.key]} plus /></small></li>)}</ol>
    <u role="img" aria-label={TIERS.map((t) => `${t.ko} ${ODDS[t.key]}%`).join(", ")}>{TIERS.map((t) => <i key={t.key} data-t={t.key} style={{ flex: ODDS[t.key] }} />)}</u>
    <p className={p.fn}>같은 선수의 카드 {NEED.star[0]}장부터 FINISH 상승 · 오른쪽 코인 = {FINISH[LAST].en} 뒤에 나온 카드의 전환<FinishInfo /></p>
  </section>
);

type Step = "nat" | "pos" | "club";
// 등급이 높을수록 한 단계씩 더 — 뒷면의 빛 → (스타) 빛이 차오름 → (엘리트) 나라·자리 → (월드클래스) 나라·자리·구단. 가장 길어도 2.8초.
const WALK: Record<Tier, Step[]> = { squad: [], regular: [], star: [], elite: ["nat", "pos"], world: ["nat", "pos", "club"] }, HOLD: Record<Tier, number> = { squad: 420, regular: 460, star: 960, elite: 500, world: 500 }, STEP: Record<Step, number> = { nat: 720, pos: 720, club: 820 };
function Walk({ c, on }: { c: Card; on: Step }) {
  const [crest] = useCrest(c.club);
  return <span className={p.walk}>{on === "nat" ? <><span>{c.nat ? "NATION" : "TIER"}</span><span>{c.nat || tierOf(c.ovr).en}</span></> : on === "pos" ? <><span>POSITION</span><span>{c.pos}</span></> : <><span>CLUB</span>{crest ? <Crest src={crest} name={c.club} size={148} /> : null}<span data-small="1">{c.club}</span></>}</span>;
}
type Sum = { up: number; gain: number; form: string; xi: (string | null)[]; ins: Set<string>; avg: number };
const HEAD: Record<"starter" | "daily" | "star", [string, string]> = { starter: ["STARTER PACK", "처음 받는 선수단"], daily: ["DAILY PACK", `카드 ${PACK}장`], star: ["STAR PACK", `카드 ${PACK}장 · ${STAR} 이상 한 장 확정`] };
/** 팩 개봉 — 뜯기 전(팩이 떠 있다) → 뜯으면 가장 높은 카드의 재질 색 빛이 먼저 → 낮은 카드부터 한 장씩 → 결과 정리(새 카드·보유 카드 전환·선발이 강해지는지).
    언제든 건너뛸 수 있고 '한 번에 보기'는 결과에서 한꺼번에 뒤집는다. 움직임 줄이기 설정이면 바로 결과. STARTER 는 가장 높은 한 장만 따로 보여 준다. */
export function PackOpen({ kind, drawn, save, d, run, onClose, onAgain }: { kind: "starter" | "daily" | "star"; drawn: Drawn[]; save: Save; d: Data; run: Run; onClose: () => void; onAgain?: () => void }) {
  const calm = still(), show = useMemo(() => (kind === "starter" ? drawn.slice(-1) : drawn), [kind, drawn]), [n, setN] = useState(calm ? show.length : -1), [face, setFace] = useState(false), [step, setStep] = useState(-1), [tear, setTear] = useState(false), [seen, setSeen] = useState<string[]>([]);
  const x = show[n], tier = x ? tierOf(x.card.ovr) : null, walk = tier ? WALK[tier.key] : WALK.squad, end = n >= show.length, top = tierOf(Math.max(0, ...drawn.map((q) => q.card.ovr))), [head, sub] = HEAD[kind];
  const next = useCallback(() => { setFace(false); setStep(-1); setN((q) => q + 1); }, []);
  useEffect(() => {
    if (!x || !tier || face) return;
    const t = setTimeout(() => (step + 1 < walk.length ? setStep(step + 1) : setFace(true)), step < 0 ? HOLD[tier.key] : STEP[walk[step]]); return () => clearTimeout(t);
  }, [x, tier, face, step, walk]);
  useEffect(() => { if (face && x) setSeen((q) => (q.includes(x.card.id) ? q : [...q, x.card.id])); }, [face, x]);
  useEffect(() => { if (!tear) return; const t = setTimeout(() => setN((q) => (q < 0 ? 0 : q)), 1160 + (top.key === "world" ? 720 : top.key === "elite" ? 480 : 0)); return () => clearTimeout(t); }, [tear, top.key]);
  // 결과 — 이 팩의 새 카드를 빼고 짠 최고 구성과, 넣고 짠 최고 구성의 차이
  const [sum, setSum] = useState<Sum | null>(null), [fit, setFit] = useState<"" | "busy" | "done">("");
  useEffect(() => {
    if (!end || sum) return; const own = Object.keys(save.own).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; }), now = save.xi.map((id) => (id ? d.byId.get(id) ?? null : null)), news = new Set(drawn.filter((q) => q.isNew).map((q) => q.card.id));
    const f = formOf(save), b = better(own.filter((c) => !news.has(c.id)), now, f), z = better(own, now, f);
    setSum({ up: z.gain - b.gain, gain: z.gain, form: z.form, xi: z.xi, ins: new Set(z.xi.filter((id): id is string => !!id && news.has(id))), avg: mean(now, f) });
  }, [end, sum, save, d, drawn]);
  const auto = async () => { if (!sum || fit) return; setFit("busy"); const o = await run({ t: "xi", form: sum.form, xi: sum.xi }); setFit("err" in o ? "" : "done"); };
  const news = drawn.filter((q) => q.isNew).length, back = drawn.reduce((s, q) => s + q.coin, 0), ups = drawn.filter((q) => q.was && q.now && q.now.f > q.was.f).length, best = drawn[drawn.length - 1], up = !!sum && sum.up >= .05 && sum.gain >= .05, box = useRef<HTMLSpanElement>(null), fx = tier && tier.key !== "squad" && tier.key !== "regular" ? tier.key : null, at = fx ? FX_IN[fx] : 0;
  useEffect(() => { if (face && !fx) play("flip"); }, [face, fx, n]);
  // 겹친 카드 — 뒤집힌 뒤 새 장이 한 칸 차오르고, 단계에 닿으면 빛이 카드를 훑으며 새 만듦새로 바뀐다
  const rise = !!x?.was && !!x.now && x.now.f > x.was.f; useEffect(() => { if (!face || !rise) return; const t = setTimeout(() => play(x!.now!.f === LAST ? "elite" : x!.now!.f === 2 ? "prime" : "coin"), at + 620); return () => clearTimeout(t); }, [face, rise, at, x]);
  return (
    <Full label={`${head} 개봉`} onClose={end ? onClose : undefined} className={a.open}>
      {!end && n >= 0 && <button type="button" className={a.skip} onClick={() => setN(show.length)}>건너뛰기</button>}
      {n < 0 && (
        <div className={`${p.seal} ${p.stage}`} data-kind={kind} data-top={top.key} data-open={tear ? "1" : undefined}>
          <h2>{head} <span>{sub}</span></h2>
          <button type="button" className={p.hold} data-open={tear ? "1" : undefined} onClick={() => { if (!tear) play("tear"); setTear(true); }} aria-label={`${head} 뜯기`}><span className={p.aura} aria-hidden="true" /><PackArt kind={kind} open={tear} /></button>
          <p className={p.tip}><span>TAP TO OPEN</span><span>{kind === "starter" ? "눌러서 개봉" : "눌러서 개봉 · 한 장씩 공개"}</span></p>
          <button type="button" className={p.all} onClick={() => setN(show.length)}>한 번에 보기</button>
          {tear && <span className={p.flash} aria-hidden="true" />}
        </div>)}
      {x && tier && (
        <button type="button" className={p.show} onClick={() => (face ? next() : setFace(true))} data-tier={tier.key} data-face={face ? "1" : undefined} style={{ "--in": `${at}ms` } as CSSProperties} aria-label={face ? `${x.card.name} ${x.card.ovr} — ${n + 1 < show.length ? "다음 카드" : "결과 보기"}` : "카드 뒤집기"}>
          <span className={p.halo} aria-hidden="true" />{!(walk.length > 0 && step >= 0 && !face) && <span className={p.ring} key={`r${n}${face ? 1 : 0}`} aria-hidden="true" />}{face && fx && <Fx key={`f${n}`} kind={fx} card={box} />}
          {walk.length > 0 && step >= 0 && !face ? <Walk key={walk[step]} c={x.card} on={walk[step]} /> : (
            <span className={p.flip} key={n} ref={box} onTransitionEnd={(e) => { const q = e.currentTarget; if (face && !q.dataset.lit) { q.dataset.lit = "1"; sweep([...q.querySelectorAll<HTMLElement>("[data-holo]")].pop() ?? null); } }}><span><Back glow={tier.key} /></span><span><PCard c={x.card} fin={(rise ? x.was : x.now) ?? null} />{rise && <><span className={p.rise}><PCard c={x.card} fin={x.now} /></span><i className={p.wipe} aria-hidden="true" /></>}</span></span>)}
          <span className={p.say} key={`s${n}`} data-on={face ? "1" : undefined}>{face && <><span>{tier.en}</span><span>{x.card.name}</span><span>{x.card.club}{x.isNew ? "" : ` · ${x.now?.n ?? 2}장째`}</span>{x.isNew && <span className={p.new}>NEW</span>}{x.now && x.was && <span className={p.copy} data-up={rise ? x.now.f : undefined}><Track p={x.now} from={x.was.n} /><b>{rise ? <><Gem f={x.now.f} />{FINISH[x.now.f].en}<i>{FINISH[x.now.f].ko}</i></> : toNext(x.now)}</b>{x.coin > 0 && <span className={p.dup}><Coin n={x.coin} plus /></span>}</span>}</>}</span>
        </button>)}
      {n >= 0 && !end && <div className={p.pips} aria-hidden="true">{show.length > 1 && <ol>{show.map((q, i) => <li key={q.card.id} data-now={i === n ? "1" : undefined} data-done={i < n || (i === n && face) ? tierOf(q.card.ovr).key : undefined} />)}</ol>}<span>{face ? (n + 1 < show.length ? "눌러서 다음 카드" : "눌러서 결과 보기") : "눌러서 바로 공개"}</span></div>}
      {end && (
        <div className={`${p.sum} ${p.stage}`} data-top={top.key}>
          <h2>{head} <span>{kind === "starter" ? `카드 ${drawn.length}장 · 최고 전력으로 자동 구성` : `카드 ${drawn.length}장 · 새 카드 ${news}`}</span></h2>
          <dl className={p.tally}>
            {kind === "starter" ? <div data-k="new"><dt>PLAYERS <span>받은 선수</span></dt><dd>{drawn.length}<span>명</span></dd></div> : <div data-k="new"><dt>NEW <span>새 카드</span></dt><dd>{news}<span>장</span></dd></div>}
            {kind === "starter" ? <div><dt>FORMATION <span>자동 구성 대형</span></dt><dd>{save.form}</dd></div> : <div data-k={ups ? "up" : undefined}><dt>COPIES <span>이미 가진 카드</span></dt><dd>{drawn.length - news}<span>장</span>{ups > 0 && <span>FINISH 상승 {ups}</span>}{back > 0 && <span className={p.dup}><Coin n={back} plus /></span>}</dd></div>}
            <div data-k="best"><dt>BEST <span>가장 높은 카드</span></dt><dd>{best.card.ovr}<span>{surname(best.card.name)} · {top.ko}</span></dd></div>
            {kind === "starter" ? <div><dt>MY XI <span>선발 평균</span></dt><dd>{sum ? sum.avg.toFixed(1) : "–"}</dd></div> : <div data-up={up ? "1" : undefined}><dt>MY XI <span>선발 평균</span></dt><dd>{!sum ? "–" : up ? `+${sum.gain.toFixed(1)}` : <span>변화 없음</span>}{up && <span>{fit === "done" ? "반영 완료" : "자동 구성 시"}</span>}</dd></div>}
          </dl>
          <ul className={p.got} data-n={drawn.length}>{[...drawn].reverse().map((q, i) => { const flip = !calm && !seen.includes(q.card.id) && kind !== "starter"; return (
            <li key={q.card.id} style={{ "--i": i } as CSSProperties}><span className={p.mini} data-flip={flip ? "1" : undefined}><span>{flip && <Back glow={tierOf(q.card.ovr).key} />}</span><span><PCard c={q.card} /></span></span>
              {kind !== "starter" && <p>{q.isNew ? <span className={p.new}>NEW</span> : q.now && q.was && <span className={p.chip} data-up={q.now.f > q.was.f ? "1" : undefined}><Gem f={q.now.f} />{q.now.f > q.was.f ? FINISH[q.now.f].en : q.now.f < LAST ? `${q.now.n}/${q.now.need[q.now.f]}` : `${q.now.n}장`}</span>}{q.coin > 0 && <span className={p.dup}><Coin n={q.coin} plus /></span>}{up && sum?.ins.has(q.card.id) && <span className={p.xi}>선발 진입</span>}</p>}</li>); })}</ul>
          <p className={p.acts}>{up && sum && <button type="button" className={a.sub} onClick={() => void auto()} disabled={!!fit}>{fit === "done" ? "선발 반영 완료" : <>자동 구성 <b className={a.plus}>+{sum.gain.toFixed(1)}</b></>}</button>}<button type="button" className={a.cta} onClick={onClose}>{kind === "starter" ? "ARENA 입장" : "확인"}</button>{onAgain && <button type="button" className={a.sub} onClick={onAgain} disabled={save.coins < PRICE}>STAR PACK 하나 더 <Coin n={PRICE} /></button>}</p>
        </div>)}
    </Full>
  );
}
/** 세 장 고르기 앞의 짧은 장면 — 팩이 열리고 사라진다. 누르면 바로 넘어간다. */
export function PackIntro({ kind, tag, m, onEnd }: { kind: "tonight" | "form" | "month"; tag?: string; m?: number; onEnd: () => void }) {
  useEffect(() => { play("tear"); const t = setTimeout(onEnd, 1080); return () => clearTimeout(t); }, [onEnd]);
  return <button type="button" className={p.pre} data-kind={kind} onClick={onEnd} aria-label="바로 넘어가기"><span><PackArt kind={kind} tag={tag} m={m} open /></span></button>;
}
