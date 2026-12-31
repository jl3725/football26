"use client";
import { memo, useEffect, useRef, useState, type DragEvent, type KeyboardEvent as RKey, type MouseEvent as RMouse, type PointerEvent as RPointer, type ReactNode } from "react";
import { lean } from "@/lib/arena/board";
import { FIELD, settle, whyNot, zoneOf, type XY } from "@/lib/arena/shape";
import { slotOvr, type Links } from "@/lib/arena/squad";
import { DIALS, type Tac } from "@/lib/arena/tactics";
import type { Card } from "@/lib/arena/types";
import type { Slot } from "@/lib/xi";
import { FieldGround, XITV } from "../v2/field";
import { PCard } from "./ui";
import a from "./arena.module.css";
import g from "./ground.module.css";

// SQUAD 의 경기장과 벤치 — 카드를 끌어 아무 데나 놓는다. 다른 선수·벤치 위에 놓으면 맞바꾼다.
// 끌지 않고도 된다: 카드를 누른 뒤 잔디를 누르거나, 화살표로 조금씩(Shift 는 크게). 손가락일 때 벤치 카드는 잠깐 누르고 있어야 들린다(그 위에서도 화면이 밀리게).
/** 고른 곳 — 선발 자리(on) 아니면 벤치(off). */
export type At = { on: boolean; i: number };
type Drag = { at: At; /** 카드 가운데 — 경기장 묶음 안의 px */ x: number; y: number; w: number; /** 놓일 자리 */ to: XY | null; /** 맞바꿀 상대 */ hit: At | null };
/** 자리 높이(%) — 골키퍼와 센터백 카드가 겹치지 않게 골키퍼만 조금 내린다. */
const rise = (y: number) => (y > 85 ? 89.5 : y * 0.9 + 3.5), flat = (p: number) => (p - 3.5) / 0.9, sameAt = (p: At | null, q: At | null) => !!p && !!q && p.on === q.on && p.i === q.i;
const Face = memo(PCard), SLIP = 7, HOLD = 220;
/** 역할 구역 — [이름, 왼쪽, 오른쪽, 위, 아래]. 경계는 shape.zoneOf 와 같다. */
const ZONES: [string, number, number, number, number][] = [["LW", 0, 24, 6, 48], ["RW", 76, 100, 6, 48], ["LB", 0, 24, 48, 84], ["RB", 76, 100, 48, 84], ["ST", 24, 76, 6, 25], ["AM", 24, 76, 25, 40], ["CM", 24, 76, 40, 54.5], ["DM", 24, 76, 54.5, 66.5], ["CB", 24, 76, 66.5, 84]];
/** 보이는 자리(전술만큼 기울어진 곳) → 저장하는 자리. */
function under(x: number, y: number, tac: Tac): XY { let p: XY = [x, y]; for (let i = 0; i < 6; i++) { const q = lean({ role: zoneOf(...p), x: p[0], y: p[1] }, tac); p = [p[0] + x - q.x, p[1] + y - q.y]; } return p; }

