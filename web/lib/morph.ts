import { flushSync } from "react-dom";
import { tapped } from "./holo";
import { still } from "./motion";

// 화면을 옮길 때 누른 선수의 얼굴(또는 구단 로고)이 다음 화면의 큰 사진으로 이어진다(View Transitions API — 크롬·엣지·사파리 18+).
// 지원하지 않거나 '움직임 줄이기' 설정이면 그냥 바뀐다. 다음 화면이 늦으면 0.6초까지만 기다린다.
type VT = { ready?: Promise<void>; finished?: Promise<void>; updateCallbackDone?: Promise<void> };
type Doc = Document & { startViewTransition?: (cb: () => void | Promise<void>) => VT };
const tag = (e: HTMLElement, v: string) => e.style.setProperty("view-transition-name", v);
const loaded = (sel: string) => { const i = document.querySelector<HTMLImageElement>(sel); return i && (!(i instanceof HTMLImageElement) || (i.complete && i.naturalWidth)) ? i : null; };

export function morph(update: () => void, from: HTMLElement | null, to: string, NAME = "hero-face"): void {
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

const shown = (e: HTMLElement) => { const r = e.getBoundingClientRect(); return r.width > 8 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth; };
const imgs = (e: HTMLElement | null) => [...(e?.matches("img") ? [e as HTMLImageElement] : e?.querySelectorAll("img") ?? [])].filter((i) => i.complete && i.naturalWidth && shown(i));
const CREST = /wappen|teamlogo|\/badges\//i, FACE = /playerimages|\/portrait\/|\/photos\/players|\/cutouts\//i;      // 국기·기사 사진은 둘 다 아니다
/** 누른 것 안의 선수 얼굴 — 둘 이상이면(맞대결 줄 등) 누구인지 알 수 없어 이어 붙이지 않는다. */
export const faceIn = (e: HTMLElement | null): HTMLImageElement | null => { const x = imgs(e).filter((i) => FACE.test(i.src)); return x.length === 1 ? x[0] : null; };
/** 방금 누른 것 안의 구단 로고 — 역시 하나일 때만. */
export const tappedCrest = (): HTMLImageElement | null => { const x = imgs(tapped()).filter((i) => CREST.test(i.src)); return x.length === 1 ? x[0] : null; };

/** 같은 화면 위에 뜨는 창(선수 카드)으로 — 화면을 멈추지 않고 사진 한 장만 날아간다. to 는 그려진 뒤의 사진. */
export function fly(from: HTMLImageElement | null, to: () => HTMLImageElement | null): void {
  if (!from || still() || !from.animate) return;
  const a = from.getBoundingClientRect(), src = from.currentSrc || from.src;
  let n = 0;
  const go = () => {
    const end = to();
    if (!end) { if (n++ < 12) requestAnimationFrame(go); return; }
    // 창이 뜨는 동안의 움직임(살짝 아래·작게)은 빼고 다 뜬 자리로 — offset* 은 변형을 세지 않는다
    const css = getComputedStyle(end), spot = () => { let left = 0, top = 0; for (let e: HTMLElement | null = end; e; e = e.offsetParent as HTMLElement | null) { left += e.offsetLeft + (e === end ? 0 : e.clientLeft); top += e.offsetTop + (e === end ? 0 : e.clientTop); } return { left, top }; }, r = { ...spot(), width: end.offsetWidth, height: end.offsetHeight };
    if (!r.width) return;
    const c = document.createElement("img"); c.src = src; c.alt = ""; c.setAttribute("aria-hidden", "true");
    Object.assign(c.style, { position: "fixed", left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, borderRadius: css.borderRadius, objectFit: css.objectFit, objectPosition: css.objectPosition, background: css.background, zIndex: "99", pointerEvents: "none", transformOrigin: "0 0" });
    document.body.appendChild(c); end.style.visibility = "hidden";
    let fin = false; const k = a.width / r.width, done = () => { fin = true; c.remove(); end.style.visibility = ""; };
    const follow = () => { if (fin) return; const p = spot(); c.style.left = `${p.left}px`; c.style.top = `${p.top}px`; requestAnimationFrame(follow); }; requestAnimationFrame(follow);   // 나는 사이 창이 자라며 자리가 바뀌어도 따라간다
    const run = c.animate([{ transform: `translate(${a.left - r.left}px, ${a.top - r.top}px) scale(${k})` }, { transform: "none" }], { duration: 340, easing: "cubic-bezier(.2,.8,.2,1)" });
    run.onfinish = done; run.oncancel = done; setTimeout(done, 700);
  };
  requestAnimationFrame(go);
}
