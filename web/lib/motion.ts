"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export const still = () => typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// 화면에 들어온 목록에 data-in 을 붙인다 — 막대가 그때 자란다(CSS). 붙기 전에도 막대는 실제 길이 그대로라,
// 멈춘 화면·캡처·움직임 줄이기 설정에서 값이 틀리게 보이는 일이 없다.
const io = typeof window !== "undefined" && "IntersectionObserver" in window
  ? new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { (e.target as HTMLElement).dataset.in = "1"; io?.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" }) : null;
export const seen = (e: Element | null) => { if (e) io?.observe(e); };

/** 0 → n 을 시간에 따라 흐르게 — 승점 경쟁을 라운드 순서로 되돌려 본다. v 가 null 이면 멈춘 상태(완성된 그림). 처음 보일 때 한 번 자동. */
export function useRun<T extends Element>(n: number, sec = 5) {
  const ref = useRef<T>(null), raf = useRef(0), did = useRef(false), [v, setV] = useState<number | null>(null);
  const stop = useCallback(() => { cancelAnimationFrame(raf.current); setV(null); }, []);
  const play = useCallback((s = sec) => {
    cancelAnimationFrame(raf.current); if (n < 2) return;
    const t0 = performance.now();
    const tick = (now: number) => { const k = (now - t0) / (s * 1000); if (k >= 1) { setV(null); return; } setV(Math.max(0, k) * n); raf.current = requestAnimationFrame(tick); };
    raf.current = requestAnimationFrame(tick);
  }, [n, sec]);
  useEffect(() => {
    const e = ref.current; if (!e || did.current || n < 2 || still() || !("IntersectionObserver" in window)) return;
    const o = new IntersectionObserver(([x]) => { if (x.isIntersecting) { o.disconnect(); did.current = true; play(sec / 2); } }, { threshold: 0.45 });
    o.observe(e); return () => o.disconnect();
  }, [n, sec, play]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  return { ref, v, play, stop };
}
/** 라운드 사이 값(직선 보간). */
export const along = (xs: number[], v: number) => { const i = Math.max(0, Math.min(xs.length - 1, Math.floor(v))), a = xs[i] ?? 0, b = xs[Math.min(xs.length - 1, i + 1)] ?? a; return a + (b - a) * Math.min(1, Math.max(0, v - i)); };
