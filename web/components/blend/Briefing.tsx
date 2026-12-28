"use client";
import { useEffect, useState } from "react";
import { getInbox, type InboxMsg, type ThisWeek } from "@/lib/api";
import { surname } from "@/lib/names";
import { usePeek } from "../PlayerPeek";
import { useGoTab } from "@/lib/goTab";
import SectionHead from "../SectionHead";
import { Skel } from "../Skeleton";
import Icon from "../Icon";
import { Face } from "../v2/kit";
import { MSG_ICON } from "./kit";

type Item = { id: string; tone: string; tag: string; title: string; detail: string; who: string[]; icon?: string };
const KIND: Record<string, string> = { risk: "FITNESS", youth: "YOUTH", veteran: "VETERAN", match_last: "LAST MATCH" };
/** 날마다 그대로인 안내(잦은 부상·유망주·베테랑·재계약 대상) — 새 소식이 모자랄 때만 */
const EVERGREEN = new Set(["risk", "youth", "veteran", "resign"]);
const TAG: Record<string, string> = { form: "FORM", match: "SCHEDULE", squad: "SELECTION", manager: "MANAGER", value: "VALUE", contract: "CONTRACT", injury: "RETURN" };

/** 브리핑 2.0 — 결장은 한 칸으로 묶고(지금 결장 명단 기준), 나머지 칸은 분류가 서로 다른 소식으로 채운다. */
function pick(msgs: InboxMsg[], week: ThisWeek | null): Item[] {
  const out: Item[] = [], abs = week?.absences ?? [], first = [...abs].sort((a, b) => Number(b.starter) - Number(a.starter) || (b.ovr ?? 0) - (a.ovr ?? 0));
  if (abs.length) out.push({ id: "abs", tone: "bad", tag: "ABSENCES", title: `결장 ${abs.length}명${abs.some((x) => x.starter) ? ` · 주전 ${abs.filter((x) => x.starter).length}명` : ""}`, detail: first.slice(0, 3).map((x) => surname(x.player)).join(" · ") + (abs.length > 3 ? ` 외 ${abs.length - 3}명` : ""), who: first.slice(0, 3).map((x) => x.player) });
  const seen = new Set<string>();
  // 새 부상은 위 결장 칸이 맡고, 다음 경기는 표지에 있다
  for (const m of [...msgs].filter((x) => x.type !== "injury_new" && x.type !== "match_next" && !x.title.startsWith("지난 복귀")).sort((a, b) => Number(EVERGREEN.has(a.type)) - Number(EVERGREEN.has(b.type)) || b.prio - a.prio)) {
    if (out.length >= 4) break;
    if (seen.has(m.cat)) continue;
    seen.add(m.cat);
    const [head, ...more] = m.title.split(" — ");
    out.push({ id: m.id, tone: m.tone, tag: KIND[m.type] ?? TAG[m.cat] ?? m.cat.toUpperCase(), title: m.player ? `${surname(m.player)} ${head}` : head, detail: [...more, m.detail].filter(Boolean).join(" · "), who: m.player ? [m.player] : [], icon: MSG_ICON[m.type] ?? "bell" });
  }
  return out;
}

export default function Briefing({ team, league, week }: { team: string; league: string; week: ThisWeek | null | undefined }) {
  const [msgs, setMsgs] = useState<InboxMsg[] | null>(null), peek = usePeek(), go = useGoTab();
  useEffect(() => { let on = true; setMsgs(null); getInbox(team).then((d) => on && setMsgs(d.messages)).catch(() => on && setMsgs([])); return () => { on = false; }; }, [team]);
  const wait = !msgs || week === undefined, items = wait ? [] : pick(msgs!, week ?? null);
  if (!wait && !items.length) return null;
  return (
    <section className="card br2" aria-label="브리핑">
      <SectionHead title="BRIEFING" kr="지금 중요한 소식" action={go ? "Inbox" : undefined} onAction={go ? () => go("signals") : undefined} info={<><p>Inbox 메시지에서 분류가 서로 다른 중요도 상위 소식</p><p><b>ABSENCES</b> = 지금 결장 명단(부상·출장 정지)</p></>} />
      {wait ? <Skel h={92} r={12} /> : (
        <ul data-n={items.length}>{items.map((x) => (
          <li key={x.id} data-tone={x.tone}>
            {x.who.length ? <span className="br2-f">{x.who.map((p) => <button key={p} type="button" aria-label={`${p} 요약 보기`} onClick={(e) => peek(e, { name: p, club: team })}><Face club={team} league={league} name={p} size={44} /></button>)}</span> : <span className="br2-i" aria-hidden="true"><Icon name={x.icon ?? "bell"} size={22} color="var(--k)" /></span>}
            <div><em>{x.tag}</em><b>{x.title}</b><p>{x.detail}</p></div>
          </li>))}</ul>)}
    </section>
  );
}
