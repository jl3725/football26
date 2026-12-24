"use client";
import { createContext, useContext, useEffect, useState, type ImgHTMLAttributes } from "react";

// 옛 부품의 선수 사진 — 새 모양에서는 TM 네모 사진 대신 같은 선수의 배경 없는 얼굴(FotMob)로 바꿔 그린다.
// 표(TM 번호 → FotMob 번호)는 scripts/build_cutouts.py 의 ids.json. 표에 없는 사람(감독 등)은 흑백 원으로 톤을 맞춘다.
export const V2 = createContext(false);
/** 합친 화면 — 이전 모양 그대로, 사진·경기장 같은 그림만 새것. */
export const Blend = createContext(false);
let ids: Promise<Record<string, number>> | null = null, got: Record<string, number> | null = null;
const load = () => (ids ??= fetch("/cutouts/ids.json").then((r) => (r.ok ? r.json() : {})).catch(() => { ids = null; return {}; }).then((d) => (got = d)));

const NOBODY = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><path fill="#262c27" d="M0 0h40v40H0z"/><g fill="#59625b"><circle cx="20" cy="15.5" r="7.2"/><path d="M5 40c0-9 6.600-14.500 15-14.500S35 31 35 40z"/></g></svg>');
/** 사진 주소 → 그릴 주소와 종류. person = 사람 사진(국기·구단 로고가 아님). kind: cut = 배경 없는 얼굴, raw = TM 원본, "" = 옛 모양(그대로) */
export function usePhoto(src?: string, person = false) {
  const full = useContext(V2), v2 = useContext(Blend) || full, [map, setMap] = useState(got), [bad, setBad] = useState("");
  useEffect(() => { if (!v2 || map) return; let a = true; load().then((d) => a && setMap(d)); return () => { a = false; }; }, [v2, map]);
  const tm = src?.match(/\/portrait\/\w+\/(\d+)-/)?.[1];
  if (v2 && src && /\/default\.\w+(\?|$)/.test(src)) return { src: NOBODY, kind: "raw" as const };      // TM 사진 없음(흰 실루엣)
  if (v2 && src && /\/playerimages\//.test(src)) return { src, kind: "cut" as const };
  if (!v2 || !tm) return { src, kind: v2 && src && person ? "raw" as const : "" as const };
  const id = bad !== tm && map?.[tm];
  return id ? { src: `https://images.fotmob.com/image_resources/playerimages/${id}.png`, kind: "cut" as const, onError: () => setBad(tm) } : { src: map ? src : undefined, kind: "raw" as const };
}

export default function Photo({ src, className, ...rest }: ImgHTMLAttributes<HTMLImageElement>) {
  const p = usePhoto(src, true);
  return <img src={p.src} data-ph={p.kind || undefined} className={className} onError={p.onError} {...rest} />;
}
