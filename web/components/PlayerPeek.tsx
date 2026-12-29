"use client";
// 전역 PlayerPeek — 화면 어디서든 선수 이름/토큰/칩 클릭 → 미니 프로필 팝오버.
// 데이터: getDatabase() 세션 캐시로 즉시 표시 → getPlayerDetail 로 G/A·계약·시장가 추이 보강.
import { faceIn, fly, morph } from "@/lib/morph";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import FormPair, { RecentStrip, fmToSs } from "./FormPair";
import { compEn, lgEn } from "@/lib/match";
import { COMP_COLOR } from "./SeasonLog";
import {
  ahead, foldName, getDatabase, getPlayerDetail, getPlayers, fmtEur, activeLeague,
  type DbPlayer, type PlayerDetail, type WinLink,
} from "@/lib/api";
import { tier, roleClass } from "@/lib/ui";
import { ssMeaning, SS_NOTE } from "@/lib/meaning";
import { MeaningTag } from "./Meaning";
import { TrendArrow, TrendLine } from "./Trend";
import { Skel } from "./Skeleton";
import { JustPlayedLine } from "./JustPlayed";
import { isLeagueCode } from "@/lib/leagues";
import Photo from "./v2/Photo";
import LinkBlock from "./window/LinkBlock";

export type PeekHint = Partial<Pick<DbPlayer,
  "photo" | "pos" | "age" | "ovr" | "value_eur" | "nationality" | "role" | "big_match" | "squad" | "league" | "logo">>;
export type PeekReq = { name: string; club?: string; league?: string; hint?: PeekHint; link?: WinLink; linkLogo?: string; from?: string };   // link = 이적 지도에서 연 이적설(근거를 함께 보인다)

type OpenFn = (e: React.MouseEvent | { clientX: number; clientY: number }, req: PeekReq) => void;
const Ctx = createContext<OpenFn>(() => {});

/** 어디서든: const peek = usePeek(); onClick={(e)=>peek(e,{name, club})} */
export const usePeek = () => useContext(Ctx);
// 구단 화면으로 이동(어느 컴포넌트에서든 — 예: Overview '다음 경기'의 상대 팀)
const TeamCtx = createContext<((club: string, league: string) => void) | undefined>(undefined);
export const useOpenTeam = () => useContext(TeamCtx);

const norm = (s: string) => foldName(s).trim();

function resolve(db: DbPlayer[], req: PeekReq): DbPlayer | null {
  const n = norm(req.name);
  let cands = db.filter((p) => norm(p.player) === n);
  const two = String(req.name || "").trim().split(/\s+/);
  if (cands.length === 0 && two.length === 2 && /-/.test(req.name)) {     // 'Son Heung-Min' = 'Heung-Min Son'(원천마다 성 위치가 다르다 — src/short_name.py swapped_order)
    const m = norm(`${two[1]} ${two[0]}`); cands = db.filter((p) => norm(p.player) === m);
  }
  if (cands.length === 0) {
    // 성(姓)만 일치 + 구단 일치 폴백 (라인업 토큰은 성만 노출되는 경우 대비)
    const last = n.split(" ").pop() || n;
    const loose = db.filter((p) => norm(p.player).endsWith(last) && req.club && norm(p.squad) === norm(req.club));
    return loose.length === 1 ? loose[0] : null;
  }
  // 이적 지도 — 지금 소속까지 맞아야 그 선수다. 파우메이라스의 에밀리아노 마르티네스가 첼시 골키퍼로, 샤흐타르의 알리송이 리버풀 골키퍼로 열렸다
  if (req.from !== undefined) return cands.find((p) => [req.from, req.club].some((c) => c && norm(p.squad) === norm(c))) ?? null;
  if (cands.length === 1) return cands[0];
  if (req.club) {
    const byClub = cands.find((p) => norm(p.squad) === norm(req.club!));
    if (byClub) return byClub;
  }
  if (req.league) {
    const byLg = cands.find((p) => p.league === req.league);
    if (byLg) return byLg;
  }
  return cands[0];
}

const soon = (c: string, lg: string) => { ahead(() => getPlayers(c, lg)); };      // 명단도 미리 — 미리 만들어 둔 응답이라 가볍다

