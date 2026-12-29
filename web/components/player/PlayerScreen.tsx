"use client";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { foldName, getHeatmaps, getPlayerDetail, getPlayers, type HeatmapData, type PlayerCard, type PlayerDetail, type Players } from "@/lib/api";
import { influenceMeaning, ovrBand } from "@/lib/meaning";
import { morph } from "@/lib/morph";
import { surname } from "@/lib/names";
import { useInfluence } from "../PlayerInfluence";
import Compare from "./Compare";
import Versus from "./Versus";
import ComparePicker, { type CmpRef } from "../ComparePicker";
import JustPlayedStrip from "../JustPlayed";
import ScoutReport from "../ScoutReport";
import Masthead from "./Masthead";
import Verdict from "./Verdict";
import SeasonStrip from "./SeasonStrip";
import Glance, { Details, type Basis, type Comps } from "./Profile";
import { CutLeague } from "@/lib/cutouts";
import { Face, Fold } from "../v2/kit";
import { News, Similar, Standing, Why } from "./Ledger";
import s from "./player.module.css";

const LINES: [string, string][] = [["GK", "GK"], ["DEF", "DF"], ["MID", "MF"], ["ATT", "FW"]];

// 명단 — FUT 카드 23장 대신 포지션 줄로 묶은 팀 시트. ↑ ↓(폰은 옆으로 밀기)로 옮긴다.
function Roster({ cards, club, color, cur, b, onPick }: { cards: PlayerCard[]; club: string; color: string; cur: string; b?: string | null; onPick: (p: string, face: HTMLElement | null) => void }) {
  const nav = useRef<HTMLElement>(null);
  const groups = useMemo(() => {
    const g = LINES.map(([k, l]) => ({ l, xs: cards.filter((c) => c.line === k) }));
    const rest = cards.filter((c) => !LINES.some(([k]) => k === c.line));
    return [...g, { l: "—", xs: rest }].filter((x) => x.xs.length);
  }, [cards]);
  useEffect(() => {                                              // 고른 선수를 줄 안에서만 보이게(화면 전체는 안 움직인다)
    const n = nav.current, el = n?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!n || !el) return;
    if (n.scrollWidth > n.clientWidth) n.scrollTo({ left: el.offsetLeft - n.clientWidth / 2 + el.offsetWidth / 2 });
    else if (el.offsetTop < n.scrollTop || el.offsetTop + el.offsetHeight > n.scrollTop + n.clientHeight) n.scrollTo({ top: el.offsetTop - n.clientHeight / 2 });
  }, [cur, groups]);
  const key = (e: KeyboardEvent) => {
    const step = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 }[e.key];
    if (!step) return;
    const bs = Array.from(nav.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    const next = bs[bs.indexOf(document.activeElement as HTMLButtonElement) + step];
    if (next) { e.preventDefault(); next.focus({ preventScroll: true }); next.click(); }
  };
  return (
    <nav className={s.roster} ref={nav} aria-label="선수 명단" onKeyDown={key}>
      {groups.map((g) => (
        <div key={g.l}><h3>{g.l}</h3>
          {g.xs.map((p) => (
            <button key={p.player} type="button" aria-current={p.player === cur} data-b={p.player === b ? "1" : undefined} title={p.player} onClick={(e) => onPick(p.player, e.currentTarget.querySelector<HTMLElement>("img"))}>
              <Face club={club} name={p.player} color={color} size={28} /><span>{surname(p.player)}</span><b style={{ color: ovrBand(p.ovr).c }}>{p.ovr}</b>
            </button>))}
        </div>))}
    </nav>
  );
}

