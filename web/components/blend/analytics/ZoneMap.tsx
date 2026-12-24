"use client";
import { useState } from "react";
import type { Analytics, Overview, TeamSeason } from "@/lib/api";
import { idxMeaning, rankMeaning } from "@/lib/meaning";
import { surname } from "@/lib/names";
import { MeaningTag } from "../../Meaning";
import { usePeek } from "../../PlayerPeek";
import SectionHead from "../../SectionHead";
import { FieldGround, TABTV, TALLTV, TV, type Field } from "../../v2/field";
import { Face, useWidth } from "../../v2/kit";
import { RankLadder } from "../kit";

// 구역 지도 — 여섯 지수를 그 일이 벌어지는 경기장 구역에 얹는다(실점 억제 = 자기 박스 → 득점 = 상대 박스). 색·숫자 = 리그 순위.
const ZONE: Record<string, [number, number]> = { defense_output_index: [0, 0.19], midfield_control_index: [0.19, 0.43], pressing_index: [0.43, 0.64], attack_creation_index: [0.64, 0.83], attack_output_index: [0.83, 1] };
const SHORT: Record<string, [string, string]> = { defense_output_index: ["DEFENCE", "실점 억제"], midfield_control_index: ["CONTROL", "중원 장악"], pressing_index: ["PRESSING", "전방 압박"], attack_creation_index: ["CREATION", "찬스 창출"], attack_output_index: ["FINISHING", "공격 출력"], set_piece_attack_index: ["SET PIECES", "세트피스"] };
/** 강점·보강 팩터 이름 → 같은 뜻의 지수. 지수에 없는 팩터(공중 장악·규율 관리 등)는 목록에 따로 붙는다. */
const FACTOR: Record<string, string> = { "공격 마무리": "attack_output_index", "찬스 창출": "attack_creation_index", "중원 장악": "midfield_control_index", "전방 압박": "pressing_index", "수비 안정": "defense_output_index", 세트피스: "set_piece_attack_index" };
const poly = (f: Field, a: number, b: number) => ([[a, 0], [b, 0], [b, 1], [a, 1]] as const).map(([l, t]) => f.at(l, t).map((n) => n.toFixed(1)).join(",")).join(" ");

