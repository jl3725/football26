"use client";
import { createContext, useContext } from "react";
import type { TabKey } from "@/components/TabBar";

/** 같은 팀의 다른 탭으로 — anchor 가 있으면 그 구획까지(화면이 그려지는 동안 기다렸다 맞춘다). */
export type GoTab = (tab: TabKey, anchor?: string) => void;
export const GoTabCtx = createContext<GoTab | null>(null);
export const useGoTab = () => useContext(GoTabCtx);

/** 늦게 그려지는 구획까지 스크롤 — 자료가 들어오며 높이가 바뀌면 다시 맞추고, 사용자가 움직이면 멈춘다. */
export function scrollToWhenReady(id: string, ms = 6000) {
  const t0 = performance.now(); let last = NaN, still = 0, stop = false;
  const off = () => { stop = true; }; for (const e of ["wheel", "touchstart", "keydown", "pointerdown"]) window.addEventListener(e, off, { once: true, passive: true });
  const tick = () => {
    if (stop || performance.now() - t0 > ms) return;
    const el = document.getElementById(id);
    if (el) { const y = Math.round(el.getBoundingClientRect().top + window.scrollY); if (y !== last) { last = y; still = 0; el.scrollIntoView({ block: "start" }); } else if (++still > 12) return; }
    setTimeout(tick, 100);
  };
  tick();
}
