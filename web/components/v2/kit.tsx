"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useCutouts } from "@/lib/cutouts";
import { ovrBand, type Meaning } from "@/lib/meaning";
import { surname } from "@/lib/names";
import k from "./kit.module.css";

// v2 공용 부품 — 첫눈에 읽히는 것(얼굴·등급 색)과, 필요할 때만 펴는 것(접는 줄).

/** OVR 숫자 — 색은 OVR GUIDE 와 같은 띠. */
export function Ovr({ v }: { v?: number | null }) {
  const b = v == null ? null : ovrBand(v);
  return <b className={k.ovr} style={b ? { color: b.c } : undefined} title={b ? `OVR ${v} · ${b.ko}` : undefined}>{v ?? "—"}</b>;
}

/** 얼굴 표식 — 배경 없는 사진이 원 위로 살짝 나온다. 사진이 없으면 성 두 글자(배경이 제각각인 사진은 쓰지 않는다). */
export function Face({ club, name, league, color, size = 40 }: { club: string; name: string; league?: string | null; color?: string; size?: number }) {
  const cut = useCutouts(league)(club, name), [bad, setBad] = useState("");
  const src = cut?.head && cut.head !== bad ? cut.head : "";
  return (
    <span className={k.face} style={{ "--d": `${size}px`, ...(color ? { "--club": color } : {}) } as CSSProperties} aria-hidden="true">
      {src ? <span><img src={src} alt="" loading="lazy" onError={() => setBad(src)} /></span> : cut !== undefined && <i>{surname(name).slice(0, 2)}</i>}
    </span>
  );
}

/** 구단 문장 — 네모 바탕 대신 문장 모양을 따라 흰 테두리(남색·검정 문장도 어두운 바탕에서 보인다). */
export const Badge = ({ src, size }: { src?: string; size: number }) => (src ? <img className={k.badge} src={src} alt="" width={size} height={size} style={{ width: size, height: size }} /> : null);

/** 문장 테두리 필터 — 원본 투명 부분의 옅은 잡티(투명도 1%)를 지운 뒤 모양을 1px 넓혀 흰색으로 깐다. 화면에 한 번만 둔다. */
export const CrestFilter = () => (
  <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true"><filter id="crest" x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
    <feComponentTransfer in="SourceGraphic" result="a"><feFuncA type="linear" slope="1.25" intercept="-.15" /></feComponentTransfer>
    <feMorphology in="a" operator="dilate" radius="1" result="d" /><feColorMatrix in="d" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0" result="w" />
    <feMerge><feMergeNode in="w" /><feMergeNode in="a" /></feMerge></filter></svg>
);

/** 뜻 한 마디 — 색 점 + 단어. */
export const Mean = ({ m, children }: { m: Meaning; children?: ReactNode }) => <span className={k.mean} data-tone={m.tone}>{children}{m.label}</span>;

/** 접는 줄 — 닫혀 있어도 답 한 줄은 보인다. 안쪽은 처음 펼 때 만든다. */
export function Fold({ id, title, ko, answer, children }: { id: string; title: string; ko: string; answer?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false), [seen, setSeen] = useState(false);
  return (
    <section className={k.fold} data-open={open ? "1" : undefined}>
      <h3><button type="button" id={`f-${id}`} aria-expanded={open} aria-controls={`fb-${id}`} onClick={() => { setOpen((x) => !x); setSeen(true); }}>
        <b>{title} <i>{ko}</i></b><span>{answer}</span><u aria-hidden="true" /></button></h3>
      <div id={`fb-${id}`} role="region" aria-labelledby={`f-${id}`} hidden={!open}>{seen && children}</div>
    </section>
  );
}

export function useWidth<T extends HTMLElement>(first = 560) {
  const ref = useRef<T>(null), [w, setW] = useState(first);
  useEffect(() => {
    const el = ref.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}
