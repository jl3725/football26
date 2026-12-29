"use client";
import { useEffect, useState } from "react";
import type { Needs, PositionNeed } from "@/lib/api";
import { absenceWord, ovrBand, TONE, untilText } from "@/lib/meaning";
import { surname } from "@/lib/names";
import { ageText } from "@/lib/ui";
import { SusCard } from "../../AbsenceMark";
import { usePeek } from "../../PlayerPeek";
import { LEVEL } from "../../ScoutNeeds";
import SectionHead from "../../SectionHead";
import { FieldGround, SKYTAB, SKYTV, TALLTV } from "../../v2/field";
import { Face, useWidth } from "../../v2/kit";
import { Who } from "../kit";

// 보강 지도 — 경기장 자리마다 빛기둥. 높을수록 시급. 누르면 오른쪽에 근거(뎁스 · 이번 창 · 부상 · 폼 · 나이·계약)와 지금 가진 선수.
const SPOT: Record<string, [number, number]> = { GK: [0.06, 0.5], LB: [0.28, 0.12], CB: [0.2, 0.5], RB: [0.28, 0.88], DM: [0.4, 0.5], CM: [0.53, 0.3], AM: [0.66, 0.56], LW: [0.78, 0.13], RW: [0.78, 0.87], ST: [0.9, 0.5] };

function Reason({ n, team, league }: { n: PositionNeed; team: string; league: string }) {
  const peek = usePeek(), s = n.signals ?? { depth: { have: n.options, need: n.need_n } }, w = n.window, lv = LEVEL[n.level], t = TONE[lv.tone], open = (name: string) => (e: React.MouseEvent) => peek(e, { name, club: team });
  const who = (name: string, note: string, mark?: string, c?: string, photo?: string) => <button key={note + name} type="button" onClick={open(name)}><span className="nd-f"><Who club={team} league={league} name={name} photo={photo} size={40} />{mark && <i style={{ background: c }}>{mark}</i>}</span><span>{surname(name)}{note && <small>{note}</small>}</span></button>;
  return (
    <section className="nd-p" aria-live="polite">
      <header><p><b>{n.role}</b><span>{n.label}</span></p><strong style={{ color: t.c }}>{n.urgency}<small>{lv.ko}</small></strong><em title="1월 창 = 지금 공백 · 여름 창 = 노쇠·계약 같은 승계 과제">{n.when}</em></header>
      <dl>
        <div><dt>DEPTH<span>팀 수준 선수</span></dt><dd className="nd-c">{Array.from({ length: Math.max(s.depth.need, Math.ceil(s.depth.have)) }, (_, i) => <i key={i} data-x={i >= s.depth.need ? "1" : undefined}><i style={{ width: `${Math.max(0, Math.min(1, s.depth.have - i)) * 100}%`, background: s.depth.have >= s.depth.need ? "#3ecf8e" : t.c }} /></i>)}<b>{s.depth.have}<small> / {s.depth.need}</small></b></dd></div>
        {(w.out.length > 0 || w.in.length > 0) && <div><dt>WINDOW<span>이번 창 이동</span></dt><dd className="nd-w">{w.out.map((x) => who(x.player, x.ovr ? `OVR ${x.ovr}` : "", "−", "#ff7285", x.photo))}{w.in.length > 0 && <u aria-hidden="true">→</u>}{w.in.map((x) => who(x.player, x.ovr ? `OVR ${x.ovr}` : "", "+", "#3ecf8e", x.photo))}{w.verdict && <em data-bad={w.verdict === "대체 안 됨" ? "1" : undefined}>{w.verdict}{s.unreplaced ? ` ${s.unreplaced}명` : ""}</em>}</dd></div>}
        {s.injury && <div><dt>INJURY<span>전력 −{Math.round(s.injury.drop)}</span></dt><dd className="nd-w">{s.injury.players.map((x) => who(x.player, `${Math.round(x.weeks)}주`, "✚", "#ff7285", x.photo))}</dd></div>}
        {s.cold && <div><dt>FORM<span>최근 5경기</span></dt><dd className="nd-w">{s.cold.map((x) => who(x.player, `폼 ${x.recent}`, "↓", "#e0a53a", x.photo))}</dd></div>}
        {(s.aging || s.contract) && <div><dt>FUTURE<span>나이 · 계약</span></dt><dd className="nd-w">{s.aging?.map((x) => who(x.player, ageText(x.age)))}{s.contract?.map((x) => who(x.player, `~${x.until}`))}</dd></div>}
      </dl>
      <h4>SQUAD <span>이 자리 선수</span></h4>
      {n.depth.length ? <ul>{n.depth.map((d) => <li key={d.player}><button type="button" data-out={d.injured ? "1" : undefined} onClick={(e) => peek(e, { name: d.player, club: team, hint: { photo: d.photo, ovr: d.ovr } })} title={d.injured ? `${absenceWord(d.absence)}${d.until ? ` · ${untilText(d.until)}` : ""}` : undefined}><Face club={team} league={league} name={d.player} size={38} /><span>{surname(d.player)}{d.injured && (d.absence === "suspension" ? <SusCard /> : <em>✚</em>)}<small>{ageText(d.age)}{d.kind === "secondary" && " · 멀티"}</small></span><b style={{ color: ovrBand(d.ovr).c }}>{d.ovr}</b></button></li>)}</ul> : <p className="pv-empty">이 자리 선수 없음</p>}
    </section>
  );
}

