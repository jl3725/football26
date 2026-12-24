"use client";
import { useState } from "react";
import type { Star } from "@/lib/api";
import { activeLeague } from "@/lib/api";
import { useCutouts } from "@/lib/cutouts";
import { surname } from "@/lib/names";
import { tier } from "@/lib/ui";
import { usePeek } from "../PlayerPeek";
import Photo from "../v2/Photo";

// 이전 화면에 얹는 배경 없는 선수 사진 — 자리·정보는 이전 화면 그대로, 사진만 바꾼다.

/** 팀 상단 — 핵심 선수 다섯이 나란히. 상반신(EPL)은 다섯 모두 있을 때만, 아니면 모두 얼굴로(섞으면 크기가 들쭉날쭉). */
export function HeroSquad({ team, league, stars, out }: { team: string; league: string; stars: Star[]; out?: Map<string, string> }) {
  const cut = useCutouts(league), peek = usePeek(), top = stars.slice(0, 5);
  const row = [3, 1, 0, 2, 4].map((k) => top[k]).filter(Boolean) as Star[], cuts = row.map((x) => cut(team, x.player));
  if (row.length < 3 || cuts.some((c) => c === undefined)) return <div className="hsq" aria-hidden="true" />;
  const bust = cuts.every((c) => c?.bust);
  return (
    <ul className="hsq" data-bust={bust ? "1" : undefined}>
      {row.map((x, k) => (
        <li key={x.player} data-far={Math.abs(k - (row.length >> 1))} data-long={surname(x.player).length > 11 ? "1" : undefined}>
          <button type="button" onClick={(e) => peek(e, { name: x.player, club: team, hint: { photo: x.photo, ovr: x.ovr, pos: x.pos } })}>
            {bust ? <img src={cuts[k]!.bust} alt="" /> : cuts[k]?.head ? <img src={cuts[k]!.head} alt="" /> : <i>{surname(x.player).slice(0, 2)}</i>}
            <span><b style={{ color: tier(x.ovr).light }}>{x.ovr}</b>{surname(x.player)}{out?.has(x.player) && <em title={`결장 — ${out.get(x.player)}`}>✚</em>}</span>
          </button>
        </li>))}
    </ul>
  );
}

/** 선수 상단 — 상반신(EPL)은 카드 아래로 이어지게 크게, 없으면 얼굴 원. */
export function PlayerBust({ team, player, photo }: { team: string; player: string; photo?: string }) {
  const cut = useCutouts(activeLeague())(team, player), [bad, setBad] = useState(""), src = cut?.full && cut.full !== bad ? cut.full : "";
  if (src) return <img className="pd-bust" data-hero="cut" src={src} alt="" onError={() => setBad(src)} />;
  return photo ? <Photo className="pd-photo" data-hero="round" src={photo} alt="" /> : <span className="pd-photo ph" />;
}
