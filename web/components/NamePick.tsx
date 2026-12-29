"use client";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import type { DbPlayer } from "@/lib/api";
import { LEAGUE_LIST } from "@/lib/leagues";
import { composing, findClubs, findCoaches, findPlayers, useNames, type ClubHit, type CoachHit, type Names } from "@/lib/search";
import { tier } from "@/lib/ui";
import Photo from "./v2/Photo";

export type Hit = { kind: "player"; p: DbPlayer } | { kind: "coach"; m: CoachHit } | { kind: "club"; c: ClubHit };
const ABBR: Record<string, string> = Object.fromEntries(LEAGUE_LIST.map((l) => [l.key, l.abbr]));
const idOf = (h: Hit) => (h.kind === "player" ? `p${h.p.player}|${h.p.squad}` : h.kind === "coach" ? `m${h.m.name}` : `c${h.c.club}`);

// 이름 고르는 칸 — 선수 비교·FIT CHECK·MANAGER SWAP 이 함께 쓴다. 규칙은 lib/search 한 곳(한글·별칭·순서·띄어쓰기).
// 못 찾으면 빈 채로 두지 않고 말한다. ↑↓ 로 고르고 Enter 로 확정, 한글 조합 중의 Enter 는 받지 않는다.
export default function NamePick({ text, onText, onPick, onBest, where, coaches = false, placeholder, label, className = "", note }: {
  text: string; onText: (s: string) => void; onPick: (h: Hit) => void; onBest?: (h: Hit | null) => void;      // onBest = 지금 글자에 가장 맞는 것(옆의 단추가 쓴다)
  where?: (p: DbPlayer) => boolean; coaches?: boolean; placeholder: string; label: string; className?: string; note?: (h: Hit) => string;
}) {
  const [on, setOn] = useState(false), [open, setOpen] = useState(false), [at, setAt] = useState(0), id = useId(), list = useRef<HTMLDivElement>(null);
  const { ix, fail } = useNames(on), q = useDeferredValue(text.trim());
  const find = (x: Names, t: string): Hit[] => (coaches
    ? [...findCoaches(x, t, 5).map((m) => ({ kind: "coach" as const, m })), ...findClubs(x, t, 6).map((c) => ({ kind: "club" as const, c }))]
    : findPlayers(x, t, 8, where).map((p) => ({ kind: "player" as const, p })));
  const hits = useMemo<Hit[]>(() => (!ix || !q ? [] : find(ix, q)), [ix, q, coaches, where]); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = q.length >= 2 || /[가-힣]/.test(q), what = coaches ? "감독·구단" : "선수";
  useEffect(() => { setAt(0); onBest?.(hits[0] ?? null); }, [hits]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" }); }, [at]);
  const take = (h: Hit) => { setOpen(false); onPick(h); };
  const key = (e: React.KeyboardEvent) => {
    if (composing(e)) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); setOpen(true); setAt((i) => Math.max(0, Math.min(hits.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))); }
    else if (e.key === "Enter") {
      const now = (e.target as HTMLInputElement).value.trim(), h = now === q ? hits[at] : ix && now ? find(ix, now)[0] : undefined;      // 치자마자 누른 Enter — 지금 글자로
      if (h) { e.preventDefault(); take(h); }
    }
    else if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); }
  };
  return (
    <div className={`cmp-pick ${className}`}>
      <input value={text} onChange={(e) => { setOn(true); setOpen(true); onText(e.target.value); }} onFocus={() => setOn(true)} onPointerEnter={() => setOn(true)} onBlur={() => setTimeout(() => setOpen(false), 150)} onKeyDown={key}
        placeholder={placeholder} aria-label={label} role="combobox" aria-expanded={open && ready} aria-controls={id} aria-autocomplete="list" autoComplete="off" spellCheck={false} />
      {open && ready && (
        <div className="cmp-pick-list" role="listbox" id={id} ref={list} onMouseDown={(e) => e.preventDefault()}>
          {!ix ? <p>{fail ? `${what} 목록 응답 없음` : `${what} 목록 불러오는 중`}</p> : !hits.length ? <p>‘{q}’ 일치 {what} 없음 · 수록 {LEAGUE_LIST.length}개 리그</p> : hits.map((h, i) => {
            const say = note?.(h), sub = h.kind === "player" ? `${h.p.squad} · ${ABBR[h.p.league] || h.p.league} · ${h.p.pos}` : h.kind === "coach" ? `감독 · ${h.m.club}` : `구단 · ${ABBR[h.c.league] || h.c.league}`;
            return (
              <button type="button" key={idOf(h)} role="option" aria-selected={i === at} onMouseEnter={() => setAt(i)} onClick={() => take(h)}>
                {h.kind === "player" && h.p.photo ? <Photo src={h.p.photo} alt="" /> : h.kind === "club" && h.c.logo ? <img src={h.c.logo} alt="" data-crest="" /> : <i className="cmp-pick-ph" />}
                <span><b>{h.kind === "player" ? h.p.player : h.kind === "coach" ? h.m.name : h.c.club}</b><em>{say ? `${say} · ${sub}` : sub}</em></span>
                {h.kind === "player" ? <b style={{ color: tier(h.p.ovr).light }}>{h.p.ovr}</b> : <i />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
