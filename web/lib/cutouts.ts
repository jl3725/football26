"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { foldName } from "./api";

// 배경 없는 선수 사진 — 번호 표는 scripts/build_cutouts.py 가 만든다(public/cutouts/{리그}.json).
//   head = FotMob 얼굴 192px(전 리그, 작은 자리) · bust/full = 프리미어리그 공식 상반신(EPL, 큰 자리)
export type Cut = { head?: string; bust?: string; full?: string };
type Table = Record<string, Record<string, string>>;
const cache = new Map<string, Promise<Table>>(), done = new Map<string, Table>();      // done = 받은 표 — 다음 화면은 첫 그림부터 쓴다
const load = (lg: string) => {
  let p = cache.get(lg);
  if (!p) { p = fetch(`/cutouts/${lg}.json`).then((r) => (r.ok ? r.json() : {})).then((d: Table) => { done.set(lg, d); return d; }).catch(() => { cache.delete(lg); return {}; }); cache.set(lg, p); }
  return p;
};
const PL = "https://resources.premierleague.com/premierleague25/photos/players";

export const CutLeague = createContext("EPL");

/** 큰 사진이 다 받아졌는지 — 받는 동안 작은 얼굴을 그대로 두려고(예전엔 얼굴이 사라졌다가 0.4초 뒤 큰 사진이 떴다). */
export function useReady(src: string): boolean {
  const had = (u: string) => { if (!u || typeof window === "undefined") return false; const i = new Image(); i.src = u; return i.complete && i.naturalWidth > 0; };
  const [ok, setOk] = useState(() => (had(src) ? src : ""));
  useEffect(() => { if (!src || ok === src) return; let a = true; const i = new Image(); i.onload = () => a && setOk(src); i.src = src; return () => { a = false; }; }, [src, ok]);
  return !!src && ok === src;
}

/** (팀, 선수) → 사진. 표를 받는 중이면 undefined, 없는 선수면 null. */
export function useCutouts(league?: string | null) {
  const own = useContext(CutLeague), lg = league || own, [t, setT] = useState<{ lg: string; d: Table } | null>(() => { const d = done.get(lg); return d ? { lg, d } : null; });
  useEffect(() => { let a = true; load(lg).then((d) => a && setT({ lg, d })); return () => { a = false; }; }, [lg]);
  return (team: string, player: string): Cut | null | undefined => {
    if (t?.lg !== lg) return undefined;
    const own = t.d[team] ?? {}, v = own[player] ?? own[Object.keys(own).find((k) => foldName(k) === foldName(player)) ?? ""];
    if (!v) return null;
    const [f, p] = v.split("/");
    return { head: f ? `https://images.fotmob.com/image_resources/playerimages/${f}.png` : undefined,
      bust: p ? `${PL}/110x140/${p}.png` : undefined, full: p ? `${PL}/500x500/${p}.png` : undefined };
  };
}
