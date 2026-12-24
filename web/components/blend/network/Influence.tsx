"use client";
import { useMemo, useState } from "react";
import type { NetCaptain, NetCore, NetPlayer, NetworkData } from "@/lib/api";
import { surname } from "@/lib/names";
import Info from "../../Info";
import { COMP, COMP_COLOR, CoreList, INF_NOTE } from "../../NetLeadership";
import { usePeek } from "../../PlayerPeek";
import { useWidth } from "../../v2/kit";
import { Floor, relax, Who } from "../kit";

// 영향력 무대 — 가운데 단상에 가장 영향력이 큰 선수, 바깥 고리로 갈수록 낮다. 누르면 오른쪽에 아홉 요소 점수.
type Man = (NetPlayer | NetCore) & { influence: number };
const BAND = (r: number) => (r === 1 ? "C" : r === 2 ? "VC" : `${r}C`);

export default function Influence({ d, accent }: { d: NetworkData; accent: string }) {
  const [box, w] = useWidth<HTMLDivElement>(780), peek = usePeek(), L = d.leadership, tall = w < 560, H = tall ? 724 : Math.round(Math.min(690, Math.max(560, w * 0.88)));
  const xs = useMemo<Man[]>(() => { const c = L.core as Man[]; return [...c, ...d.players.filter((p) => !c.some((x) => x.name === p.name)).map((p) => ({ ...p, influence: L.influence[p.name] ?? 0 })).sort((a, b) => b.influence - a.influence).slice(0, 8)].sort((a, b) => b.influence - a.influence); }, [d, L]);
  const [sel, setSel] = useState(L.captains[0]?.name ?? xs[0]?.name ?? ""), rings: [number, number][] = tall ? [[98, 146], [140, 232], [164, 292]] : [[w * 0.235, H * 0.26], [w * 0.43, H * 0.41]], cy = H * 0.5;
  const men = useMemo(() => {
    const per = tall ? [4, 5, 5] : [5, 9]; let k = 1;
    const out = xs.slice(0, 1).map((p) => ({ p, x: w / 2, y: cy + 20 }));
    per.forEach((n, ri) => { const take = xs.slice(k, k + n); k += take.length; take.forEach((p, i) => { const s = (2 * Math.PI) / take.length, a = Math.PI / 2 + (i % 2 ? -1 : 1) * (Math.floor(i / 2) + 0.5) * s; out.push({ p, x: w / 2 + rings[ri][0] * Math.cos(a), y: cy + rings[ri][1] * Math.sin(a) }); }); });
    return relax(out, tall ? 82 : 112, tall ? 92 : 128, { l: tall ? 40 : 58, r: w - (tall ? 40 : 58), t: 54, b: H - 44 }, 1).map((o) => ({ ...o, s: Math.round((tall ? 40 + o.p.influence * 0.36 : 46 + o.p.influence * 0.52) * (0.86 + (0.26 * o.y) / H)) }));
  }, [xs, w, H, tall]); // eslint-disable-line react-hooks/exhaustive-deps
  const cur = [...L.captains, ...xs].find((p) => p.name === sel) as (Man & Partial<NetCaptain>) | undefined, wt = L.weights ?? {}, keys = COMP.filter(([k]) => wt[k]), top = Math.max(1, ...keys.map(([k]) => wt[k])), arm = L.armband, main = L.captains[0];
  return (
    <>
      <div className="nd-g">
        <div className="st2" ref={box} style={{ height: H }}>
          <Floor W={w} H={H} rings={rings} color={accent} />
          {men.map(({ p, x, y, s }) => <button key={p.name} type="button" className="st2-m" aria-pressed={sel === p.name} aria-label={`${p.name} 영향력 ${p.influence}`} onClick={() => setSel(p.name)} style={{ left: x, top: y, zIndex: Math.round(y) }}>
            <span className="st2-f"><Who club={d.team} league={d.league} name={p.name} photo={p.photo} size={s} />{!!p.captain_rank && <i>{BAND(p.captain_rank)}</i>}</span><span className="st2-t">{surname(p.name)}<b>{p.influence}</b></span></button>)}
        </div>
        {cur && <section className="nd-p if-p" aria-live="polite">
          <button type="button" className="if-h" onClick={(e) => peek(e, { name: cur.name, club: d.team, hint: { photo: cur.photo, ovr: cur.ovr ?? undefined, pos: cur.pos } })}><Who club={d.team} league={d.league} name={cur.name} photo={cur.photo} size={92} />
            <span>{!!cur.captain_rank && <em>{cur.captain_rank === 1 ? "CAPTAIN · 주장" : cur.captain_rank === 2 ? "VICE-CAPTAIN · 부주장" : `${cur.captain_rank}번째 주장`}</em>}<b>{surname(cur.name)}</b><small>{[cur.pos, cur.ovr && `OVR ${cur.ovr}`, cur.age && `${cur.age}세`, cur.no != null && `#${cur.no}`].filter(Boolean).join(" · ")}</small></span><strong title={`영향력 ${cur.influence} — ${INF_NOTE}`}>{cur.influence}</strong></button>
          <p className="if-c">{cur.tenure != null && <i>입단 {Math.max(1, Math.round(cur.tenure))}년차</i>}{cur.minutes > 0 && <i>{cur.minutes.toLocaleString()}분</i>}{cur.wc && <i>월드컵 명단</i>}{cur.injured && <i data-bad="1">결장 · {cur.injury || "부상"}</i>}</p>
          {cur.components ? <ul className="if-k">{keys.map(([k, l]) => { const v = cur.components![k] ?? 0; return <li key={k}><span>{l}</span><i><i style={{ width: `${(wt[k] / top) * 100}%` }}><i style={{ width: `${v * 100}%`, background: COMP_COLOR[k] }} /></i></i><b>{Math.round(v * wt[k])}<small>/{wt[k]}</small></b></li>; })}</ul> : <p className="pv-empty">요소별 점수는 주장단과 영향력 상위 {L.core.length}명</p>}
          {L.captains.length > 0 && <><h4>ARMBAND <span>주장단</span><Info label="주장단 출처"><p>주장·부주장·3·4번째 주장 — Wikipedia 스쿼드 표 기준.</p></Info></h4><ul className="if-a">{L.captains.map((c) => <li key={c.name}><button type="button" aria-pressed={sel === c.name} onClick={() => setSel(c.name)}><Who club={d.team} league={d.league} name={c.name} photo={c.photo} size={42} /><i>{c.label}</i><span>{surname(c.name)}{(arm === c.name && c !== main) && <small>오늘 완장</small>}{c.injured && <small data-bad="1">결장</small>}</span></button></li>)}</ul></>}
        </section>}
      </div>
      <CoreList d={d} accent={accent} />
    </>
  );
}
