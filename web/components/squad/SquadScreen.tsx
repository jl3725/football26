"use client";
import { useEffect, useState } from "react";
import { fmtEur, getSquad, type Bucket, type DepthOption, type Squad, type SquadPlayer } from "@/lib/api";
import { CutLeague } from "@/lib/cutouts";
import { otherAppsText } from "@/lib/match";
import { depthMeaning } from "@/lib/meaning";
import { surname } from "@/lib/names";
import { ageText } from "@/lib/ui";
import Info from "../Info";
import { usePeek } from "../PlayerPeek";
import SquadBuilder from "../SquadBuilder";
import { TrendArrow } from "../Trend";
import p from "../player/player.module.css";
import { court, Ground, W } from "../v2/court";
import { Face, Mean, Ovr, useWidth } from "../v2/kit";
import s from "./squad.module.css";

// 스쿼드(v2) — 뎁스는 표가 아니라 경기장 위에: 주전 얼굴 아래에 백업 두 명. 얇은 자리는 오른쪽 줄에서 바로. 명단은 얼굴 벽.
const KO: Record<string, string> = { GK: "골키퍼", CB: "센터백", RB: "라이트백", LB: "레프트백", RWB: "오른쪽 윙백", LWB: "왼쪽 윙백", DM: "수비형 미드필더", CM: "중앙 미드필더", AM: "공격형 미드필더", RW: "오른쪽 윙", LW: "왼쪽 윙", W: "윙어", ST: "스트라이커" };
const LINES = [["GK", "GOALKEEPERS", "골키퍼"], ["DEF", "DEFENDERS", "수비"], ["MID", "MIDFIELDERS", "미드필드"], ["ATT", "FORWARDS", "공격"]] as const;
/** 자리 → [줄(0 = 최전방), 가로]. */
const SPOT: Record<string, [number, number]> = { ST: [0, 0.5], LW: [1, 0.14], AM: [1, 0.5], RW: [1, 0.86], W: [1, 0.14], DM: [2, 0.32], CM: [2, 0.68], LB: [3, 0.13], LWB: [3, 0.13], CB: [3, 0.5], RB: [3, 0.87], RWB: [3, 0.87], GK: [4, 0.5] };
const WIDE = court(560, 0.36), TALL = court(860, 0.16);

type Spot = { key: string; at: [number, number]; b: Bucket; first: DepthOption; rest: DepthOption[] };
/** 센터백은 둘이 서는 자리 — 두 번째 옵션도 주전으로 세운다. */
const spots = (xs: Bucket[]) => xs.filter((b) => SPOT[b.pos] && b.starter).flatMap((b): Spot[] => (b.pos === "CB" && b.rotation.length
  ? [{ key: "CB1", at: [3, 0.38], b, first: b.starter, rest: b.rotation.slice(1, 5).filter((_, i) => !(i % 2)) }, { key: "CB2", at: [3, 0.62], b, first: b.rotation[0], rest: b.rotation.slice(1, 5).filter((_, i) => i % 2) }]
  : [{ key: b.pos, at: SPOT[b.pos], b, first: b.starter, rest: b.rotation.slice(0, 2) }]));

function Depth({ xs, team, color }: { xs: Bucket[]; team: string; color: string }) {
  const peek = usePeek(), [box, w] = useWidth<HTMLDivElement>(700), tall = w < 520, c = tall ? TALL : WIDE;
  const open = (o: DepthOption) => (e: React.MouseEvent) => peek(e, { name: o.player, club: team, hint: { photo: o.photo, ovr: o.ovr, age: o.age } });
  const name = (o: DepthOption) => <>{surname(o.player)}{o.injured && <i title={o.absence === "suspension" ? "출장 정지" : "부상 결장"}>✚</i>}</>;
  return (
    <div className={s.depth} ref={box}>
      <Ground c={c} />
      {spots(xs).map(({ key, at: [row, u], b, first, rest }) => {
        const y = (tall ? 78 : 60) + row * ((c.H - (tall ? 190 : 150)) / 4), [x] = c.at(u, c.vAt(y));
        return (
          <div key={key} className={s.spot} style={{ left: `clamp(var(--half), ${(x / W) * 100}%, calc(100% - var(--half)))`, top: `${(y / c.H) * 100}%` }}>
            <button type="button" onClick={open(first)} data-out={first.injured ? "1" : undefined}><Face club={team} name={first.player} color={color} size={tall ? 40 : 50} />
              <span data-tone={depthMeaning(b.depth).tone}><Ovr v={first.ovr} />{name(first)}</span></button>
            {rest.map((o) => <button key={o.player} type="button" onClick={open(o)} className={s.back} title={o.kind === "secondary" ? `주포지션 ${o.primary}` : undefined}><b>{o.ovr}</b> {name(o)}</button>)}
            {!rest.length && b.pos !== "CB" && <em>백업 없음</em>}
          </div>
        );
      })}
    </div>
  );
}

