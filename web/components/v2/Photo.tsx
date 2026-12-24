"use client";
import { createContext, useContext, useEffect, useState, type ImgHTMLAttributes } from "react";

// 옛 부품의 선수 사진 — 새 모양에서는 TM 네모 사진 대신 같은 선수의 배경 없는 얼굴(FotMob)로 바꿔 그린다.
// 표(TM 번호 → FotMob 번호)는 scripts/build_cutouts.py 의 ids.json. 표에 없는 사람(감독 등)은 흑백 원으로 톤을 맞춘다.
export const V2 = createContext(false);
let ids: Promise<Record<string, number>> | null = null, got: Record<string, number> | null = null;
const load = () => (ids ??= fetch("/cutouts/ids.json").then((r) => (r.ok ? r.json() : {})).catch(() => { ids = null; return {}; }).then((d) => (got = d)));

export default function Photo({ src, className, ...rest }: ImgHTMLAttributes<HTMLImageElement>) {
  const v2 = useContext(V2), [map, setMap] = useState(got), [bad, setBad] = useState("");
  useEffect(() => { if (!v2 || map) return; let a = true; load().then((d) => a && setMap(d)); return () => { a = false; }; }, [v2, map]);
  const tm = src?.match(/\/portrait\/\w+\/(\d+)-/)?.[1];
  if (!v2 || !tm) return <img src={src} className={className} {...rest} />;
  const id = map?.[tm], cut = id && bad !== tm ? `https://images.fotmob.com/image_resources/playerimages/${id}.png` : "";
  return <img src={cut || (map ? src : undefined)} data-ph={cut ? "cut" : "raw"} className={className} onError={() => cut && setBad(tm)} {...rest} />;
}