export default function PlayerScreen({ team, league, accent, player, onPlayer }: {
  team: string; league: string; accent: string; player: string; onPlayer: (p: string) => void;   // 고른 선수 = 주소(뒤로 가기가 그대로 먹는다)
}) {
  const [list, setList] = useState<Players | null>(null);
  const [hm, setHm] = useState<HeatmapData | null>(null);
  const [got, setGot] = useState<{ key: string; d: PlayerDetail } | null>(null);
  const [fail, setFail] = useState(false);
  const [again, setAgain] = useState(0);
  const [basis, setBasis] = useState<Basis>("blend");
  const [comps, setComps] = useState<Comps>("all");
  const [tpl, setTpl] = useState<{ p: string; t: string } | null>(null);
  const [cmp, setCmp] = useState(false);
  const [b, setB] = useState<CmpRef | string | null>(null);
  const [pair, setPair] = useState<[PlayerDetail, PlayerDetail] | null>(null);
  const [report, setReport] = useState(false);

  useEffect(() => { setReport(new URLSearchParams(window.location.search).get("report") === "1"); }, []);
  useEffect(() => {
    let a = true;
    getPlayers(team).then((x) => a && setList(x)).catch(() => a && setFail(true));
    getHeatmaps(team).then((x) => a && setHm(x)).catch(() => {});
    return () => { a = false; };
  }, [team, again]);

  const cards = list?.players ?? [];
  const hit = player ? cards.find((c) => foldName(c.player) === foldName(player)) : undefined;
  const card = hit ?? cards[0];
  useEffect(() => { if (list && player && !hit) onPlayer(""); }, [list, player, hit, onPlayer]);     // 다른 팀 선수가 주소에 남은 경우

  const name = card?.player ?? "", key = `${team}|${name}`;
  const t = tpl?.p === name ? tpl.t : undefined;
  useEffect(() => {
    if (!name) return;
    let a = true; setFail(false);
    getPlayerDetail(team, name, undefined, basis, comps, "auto", t).then((d) => a && setGot({ key: `${team}|${name}`, d })).catch(() => a && setFail(true));
    return () => { a = false; };
  }, [team, name, basis, comps, t, again]);
  const d = got?.key === key ? got.d : null;                      // 앞 선수 내용은 절대 보이지 않는다

  const openReport = (on: boolean) => {
    setReport(on);
    const u = new URL(window.location.href);
    if (on) u.searchParams.set("report", "1"); else u.searchParams.delete("report");
    window.history.replaceState(null, "", u.toString());
  };
  const pick = (p: string, face: HTMLElement | null) => { if (cmp) setB(p === name ? null : p); else if (p !== name) morph(() => onPlayer(p), face, "[data-hero]"); };

  if (fail && !card) return <Failed onRetry={() => { setFail(false); setAgain((n) => n + 1); }} />;
  if (!card || !list) return <div className={s.screen}><div className={`${s.wait} ${s.waitMast}`} /></div>;
  const bName = typeof b === "string" ? b : b?.player;
  const endCmp = <button type="button" aria-pressed={cmp} onClick={() => { setCmp((x) => !x); setB(null); setPair(null); }}><span>COMPARE <i>{cmp ? "비교 끝내기" : "선수 비교"}</i></span></button>;
  return (
    <CutLeague.Provider value={league}><div className={s.screen}>
      <Roster cards={cards} club={team} color={list.color} cur={name} b={bName} onPick={pick} />
      {cmp && pair ? <Versus a={pair[0]} b={pair[1]}>{endCmp}</Versus> : <Masthead key={`m-${name}`} team={team} card={card} d={d} color={list.color}>
        <button type="button" onClick={() => openReport(true)}><span>REPORT <i>한 장 리포트</i></span></button>{endCmp}
      </Masthead>}
      <div className={s.body} key={cmp ? "cmp" : `b-${name}`}>
        {cmp ? (
          <>
            <ComparePicker exclude={name} club={team} onPick={setB} />
            {b && bName ? <Compare team={team} a={name} b={bName} bTeam={typeof b === "string" ? undefined : b.team} bLeague={typeof b === "string" ? undefined : b.league} onPair={setPair} />
              : <p className={s.note}>{name}과(와) 비교할 선수 — 명단에서 고르거나 다른 클럽 선수 검색</p>}
          </>
        ) : fail && !d ? <Failed onRetry={() => setAgain((n) => n + 1)} /> : !d ? (
          <div aria-busy="true"><div className={s.wait} style={{ height: 88 }} /><div className={s.wait} style={{ height: 320 }} /><div className={s.wait} style={{ height: 260 }} /></div>
        ) : (
          <>
            <JustPlayedStrip d={d} />
            <Verdict t={d.scout_take} />
            <Glance d={d} hm={hm} color={list.color} player={hm?.players?.find((p) => p.player === name)} onTpl={(k) => setTpl({ p: name, t: k })} />
            {d.season_log?.available && d.season_log.matches.length > 0 && <SeasonStrip d={d} />}
            <Similar player={name} />
            <Folds d={d}><Details d={d} basis={basis} comps={comps} onBasis={setBasis} onComps={setComps} /></Folds>
            <News player={name} club={team} />
          </>
        )}
      </div>
      {report && <ScoutReport v2 team={team} player={name} accent={accent} onClose={() => openReport(false)} />}
    </div></CutLeague.Provider>
  );
}

/** 숫자 근거는 접어 둔다 — 닫힌 줄에도 답은 보인다. */
function Folds({ d, children }: { d: PlayerDetail; children: ReactNode }) {
  const { d: inf, p } = useInfluence(d.team, d.player), ps = d.ovr_parts ?? [], n = d.categories.reduce((a, c) => a + c.metrics.length, 0);
  const top = [...ps.slice(1)].sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 2);
  return (
    <div className={s.folds}>
      {n > 0 && d.template?.enough !== false && <Fold id="det" title="DETAILS" ko={`세부 지표 ${n}개`} answer={d.categories.filter((c) => c.avg != null).map((c) => `${c.name} ${c.avg}`).join(" · ")}>{children}</Fold>}
      {ps.length > 0 && <Fold id="why" title={`WHY ${d.ovr}`} ko="OVR 계산" answer={<>{ps[0].ko.split("(")[0].split(" — ")[0].trim()} <strong>{ps[0].value.toFixed(1)}</strong>{top.map((x) => ` · ${x.ko.split(" — ")[0].split("(")[0].trim()} ${x.value > 0 ? "+" : "−"}${Math.abs(x.value).toFixed(1)}`).join("")}</>}><Why d={d} /></Fold>}
      <Fold id="team" title="INFLUENCE" ko="팀 내 영향력" answer={inf && p ? <><strong>{p.influence}</strong> · 팀 {inf.n}명 중 {p.rank}위 · {influenceMeaning(p.rank, inf.n).label}</> : undefined}><Standing d={d} /></Fold>
    </div>
  );
}

function Failed({ onRetry }: { onRetry: () => void }) {
  return <div className={s.failed}><p>서버 응답 없음 — 쉬던 서버가 깨어나는 데 1~2분</p><button type="button" onClick={onRetry}>다시 불러오기</button></div>;
}
