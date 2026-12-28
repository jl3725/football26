"use client";
import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { still } from "@/lib/motion";
import { ODDS, PACK, PITY, PRICE } from "@/lib/arena/pack";
import type { Drawn } from "@/lib/arena/store";
import { TIERS, tierOf } from "@/lib/arena/types";
import { sweep } from "@/lib/holo";
import Info from "../Info";
import { Back, Coin, Crest, Full, PCard, useCrest } from "./ui";
import a from "./arena.module.css";

/** 카드팩 그림 — 은박 봉투. kind 로 색만 다르다. */
export const Foil = ({ kind, open }: { kind: "daily" | "star"; open?: boolean }) => (
  <span className={a.foil} data-kind={kind} data-open={open ? "1" : undefined} aria-hidden="true"><u /><span><small>SCOUT.AI</small><b>ARENA</b><em>{kind === "star" ? "STAR PACK" : "DAILY PACK"}</em><i>{PACK} CARDS</i></span><u /></span>
);
/** 확률 — 여는 데 쓰는 표(lib/arena/pack.ts)를 그대로 보여 준다. */
export const Odds = () => (
  <Info label="카드팩 확률" wide><p>카드 한 장의 확률</p><ul>{TIERS.map((t) => <li key={t.key}>{t.max > 100 ? `${t.min}+` : t.min ? `${t.min}~${t.max}` : `72~${t.max}`} {t.ko} — {ODDS[t.key]}%</li>)}</ul>
    <p>STAR PACK은 한 장이 82 이상 확정. 86 이상 없이 {PITY - 1}팩을 열면 다음 팩에서 86 이상 한 장 확정. 같은 등급 안에서는 모든 선수가 같은 확률. 이미 가진 카드는 등급에 따라 10~500 코인으로 전환</p></Info>
);

function Walk({ d, on }: { d: Drawn; on: number }) {
  const [crest] = useCrest(d.card.club);
  return <div className={a.walk} key={on} data-step={on}>{on === 0 ? <><small>{d.card.nat ? "NATION" : "TIER"}</small><b>{d.card.nat || tierOf(d.card.ovr).en}</b></> : on === 1 ? <><small>POSITION</small><b>{d.card.pos}</b></> : <><small>CLUB</small>{crest ? <Crest src={crest} name={d.card.club} size={148} /> : null}<b data-small="1">{d.card.club}</b></>}</div>;
}
/** 팩 개봉 — 봉투 → 낮은 카드부터 한 장씩 → 86+ 는 나라·자리·구단이 먼저 → 다섯 장 정리. */
export function PackOpen({ drawn, premium, coins, onClose, onAgain }: { drawn: Drawn[]; premium: boolean; coins: number; onClose: () => void; onAgain?: () => void }) {
  const calm = still(), [n, setN] = useState(calm ? drawn.length : -1), [face, setFace] = useState(false), [step, setStep] = useState(-1), [tear, setTear] = useState(false);
  const d = drawn[n], big = !!d && d.card.ovr >= 86, end = n >= drawn.length, back = drawn.reduce((s, x) => s + x.coin, 0);
  const next = useCallback(() => { setFace(false); setStep(-1); setN((x) => x + 1); }, []);
  useEffect(() => {
    if (!d || face) return;
    if (!big) { const t = setTimeout(() => setFace(true), 420); return () => clearTimeout(t); }
    const t = setTimeout(() => (step >= 2 ? setFace(true) : setStep(step + 1)), step < 0 ? 380 : step === 2 ? 1150 : 900); return () => clearTimeout(t);
  }, [d, big, face, step]);
  const rip = () => { if (tear) return; setTear(true); setTimeout(() => setN(0), 720); };
  const tap = () => { if (n < 0) rip(); else if (!end) { if (face) next(); else setFace(true); } };
  const tier = d ? tierOf(d.card.ovr) : null;
  return (
    <Full label="카드팩 개봉" onClose={end ? onClose : undefined} className={a.open}>
      {!end && <button type="button" className={a.skip} onClick={() => setN(drawn.length)}>건너뛰기</button>}
      {n < 0 && <button type="button" className={a.seal} onClick={rip} aria-label="팩 뜯기"><Foil kind={premium ? "star" : "daily"} open={tear} /><span data-hide={tear ? "1" : undefined}>눌러서 개봉</span></button>}
      {d && tier && (
        <button type="button" className={a.show} onClick={tap} data-tier={tier.key} data-big={big ? "1" : undefined} data-face={face ? "1" : undefined} aria-label={face ? `${d.card.name} ${d.card.ovr} — 다음` : "카드 뒤집기"}>
          {big && <span className={a.rays} aria-hidden="true" />}
          {big && step >= 0 && !face ? <Walk d={d} on={step} /> : (
            <span className={a.flip} key={n} ref={(e) => { if (face && e && !e.dataset.lit) { e.dataset.lit = "1"; setTimeout(() => sweep(e.querySelector<HTMLElement>("[data-holo]")), 380); } }}><span><Back glow={tier.key} /></span><span>{(face || n >= 0) && <PCard c={d.card} />}</span></span>)}
          <span className={a.say} data-on={face ? "1" : undefined}><b>{tier.en}</b><span>{d.card.name}</span><i>{d.card.club}{d.isNew ? "" : " · 보유 카드"}</i>{d.isNew ? <em>NEW</em> : <Coin n={d.coin} plus />}</span>
        </button>)}
      {n >= 0 && !end && <ol className={a.pips} aria-hidden="true">{drawn.map((x, i) => <li key={x.card.id} data-now={i === n ? "1" : undefined} data-done={i < n || (i === n && face) ? tierOf(x.card.ovr).key : undefined} />)}</ol>}
      {end && (
        <div className={a.sum}>
          <h2>{premium ? "STAR PACK" : "DAILY PACK"} <span>카드 {drawn.length}장 · 새 카드 {drawn.filter((x) => x.isNew).length}</span></h2>
          <ul>{[...drawn].reverse().map((x, i) => <li key={x.card.id} style={{ "--i": i } as CSSProperties}><PCard c={x.card} /><span>{x.isNew ? <em>NEW</em> : <Coin n={x.coin} plus />}</span></li>)}</ul>
          <p>{back > 0 && <span>보유 카드 전환 <Coin n={back} plus /></span>}<button type="button" className={a.cta} onClick={onClose}>확인</button>{onAgain && <button type="button" className={a.sub} onClick={onAgain} disabled={coins < PRICE}>STAR PACK 하나 더 <Coin n={PRICE} /></button>}</p>
        </div>)}
    </Full>
  );
}
