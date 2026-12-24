"use client";
import { useEffect, useState } from "react";
import { getMatch, type MatchDetail, type MatchReview } from "@/lib/api";
import Replay from "../schedule/Replay";

/** 경기 리뷰 안 다시보기 — 두 팀 선발이 모두 있는 경기에서만 나온다. */
export default function ReviewReplay({ id, rv }: { id: string; rv: MatchReview }) {
  const [d, setD] = useState<[MatchDetail, MatchDetail] | null>(null), h = rv.home, a = rv.away;
  useEffect(() => {
    setD(null); if (rv.state !== "post" || !h.league || !a.league) return;
    let on = true;
    Promise.all([getMatch(h.team, id, h.league), getMatch(a.team, id, a.league)])
      .then(([x, y]) => { if (on && Math.min(x.placements.length, y.placements.length) > 9) setD([x, y]); }).catch(() => {});
    return () => { on = false; };
  }, [id, rv.state, h.team, h.league, a.team, a.league]);
  return d ? <Replay rv={rv} home={d[0]} away={d[1]} jump={null} /> : null;
}
