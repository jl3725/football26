"use client";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";
import { fmtEur, type DbPlayer } from "@/lib/api";
import { composing, findClubs, findPlayers, queryOf, useNames, type ClubHit } from "@/lib/search";
import { hexA, tier } from "@/lib/ui";
import Icon from "./Icon";
import { LEAGUE_LIST } from "@/lib/leagues";
import Photo from "./v2/Photo";

/** 휴대폰 아래 메뉴의 SEARCH — 검색창을 바로 연다(예전엔 흐린 막대만 떠서 한 번 더 눌러야 했다). */
export const FIND_EVENT = "scout:find";
type Item = { kind: "club"; c: ClubHit } | { kind: "player"; p: DbPlayer };

const LEAGUE_ABBR: Record<string, string> = Object.fromEntries(LEAGUE_LIST.map((l) => [l.key, l.abbr]));
const kbd: React.CSSProperties = {
  fontFamily: "inherit", fontSize: "var(--t1)", border: "1px solid rgba(255,255,255,0.18)",
  borderRadius: "var(--rx)", padding: "1px 5px", marginRight: 2, lineHeight: 1.5,
};

// FM식 전역 검색 — ⌘/Ctrl+/ 또는 클릭으로 커맨드 팔레트를 열어 전 리그 선수·구단 조회.
export default function GlobalSearch({ accent, onPickPlayer, onPickTeam }: {
  accent: string;
  onPickPlayer: (club: string, league: string, player: string) => void;
  onPickTeam: (club: string, league: string) => void;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);   // 등장 애니메이션
  const [active, setActive] = useState(0), held = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const rowRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // 전 리그 선수 DB(원본 1.3MB)는 검색하려 할 때만 — 예전엔 모든 화면이 열릴 때마다 받았다(2026-10-22 성능 점검).
  // 트리거에 마우스를 올리거나 포커스·터치하면 미리 받기 시작해 팔레트가 열릴 땐 대개 이미 와 있다.
  const [want, setWant] = useState(false);
  const { ix, fail } = useNames(open || want), loading = !ix && !fail;      // 이름 견주는 규칙은 lib/search 한 곳

  useEffect(() => {
    if (open) {
      const id = requestAnimationFrame(() => { setShown(true); inputRef.current?.focus(); });
      return () => cancelAnimationFrame(id);
    }
    setShown(false);
  }, [open]);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const at = e.target as HTMLElement | null, typing = !!at?.closest?.("input, textarea, select, [contenteditable=true]");
      if (e.key === "/" && (e.metaKey || e.ctrlKey || !typing)) { e.preventDefault(); setOpen(true); }
      if (e.key === "Escape") setOpen(false);
    };
    // 누른 그 순간에 글자 칸까지 초점 — 아이폰은 손가락이 닿은 동안의 focus() 에만 자판을 띄운다
    const find = () => { flushSync(() => setOpen(true)); inputRef.current?.focus(); };
    window.addEventListener("keydown", h); window.addEventListener(FIND_EVENT, find);
    return () => { window.removeEventListener("keydown", h); window.removeEventListener(FIND_EVENT, find); };
  }, []);

  const close = () => { setOpen(false); setQ(""); };

  const s = useDeferredValue(q.trim()), short = !queryOf(s).ok;
  const suggestions = useMemo(() => (ix ? ix.players.map((x) => x.p).sort((a, b) => b.ovr - a.ovr).slice(0, 7) : []), [ix]);
  const best = (t: string): Item | undefined => { if (!ix || !queryOf(t).ok) return undefined; const c = findClubs(ix, t)[0], p = c ? undefined : findPlayers(ix, t)[0]; return c ? { kind: "club", c } : p && { kind: "player", p }; };
  const { pRes, cRes } = useMemo(() => (ix && !short ? { pRes: findPlayers(ix, s), cRes: findClubs(ix, s) } : { pRes: [] as DbPlayer[], cRes: [] as ClubHit[] }), [s, short, ix]);

  const items: Item[] = useMemo(() => (
    short
      ? suggestions.map((p) => ({ kind: "player" as const, p }))
      : [...cRes.map((c) => ({ kind: "club" as const, c })), ...pRes.map((p) => ({ kind: "player" as const, p }))]
  ), [short, suggestions, cRes, pRes]);

  useEffect(() => { setActive(0); held.current = false; }, [q]);
  useEffect(() => { if (!ix || !held.current) return; held.current = false; const it = best(q.trim()); if (open && it) pick(it); }, [ix]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { rowRefs.current[active]?.scrollIntoView({ block: "nearest" }); }, [active]);

  const pick = (it: Item) => {
    if (it.kind === "club") onPickTeam(it.c.club, it.c.league);
    else onPickPlayer(it.p.squad, it.p.league, it.p.player);
    close();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (composing(e)) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(i + 1, items.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter") {                       // 치자마자 누르면 목록이 아직 앞 글자의 것 — 지금 글자로 다시 찾는다(추천 첫 줄 홀란이 열렸다)
      e.preventDefault(); const now = (e.target as HTMLInputElement).value.trim();
      if (!ix) { held.current = true; return; }        // 이름표가 아직 — 도착하면 그때 연다
      const it = now === s ? items[active] : best(now); if (it) pick(it);
    }
  };

  let idx = -1;
  const PlayerRow = (p: DbPlayer, i: number) => {
    const t = tier(p.ovr);
    const on = i === active;
    return (
      <button className={on ? "gs-row on" : "gs-row"} key={`p-${p.player}-${p.squad}`} ref={(el) => { rowRefs.current[i] = el; }}
        onMouseEnter={() => setActive(i)} onMouseDown={() => pick({ kind: "player", p })}
        style={{ display: "flex", alignItems: "center", gap: 13, width: "100%", padding: "10px 12px",
          border: "none", background: on ? hexA(accent, 0.15) : "transparent", color: "inherit",
          cursor: "pointer", borderRadius: "var(--r1)", textAlign: "left",
          boxShadow: on ? `inset 3px 0 0 ${accent}` : "none", transition: "background .1s" }}>
        {p.photo
          ? <Photo src={p.photo} alt="" style={{ width: 38, height: 38, borderRadius: "50%", objectFit: "cover", border: `1.5px solid ${on ? hexA(accent, 0.6) : hexA("#fff", 0.12)}` }} />
          : <span style={{ width: 38, height: 38, borderRadius: "50%", background: hexA("#fff", 0.06), display: "inline-block" }} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: "var(--t3)", fontWeight: 600, display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap", overflow: "hidden" }}>
            {p.player}
            {p.big_match && <span title="빅매치 검증" style={{ color: "#f4cf5e", fontSize: "var(--t1)" }}>◆</span>}
          </div>
          <div style={{ fontSize: "var(--t1)", opacity: 0.55, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: 1 }}>
            {p.squad} · {p.pos}{p.age ? ` · ${p.age}세` : ""}{p.nationality ? ` · ${p.nationality}` : ""} · {fmtEur(p.value_eur)}
          </div>
        </div>
        {p.role && <span className="gs-role" style={{ fontSize: "var(--t1)", padding: "2px 7px", borderRadius: "var(--r0)", background: hexA("#fff", 0.07), opacity: 0.75, whiteSpace: "nowrap" }}>{p.role}</span>}
        <span className="gs-ovr" title={`OVR ${p.ovr} · ${t.ko}`} style={{ minWidth: 34, textAlign: "center", fontSize: "var(--t3)", fontWeight: 800, color: t.light,
          padding: "4px 7px", borderRadius: "var(--r0)", background: hexA(t.deep, 0.3), border: `1px solid ${hexA(t.light, 0.4)}` }}>{p.ovr}</span>
      </button>
    );
  };
  const ClubRow = (c: ClubHit, i: number) => {
    const on = i === active;
    return (
      <button className={on ? "gs-row on" : "gs-row"} key={`c-${c.club}`} ref={(el) => { rowRefs.current[i] = el; }}
        onMouseEnter={() => setActive(i)} onMouseDown={() => pick({ kind: "club", c })}
        style={{ display: "flex", alignItems: "center", gap: 13, width: "100%", padding: "10px 12px",
          border: "none", background: on ? hexA(accent, 0.15) : "transparent", color: "inherit",
          cursor: "pointer", borderRadius: "var(--r1)", textAlign: "left",
          boxShadow: on ? `inset 3px 0 0 ${accent}` : "none", transition: "background .1s" }}>
        {c.logo ? <img src={c.logo} alt="" style={{ width: 32, height: 32, objectFit: "contain" }} /> : <span style={{ width: 32 }} />}
        <span style={{ fontSize: "var(--t3)", fontWeight: 600 }}>{c.club}</span>
        <span style={{ fontSize: "var(--t1)", opacity: 0.6, marginLeft: "auto", padding: "3px 9px", borderRadius: "var(--r0)", background: hexA("#fff", 0.07) }}>
          {LEAGUE_ABBR[c.league] || c.league}
        </span>
      </button>
    );
  };

  return (
    <>
      {/* 트리거 (상단바 자리) */}
      <button className="global-search-trigger" onClick={() => setOpen(true)}
        onFocus={() => setWant(true)} onTouchStart={() => setWant(true)} onPointerEnter={() => setWant(true)}
        style={{ display: "flex", alignItems: "center", gap: 9, width: "100%", margin: "0 0 4px",
          padding: "9px 14px", borderRadius: "var(--r1)", cursor: "text", textAlign: "left",
          background: hexA("#ffffff", 0.05), border: `1px solid ${hexA("#ffffff", 0.1)}`, color: "inherit",
          transition: "all .15s" }}
        onMouseEnter={(e) => { e.currentTarget.style.borderColor = hexA(accent, 0.35); e.currentTarget.style.background = hexA(accent, 0.05); }}
        onMouseLeave={(e) => { e.currentTarget.style.borderColor = hexA("#ffffff", 0.1); e.currentTarget.style.background = hexA("#ffffff", 0.05); }}>
        <Icon name="search" size={16} color={hexA("#ffffff", 0.5)} />
        <span style={{ flex: 1, fontSize: "var(--t2)", opacity: 0.5 }}>선수 · 구단 검색</span>
        <kbd style={{ ...kbd, opacity: 0.4 }}>⌘/</kbd>
      </button>

      {/* 커맨드 팔레트 오버레이 */}
      {open && createPortal(
        <div className="command-overlay" onMouseDown={close}
          style={{ position: "fixed", inset: 0, zIndex: 100, display: "flex", justifyContent: "center", alignItems: "flex-start",
            paddingTop: "11vh", background: hexA("#05060a", shown ? 0.62 : 0),
            backdropFilter: shown ? "blur(7px)" : "blur(0px)", WebkitBackdropFilter: shown ? "blur(7px)" : "blur(0px)",
            transition: "background .2s, backdrop-filter .2s" }}>
          <div className="command-palette" onMouseDown={(e) => e.stopPropagation()}
            style={{ width: "min(600px, 92vw)", background: "rgba(15,16,23,0.985)", borderRadius: "var(--r1)",
              border: `1px solid ${hexA(accent, 0.3)}`, boxShadow: `0 24px 80px rgba(0,0,0,0.6), 0 0 0 1px ${hexA(accent, 0.08)}`,
              overflow: "hidden", opacity: shown ? 1 : 0,
              transform: shown ? "translateY(0) scale(1)" : "translateY(-10px) scale(0.97)",
              transition: "opacity .2s, transform .2s cubic-bezier(.2,.8,.2,1)" }}>
            {/* 입력 */}
            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "16px 20px",
              borderBottom: `1px solid ${hexA("#fff", 0.07)}`, background: `linear-gradient(90deg, ${hexA(accent, 0.08)}, transparent)` }}>
              <Icon name="search" size={19} color={accent} />
              <input ref={inputRef} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
                placeholder="선수 · 구단 검색"
                style={{ flex: 1, border: "none", outline: "none", background: "transparent", color: "inherit", fontSize: "var(--t4)", fontWeight: 500 }} />
              {q
                ? <button onMouseDown={(e) => { e.preventDefault(); setQ(""); inputRef.current?.focus(); }}
                    style={{ border: "none", background: hexA("#fff", 0.08), color: "inherit", opacity: 0.6, cursor: "pointer",
                      fontSize: "var(--t1)", borderRadius: "var(--r0)", width: 22, height: 22, padding: 0 }}>✕</button>
                : <kbd style={kbd}>esc</kbd>}
            </div>

            {/* 결과 */}
            <div style={{ maxHeight: "52vh", overflowY: "auto", padding: 8 }}>
              {loading && (
                <div style={{ padding: "26px 12px", fontSize: "var(--t2)", opacity: 0.5, textAlign: "center" }}>전 리그 선수 불러오는 중…</div>
              )}
              {fail && !ix && <div style={{ padding: "26px 12px", fontSize: "var(--t2)", opacity: 0.6, textAlign: "center" }}>선수 목록 응답 없음</div>}
              {ix && !short && items.length === 0 && (
                <div style={{ padding: "34px 12px", fontSize: "var(--t2)", opacity: 0.5, textAlign: "center" }}>
                  <div style={{ fontSize: "var(--t6)", opacity: 0.35, marginBottom: 8 }}>⌕</div>
                  ‘{q}’ 일치 선수·구단 없음 · 수록 {LEAGUE_LIST.length}개 리그
                </div>
              )}
              {short && (
                <div style={{ fontSize: "var(--t1)", opacity: 0.4, padding: "6px 12px 4px", textTransform: "uppercase", letterSpacing: 0.7, fontWeight: 700 }}>추천 · OVR 높은 순</div>
              )}
              {short && items.map((it) => { idx++; return it.kind === "player" ? PlayerRow(it.p, idx) : null; })}

              {!short && cRes.length > 0 && <div style={{ fontSize: "var(--t1)", opacity: 0.4, padding: "6px 12px 4px", textTransform: "uppercase", letterSpacing: 0.7, fontWeight: 700 }}>구단 {cRes.length}</div>}
              {!short && cRes.map((c) => { idx++; return ClubRow(c, idx); })}
              {!short && pRes.length > 0 && <div style={{ fontSize: "var(--t1)", opacity: 0.4, padding: "10px 12px 4px", textTransform: "uppercase", letterSpacing: 0.7, fontWeight: 700 }}>선수 {pRes.length}</div>}
              {!short && pRes.map((p) => { idx++; return PlayerRow(p, idx); })}
            </div>

            {/* 푸터 */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "9px 16px",
              borderTop: `1px solid ${hexA("#fff", 0.07)}`, fontSize: "var(--t1)", opacity: 0.5 }}>
              <span style={{ display: "flex", gap: 13 }}>
                <span><kbd style={kbd}>↑</kbd><kbd style={kbd}>↓</kbd> 이동</span>
                <span><kbd style={kbd}>↵</kbd> 선택</span>
              </span>
              <span style={{ opacity: 0.7 }}>{short ? "전 리그" : `${cRes.length + pRes.length} 결과`}</span>
            </div>
          </div>
        </div>, document.body)}
    </>
  );
}
