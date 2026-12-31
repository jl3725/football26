"use client";
import { GROW, GROW_DAY, GROW_STEP } from "@/lib/arena/grow";
import type { Save } from "@/lib/arena/store";
import { TIERS, type Data } from "@/lib/arena/types";
import { surname } from "@/lib/names";
import Info from "../Info";
import { Coin, PCard } from "./ui";
import k from "./growth.module.css";

/** GROWTH — 오늘 받은 성장 보상 한 줄. 오른 카드가 없는 날은 아무것도 그리지 않는다. 규칙은 lib/arena/grow.ts, 코인은 날이 바뀔 때 이미 들어온 뒤. */
export default function Growth({ save, d, onHistory }: { save: Save; d: Data; onHistory?: (id: string) => void }) {
  const g = save.grow; if (!g || g.day !== save.day) return null;
  const rows = g.list.flatMap((x) => { const c = d.byId.get(x[0]); return c ? [{ c, was: x[1], now: x[2], n: x[3], pay: x[4] }] : []; }); if (!rows.length) return null;
  return (
    <section className={k.grow} aria-label="성장 보상">
      <header><h3>GROWTH <span>성장 보상 · OVR 상승 {g.n}명</span><Info label="성장 보상 안내"><p>가진 LIVE 카드의 실제 OVR이 오른 날의 코인. 오른 칸 × 모은 장수 × 등급별 값</p><ul>{TIERS.map((t) => <li key={t.key}>{t.ko} — 한 칸 {GROW[t.key]}코인</li>)}</ul><p>한 번 치른 OVR까지는 다시 지급하지 않음 · 한 번에 {GROW_STEP}칸까지 · 하루 최대 {GROW_DAY}코인, 넘친 몫은 다음 날</p></Info></h3><strong><Coin n={g.coin} plus /></strong></header>
      <ul>{rows.map(({ c, was, now, n, pay }) => <li key={c.id}><button type="button" onClick={() => onHistory?.(c.id)} disabled={!onHistory} aria-label={`${c.name} OVR ${was}에서 ${now}, ${n}장, ${pay}코인`}>
        <PCard c={c} g={null} quiet /><span className={k.txt}><b>{surname(c.name)}</b><strong><i>{was}</i><u aria-hidden="true" />{now}</strong><small>{n}장 <em>+{pay}</em></small></span></button></li>)}</ul>
    </section>
  );
}
