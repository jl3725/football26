"use client";
import { useState } from "react";
import type { Bucket, DepthOption } from "@/lib/api";
import { depthMeaning, ovrBand } from "@/lib/meaning";
import { surname } from "@/lib/names";
import { ageText } from "@/lib/ui";
import { SusCard } from "../../AbsenceMark";
import { MeaningTag } from "../../Meaning";
import { usePeek } from "../../PlayerPeek";
import { FieldGround, TABTV, TALLTV, TV } from "../../v2/field";
import { Face, useWidth } from "../../v2/kit";

// 뎁스 지도 — 자리마다 주전 얼굴 뒤로 2·3번째가 선다. 자리를 누르면 그 자리의 모든 후보. 얇은 자리일수록 붉은 표지.
export const POS_KO: Record<string, string> = { GK: "골키퍼", CB: "센터백", RB: "라이트백", LB: "레프트백", RWB: "오른쪽 윙백", LWB: "왼쪽 윙백", DM: "수비형 미드필더", CM: "중앙 미드필더", AM: "공격형 미드필더", RW: "오른쪽 윙", LW: "왼쪽 윙", W: "윙어", ST: "스트라이커" };
/** 자리 → [길이(0 자기 골문 → 1), 폭(0 왼쪽 → 1 오른쪽)]. */
const SPOT: Record<string, [number, number]> = { GK: [0.055, 0.5], LB: [0.3, 0.1], LWB: [0.3, 0.1], CB: [0.2, 0.5], RB: [0.3, 0.9], RWB: [0.3, 0.9], DM: [0.42, 0.36], CM: [0.53, 0.66], AM: [0.67, 0.46], LW: [0.77, 0.12], W: [0.77, 0.12], RW: [0.77, 0.88], ST: [0.89, 0.5] };
type Spot = { key: string; b: Bucket; at: [number, number]; first: DepthOption; rest: DepthOption[] };
/** 센터백은 둘이 서는 자리 — 두 번째 옵션도 주전으로 세운다. */
const spots = (xs: Bucket[]) => xs.filter((b) => SPOT[b.pos] && b.starter).flatMap((b): Spot[] => (b.pos === "CB" && b.rotation.length
  ? [{ key: "CB1", b, at: [0.2, 0.33], first: b.starter, rest: b.rotation.slice(1).filter((_, i) => !(i % 2)).slice(0, 2) }, { key: "CB2", b, at: [0.2, 0.67], first: b.rotation[0], rest: b.rotation.slice(1).filter((_, i) => i % 2).slice(0, 2) }]
  : [{ key: b.pos, b, at: SPOT[b.pos], first: b.starter, rest: b.rotation.slice(0, 2) }]));

/** 이번 시즌 그 자리에 선발로 선 선수가 한 명도 없는 포지션(4-2-3-1 팀의 CM 등) — 경기장에는 세우지 않고 목록에만 남긴다. */
const starts = (o: DepthOption, pos: string) => o.role_starts?.[pos] ?? 0, unused = (b: Bucket) => ![b.starter, ...b.rotation].some((o) => starts(o, b.pos) > 0);

const Out = ({ o }: { o: DepthOption }) => (!o.injured ? null : o.absence === "suspension" ? <SusCard /> : <em className="dm-x" title="부상 결장">✚</em>);

