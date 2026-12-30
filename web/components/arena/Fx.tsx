"use client";
import { useEffect, useRef, type RefObject } from "react";
import { still } from "@/lib/motion";
import { mountFx, type FxKind } from "@/lib/arena/fx";
import { play } from "@/lib/arena/sfx";
import p from "./pack.module.css";

export { FX_IN, type FxKind } from "@/lib/arena/fx";
/** 카드 공개의 빛 — 부모(position: relative)를 가득 채우고 card 의 자리에 맞춘다. 움직임 줄이기 설정이면 그리지 않는다. */
export default function Fx({ kind, card }: { kind: FxKind; card: RefObject<HTMLElement> }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const host = ref.current; if (!host) return;
    const s = setTimeout(() => play(kind), 0); if (still()) return () => clearTimeout(s);
    // 캔버스는 틀 때마다 새로 — 한 번 놓아 준 WebGL 은 같은 캔버스에서 다시 열 수 없다
    const c = document.createElement("canvas"); host.append(c); c.addEventListener("webglcontextlost", () => c.remove());
    const stop = mountFx(c, kind, () => { const r = card.current?.getBoundingClientRect(), o = c.getBoundingClientRect(), w = card.current?.offsetWidth ?? 2, h = card.current?.offsetHeight ?? 2; return r ? { x: r.left + r.width / 2 - o.left - w / 2, y: r.top + r.height / 2 - o.top - h / 2, w, h } : { x: o.width / 2, y: o.height / 2, w, h }; });
    return () => { clearTimeout(s); stop(); c.remove(); };
  }, [kind, card]);
  return <span ref={ref} className={p.fx} aria-hidden="true" />;
}