const EDGE = 8, FULL = 540;      // FULL = 내용이 다 찼을 때의 보통 높이 — 위·아래 가운데 어느 쪽에 둘지 정할 때만 쓴다. 자리는 늘 실제 높이로 잡는다
type At = { left: number; right: number; top: number; bottom: number };                   // 누른 것의 네 변
/** 화면 안의 자리 — 아래, 위, 옆 순서로 누른 것을 가리지 않는 데를 찾고, 없으면 넓은 쪽에 두되 화면 안으로 민다. 창 높이는 CSS 가 화면 높이까지로 막고, 넘친 내용은 창 안에서 스크롤. */
export function peekSpot(at: At, w: number, h: number, vw: number, vh: number) {
  const full = Math.max(h, FULL), x = Math.min(Math.max(EDGE, (at.left + at.right) / 2 - w / 2), Math.max(EDGE, vw - w - EDGE)), under = vh - at.bottom - EDGE * 2, over = at.top - EDGE * 2, fit = (y: number) => Math.max(EDGE, Math.min(y, vh - EDGE - h));
  if (under < full && over < full) for (const side of [at.right + EDGE, at.left - EDGE - w]) if (side >= EDGE && side + w <= vw - EDGE) return { x: side, y: fit((at.top + at.bottom - full) / 2) };
  return { x, y: fit(under >= full || under >= over ? at.bottom + EDGE : at.top - EDGE - h) };
}

