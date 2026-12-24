"use client";
import { feeLabel, type AuditItem, type Longshot, type LostTarget } from "@/lib/api";
import { ovrBand } from "@/lib/meaning";
import { surname } from "@/lib/names";
import { useShortlist } from "@/lib/shortlist";
import { usePeek } from "../../PlayerPeek";
import SectionHead from "../../SectionHead";
import { Face } from "../../v2/kit";
import { leagueKey, Who } from "../kit";

const TONE: Record<string, string> = { good: "#3ecf8e", ok: "#8fc0f0", low: "#f4cf5e", bad: "#ff7285" };
/** 영입 점검 — 얼굴을 두른 고리 = 출전 시간 비중. */
export function Audit({ xs, team, league, played }: { xs: AuditItem[]; team: string; league: string; played: number }) {
  const peek = usePeek(), full = Math.max(1, played * 90, ...xs.map((x) => x.minutes));
  if (!xs.length) return null;
  return (
    <section className="card au2" id="rc-audit" aria-label="영입 점검">
      <SectionHead title="SIGNINGS AUDIT" kr="영입 점검" meta="여름 영입" info={<p>고리 = 리그 전체 시간 대비 출전 시간. 평가는 시즌 진행률에 맞춘 출전 시간 기준.</p>} />
      <ul>{[...xs].sort((a, b) => b.minutes - a.minutes).map((x) => { const c = TONE[x.tone] ?? "#8a94a3", v = x.minutes / full, r = 43, L = 2 * Math.PI * r; return (
        <li key={x.player}><button type="button" onClick={(e) => peek(e, { name: x.player, club: team, hint: { photo: x.photo, pos: x.pos } })}><span className="au2-r"><svg viewBox="0 0 96 96" aria-hidden="true"><circle cx="48" cy="48" r={r} /><circle cx="48" cy="48" r={r} style={{ stroke: c, strokeDasharray: `${L * v} ${L}` }} /></svg><Face club={team} league={league} name={x.player} size={70} /></span>
          <span><b>{surname(x.player)}</b><em style={{ color: c }}>{x.verdict}</em><small>{x.minutes.toLocaleString()}분{x.goals + x.assists > 0 && ` · ${x.goals}골 ${x.assists}도움`}</small><small>{feeLabel(x.fee_eur, x.fee_text)}</small></span></button></li>); })}</ul>
    </section>
  );
}

/** 드림 타깃 — 최상위급이지만 데려오기 어려운 후보. */
export function Dream({ xs, team }: { xs: Longshot[]; team: string }) {
  const peek = usePeek(), sl = useShortlist(team);
  if (!xs.length) return null;
  return (
    <section className="card dr2" id="rc-dream" aria-label="드림 타깃">
      <SectionHead title="DREAM TARGETS" kr="드림 타깃" meta="영입 가능성 낮음" info={<><p>최상위급이지만 구단 수준·라이벌 관계상 데려오기 어려운 후보.</p><p className="muted">다른 리그 선수의 OVR 은 이 팀 리그 수준으로 보정한 예상값. 스타일 = 이 팀이 그 자리에 쓰는 스타일과의 유사도 0~100.</p></>} />
      <ul>{xs.map((l) => { const c = ovrBand(l.ovr).c, on = sl.has(l.player, l.squad); return (
        <li key={l.player + l.squad} style={{ "--k": c } as React.CSSProperties}><button type="button" className="dr2-b" onClick={(e) => peek(e, { name: l.player, club: l.squad, hint: { photo: l.photo, ovr: l.ovr, pos: l.pos, role: l.role } })}>
          <Who club={l.squad} league={leagueKey(l.source_league)} name={l.player} photo={l.photo} size={104} /><strong style={{ color: c }}>{l.ovr}</strong>
          <span><b>{surname(l.player)}</b><small>{l.logo && <img src={l.logo} alt="" />}{l.squad}</small><em>{[l.bucket_label, l.role].filter(Boolean).join(" · ")}</em></span>
          {l.style_fit != null && <span className="dr2-f"><small>스타일 {l.style_fit}</small><i><i style={{ width: `${l.style_fit}%` }} /></i></span>}
          <span className="dr2-w">{l.reason}{l.cross_league && l.current_ovr !== l.ovr && ` · 현재 OVR ${l.current_ovr}`}</span></button>
          <button type="button" className="dr2-p" aria-pressed={on} aria-label={on ? "작업대에서 빼기" : "작업대에 고정"} onClick={() => sl.toggle({ player: l.player, club: l.squad, league: l.source_league || "" })}>{on ? "★" : "☆"}</button></li>); })}</ul>
    </section>
  );
}

/** 놓친 타깃 — 후보였다가 다른 팀으로 간 선수. */
export function Lost({ xs }: { xs: LostTarget[] }) {
  const peek = usePeek();
  if (!xs.length) return null;
  return (
    <section className="card ln2" aria-label="놓친 타깃">
      <SectionHead title="MISSED TARGETS" kr="놓친 타깃" meta="다른 팀 이적" />
      <ul>{xs.map((l) => <li key={l.player}><button type="button" onClick={(e) => peek(e, { name: l.player, club: l.to, hint: { photo: l.photo, ovr: l.ovr, pos: l.pos, role: l.role } })}><Who club={l.to} name={l.player} photo={l.photo} size={44} /><span><b>{surname(l.player)}{l.top_loss && <em className="ln2-x">최대 손실</em>}</b><small>{l.from} → {l.to}</small><small>{[l.pos, l.role].filter(Boolean).join(" · ")}</small></span><strong style={{ color: ovrBand(l.ovr).c }}>{l.ovr}</strong></button></li>)}</ul>
    </section>
  );
}