export default function DepthMap({ buckets, team, league, color }: { buckets: Bucket[]; team: string; league: string; color: string }) {
  const [box, w] = useWidth<HTMLDivElement>(800), f = w < 560 ? TALLTV : w < 780 ? TABTV : TV, peek = usePeek();
  const known = buckets.some((b) => b.starter && !unused(b)), off = (b: Bucket) => known && unused(b), order = [...buckets].filter((b) => b.starter).sort((a, b) => +off(a) - +off(b) || a.depth - b.depth), [pick, setPick] = useState(order[0]?.pos ?? ""), cur = buckets.find((b) => b.pos === pick) ?? order[0];
  if (!cur) return null;
  const all = [cur.starter, ...cur.rotation], top = Math.max(1, ...all.map((o) => o.minutes)), cm = depthMeaning(cur.depth);
  return (
    <div className="dm">
      <div className="dm-f" ref={box} data-tall={f.tall ? "1" : undefined}>
        <FieldGround f={f} />
        {spots(buckets.filter((b) => b.starter && !off(b))).map(({ key, b, at: [l, t], first, rest }) => {
          const [x, y] = f.at(l, t), z = f.sc(l, t), m = depthMeaning(b.depth), big = Math.round(f.tall ? 44 : (24 + 30 * z) * Math.min(1.08, w / 900));
          return (
            <button key={key} type="button" className="dm-s" data-tone={m.tone} aria-pressed={b.pos === cur.pos} onClick={() => setPick(b.pos)} title={`${POS_KO[b.pos] ?? b.pos} · 뎁스 ${b.depth} ${m.label}`}
              style={{ left: `${(x / f.W) * 100}%`, top: `${(y / f.H) * 100}%`, zIndex: Math.round(y / 4) + 2 }}>
              <span className="dm-fc" data-out={first.injured ? "1" : undefined}><Face club={team} league={league} name={first.player} color={color} size={big} />
                {rest.length > 0 && <span className="dm-r">{rest.map((o) => <span key={o.player} data-out={o.injured ? "1" : undefined}><Face club={team} league={league} name={o.player} color={color} size={Math.round(big * 0.54)} /></span>)}</span>}</span>
              <span className="dm-n"><b style={{ color: ovrBand(first.ovr).c }}>{first.ovr}</b>{surname(first.player)}<Out o={first} /></span>
              <i className="dm-d" style={{ background: m.c }}>{b.pos}</i>
            </button>);
        })}
      </div>
      <section className="dm-p" aria-live="polite" aria-label={`${POS_KO[cur.pos] ?? cur.pos} 후보`}>
        <header><p><b>{cur.pos}</b><span>{POS_KO[cur.pos] ?? cur.pos} · {all.length}명</span></p><strong style={{ color: cm.c }}>{cur.depth}</strong><MeaningTag sm m={cm} /></header>
        <ol>{all.map((o, i) => (
          <li key={o.player} data-out={o.injured ? "1" : undefined}><button type="button" onClick={(e) => peek(e, { name: o.player, club: team, hint: { photo: o.photo, ovr: o.ovr, age: o.age } })}>
            <Face club={team} league={league} name={o.player} color={color} size={i === 0 ? 44 : 36} />
            <span><b>{o.player}<Out o={o} /></b><small>{i === 0 && !off(cur) ? "주전" : `${i + 1}순위`} · {ageText(o.age)}{starts(o, cur.pos) > 0 && ` · 선발 ${starts(o, cur.pos)}`}{o.kind === "secondary" && <em>멀티 · 주포지션 {o.primary}</em>}</small><i title={`리그 ${o.minutes.toLocaleString()}분`}><i style={{ width: `${(o.minutes / top) * 100}%` }} /></i></span>
            <span><strong style={{ color: ovrBand(o.ovr).c }}>{o.ovr}</strong><small>{o.minutes.toLocaleString()}′</small></span>
          </button></li>))}
          {all.length === 1 && <li className="dm-0">백업 없음</li>}</ol>
      </section>
      <ul className="dm-i" aria-label="얇은 자리부터">{order.map((b) => { const m = depthMeaning(b.depth); return (
        <li key={b.pos}><button type="button" aria-pressed={b.pos === cur.pos} onClick={() => setPick(b.pos)}><span>{b.pos}</span><b style={{ color: m.c }}>{b.depth}</b><i><i style={{ width: `${b.depth}%`, background: m.c }} /></i><small>{off(b) ? "선발 없음" : m.label}</small></button></li>); })}</ul>
    </div>
  );
}