export function PeekProvider({ children, onOpenPlayer, onOpenTeam }: {
  children: React.ReactNode;
  onOpenPlayer?: (club: string, league: string, player: string) => void;
  onOpenTeam?: (club: string, league: string) => void;
}) {
  const [req, setReq] = useState<PeekReq | null>(null);
  const at = useRef<At>({ left: 0, right: 0, top: 0, bottom: 0 }), win = useRef<HTMLDivElement>(null);
  const [base, setBase] = useState<DbPlayer | null>(null);
  const [detail, setDetail] = useState<PlayerDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const seq = useRef(0), from = useRef<HTMLElement | null>(null);

  const open: OpenFn = useCallback((e, r) => {
    const t = (e as React.MouseEvent).currentTarget as HTMLElement | undefined;
    const rect = t?.getBoundingClientRect?.();
    const { clientX: cx, clientY: cy } = e as { clientX: number; clientY: number };
    at.current = rect && rect.width + rect.height ? { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom } : { left: cx, right: cx, top: cy, bottom: cy };
    const face = faceIn(t ?? null); from.current = t ?? null;
    setReq(face && !r.hint?.photo ? { ...r, hint: { ...r.hint, photo: face.src } } : r);
    fly(face, () => document.querySelector<HTMLImageElement>(".peek img.peek-photo"));   // 누른 카드·명단·포메이션의 얼굴이 창의 사진으로
  }, []);

  const close = useCallback(() => {
    if (win.current?.contains(document.activeElement)) from.current?.focus?.({ preventScroll: true });       // 닫으면 초점을 누른 자리로
    setReq(null); setBase(null); setDetail(null);
  }, []);

  useEffect(() => {
    if (!req) return;
    const my = ++seq.current;
    setBase(null); setDetail(null); setDetailLoading(true);
    getDatabase()
      .then((db) => {
        if (seq.current !== my) return;
        const hit = resolve(db.players, req);
        setBase(hit);
        const club = hit?.squad ?? req.club;
        const lg = hit?.league ?? req.league ?? activeLeague();
        const pname = hit?.player ?? req.name;
        if (!club) { setDetailLoading(false); return; }
        // 미리 부른 것으로 남긴다 — 프로필을 열면 선수 화면이 같은 답을 바로 쓴다(사진이 이어질 자리가 기다림 없이 그려진다)
        ahead(() => getPlayerDetail(club, pname, lg)).then((d) => {
          if (seq.current !== my) return;
          setDetailLoading(false); if (d) { setDetail(d); soon(club, lg); }
        });
      })
      .catch(() => { if (seq.current === my) setDetailLoading(false); });
  }, [req]);

  // 자리 — 그려지기 전에 한 번, 기록·평점이 늦게 채워져 창이 자랄 때마다, 화면 크기가 바뀔 때마다 실제 높이로 다시 잡는다
  useLayoutEffect(() => {
    const e = win.current; if (!req || !e) return;
    const put = () => { const p = peekSpot(at.current, e.offsetWidth, e.offsetHeight, window.innerWidth, window.innerHeight); e.style.left = `${p.x}px`; e.style.top = `${p.y}px`; };
    put(); e.focus({ preventScroll: true }); const ro = new ResizeObserver(put); ro.observe(e); window.addEventListener("resize", put);
    return () => { ro.disconnect(); window.removeEventListener("resize", put); };
  }, [req]);

  useEffect(() => {
    if (!req) return;
    const onKey = (ev: KeyboardEvent) => { if (ev.key === "Escape") { ev.stopImmediatePropagation(); close(); } };       // 뒤에 열린 경기 창까지 함께 닫히지 않게
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [req, close]);

  const h = req?.hint;
  const name = base?.player ?? req?.name ?? "";
  const photo = base?.photo || h?.photo || "";
  // 최종 OVR 은 방금 받은 선수 프로필(player_detail) 값이 우선 — 화면 어디서 열어도 프로필과 같은 숫자
  const ovr = detail?.ovr ?? base?.ovr ?? h?.ovr ?? null;
  const posTxt = base?.pos || h?.pos || detail?.pos || "";
  const age = base?.age ?? h?.age ?? detail?.age ?? null;
  const nat = base?.nationality || h?.nationality || detail?.nationality || "";
  const val = base?.value_eur ?? h?.value_eur ?? detail?.value_eur ?? 0;
  const role = base?.role || h?.role || "";
  const bigMatch = base?.big_match ?? h?.big_match ?? false;
  const club = base?.squad ?? req?.club ?? "";
  const clubLogo = base?.logo || h?.logo || "";
  const league = base?.league ?? req?.league ?? "";
  const tc = ovr != null ? tier(ovr) : tier(70);
  const vh = detail?.value_history ?? [];
  const spark = vh.length >= 2 ? vh : null;

  const log = detail?.season_log?.available ? detail.season_log : null;   // 전 대회(SEASON LOG)
  const tot = log ? log.total : null;
  return (
    <Ctx.Provider value={open}>
      <TeamCtx.Provider value={onOpenTeam}>
      {children}
      </TeamCtx.Provider>
      {req && (
        <>
          <div className="peek-backdrop" onClick={close} />
          <div className="peek" ref={win} role="dialog" aria-modal="true" tabIndex={-1} aria-label={name}>
            <div className="peek-in">
            <div className="peek-band" style={{ background: `linear-gradient(90deg, ${tc.deep}, ${tc.light})` }} />
            <div className="peek-head">
              {photo
                ? <Photo className="peek-photo" src={photo} alt="" style={{ borderColor: tc.deep }} />
                : <span className="peek-photo-fallback" style={{ borderColor: tc.deep }}>{name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>}
              <div className="peek-id">
                <div className="peek-name" title={name}>{name}</div>
                <div className="peek-sub">
                  {clubLogo && <img src={clubLogo} alt="" />}
                  {club && <span>{club}</span>}
                  {posTxt && <span>· {posTxt}</span>}
                  {age != null && <span>· {age}세</span>}
                  {nat && <span>· {nat}</span>}
                </div>
                <div className="peek-sub" style={{ marginTop: 4 }}>
                  <b style={{ color: "#dfe6f2", fontSize: "var(--t1)" }}>{fmtEur(val)}</b>
                  {detail?.contract_until && <span>· 계약 ~{detail.contract_until}</span>}
                </div>
              </div>
              <div className="peek-ovr" title={ovr != null ? `OVR ${ovr} · ${tc.ko}` : undefined}>
                {ovr != null
                  ? <b style={{ color: tc.light }}>{ovr}</b>
                  : detailLoading ? <Skel w={34} h={30} style={{ margin: "0 auto" }} /> : <b>—</b>}
                <span style={{ letterSpacing: 0.2, display: "block", lineHeight: 1.25 }}>OVR</span>
                {ovr != null && <span style={{ letterSpacing: 0, display: "block", color: tc.light, fontSize: "var(--t1)", whiteSpace: "nowrap" }}>{tc.ko}</span>}
                {ovr != null && detail?.trend && <span style={{ display: "block", marginTop: 2 }}><TrendArrow t={detail.trend} ovr={ovr} /></span>}
              </div>
            </div>
            {ovr != null && detail?.trend && <TrendLine t={detail.trend} ovr={ovr} />}

            {(role || bigMatch) && (
              <div className="peek-tags">
                {role && <span className={`role-tag ${roleClass(role)}`}>{role}</span>}
                {bigMatch && <span className="role-bm">⚡ 빅매치 검증</span>}
              </div>
            )}

            {req.link && <LinkBlock x={req.link} logo={req.linkLogo} />}

            <JustPlayedLine d={detail} />

            {detail?.scout_take?.l1 && (
              <div className="peek-take">
                <span>SCOUT TAKE</span>
                <p>{detail.scout_take.l1}</p>
              </div>
            )}

            {base || detail ? (
              <>
              <div className="peek-stats">
                {/* 전 대회 합계(리그·컵·유럽 — SEASON LOG). 예전엔 리그 기록만 보였다(2026-10-19 사용자 지적) */}
                <div className="peek-stat" title="리그·국내컵·유럽대항전 합계">
                  {detail ? <b>{(tot ? tot.minutes : detail.minutes).toLocaleString()}</b> : detailLoading ? <Skel w={30} h={18} style={{ margin: "0 auto 2px" }} /> : <b>—</b>}
                  <span>{tot ? "출전(분)" : "출전(분)·리그"}</span>
                </div>
                <div className="peek-stat">
                  {detail ? <b>{tot ? tot.goals : detail.goals}</b> : detailLoading ? <Skel w={20} h={18} style={{ margin: "0 auto 2px" }} /> : <b>—</b>}
                  <span>득점</span>
                </div>
                <div className="peek-stat">
                  {detail ? <b>{tot ? tot.assists : detail.assists}</b> : detailLoading ? <Skel w={20} h={18} style={{ margin: "0 auto 2px" }} /> : <b>—</b>}
                  <span>도움</span>
                </div>
                <div className="peek-stat" title={SS_NOTE}>
                  {detail
                    ? <b style={detail.ss_rating ? { color: ssMeaning(detail.ss_rating).c } : undefined}>{detail.ss_rating ? detail.ss_rating.toFixed(2) : "—"}</b>
                    : detailLoading ? <Skel w={30} h={18} style={{ margin: "0 auto 2px" }} /> : <b>—</b>}
                  <span>평점</span>
                  {detail?.ss_rating ? <div style={{ marginTop: 3 }}><MeaningTag sm m={ssMeaning(detail.ss_rating)} /></div> : null}
                </div>
              </div>
              {log && log.by_comp.filter((c) => c.apps).length > 1 && (
                <div className="peek-ct" role="table" aria-label="대회별 기록">
                  <div className="peek-ct-r h" role="row"><span>COMP</span><span>APPS</span><span>MIN</span><span>G</span><span>A</span><span title="경기별 평점(원천 평균, FotMob 척도)의 평균 — 위 시즌 평점은 Sofascore 척도라 조금 낮음">RTG</span></div>
                  {log.by_comp.filter((c) => c.apps).map((c) => {
                    const lab = !c.code || isLeagueCode(c.code) ? (lgEn(league) || "LEAGUE") : (compEn(c.code) || c.comp);
                    const mn = c.rating ? ssMeaning(fmToSs(c.rating)) : null;
                    return (
                      <div className="peek-ct-r" role="row" key={c.comp}>
                        <span><i style={{ background: COMP_COLOR[c.comp] || "#a58bd6" }} />{lab}</span>
                        <span>{c.apps}<small>{c.starts < c.apps ? `(${c.starts})` : ""}</small></span>
                        <span>{c.minutes.toLocaleString()}′</span><span>{c.goals}</span><span>{c.assists}</span>
                        <span style={mn ? { color: mn.c } : undefined}>{c.rating ? c.rating.toFixed(1) : "—"}</span>
                      </div>
                    );
                  })}
                </div>
              )}
              {(detail?.form != null || detail?.recent) && (
                <div className="peek-form">
                  <FormPair season={detail?.form} recent={detail?.recent?.score} n={detail?.recent?.n} sm />
                  {detail?.recent && <RecentStrip matches={detail.recent.matches} />}
                </div>
              )}
              </>
            ) : detailLoading ? (
              <div className="peek-loadrow"><Skel h={44} r={10} /></div>
            ) : (
              <div className="peek-empty">이 선수의 상세 데이터가 아직 수집되지 않았습니다.</div>
            )}

            {spark && (
              <div className="peek-spark">
                <div className="peek-spark-cap"><span>시장가치 추이</span><span>{fmtEur(spark[spark.length - 1].value_eur)}</span></div>
                <svg viewBox="0 0 100 26" width="100%" height="26" preserveAspectRatio="none">
                  {(() => {
                    const vs = spark.map((p) => p.value_eur);
                    const mx = Math.max(...vs), mn = Math.min(...vs);
                    const pts = vs.map((v, i) => {
                      const x = (i / (vs.length - 1)) * 100;
                      const y = mx === mn ? 13 : 23 - ((v - mn) / (mx - mn)) * 20;
                      return `${x},${y}`;
                    }).join(" ");
                    const up = vs[vs.length - 1] >= vs[0];
                    return <polyline points={pts} fill="none" stroke={up ? "#4fc27f" : "#e07070"} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />;
                  })()}
                </svg>
              </div>
            )}

            </div>
            <div className="peek-actions">
              {club && onOpenPlayer && (
                <button className="primary" style={{ background: `linear-gradient(120deg, ${tc.light}, ${tc.deep})` }}
                  onPointerEnter={() => soon(club, league || activeLeague())} onPointerDown={() => soon(club, league || activeLeague())}
                  onClick={(e) => morph(() => { onOpenPlayer(club, league || activeLeague(), name); close(); }, e.currentTarget.closest(".peek")?.querySelector<HTMLElement>(".peek-photo") ?? null, "[data-hero]")}>
                  프로필 열기
                </button>
              )}
              {club && onOpenTeam && (
                <button onClick={() => { onOpenTeam(club, league || activeLeague()); close(); }}>구단으로</button>
              )}
              <button onClick={close}>닫기</button>
            </div>
          </div>
        </>
      )}
    </Ctx.Provider>
  );
}