export default function ZoneMap({ ov, season, factors }: { ov: Overview; season: TeamSeason; factors?: Analytics["factors"] }) {
  const [box, w] = useWidth<HTMLDivElement>(800), f = w < 560 ? TALLTV : w < 780 ? TABTV : TV, peek = usePeek(), xs = season.profile;
  const by = [...xs].sort((a, b) => a.rank - b.rank), [pick, setPick] = useState(by[by.length - 1]?.key ?? ""), cur = xs.find((x) => x.key === pick) ?? by[0];
  if (!cur) return null;
  const fac = [...(factors?.strengths ?? []), ...(factors?.weaknesses ?? [])], men = fac.find((x) => FACTOR[x.label] === cur.key)?.players ?? [], extra = fac.filter((x) => !xs.some((a) => a.key === FACTOR[x.label])), set = xs.find((x) => !ZONE[x.key]);
  const tag = (k: string, l: number, t: number) => { const a = xs.find((x) => x.key === k); if (!a) return null; const [x, y] = f.at(l, t), m = rankMeaning(a.rank, a.n); return (
    <button key={k} type="button" className="zm-t" aria-pressed={cur.key === k} onClick={() => setPick(k)} data-set={ZONE[k] ? undefined : "1"} style={{ left: `${(x / f.W) * 100}%`, top: `${(y / f.H) * 100}%` }}>
      <b>{SHORT[k]?.[0] ?? a.en}</b><strong style={{ color: m.c }}>{a.rank}<small>위</small></strong><span>{SHORT[k]?.[1] ?? a.kr}</span></button>); };
  return (
    <section className="card zm" id="an-zone" aria-label="구역별 경쟁력">
      <SectionHead title="ZONE CONTROL" kr="구역별 경쟁력" meta={`리그 ${cur.n}팀 중 순위`} info={<><p>여섯 지수를 그 일이 벌어지는 구역에 표시. 왼쪽 = 자기 골문, 오른쪽 = 상대 골문(폰은 아래 → 위). 색 = 리그 순위.</p><p><b>지수</b> = 리그 안 상대값(50 = 리그 평균). 순위 자의 빈 칸 = 지난 시즌 순위.</p><p className="muted">시즌 초에는 표본이 적어 지수가 50 쪽으로 보정됩니다.</p></>} />
      <div className="zm-g">
        <div className="zm-f" ref={box}><FieldGround f={f} />
          <svg viewBox={`0 0 ${f.W} ${f.H}`} aria-hidden="true">{xs.filter((a) => ZONE[a.key]).map((a) => { const m = rankMeaning(a.rank, a.n), on = cur.key === a.key; return <polygon key={a.key} points={poly(f, ...ZONE[a.key])} fill={m.c} fillOpacity={on ? 0.42 : 0.2} stroke={on ? "#fff" : m.c} strokeOpacity={on ? 0.9 : 0.35} strokeWidth={on ? 2.5 : 1} onClick={() => setPick(a.key)} />; })}</svg>
          {Object.entries(ZONE).map(([k, [a, b]]) => tag(k, (a + b) / 2, f.tall ? 0.42 : 0.5))}{set && tag(set.key, f.tall ? 0.955 : 0.93, f.tall ? 0.82 : 0.9)}
        </div>
        <ol className="zm-l">{by.map((a) => { const m = rankMeaning(a.rank, a.n), im = idxMeaning(a.value), d = a.prev_rank != null ? a.prev_rank - a.rank : 0, on = cur.key === a.key; return (
          <li key={a.key} data-on={on ? "1" : undefined}><button type="button" aria-expanded={on} onClick={() => setPick(a.key)}><span><b>{SHORT[a.key]?.[0] ?? a.en}</b><small>{a.kr}</small></span>{Math.abs(d) >= 3 && <em data-up={d > 0 ? "1" : "0"}>{d > 0 ? "▲" : "▼"}{Math.abs(d)}</em>}<strong style={{ color: m.c }}>{a.rank}<small>위</small></strong><RankLadder rank={a.rank} n={a.n} prev={a.prev_rank} label={false} /></button>
            {on && <div className="zm-d"><p><MeaningTag sm m={im} /><span>지수 <b>{a.value}</b></span></p><dl><div><dt>{ov.data_season}</dt><dd>{a.hint || `${a.rank}위`}</dd></div>{a.prev_rank != null && <div><dt>지난 시즌</dt><dd>{a.prev_rank}위{a.prev_hint && ` · ${a.prev_hint}`}</dd></div>}</dl>
              {men.length > 0 && <div className="zm-m">{men.map((p) => <button key={p.player} type="button" onClick={(e) => peek(e, { name: p.player, club: ov.team, hint: { photo: p.photo, ovr: p.ovr } })}><Face club={ov.team} league={ov.league} name={p.player} size={40} /><span>{surname(p.player)}</span></button>)}</div>}</div>}</li>); })}</ol>
        {extra.length > 0 && <ul className="zm-x">{extra.map((x) => { const m = idxMeaning(x.value); return <li key={x.label}><span>{x.label}</span><b style={{ color: m.c }}>{x.value}</b><MeaningTag sm m={m} /><div>{x.players.map((q) => <button key={q.player} type="button" title={q.player} onClick={(e) => peek(e, { name: q.player, club: ov.team, hint: { photo: q.photo, ovr: q.ovr } })}><Face club={ov.team} league={ov.league} name={q.player} size={30} /><span>{surname(q.player)}</span></button>)}</div></li>; })}</ul>}
      </div>
    </section>
  );
}
