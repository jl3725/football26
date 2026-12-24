"use client";
import type { Overview, TeamRecordRow, TeamSeason } from "@/lib/api";
import { absenceWord, ovrMeaning, rankMeaning, untilText } from "@/lib/meaning";
import { surname } from "@/lib/names";
import { MeaningTag } from "../../Meaning";
import { Delta } from "../../overview/parts";
import { usePeek } from "../../PlayerPeek";
import SectionHead from "../../SectionHead";
import { Face } from "../../v2/kit";
import { RankLadder } from "../kit";

// 줄별 전력 — 공격·중원·수비를 누가 채우고(얼굴), 리그에서 어디쯤이고(순위 자), 시즌마다 어떻게 변했나(기둥 = 경기당 득점·실점).
export default function LineStrength({ ov, season }: { ov: Overview; season?: TeamSeason | null }) {
  const peek = usePeek(), o = ov.ovr, dl = ov.ovr_delta, rec = o.record, rows: TeamRecordRow[] = rec ? [...rec.past].reverse().concat(rec.current ? [rec.current] : []) : [];
  const mid = season?.profile.find((x) => x.key === "midfield_control_index");
  const line = (en: string, ko: string, k: "attack" | "midfield" | "defense", by?: "gf" | "ga") => {
    const v = o[k], m = ovrMeaning(v), r = o.unit_rank?.[k], who = o.units?.[k] ?? [], pf = o.perf_adj?.[k], mx = Math.max(0.1, ...rows.map((x) => (by === "ga" ? x.ga_pg : x.gf_pg)));
    return (
      <li key={k}>
        <header><p><b>{en}</b><span>{ko}</span></p><strong style={{ color: m.c }}>{v}</strong><span><MeaningTag sm m={m} /><Delta d={dl?.[k]} /></span></header>
        {r && <RankLadder rank={r.rank} n={r.n} />}
        <div className="ls-w">{who.map((x) => <button key={x.player} type="button" data-out={x.injured ? "1" : undefined} onClick={(e) => peek(e, { name: x.player, club: ov.team })} title={`${x.player} ${x.strength}${x.injured ? ` · ${absenceWord(x.absence)}${x.until ? `(${untilText(x.until)})` : ""}` : ""}`}><Face club={ov.team} league={ov.league} name={x.player} size={46} /><span>{surname(x.player)}{x.injured && <em>✚</em>}</span></button>)}</div>
        {by && rows.length > 0 && <div className="ls-r"><p>{by === "ga" ? "경기당 실점" : "경기당 득점"}</p><div>{rows.map((x) => { const n = by === "ga" ? x.ga_pg : x.gf_pg, rk = by === "ga" ? x.ga_rank : x.gf_rank, t = rankMeaning(rk, x.n), cur = x.season === rec?.current?.season; return (
          <span key={x.season} data-on={cur ? "1" : undefined} title={`${x.label}${cur ? ` 진행 중 ${x.played}경기` : ""} · ${n.toFixed(2)} · 리그 ${rk}위/${x.n}`}><b>{n.toFixed(2)}</b><i><i style={{ height: `${(n / mx) * 100}%`, background: t.c }} /></i><em style={{ color: t.c }}>{rk}위</em><small>{x.label}</small></span>); })}</div></div>}
        {k === "midfield" && mid && <div className="ls-r"><p>중원 장악 지수</p><div>{([["지난 시즌", mid.prev, mid.prev_rank], [rec?.current?.label ?? "이번 시즌", mid.value, mid.rank]] as const).map(([l, n, rk], i) => n != null && rk != null && <span key={l} data-on={i ? "1" : undefined} title={`${l} ${n} · 리그 ${rk}위/${mid.n}`}><b>{n}</b><i><i style={{ height: `${n}%`, background: rankMeaning(rk, mid.n).c }} /></i><em style={{ color: rankMeaning(rk, mid.n).c }}>{rk}위</em><small>{l}</small></span>)}</div></div>}
        {pf != null && Math.abs(pf) >= 0.3 && <p className="ls-p" title="기록 보정 — 시즌별 리그 안 상대값을 최근일수록 크게 섞어 OVR 에 ±2.5 이내로 더한다">기록 보정 <b data-up={pf > 0 ? "1" : undefined}>{pf > 0 ? "+" : "−"}{Math.abs(pf).toFixed(1)}</b></p>}
      </li>);
  };
  return (
    <section className="card lst" id="sq-line" aria-label="줄별 전력">
      <SectionHead title="LINE STRENGTH" kr="줄별 전력" meta={dl && (dl.attack || dl.midfield || dl.defense) ? `${ov.window?.label ?? ""} 이적 반영` : "주전 OVR"} info={<><p><b>숫자</b> = 줄 상위 선수 OVR(+ 이번 시즌 폼) + 최근 시즌 득점·실점 기록 보정(±2.5).</p><p><b>자</b> = 리그 순위(왼쪽 끝 1위). <b>기둥</b> = 시즌별 경기당 득점·실점, 색 = 그 시즌 리그 순위.</p><p className="muted">부상자(✚)도 &lsquo;가진 전력&rsquo;이라 포함합니다.</p></>} />
      <ul>{line("ATTACK", "공격", "attack", "gf")}{line("MIDFIELD", "중원", "midfield")}{line("DEFENCE", "수비", "defense", "ga")}</ul>
    </section>
  );
}
