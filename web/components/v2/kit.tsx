"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ovrBand, type Meaning } from "@/lib/meaning";
import { surname } from "@/lib/names";
import { bigPhoto } from "../player/format";
import k from "./kit.module.css";

// v2 공용 부품 — 첫눈에 읽히는 것(얼굴·등급 색)과, 필요할 때만 펴는 것(접는 줄).

/** OVR 등급 칸 — 색은 OVR GUIDE 와 같은 띠. */
export function Grade({ v, big }: { v?: number | null; big?: boolean }) {
  const b = v == null ? null : ovrBand(v);
  return <b className={k.grade} data-big={big ? "1" : undefined} style={b ? { background: b.c } : undefined} title={b ? `OVR ${v} · ${b.ko}` : undefined}>{v ?? "—"}</b>;
}

/** 선수 사진 — 없거나 못 받으면 성 두 글자. */
export function Shot({ src, name, big }: { src?: string | null; name: string; big?: boolean }) {
  const [step, setStep] = useState(big ? 0 : 1);                  // 0 큰 사진 → 1 원래 주소 → 2 글자
  useEffect(() => setStep(big ? 0 : 1), [src, big]);
  return <span className={k.shot}>{src && step < 2 ? <img src={step ? src : bigPhoto(src)} alt="" loading="lazy" onError={() => setStep((x) => x + 1)} /> : <i>{surname(name).slice(0, 2)}</i>}</span>;
}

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
