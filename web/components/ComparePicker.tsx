"use client";
import { useCallback, useState } from "react";
import type { DbPlayer } from "@/lib/api";
import NamePick from "./NamePick";

export type CmpRef = { player: string; team: string; league: string };

// 비교 B 선수 — 수록 리그 누구든(P2 ⑥ 리그 간 비교). 같은 스쿼드 선수는 왼쪽 카드로 고른다.
// 빼는 것은 A 선수 한 명 — 이름만 보면 동명이인(로드리 둘)끼리 비교할 수 없어 구단까지 본다.
export default function ComparePicker({ exclude, club, onPick }: { exclude?: string; club?: string; onPick: (r: CmpRef) => void }) {
  const [q, setQ] = useState(""), where = useCallback((p: DbPlayer) => !(p.player === exclude && (!club || p.squad === club)), [exclude, club]);
  return <NamePick text={q} onText={setQ} where={where} placeholder="비교할 선수 검색 (예: 벨링엄, Saliba)" label="비교할 선수 검색"
    onPick={(h) => { if (h.kind === "player") onPick({ player: h.p.player, team: h.p.squad, league: h.p.league }); setQ(""); }} />;
}
