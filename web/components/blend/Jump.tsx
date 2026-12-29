"use client";
import { useEffect, useRef, useState } from "react";
import { scrollToWhenReady } from "@/lib/goTab";

/** 길잡이 — 긴 화면을 접지 않고 한 번에 건너뛴다. 지금 보는 구획에 불이 들어온다.
 *  화면에 실제로 있는 구획만, 실제 놓인 순서대로 — 리그마다 없는 구획(쉬는 주의 경기)과 자리를 옮기는 구획(이적시장)이 있다. */
export default function Jump({ items: all, skip = [] }: { items: [string, string, string][]; skip?: string[] }) {
  const first = all[0][0], [at, setAt] = useState(first), [ids, setIds] = useState<string[] | null>(null), want = useRef<string | null>(null);
  const items = ids ? ids.flatMap((id) => all.filter((x) => x[0] === id)) : all.filter(([id]) => !skip.includes(id));
  useEffect(() => {
    let raf = 0;
    const read = () => {
      const es = all.flatMap(([id]) => document.getElementById(id) ?? []).sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
      setIds((old) => { const now = es.map((e) => e.id); return old?.join() === now.join() ? old : now; });
      if (!es.length) return;
      let c = es[0].id; for (const e of es) if (e.getBoundingClientRect().top < window.innerHeight * 0.38) c = e.id;
      // 화면 끝 — 마지막 구획은 짧아 위까지 못 올라온다. 방금 누른 구획이 보이면 그것, 아니면 마지막
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        const w = want.current && document.getElementById(want.current), y = w ? w.getBoundingClientRect().top : -1;
        c = w && y >= 0 && y < window.innerHeight ? w.id : es[es.length - 1].id;
      }
      setAt(c);
    };
    const f = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(read); }, free = () => { want.current = null; };
    f(); window.addEventListener("scroll", f, { passive: true }); window.addEventListener("wheel", free, { passive: true }); window.addEventListener("touchmove", free, { passive: true });
    const ro = new ResizeObserver(f); ro.observe(document.body);          // 늦게 온 자료로 구획이 생기거나 자라면 다시
    return () => { cancelAnimationFrame(raf); ro.disconnect(); window.removeEventListener("scroll", f); window.removeEventListener("wheel", free); window.removeEventListener("touchmove", free); };
  }, [all]);
  const go = (id: string) => {
    want.current = id; document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
    // 부드럽게 내려간 뒤 한 번 더 맞춘다 — 가는 동안 위쪽 구획이 자라면 엉뚱한 데서 멈췄다
    let on = true; const end = () => { if (!on) return; on = false; clearTimeout(t); window.removeEventListener("scrollend", end); if (want.current === id) scrollToWhenReady(id); };
    const t = setTimeout(end, 1300); window.addEventListener("scrollend", end);
  };
  // 폰에서는 이 줄이 가로로 넘친다 — 지금 구획이 잘려 있으면 줄만 옆으로(scrollIntoView 는 페이지까지 움직여 스크롤이 튄다)
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const n = bar.current, a = n?.querySelector<HTMLElement>("[aria-current]");
    if (n && a && n.scrollWidth > n.clientWidth) n.scrollTo({ left: a.offsetLeft - (n.clientWidth - a.offsetWidth) / 2, behavior: "smooth" });
  }, [at, ids]);
  return (
    <nav className="ov2-j" aria-label="이 화면 안에서 이동" ref={bar}>
      {items.map(([id, en, ko]) => <a key={id} href={`#${id}`} aria-current={at === id ? "true" : undefined} onClick={(e) => { e.preventDefault(); go(id); }}><b>{en}</b><span>{ko}</span></a>)}
    </nav>
  );
}
