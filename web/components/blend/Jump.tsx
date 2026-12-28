"use client";
import { useEffect, useRef, useState } from "react";

/** 길잡이 — 긴 화면을 접지 않고 한 번에 건너뛴다. 지금 보는 구획에 불이 들어온다. */
export default function Jump({ items: all, skip = [] }: { items: [string, string, string][]; skip?: string[] }) {
  const first = all[0][0], [at, setAt] = useState(first), items = all.filter(([id]) => !skip.includes(id));
  useEffect(() => {
    let raf = 0;
    const f = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { let c = first; for (const [id] of all) { const e = document.getElementById(id); if (e && e.getBoundingClientRect().top < window.innerHeight * 0.38) c = id; } setAt(c); }); };
    f(); window.addEventListener("scroll", f, { passive: true }); return () => { cancelAnimationFrame(raf); window.removeEventListener("scroll", f); };
  }, [all, first]);
  // 폰에서는 이 줄이 가로로 넘친다 — 지금 구획이 잘려 있으면 줄만 옆으로(scrollIntoView 는 페이지까지 움직여 스크롤이 튄다)
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    const n = bar.current, a = n?.querySelector<HTMLElement>("[aria-current]");
    if (n && a && n.scrollWidth > n.clientWidth) n.scrollTo({ left: a.offsetLeft - (n.clientWidth - a.offsetWidth) / 2, behavior: "smooth" });
  }, [at]);
  return (
    <nav className="ov2-j" aria-label="이 화면 안에서 이동" ref={bar}>
      {items.map(([id, en, ko]) => <a key={id} href={`#${id}`} aria-current={at === id ? "true" : undefined} onClick={(e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" }); }}><b>{en}</b><span>{ko}</span></a>)}
    </nav>
  );
}
