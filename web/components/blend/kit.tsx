"use client";
import { useCutouts } from "@/lib/cutouts";
import { LEAGUE_LIST } from "@/lib/leagues";
import { rankMeaning } from "@/lib/meaning";
import Photo from "../v2/Photo";
import { Face } from "../v2/kit";

/** 순위 자 — 칸 하나가 한 팀. 왼쪽 끝이 1위. prev 가 있으면 지난 시즌 자리도 옅게. */
export function RankLadder({ rank, n, prev, label = true }: { rank: number; n: number; prev?: number | null; label?: boolean }) {
  const m = rankMeaning(rank, n);
  return (
    <div className="rl" role="img" aria-label={`리그 ${n}팀 중 ${rank}위${prev ? `, 지난 시즌 ${prev}위` : ""}`}>
      <span>{Array.from({ length: n }, (_, i) => <i key={i} data-prev={prev === i + 1 && prev !== rank ? "1" : undefined} style={i + 1 === rank ? { background: m.c, height: 16 } : undefined} />)}</span>
      {label && <b style={{ color: m.c }}>{rank}위</b>}
    </div>
  );
}

/** 리그 이름(분데스리가·BUNDESLIGA·Bundesliga) → 코드. */
export const leagueKey = (s?: string | null) => (s ? LEAGUE_LIST.find((l) => [l.key, l.name, l.label, l.short, l.abbr, l.ko].includes(s) || l.ko.replace(/\s/g, "") === s.replace(/\s/g, ""))?.key : undefined);

/** 얼굴 — 배경 없는 사진이 없으면 원본 사진을 둥글게(다른 리그로 간 선수처럼 우리 표에 없는 사람). */
export function Who({ club, name, league, photo, size }: { club: string; name: string; league?: string | null; photo?: string; size: number }) {
  const cut = useCutouts(league)(club, name);
  return cut === null && photo ? <span className="who" style={{ width: size, height: size }} aria-hidden="true"><Photo src={photo} alt="" loading="lazy" /></span> : <Face club={club} league={league} name={name} size={size} />;
}