export default function NeedsMap({ needs, team, league, onRole }: { needs: Needs; team: string; league: string; onRole: (r: string) => void }) {
  const [box, w] = useWidth<HTMLDivElement>(800), f = w < 560 ? TALLTV : w < 780 ? SKYTAB : SKYTV, xs = needs.positions ?? [], top = xs[0]?.role ?? "", [sel, setSel] = useState(top), cur = xs.find((x) => x.role === sel) ?? xs[0];
  const at = (r: string) => { const [l, t] = SPOT[r]; return f.at(l, f.tall && r === "CB" ? 0.3 : t); }, room = xs.filter((x) => x.urgency >= 15 && SPOT[x.role]).map((x) => ((at(x.role)[1] * w) / f.W - 76) / x.urgency), k = Math.max(0.3, Math.min(f.tall ? 0.6 : 1.5, ...room));
  useEffect(() => setSel(top), [team, top]);
  if (!cur) return null;
  const pick = (r: string) => { setSel(r); onRole(r); }, hot = xs.filter((x) => x.urgency >= 15);
  return (
    <section className="card nd" id="rc-needs" aria-label="보강 포지션">
      <SectionHead title="POSITION NEEDS" kr="보강 포지션" meta={needs.team_ovr != null ? `팀 OVR ${needs.team_ovr}` : undefined} info={<><p>빛기둥 높이 = 시급도(매일 계산). 누르면 근거와 함께 아래 SCOUTING POOL 도 그 자리로 걸러짐.</p><ul><li>뎁스 — 그 자리에 팀 수준 선수 수</li><li>부상 — 결장 주 수와 전력 하락</li><li>이번 창 — 나간 선수가 대체됐는지</li><li>폼(최근 5경기) · 나이 · 계약 만료</li></ul><p className="muted">1월 창 = 지금 공백 · 여름 창 = 노쇠·계약 같은 승계 과제</p></>} />
      <div className="nd-g">
        <div className="nd-m" ref={box}><FieldGround f={f} />{Object.keys(SPOT).map((r) => { const n = xs.find((x) => x.role === r); if (!n) return null; const [x, y] = at(r), c = TONE[LEVEL[n.level].tone].c, on = n.urgency >= 15, h = on ? 22 + n.urgency * k : 0; return (
          <button key={r} type="button" className="nd-b" data-on={on ? "1" : undefined} aria-pressed={cur.role === r} aria-label={`${n.label} ${LEVEL[n.level].ko} ${n.urgency}`} onClick={() => pick(r)} style={{ left: `${(x / f.W) * 100}%`, top: `${(y / f.H) * 100}%`, zIndex: Math.round(y), "--k": c, "--b": `${h}px` } as React.CSSProperties}>
            <span><b>{r}</b>{on && <strong>{n.urgency}</strong>}{on && <small>{LEVEL[n.level].ko}</small>}</span><i /><u /></button>); })}</div>
        <Reason n={cur} team={team} league={league} />
        {hot.length > 0 && <ol className="nd-r" aria-label="시급한 순">{hot.map((n) => { const c = TONE[LEVEL[n.level].tone].c; return <li key={n.role}><button type="button" aria-pressed={cur.role === n.role} onClick={() => pick(n.role)}><b>{n.role}</b><span>{n.label}<small>{LEVEL[n.level].ko} · {n.when}</small></span><strong style={{ color: c }}>{n.urgency}</strong><i><i style={{ width: `${Math.min(100, n.urgency)}%`, background: c }} /></i></button></li>; })}</ol>}
      </div>
    </section>
  );
}
