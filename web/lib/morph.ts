import { flushSync } from "react-dom";

// 화면을 옮길 때 누른 선수의 얼굴이 다음 화면의 큰 사진으로 이어진다(View Transitions API — 크롬·엣지·사파리 18+).
// 지원하지 않거나 '움직임 줄이기' 설정이면 그냥 바뀐다. 다음 화면이 늦으면 0.6초까지만 기다린다.
type VT = { ready?: Promise<void>; finished?: Promise<void>; updateCallbackDone?: Promise<void> };
type Doc = Document & { startViewTransition?: (cb: () => void | Promise<void>) => VT };
const NAME = "hero-face";
const tag = (e: HTMLElement, v: string) => e.style.setProperty("view-transition-name", v);
const loaded = (sel: string) => { const i = document.querySelector<HTMLImageElement>(sel); return i && (!(i instanceof HTMLImageElement) || (i.complete && i.naturalWidth)) ? i : null; };

export function morph(update: () => void, from: HTMLElement | null, to: string): void {
  const d = document as Doc;
  if (!d.startViewTransition || !from || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { update(); return; }
  document.querySelectorAll<HTMLElement>(to).forEach((e) => { if (e !== from) tag(e, ""); });
  tag(from, NAME);
  let end: HTMLElement | null = null;
  const vt = d.startViewTransition(async () => {
    tag(from, "");
    flushSync(update);
    for (let i = 0; i < 24 && !(end = loaded(to)); i++) await new Promise((r) => setTimeout(r, 25));
    if (end) { tag(end, NAME); end.style.setProperty("view-transition-class", end.dataset.hero ?? ""); }
  });
  for (const p of [vt.ready, vt.updateCallbackDone]) p?.catch(() => {});             // 빠르게 연달아 누르면 앞 전환은 건너뛴다(정상)
  vt.finished?.catch(() => {}).finally(() => { if (end) tag(end, ""); });
}
