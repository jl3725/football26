"use client";
import { useEffect, useState } from "react";
import ScoutChat from "./ScoutChat";
import { hexA } from "@/lib/ui";
import Bar from "./Bar";
import { ASK_EVENT } from "./MobileNav";

// 전역 AI 어시스턴트 — 우하단 플로팅 버블 → 우측 슬라이드 드로어.
// 어느 탭/팀을 보든 접근(컨텍스트=현재 팀). ScoutChat 은 계속 마운트되어 대화 유지.
export default function ScoutDock({ team, league, accent, onNavigate }:
  { team: string; league: string; accent: string; onNavigate?: (t: string, l?: string) => void }) {
  const [open, setOpen] = useState(false), [seen, setSeen] = useState(false);
  useEffect(() => { if (open) setSeen(true); }, [open]);
  // ⌘K / Ctrl+K 로 토글
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
      if (e.key === "Escape") setOpen(false);
    };
    const ask = () => setOpen(true);
    window.addEventListener("keydown", h); window.addEventListener(ASK_EVENT, ask);
    return () => { window.removeEventListener("keydown", h); window.removeEventListener(ASK_EVENT, ask); };
  }, []);
  const nav = (t: string, l?: string) => { onNavigate?.(t, l); setOpen(false); };
  // 폰에는 버블이 없다 — 우하단 숫자·칩을 가려 아래 메뉴(MobileNav)의 ASK 로 옮겼다(2026-12-28)

  return (
    <>
      {/* 백드롭 */}
      <div onClick={() => setOpen(false)} style={{
        position: "fixed", inset: 0, zIndex: 55, background: "rgba(0,0,0,0.35)",
        opacity: open ? 1 : 0, pointerEvents: open ? "auto" : "none", transition: "opacity .25s",
      }} />

      {/* 드로어 */}
      <aside className="ask-panel" aria-label="Ask Scout" aria-hidden={!open} style={{
        position: "fixed", top: 0, right: 0, bottom: 0, width: "min(430px, 100vw)", zIndex: 58,
        background: "rgba(14,14,20,0.98)", backdropFilter: "blur(10px)",
        borderLeft: `1px solid ${hexA(accent, 0.3)}`, boxShadow: open ? "-10px 0 40px rgba(0,0,0,0.45)" : "none",
        transform: open ? "translateX(0)" : "translateX(103%)", visibility: open ? "visible" : "hidden",
        transition: open ? "transform .26s ease" : "transform .26s ease, visibility 0s .26s",
        display: "flex", flexDirection: "column",
      }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "13px 16px", borderBottom: `1px solid ${hexA(accent, 0.2)}` }}>
          <b style={{ fontSize: "var(--t3)" }}><Bar c={accent} />Ask Scout <span style={{ fontWeight: 400, opacity: 0.5, fontSize: "var(--t1)" }}>· Chief Scout</span></b>
          <button onClick={() => setOpen(false)} title="닫기 (Esc)" style={{
            border: "none", background: hexA("#ffffff", 0.08), color: "inherit", cursor: "pointer",
            width: 28, height: 28, borderRadius: "var(--r0)", fontSize: "var(--t3)" }}>✕</button>
        </div>
        <div style={{ flex: 1, minHeight: 0, padding: "6px 14px calc(14px + env(safe-area-inset-bottom))", display: "flex", flexDirection: "column" }}>
          {(open || seen) && <ScoutChat open={open} team={team} league={league} accent={accent} onNavigate={nav} embedded />}
        </div>
      </aside>

      {/* 플로팅 버블 (FAB) */}
      <button className="dock-fab" data-open={open ? "1" : undefined} onClick={() => setOpen((o) => !o)} title="Ask Scout (⌘K)" aria-label="Ask Scout" style={{
        position: "fixed", right: 10, bottom: 18, zIndex: 60,   // 본문 카드(오른쪽 여백 안)와 겹치지 않는 자리·크기
        width: 46, height: 46, borderRadius: "50%", border: "none", cursor: "pointer",
        background: `linear-gradient(135deg, ${accent}, ${hexA(accent, 0.75)})`, color: "#0a0a0a",
        fontSize: "var(--t5)", fontWeight: 800, boxShadow: `0 6px 18px ${hexA(accent, 0.4)}`,
        transition: "transform .2s, opacity .2s", transform: open ? "scale(0.9)" : "scale(1)",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>{open ? "✕" : (
        <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="#0a0a0a" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
        </svg>
      )}</button>
    </>
  );
}
