"use client";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { DUP } from "@/lib/arena/pack";
import { FINISH, LAST, NEED, STEP_PAY, type Added, type Fin, type Print } from "@/lib/arena/copies";
import { TIERS, tierOf, type Card, type Tier } from "@/lib/arena/types";
import { still } from "@/lib/motion";
import Info from "../Info";
import { Coin, PCard } from "./ui";
import k from "./finish.module.css";

// FINISH — 모은 장수를 보여 주는 부품. 규칙은 lib/arena/copies.ts, 카드 위의 모습은 card.module.css.
/** 단계 표시 — 보석 하나(FOIL 금속 · HOLO 무지개 · SIGNATURE 진주). */
export const Gem = ({ f }: { f: Fin }) => <i className={k.gem} data-f={f} aria-hidden="true" />;
/** 모은 장수 — 점 하나가 한 장, 보석이 단계. from = 방금 늘기 전의 장수(늘어난 자리만 차오른다). */
export function Track({ p, from }: { p: Pick<Print, "n" | "need">; from?: number }) {
  const end = p.need[LAST - 1]; return <span className={k.track} style={{ "--at": (Math.min(p.n, end) - 1) / (end - 1), "--was": (Math.min(from ?? p.n, end) - 1) / (end - 1) } as CSSProperties} role="img" aria-label={`${end}장 중 ${Math.min(p.n, end)}장`}>{Array.from({ length: end }, (_, i) => { const at = p.need.indexOf(i + 1); return <i key={i} data-g={at < 0 ? undefined : at + 1} data-on={i < p.n ? "1" : undefined} data-new={from != null && i >= from && i < p.n ? "1" : undefined} />; })}<u data-new={from != null ? "1" : undefined} /></span>;
}
/** 다음 단계까지 — 마지막이면 완성. */
export const toNext = (p: Print) => (p.f < LAST ? `${FINISH[p.f + 1].en}까지 ${p.left}장` : `${FINISH[LAST].en} 완성`);
/** 단계별 필요한 장수 — 2·3·5 */
export const needText = (t: Tier) => NEED[t].join("·");
export const FinishInfo = () => (
  <Info label="FINISH 안내" wide><p>같은 선수의 카드가 모일수록 오르는 카드의 만듦새. OVR은 사이트 값 그대로</p>
    <ul>{FINISH.slice(1).map((x) => <li key={x.en}>{x.en} {x.ko} — {x.what}</li>)}</ul>
    <p>필요한 장수(처음 한 장 포함)</p><ul>{TIERS.map((t) => <li key={t.key}>{t.ko} — {needText(t.key)}장</li>)}</ul>
    <p>LIVE·HOT FORM·MONTHLY XI를 합쳐 선수 단위로 계산. 기준 등급은 받은 때의 OVR 가운데 가장 높은 값, 한 번 오른 단계는 유지. 단계에 오르면 코인 보상, {FINISH[LAST].en} 뒤에 나온 카드는 코인 전환</p></Info>
);
/** 특별판을 고른 뒤 — 이미 가진 선수면 늘어난 장수와 오른 단계, 받은 코인. 처음 받은 선수면 아무것도 없음. */
export function Raised({ x }: { x: Added }) {
  if (!x.was) return null; const up = x.now.f > x.was.f;
  return <div className={k.raised}><Track p={x.now} from={x.was.n} /><p><Gem f={x.now.f} /><b data-up={up ? "1" : undefined}>{up ? FINISH[x.now.f].en : toNext(x.now)}</b>{up && <i>{FINISH[x.now.f].ko} 달성</i>}{x.coin > 0 && <Coin n={x.coin} plus />}</p></div>;
}
/** 카드 상세의 한 칸 — 네 단계를 같은 카드로 나란히. 누르면 큰 카드에 미리 비춰 본다(휴대폰은 큰 카드가 화면 밖이라 바로 아래에 한 장 더). */
export function FinishPanel({ c, p, look, onLook }: { c: Card; /** 가진 적 없으면 없음 */ p?: Print | null; look: Fin | null; onLook: (f: Fin | null) => void }) {
  const t = tierOf(c.ovr).key, need = p?.need ?? NEED[t], now = p ? p.f : -1, box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (look != null && window.matchMedia("(max-width: 900px)").matches) box.current?.scrollIntoView({ behavior: still() ? "auto" : "smooth", block: "nearest" }); }, [look]);
  return (
    <section><h3>FINISH <span>수집 단계 · 같은 선수의 카드 {p?.n ?? 0}장</span><FinishInfo /></h3>
      <div className={k.sum}><Track p={{ n: p?.n ?? 0, need }} /><b>{p ? toNext(p) : "미보유"}</b></div>
      <ol className={k.ladder}>{FINISH.map((x, i) => { const at = i ? need[i - 1] : 1, on = look ?? now; return <li key={x.en}><button type="button" aria-pressed={on === i} data-got={i <= now ? "1" : undefined} onClick={() => onLook(look === i || i === now ? null : (i as Fin))} aria-label={`${x.en} ${x.ko} ${at}장${i <= now ? " 달성" : ""}`}><PCard c={c} g={null} fin={{ f: i as Fin, n: Math.max(at, i === now ? p!.n : at), need }} quiet /><b>{x.en}</b><span>{i === now ? "지금" : i < now ? "달성" : `${at}장`}</span></button></li>; })}</ol>
      <div className={k.look} ref={box} data-on={look != null ? "1" : undefined}>{look != null && <span><PCard c={c} g={null} fin={{ f: look, n: look ? need[look - 1] : 1, need }} /></span>}<p className={k.what}><Gem f={(look ?? Math.max(0, now)) as Fin} /><b>{FINISH[look ?? Math.max(0, now)].ko}</b>{FINISH[look ?? Math.max(0, now)].what}{look != null && look > now && <span>달성 보상 <Coin n={Math.round(DUP[t] * STEP_PAY[look])} plus /></span>}</p></div>
    </section>
  );
}
/** 큰 카드에 비춰 볼 단계 — 상세 화면이 쓴다. */
export function useLook(p?: Print | null, c?: Card) {
  const [look, setLook] = useState<Fin | null>(null); return { look, setLook, fin: look == null || !c ? undefined : { f: look, n: Math.max(p?.n ?? 1, look ? (p?.need ?? NEED[tierOf(c.ovr).key])[look - 1] : 1), need: p?.need ?? NEED[tierOf(c.ovr).key] } };
}
