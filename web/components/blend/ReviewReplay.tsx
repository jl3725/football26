"use client";
import { useEffect, useState } from "react";
import { getMatch, type MatchDetail, type MatchReview } from "@/lib/api";
import GoalReel from "../schedule/GoalReel";
import Replay from "../schedule/Replay";

/** 경기 리뷰 안 다시보기 — 두 팀 선발이 모두 있으면 90분, 한쪽이 없으면(우리가 안 다루는 상대) 골 장면만. */
export default function ReviewReplay({ id, rv }: { id: string; rv: MatchReview }) {
  const [d, setD] = useState<[MatchDetail, MatchDetail] | null | false>(null), h = rv.home, a = rv.away;
  useEffect(() => {
    // 경기를 바꾼 직후엔 rv 가 아직 이전 경기 — 엉뚱한 상대를 부르지 않는다
    setD(null); if (rv.state !== "post" || rv.event_id !== id) return; if (!h.league || !a.league) { setD(false); return; }
    let on = true;
    Promise.all([getMatch(h.team, id, h.league), getMatch(a.team, id, a.league)])
      .then(([x, y]) => { if (on) setD(Math.min(x.placements.length, y.placements.length) > 9 ? [x, y] : false); }).catch(() => on && setD(false));
    return () => { on = false; };
  }, [id, rv.state, rv.event_id, h.team, h.league, a.team, a.league]);
  return d === false ? <GoalReel rv={rv} /> : d ? <Replay rv={rv} home={d[0]} away={d[1]} jump={null} /> : null;
}
