"use client";
import { useEffect, useState, type ComponentType } from "react";

type Load<P> = () => Promise<{ default: ComponentType<P> }>;
/** 보고 있는 동안 새 판이 배포되면 옛 파일이 사라진다 — 한 번은 새로 고쳐 새 판으로(주소에 화면이 남아 있어 그 자리로 돌아온다). */
const again = (): boolean => {
  try { const at = Number(sessionStorage.getItem("view-again") ?? 0); if (Date.now() - at < 60_000) return false; sessionStorage.setItem("view-again", String(Date.now())); } catch { return false; }
  window.location.reload(); return true;
};
/** 화면별로 코드를 나눠 받되, 이미 받은 화면은 그 자리에서 바로 그린다.
 *  next/dynamic(React.lazy)은 받아 둔 화면도 첫 번은 뼈대를 한 번 그리고 0.3초 뒤에야 바꿔서, 탭을 처음 열 때마다 늦어 보였다(2026-12-28 측정 317ms). */
export function view<P extends object>(load: Load<P>, Wait: ComponentType) {
  let C: ComponentType<P> | null = null, p: Promise<void> | null = null;
  const get = () => (p ??= load().then((m) => { C = m.default; }, (e) => { p = null; throw e; }));
  function View(props: P) {
    const [err, setErr] = useState<unknown>(null), [, draw] = useState(0);
    useEffect(() => { if (C) return; let a = true; get().then(() => a && draw(1), (e) => { if (a && !again()) setErr(e); }); return () => { a = false; }; }, []);
    if (err) throw err;                                   // 새로 고쳐도 못 받으면 예전처럼 오류 화면으로
    return C ? <C {...props} /> : <Wait />;
  }
  return Object.assign(View, { preload: () => get().catch(() => {}) });
}