function Tile({ x, team, color }: { x: SquadPlayer; team: string; color: string }) {
  const peek = usePeek(), other = x.other_apps && (x.roster_only || x.minutes === 0);
  return (
    <li><button type="button" onClick={(e) => peek(e, { name: x.player, club: team, hint: { photo: x.photo, ovr: x.ovr, pos: x.pos, age: x.age, value_eur: x.value_eur } })} data-idle={x.roster_only && !x.other_apps ? "1" : undefined}>
      <Face club={team} name={x.player} color={color} size={48} />
      <span><b>{x.player}</b><small>{x.pos} · {ageText(x.age)} · {other ? `리그 0′ · ${otherAppsText(x.other_apps!, 2)}` : x.roster_only ? "출전 없음" : `${x.minutes.toLocaleString()}′`}</small></span>
      <span><span><TrendArrow t={x.trend} ovr={x.ovr} /><Ovr v={x.ovr} /></span><small>{fmtEur(x.value_eur)}</small></span>
    </button></li>
  );
}

export default function SquadScreen({ team, accent, league }: { team: string; accent: string; league: string }) {
  const [d, setD] = useState<Squad | null>(null), [fail, setFail] = useState(false), [xi, setXi] = useState(false), [all, setAll] = useState(false);
  const peek = usePeek();
  useEffect(() => { let a = true; setD(null); setFail(false); getSquad(team).then((x) => a && setD(x)).catch(() => a && setFail(true)); return () => { a = false; }; }, [team]);
  const tabs = <div className={p.tabs} role="group" aria-label="스쿼드 보기">{([[false, "뎁스·명단"], [true, "Best XI 빌더"]] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={xi === v} onClick={() => setXi(v)}>{l}</button>)}</div>;
  if (fail) return <p className={p.note}>스쿼드 응답 없음 — 잠시 뒤 다시</p>;
  if (!d) return <div className={p.flow} aria-busy="true"><div className={p.wait} style={{ height: 560 }} /><div className={p.wait} style={{ height: 320 }} /></div>;
  const thin = [...d.buckets].sort((a, b) => a.depth - b.depth), loans = d.loans ?? [];
  return (
    <CutLeague.Provider value={league}><div className={p.flow}>
      <section aria-labelledby="sq-depth">
        <div className={`${p.head} ${s.first}`}><h3 id="sq-depth">{xi ? "BEST XI" : "DEPTH"} <span>{xi ? "베스트 XI 빌더" : "포지션별 뎁스"}</span></h3>
          <Info label={xi ? "빌더 사용법" : "뎁스 기준"}>{xi ? <><p>칸마다 &lsquo;그 자리 OVR × 적합도&rsquo; 합이 가장 큰 배치. 칸을 누르면 교체 후보.</p></>
            : <><p><b>뎁스</b> — 2·3번째 옵션의 OVR + 인원. 이름판 밑줄 색 = 뎁스 수준.</p><p>포지션 = 실제로 선 자리. ✚ = 결장</p></>}</Info>{tabs}</div>
        {xi ? <div className="card"><SquadBuilder team={team} accent={accent} /></div> : (
          <div className={s.top}>
            <Depth xs={d.buckets} team={team} color={d.color} />
            <ol className={s.thin} aria-label="얇은 자리부터">{thin.map((b) => { const m = depthMeaning(b.depth); return (
              <li key={b.pos} data-tone={m.tone}><span>{KO[b.pos] ?? b.pos}<small>{b.starter && surname(b.starter.player)}{b.rotation.length ? ` 외 ${b.rotation.length}명` : ""}</small></span><b>{b.depth}</b><p><i style={{ width: `${b.depth}%` }} /></p><Mean m={m} /></li>); })}</ol>
          </div>)}
      </section>
      {!xi && LINES.map(([k, en, ko]) => { const xs = d.lines[k] ?? []; return xs.length > 0 && (
        <section key={k} className={s.line} aria-labelledby={`sq-${k}`}>
          <h3 id={`sq-${k}`}>{en} <span>{ko} {xs.length}</span></h3>
          <ul className={s.wall}>{xs.map((x) => <Tile key={x.player} x={x} team={team} color={d.color} />)}</ul>
        </section>); })}
      {!xi && loans.length > 0 && (
        <section className={s.line} aria-labelledby="sq-loan">
          <h3 id="sq-loan">OUT ON LOAN <span>임대 보낸 선수 {loans.length}</span></h3>
          <ul className={s.wall}>{loans.slice(0, all ? undefined : 9).map((l) => (
            <li key={l.player}><button type="button" onClick={(e) => peek(e, { name: l.player, club: l.club || team, hint: { photo: l.photo, ovr: l.ovr ?? undefined, pos: l.pos } })}>
              <Face club={team} name={l.player} color={d.color} size={48} /><span><b>{l.player}</b><small>{l.club ? `→ ${l.club}` : "행선지 미상"}{l.minutes != null ? ` · ${l.minutes.toLocaleString()}′` : ""}</small></span><span>{l.ovr != null && <Ovr v={l.ovr} />}</span></button></li>))}</ul>
          {loans.length > 9 && <button type="button" className={s.moreBtn} onClick={() => setAll((x) => !x)}>{all ? "접기" : `${loans.length - 9}명 더`}</button>}
        </section>)}
    </div></CutLeague.Provider>
  );
}
