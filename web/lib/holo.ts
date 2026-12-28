import { still } from "./motion";

// 선수 카드의 빛 — 마우스가 지나가는 카드 하나만 기울고 빛난다. 카드마다 듣지 않고 문서에서 한 번만 듣는다(카드가 수백 장이어도 같다).
// 값은 CSS 변수로만 넘긴다: --hx·--hy = 빛의 자리(0~1), --lit = 켜진 정도. 그리는 일은 app/holo.css.
let last: HTMLElement | null = null;
/** 방금 누른 것 — 화면을 옮길 때 그 안의 구단 로고를 다음 화면 머리글로 이어 붙이는 데 쓴다. */
export const tapped = (): HTMLElement | null => (last?.isConnected ? last : null);

const off = (e: HTMLElement) => { for (const v of ["--hx", "--hy", "--lit"]) e.style.removeProperty(v); delete e.dataset.lit; };

/** 빛이 한 번 지나간다 — 손가락으로는 '올려 두기'가 없으니 고른 순간에. */
export function sweep(e: HTMLElement | null): void {
  if (!e || still()) return;
  e.removeAttribute("data-sweep"); void e.offsetWidth; e.setAttribute("data-sweep", "1");
  e.addEventListener("animationend", () => e.removeAttribute("data-sweep"), { once: true });
}

export function mountHolo(): () => void {
  let on: HTMLElement | null = null, raf = 0;
  const move = (ev: PointerEvent) => {
    const e = ev.pointerType === "mouse" || ev.pointerType === "pen" ? (ev.target as Element | null)?.closest?.<HTMLElement>("[data-holo]") ?? null : null;
    if (e !== on) { if (on) off(on); on = e; }
    if (!e || still()) return;
    const { clientX: x, clientY: y } = ev;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const r = e.getBoundingClientRect(); if (!r.width) return;
      e.dataset.lit = "1"; e.style.setProperty("--lit", "1");
      e.style.setProperty("--hx", Math.min(1, Math.max(0, (x - r.left) / r.width)).toFixed(3)); e.style.setProperty("--hy", Math.min(1, Math.max(0, (y - r.top) / r.height)).toFixed(3));
    });
  };
  const leave = () => { cancelAnimationFrame(raf); if (on) off(on); on = null; };
  const click = (ev: MouseEvent) => {
    last = (ev.target as Element | null)?.closest?.<HTMLElement>("button,a,[role=button],li,tr") ?? null;
    if ((ev as PointerEvent).pointerType === "touch") sweep((ev.target as Element | null)?.closest?.<HTMLElement>("[data-holo]") ?? null);
  };
  document.addEventListener("pointermove", move, { passive: true });
  document.documentElement.addEventListener("pointerleave", leave);
  document.addEventListener("click", click, true);
  return () => { document.removeEventListener("pointermove", move); document.documentElement.removeEventListener("pointerleave", leave); document.removeEventListener("click", click, true); cancelAnimationFrame(raf); };
}