export default function Ground({ xi, bench, slots, xy, tac, L, sel, onSel, onMove, onSwap, seat }: { xi: (Card | null)[]; bench: (Card | null)[]; slots: Slot[]; xy: XY[]; tac: Tac; L: Links; sel: At | null; onSel: (p: At | null) => void; onMove: (xy: XY[]) => void; onSwap: (p: At, q: At) => void; /** 벤치 여덟 번째 칸(자동 단추) */ seat: ReactNode }) {
  const box = useRef<HTMLDivElement>(null), grass = useRef<HTMLDivElement>(null), seats = useRef<(HTMLElement | null)[]>([]), [drag, setDrag] = useState<Drag | null>(null), [tip, setTip] = useState(""), [near, setNear] = useState<XY[] | null>(null), down = useRef<{ at: At; x: number; y: number; dx: number; dy: number; w: number; id: number; /** 누르고 기다리는 중(손가락 + 벤치) */ wait?: number } | null>(null), live = useRef<Drag | null>(null), quiet = useRef(false), say = useRef(0), late = useRef(0), held = useRef<XY[] | null>(null);
  const now = near ?? xy, S = near ? slots.map((s, i): Slot => (i ? { role: zoneOf(...near[i]), x: near[i][0], y: near[i][1] } : s)) : slots, pos = S.map((s) => lean(s, tac)), tell = (t: string) => { setTip(t); clearTimeout(say.current); say.current = window.setTimeout(() => setTip(""), 2600); };
  const put = (d: Drag | null) => { live.current = d; setDrag(d); }, keep = useRef(onMove); keep.current = onMove;
  useEffect(() => { const el = box.current, stop = (e: TouchEvent) => { if (live.current && e.cancelable) e.preventDefault(); }; el?.addEventListener("touchmove", stop, { passive: false }); return () => el?.removeEventListener("touchmove", stop); }, []);
  useEffect(() => () => { clearTimeout(say.current); clearTimeout(late.current); if (held.current) keep.current(held.current); }, []);
  useEffect(() => { if (!drag) return; const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { drop(); put(null); } }; window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc); }, [drag != null]);   // eslint-disable-line react-hooks/exhaustive-deps
  /** i 번을 그 자리에 — 규칙에 어긋나면 이유만 말하고 그대로. */
  const move = (i: number, to: XY) => { if (!i) { tell("골키퍼 자리 고정"); return; } const next = now.map((p, k): XY => (k === i ? settle(now, i, to) : p)), no = whyNot(next); if (no) tell(`${no} · 원래 자리 유지`); else if (next[i][0] !== now[i][0] || next[i][1] !== now[i][1]) onMove(next); };
  const card = (p: At) => (p.on ? xi[p.i] : bench[p.i]);
  const start = (e: RPointer<HTMLButtonElement>, at: At) => {
    quiet.current = false; if (e.button || !card(at)) return; const el = e.currentTarget, r = el.getBoundingClientRect(), d = { at, x: e.clientX, y: e.clientY, dx: e.clientX - (r.left + r.width / 2), dy: e.clientY - (r.top + r.height / 2), w: r.width, id: e.pointerId } as NonNullable<typeof down.current>;
    if (e.pointerType === "touch" && !at.on) d.wait = window.setTimeout(() => { if (down.current !== d) return; d.wait = undefined; lift(el, d); track(d, d.x, d.y); }, HOLD); down.current = d;
  };
  const lift = (el: HTMLButtonElement, d: { id: number }) => { try { el.setPointerCapture(d.id); } catch { /* 이미 뗀 손가락 */ } quiet.current = true; if (sel) onSel(null); }, drop = () => { clearTimeout(down.current?.wait); down.current = null; };
  const go = (e: RPointer<HTMLButtonElement>) => {
    const d = down.current; if (!d || d.id !== e.pointerId) return; if (!live.current) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < SLIP) return; if (d.wait) { drop(); return; } lift(e.currentTarget, d); } track(d, e.clientX, e.clientY);
  };
  const track = (d: NonNullable<typeof down.current>, px: number, py: number) => {
    const G = grass.current!.getBoundingClientRect(), B = box.current!.getBoundingClientRect(), cx = px - d.dx, cy = py - d.dy, w = G.width * (G.width < 420 ? .18 : .154), h = w * 1.42; let hit: At | null = null, to: XY | null = null;
    seats.current.forEach((el, i) => { const r = el?.getBoundingClientRect(); if (r && cx > r.left && cx < r.right && cy > r.top && cy < r.bottom) hit = { on: false, i }; });
    if (!hit && cx > G.left - 20 && cx < G.right + 20 && cy > G.top - 20 && cy < G.bottom + 20) {
      let low = 1; pos.forEach((p, i) => { if (d.at.on && i === d.at.i) return; const q = Math.hypot((cx - G.left - (p.x / 100) * G.width) / (w * .5), (cy - G.top - (rise(p.y) / 100) * G.height) / (h * .42)); if (q < low) { low = q; hit = { on: true, i }; } });
      if (!hit && d.at.on && d.at.i) to = settle(now, d.at.i, under(((cx - G.left) / G.width) * 100, flat(((cy - G.top) / G.height) * 100), tac));
    }
    if (sameAt(hit, d.at)) hit = null; put({ at: d.at, x: cx - B.left, y: cy - B.top, w: Math.max(w, d.w), to, hit });
  };
  const end = (e: RPointer<HTMLButtonElement>) => { const d = live.current; drop(); put(null); setTimeout(() => { quiet.current = false; }); if (!d || e.type === "pointercancel") return; if (d.hit) { if (!card(d.hit) && d.at.on) tell("빈 벤치 · 선발은 11명 유지"); else onSwap(d.at, d.hit); } else if (d.at.on) { if (d.to) move(d.at.i, d.to); else if (!d.at.i) tell("골키퍼 자리 고정"); } };
  const tap = (at: At) => { if (quiet.current) { quiet.current = false; return; } if (sel && sel.on !== at.on && (card(at) || card(sel))) { onSwap(sel, at); onSel(null); } else onSel(sameAt(sel, at) ? null : at); };
  const lawn = (e: RMouse<HTMLDivElement>) => { if (!sel?.on || (e.target as Element).closest("button")) return; const G = grass.current!.getBoundingClientRect(); move(sel.i, under(((e.clientX - G.left) / G.width) * 100, flat(((e.clientY - G.top) / G.height) * 100), tac)); onSel(null); };
  const nudge = (e: RKey, i: number) => {
    const v = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, XY>)[e.key]; if (!v) return; e.preventDefault(); if (!i) { tell("골키퍼 자리 고정"); return; }
    const by = e.shiftKey ? 6 : 2, from = now[i]; for (let n = 1; n <= 9; n++) { const p: XY = [from[0] + v[0] * by * n, from[1] + v[1] * by * n]; if (p[0] < FIELD.x0 || p[0] > FIELD.x1 || p[1] < FIELD.y0 || p[1] > FIELD.y1) return; const next = now.map((q, k): XY => (k === i ? p : q)), no = whyNot(next); if (no === "선수 간격 부족") continue; if (no) { tell(`${no} · 원래 자리 유지`); return; }
      setNear(next); held.current = next; clearTimeout(late.current); late.current = window.setTimeout(() => { held.current = null; onMove(next); setNear(null); }, 400); return; }
  };
  const hand = (at: At) => ({ onPointerDown: (e: RPointer<HTMLButtonElement>) => start(e, at), onPointerMove: go, onPointerUp: end, onPointerCancel: end, onDragStart: (e: DragEvent) => e.preventDefault(), onContextMenu: (e: RMouse) => { if (down.current) e.preventDefault(); }, onClick: () => tap(at) });
  const mine = drag ? card(drag.at) : null, into = drag?.hit?.on ? S[drag.hit.i].role : drag?.to ? zoneOf(...drag.to) : drag?.at.on && !drag.hit ? S[drag.at.i].role : undefined, zone = drag?.to ? zoneOf(...drag.to) : "", land = drag?.to ? lean({ role: zone, x: drag.to[0], y: drag.to[1] }, tac) : null;
  return (
    <div className={g.field} ref={box} data-drag={drag ? "1" : undefined}>
      <div className={a.grass} ref={grass} onClick={lawn} data-aim={sel?.on ? "1" : undefined}>
        <FieldGround f={XITV} />
        <svg className={a.links} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{L.pairs.filter(([i, j]) => Math.hypot(S[i].x - S[j].x, S[i].y - S[j].y) < 40).map(([i, j, k]) => <line key={`${i}-${j}`} data-k={k} x1={pos[i].x} y1={rise(pos[i].y)} x2={pos[j].x} y2={rise(pos[j].y)} />)}</svg>
        <span className={a.zone} data-n={tac[0]} style={{ height: `${[30, 45, 62][tac[0]]}%` }} aria-hidden="true"><b>압박 {DIALS[0].steps[tac[0]]}</b></span>
        {(drag?.at.on || sel?.on) && <span className={g.zones} data-hot={drag ? "1" : undefined} aria-hidden="true">{ZONES.map(([n, l, r, t, b]) => <i key={n} data-on={zone === n ? "1" : undefined} style={{ left: `${l}%`, width: `${r - l}%`, top: `${rise(t)}%`, height: `${(b - t) * .9}%` }}><b>{n}</b></i>)}</span>}
        {land && <i className={g.land} style={{ left: `${land.x}%`, top: `${rise(land.y)}%` }} aria-hidden="true" />}
        {S.map((s, i) => { const c = xi[i], at = { on: true, i }; return <button key={i} type="button" className={a.slot} data-up={drag && sameAt(drag.at, at) ? "1" : undefined} data-hit={drag && sameAt(drag.hit, at) ? "1" : undefined} style={{ left: `${pos[i].x}%`, top: `${rise(pos[i].y)}%` }} aria-pressed={sameAt(sel, at)} {...hand(at)} onKeyDown={(e) => nudge(e, i)} aria-label={`${s.role} ${c ? `${c.name} ${slotOvr(c, s.role)}` : "빈 자리"}`}>{c ? <Face c={c} v={slotOvr(c, s.role)} role={s.role} quiet /> : <span className={a.hole}>{s.role}</span>}</button>; })}
        <span className={g.tip} role="status" data-on={tip ? "1" : undefined}>{tip}</span>
      </div>
      <ul className={g.bench} aria-label="벤치">{bench.map((c, i) => { const at = { on: false, i }; return <li key={i} ref={(el) => { seats.current[i] = el; }}><button type="button" data-up={drag && sameAt(drag.at, at) ? "1" : undefined} data-hit={drag && sameAt(drag.hit, at) ? "1" : undefined} aria-pressed={sameAt(sel, at)} {...hand(at)} aria-label={`벤치 ${i + 1} ${c ? `${c.pos} ${c.name} ${c.ovr}` : "빈칸"}`}>{c ? <Face c={c} quiet /> : <span className={a.hole}>{i + 1}</span>}</button></li>; })}<li className={g.seat}>{seat}</li></ul>
      {drag && mine && <span className={g.ghost} style={{ left: drag.x, top: drag.y, width: drag.w }} aria-hidden="true"><Face c={mine} v={into ? slotOvr(mine, into) : undefined} role={into} quiet /></span>}
    </div>
  );
}
