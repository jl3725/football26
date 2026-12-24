"use client";
import { type CSSProperties } from "react";
import type { Overview, Star } from "@/lib/api";
import { useCutouts } from "@/lib/cutouts";
import { lgEn } from "@/lib/match";
import { formMeaning } from "@/lib/meaning";
import { surname } from "@/lib/names";
import { usePins } from "@/lib/pins";
import { useLiveRow } from "@/lib/standings";
import { usePeek } from "../PlayerPeek";
import { clubBg, glyphs, inkOn } from "../player/format";
import { Face, Ovr } from "../v2/kit";
import s from "./team.module.css";

/** 팀 이름을 두 줄로 — 두 줄 길이가 가장 비슷해지는 자리에서 자른다('MANCHESTER / UTD'). */
function lines(name: string): string[] {
  const w = name.split(" ");
  if (w.length < 2 || name.length < 9) return [name];
  let best = [name], d = 1e9;
  for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(" "), b = w.slice(i).join(" "), m = Math.max(glyphs(a), glyphs(b)); if (m < d) { d = m; best = [a, b]; } }
  return best;
}

// 맨 위 — 팀 포스터. 핵심 선수 다섯이 나란히 서고(가운데가 OVR 1위) 아래 띠에 이름·OVR·폼.
export default function Hero({ ov }: { ov: Overview }) {
  const live = useLiveRow(ov.team, ov.league), { isPinned, toggle } = usePins(), peek = usePeek(), cut = useCutouts(ov.league);
  const st = live ?? ov.standing, i = ov.info ?? {}, u = ov.ovr.unit_rank?.overall, on = isPinned(ov.team), name = lines(ov.team);
  const top = ov.stars.slice(0, 5), order = [3, 1, 0, 2, 4].map((k) => top[k]).filter(Boolean) as Star[];   // 가운데부터 바깥으로
  const cuts = order.map((x) => cut(ov.team, x.player)), bust = cuts.length > 0 && cuts.every((c) => c?.bust);   // 한 명이라도 없으면 모두 원 위 얼굴로
  const mgr = ov.manager ? ov.manager.name.replace(/\s*\(interim\)/i, "") : ov.manager_gap ? (ov.manager_gap.state === "vacant" ? "공석" : "후임 확인 중") : "";
  return (
    <header className={s.hero} data-light={inkOn(ov.color) !== "#ffffff" ? "1" : undefined} style={{ "--club": clubBg(ov.color), "--on": inkOn(ov.color), "--n": Math.max(...name.map(glyphs)) } as CSSProperties}>
      <div className={s.title}>
        <p>{[lgEn(ov.league) || ov.league, i.nick].filter(Boolean).join(" · ")}</p>
        <h2>{name.map((x) => <span key={x}>{x}</span>)}</h2>
        <dl>
          <div><dt>순위</dt><dd title={live?.live ? "라이브 스코어를 더한 잠정 순위" : undefined}>{st.rank || "—"}<small>위{live?.live ? " 잠정" : ""}</small></dd></div>
          <div><dt>승점</dt><dd>{st.points}</dd></div>
          <div><dt>전력 OVR</dt><dd>{ov.ovr.overall}{u && <small>리그 {u.rank}위</small>}</dd></div>
        </dl>
      </div>
      <ul className={s.squad} data-bust={bust ? "1" : undefined}>{order.map((x, k) => {
        const f = x.form_recent ?? x.form, src = cuts[k]?.bust, far = Math.abs(k - (order.length >> 1));
        return (
          <li key={x.player} data-far={far} data-long={surname(x.player).split(/[ -]/).some((q) => q.length > 10) ? "1" : undefined}><button type="button" onClick={(e) => peek(e, { name: x.player, club: ov.team, hint: { photo: x.photo, ovr: x.ovr, pos: x.pos } })}>
            <i>{bust ? <img src={src} alt="" /> : <Face club={ov.team} name={x.player} size={[156, 132, 112][far]} />}</i>
            <span><b><Ovr v={x.ovr} />{surname(x.player)}</b><small>{x.goals + x.assists > 0 ? `${x.goals}골 ${x.assists}도움` : x.pos}{f != null && <em data-tone={formMeaning(f).tone}>폼 {f}</em>}</small></span>
          </button></li>
        );
      })}</ul>
      <p className={s.foot}>{mgr && <span>감독 <b>{mgr}</b></span>}<button type="button" aria-pressed={on} onClick={() => toggle({ team: ov.team, league: ov.league, logo: ov.logo })}>{on ? "내 팀에서 빼기" : "내 팀으로 고정"}</button></p>
    </header>
  );
}
