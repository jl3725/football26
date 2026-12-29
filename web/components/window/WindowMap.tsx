"use client";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { feeLabel, getLeagueWindow, type LeagueWindow, type WinDeal, type WinLink } from "@/lib/api";
import { leagueSeasonLabel } from "@/lib/leagues";
import { liftHex } from "@/lib/match";
import { clubShort, surname } from "@/lib/names";
import { dLabel, windowInfo } from "@/lib/window";
import Info from "../Info";
import { usePeek } from "../PlayerPeek";
import SectionHead from "../SectionHead";
import { Skel } from "../Skeleton";
import { useNarrow } from "../TeamSeason";
import Photo from "../v2/Photo";
import { STAGE, stageOf } from "./LinkBlock";
import s from "./windowMap.module.css";

// 리그 이적 지도 — 리그 홈의 주인공 그림. 구단을 순위대로 둥글게 놓고 누가 어디서 어디로 갔는지 선으로 잇는다.
//   DONE  = 확정 이적(선 굵기 = 이적료, 색 = 판 구단 → 산 구단) · LINKS = 이적설(선 = 단계, 굵기 = 열기)
//   안쪽 선 = 리그 안 이적 · 바깥 얼굴 = 리그 밖에서 왔거나 밖으로 나간 선수. 구단을 누르면 그 구단 것만 밝히고 아래에 명단.
type P = { x: number; y: number };
type Item = { id: string; player: string; from: string; to: string; photo: string; size: number; tag: string; tone: string; width: number; link?: WinLink };
type Placed = Item & { at: P; club?: string; dir?: "in" | "out"; path?: string };

const money = (v: number) => (v >= 1e9 ? `€${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `€${Math.round(v / 1e6)}M` : v > 0 ? `€${Math.round(v / 1e3)}K` : "€0");

/** 타원 위에 n 개를 같은 간격으로 — 각도가 아니라 둘레 길이로 나눈다(각도로 나누면 위아래가 몰린다). 맨 위에서 시계 방향. */
function ring(n: number, cx: number, cy: number, rx: number, ry: number): { p: P; out: P }[] {
  const N = 720, at = (k: number) => { const a = (k / N) * 2 * Math.PI - Math.PI / 2; return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }; };
  const len = [0];
  for (let k = 1; k <= N; k++) { const a = at(k - 1), b = at(k); len.push(len[k - 1] + Math.hypot(b.x - a.x, b.y - a.y)); }
  return Array.from({ length: n }, (_, i) => {
    const want = (len[N] * i) / n, k = len.findIndex((v) => v >= want), p = at(k), dx = (p.x - cx) / (rx * rx), dy = (p.y - cy) / (ry * ry), l = Math.hypot(dx, dy) || 1;
    return { p, out: { x: dx / l, y: dy / l } };
  });
}
/** 두 구단을 잇는 휜 선의 당김점 — 안쪽으로 휘되 가운데 합계 자리(hub)는 비켜 간다 */
function bend(a: P, b: P, c: P, hub: P): P {
  let x = ((a.x + b.x) / 2 - c.x) / hub.x, y = ((a.y + b.y) / 2 - c.y) / hub.y;
  const l = Math.hypot(x, y), far = 1.25;
  if (l * .65 >= far) return { x: c.x + x * hub.x * .3, y: c.y + y * hub.y * .3 };
  if (l < .15) { const dx = (b.x - a.x) / hub.x, dy = (b.y - a.y) / hub.y, s = a.x + a.y < b.x + b.y ? 1 : -1; x = -dy * s; y = dx * s; }    // 마주 보는 두 구단 — 옆으로 돌아간다
  const n = Math.hypot(x, y) || 1, k = (2 * far - l) / n;
  return { x: c.x + x * k * hub.x, y: c.y + y * k * hub.y };
}
const quad = (a: P, c: P, b: P, t: number): P => ({ x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t * t * b.x, y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t * t * b.y });

function useBoard(d: LeagueWindow | null, mode: "done" | "links", scope: string, narrow: boolean, sel: string | null) {
  return useMemo(() => {
    if (!d) return null;
    const W = narrow ? 374 : 1060, H = narrow ? 612 : 640, cx = W / 2, cy = narrow ? 302 : 306, n = d.teams.length;
    const hub = narrow ? { x: 74, y: 44 } : { x: 132, y: 62 };                 // 가운데 합계 자리 — 선도 얼굴도 비켜 간다
    const rx = narrow ? 124 : 352, ry = narrow ? 226 : 196, seat = ring(n, cx, cy, rx, ry), idx = new Map(d.teams.map((t, i) => [t.team, i]));
    const spend = d.teams.map((t) => Object.entries(t.by).filter(([w]) => scope === "all" || w === scope).reduce((a, [, v]) => a + v.spend, 0)), top = Math.max(1, ...spend);
    const clubs = d.teams.map((t, i) => ({ ...t, ...seat[i], c: liftHex(t.color), size: narrow ? 22 + 12 * Math.sqrt(spend[i] / top) : 30 + 24 * Math.sqrt(spend[i] / top), spend: spend[i] }));
    const items: Item[] = mode === "done"
      ? d.deals.filter((x) => scope === "all" || x.window === scope).map((x, i) => ({ id: `d${i}`, player: x.player, from: x.from, to: x.to, photo: x.photo, size: x.fee_eur, tag: x.loan ? "임대" : x.fee_eur ? money(x.fee_eur) : "FREE", tone: "", width: 1.2 + Math.sqrt(x.fee_eur / 1e6) * (narrow ? .3 : .48) }))
      : d.links.map((x, i) => ({ id: `l${i}`, player: x.player, from: x.from, to: x.to, photo: x.photo, size: stageOf(x).r * 100 + x.heat, tag: stageOf(x).ko, tone: stageOf(x).c, link: x, width: 1 + (x.heat / 100) * 2.2 }));
    items.sort((a, b) => b.size - a.size);
    const inside: (Item & { a: P; b: P; k: P; path: string; tip: string; ca: string; cb: string })[] = [], outer: Item[] = [];
    for (const it of items) {
      const i = idx.get(it.from), j = idx.get(it.to);
      if (i == null || j == null) { outer.push(it); continue; }
      const a = clubs[i], b = clubs[j], k = bend(a.p, b.p, { x: cx, y: cy }, hub);
      const w = 4 + it.width * .8, stop = b.size / 2 + (narrow ? 5 : 8) + w;      // 화살표는 문장 바로 앞에서 끝난다
      let t = .98; while (t > .5 && Math.hypot(quad(a.p, k, b.p, t).x - b.p.x, quad(a.p, k, b.p, t).y - b.p.y) < stop) t -= .01;
      const e = quad(a.p, k, b.p, t), f = quad(a.p, k, b.p, t - .04), ang = Math.atan2(e.y - f.y, e.x - f.x);
      const pt = (r: number, o: number) => `${(e.x + r * Math.cos(ang + o)).toFixed(1)},${(e.y + r * Math.sin(ang + o)).toFixed(1)}`;
      inside.push({ ...it, a: a.p, b: b.p, k, ca: a.c, cb: b.c, path: `M${a.p.x.toFixed(1)},${a.p.y.toFixed(1)}Q${k.x.toFixed(1)},${k.y.toFixed(1)} ${e.x.toFixed(1)},${e.y.toFixed(1)}`, tip: `${pt(w, 0)} ${pt(w, 2.4)} ${pt(w, -2.4)}` });
    }
    const mine = (x: { from: string; to: string }) => !sel || x.from === sel || x.to === sel;
    // 얼굴 — 큰 것부터, 이미 놓인 얼굴·구단과 겹치지 않는 자리에만
    const used: { p: P; x: number; y: number }[] = [{ p: { x: cx, y: cy }, x: hub.x, y: hub.y + (sel ? 16 : 0) }, ...clubs.map((c) => ({ p: c.p, x: c.size / 2 + (narrow ? 2 : 6), y: c.size / 2 + (narrow ? 2 : 6) }))], faces: Placed[] = [];
    // 얼굴 한 칸 = 사진 + 이름 + 금액. at 은 사진 가운데라 칸의 가운데는 조금 아래
    const box = narrow ? { x: 27, y: 25, dy: 9 } : { x: 40, y: 38, dy: 15 };
    const clear = (p: P) => used.every((u) => Math.abs(u.p.x - p.x) > u.x + box.x || Math.abs(u.p.y - p.y - box.dy) > u.y + box.y);
    const take = (p: P) => used.push({ p: { x: p.x, y: p.y + box.dy }, x: box.x, y: box.y });
    for (const it of inside.filter((x) => mine(x) && x.photo).slice(0, 60)) {
      if (faces.length >= (narrow ? 4 : sel ? 9 : 7)) break;
      const t = [.5, .42, .58, .34, .66, .27, .73, .2, .8].find((v) => clear(quad(it.a, it.k, it.b, v)));
      if (t == null) continue;
      const at = quad(it.a, it.k, it.b, t); faces.push({ ...it, at }); take(at);
    }
    const spokes: Placed[] = [], per = new Map<string, number>(), cap = narrow ? 8 : 14, reach = narrow ? 40 : 82;
    for (const it of outer.filter((x) => mine(x) && x.photo)) {
      if (spokes.length >= cap) break;
      const dir = idx.has(it.to) ? "in" as const : "out" as const, club = dir === "in" ? it.to : it.from, c = clubs[idx.get(club)!], k = per.get(club) ?? 0;
      if (k >= (sel ? 4 : 1)) continue;
      // 고른 구단은 부채꼴로 여러 명, 평소엔 구단마다 한 명. 곧장 밖이 막혔으면 조금 돌리거나 더 멀리 — 큰 이적부터 자리를 잡는다
      const base = [0, .62, -.62, 1.2][k] * (sel ? 1 : 0), spot = (turn: number, more: number) => {
      const ox = c.out.x * Math.cos(turn) - c.out.y * Math.sin(turn), oy = c.out.x * Math.sin(turn) + c.out.y * Math.cos(turn);
      const far = reach * more + (sel && !narrow ? 14 : 0) + (narrow ? 20 : 4) * Math.max(0, -oy);
      return { x: Math.min(W - (narrow ? 32 : 46), Math.max(narrow ? 32 : 46, c.p.x + ox * far * (narrow ? 1 : 1.12))), y: Math.min(H - (narrow ? 36 : 56), Math.max(narrow ? 18 : 26, c.p.y + oy * far)) };
      };
      const at = [[0, 1], [.3, 1.05], [-.3, 1.05], [0, 1.25], [.55, 1.15], [-.55, 1.15]].map(([r, m]) => spot(base + r, m)).find(clear);
      if (!at) continue;
      per.set(club, k + 1); take(at);
      spokes.push({ ...it, at, club, dir, tone: it.tone || (dir === "in" ? "var(--positive)" : "var(--danger)"), path: `M${(dir === "in" ? at : c.p).x},${(dir === "in" ? at : c.p).y}L${(dir === "in" ? c.p : at).x},${(dir === "in" ? c.p : at).y}` });
    }
    return { W, H, cx, cy, rx, ry, clubs, inside, faces, spokes, mine };
  }, [d, mode, scope, narrow, sel]);
}

export default function WindowMap({ league, accent, onPick, children }: { league: string; accent: string; onPick: (t: string) => void; children?: ReactNode }) {
  const [d, setD] = useState<LeagueWindow | null>(null), [bad, setBad] = useState(false);
  const [mode, setMode] = useState<"done" | "links" | null>(null), [scope, setScope] = useState<string>("all"), [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    let a = true; setD(null); setBad(false); setMode(null); setScope("all"); setSel(null);
    getLeagueWindow(league).then((x) => a && setD(x)).catch(() => a && setBad(true));
    return () => { a = false; };
  }, [league]);
  const narrow = useNarrow(), peek = usePeek(), info = windowInfo(d?.window);
  const m = mode ?? (d && !d.deals.length ? "links" : "done"), b = useBoard(d, m, scope, narrow, sel);
  const wins = d ? [...new Set(d.deals.map((x) => x.window))] : [];
  const sum = useMemo(() => {
    const t = { in: 0, out: 0, spend: 0, income: 0 };
    for (const x of d?.teams ?? []) if (!sel || x.team === sel) for (const [w, v] of Object.entries(x.by)) if (scope === "all" || w === scope) { t.in += v.in; t.out += v.out; t.spend += v.spend; t.income += v.income; }
    return t;
  }, [d, sel, scope]);
  const meta = info?.phase === "soon" ? `${info.kr} 창 ${dLabel(info.days)}` : info && d?.window.is_open ? `${info.kr} 창 OPEN · ${info.days != null && info.days >= 0 ? dLabel(info.days) : "마감"}` : d && leagueSeasonLabel(league, d.season);
  const head = (
    <SectionHead id="lh-market" title="TRANSFER MARKET" kr="이적 시장" meta={meta} info={<>
      <p><b>DONE</b> 확정 이적. 선 굵기 = 이적료, 색 = 판 구단 → 산 구단. 바깥 얼굴 = 리그 밖에서 온 선수(초록)와 나간 선수(빨강).</p>
      <p><b>LINKS</b> 이적설. 초록 = 합의(최근 30일, 서로 다른 매체 둘 이상), 노랑 = 협상·개인 조건, 회색 = 관심. 굵기 = 보도 열기. 얼굴을 누르면 출처와 날짜.</p>
      <p className="muted">구단은 순위 순, 크기 = 지출. 구단을 누르면 그 구단의 명단. 임대 복귀와 2군 승격은 제외, 임대료는 지출에 넣지 않음.</p></>} />
  );
  if (bad) return <>{head}{children}</>;
  if (!d || !b) return <>{head}<Skel h={narrow ? 700 : 710} r={12} style={{ marginBottom: 12 }} /></>;

  const club = sel ? b.clubs.find((c) => c.team === sel)! : null, pc = (p: P): CSSProperties => ({ left: `${(p.x / b.W) * 100}%`, top: `${(p.y / b.H) * 100}%` });
  const open = (e: React.MouseEvent<HTMLElement>, x: { player: string; to: string; from: string; photo: string; link?: WinLink }) => peek(e, { link: x.link, linkLogo: x.link && (d.teams.find((t) => t.team === x.to)?.logo ?? d.others[x.to]?.logo), name: x.player, from: x.from || "", club: x.link ? x.from : b.clubs.some((c) => c.team === x.to) ? x.to : x.from, league, hint: { photo: x.photo } });
  const face = (x: Placed, kind: "in" | "sp") => (
    <button type="button" key={x.id} className={s.face} data-k={kind} style={{ ...pc(x.at), ["--c" as string]: x.tone || b.clubs.find((c) => c.team === x.to)?.c }} onClick={(e) => open(e, x)}
      title={`${x.player} · ${x.from || "무소속"} → ${x.to || "무소속"} · ${x.tag}`}>
      <Photo src={x.photo} alt="" /><b>{surname(x.player)}</b><i>{x.tag}</i>
    </button>
  );
  return (
    <>
      {head}
      <div className={`card ${s.card}`} style={{ ["--ac" as string]: liftHex(accent) }}>
        <div className={s.bar}>
          <div className={s.seg} role="group" aria-label="보기">
            <button type="button" aria-pressed={m === "done"} onClick={() => setMode("done")}>DONE<span>확정</span></button>
            <button type="button" aria-pressed={m === "links"} onClick={() => setMode("links")}>LINKS<span>이적설 {d.links.length}</span></button>
          </div>
          {m === "done" && wins.length > 1 && <div className={s.seg} role="group" aria-label="기간">
            {(["all", "summer", "winter"] as const).map((k) => <button key={k} type="button" aria-pressed={scope === k} onClick={() => setScope(k)}>{k === "all" ? "SEASON" : k.toUpperCase()}<span>{k === "all" ? "시즌" : k === "summer" ? "여름" : "겨울"}</span></button>)}
          </div>}
          {m === "links" && <ul className={s.key}>{(["agreed", "talks", "interest"] as const).map((k) => <li key={k} style={{ ["--c" as string]: STAGE[k].c }}>{STAGE[k].en}<span>{STAGE[k].ko}</span></li>)}</ul>}
        </div>

        <div className={s.stage} key={`${m}${scope}`} data-mode={m} style={{ aspectRatio: `${b.W} / ${b.H}` }}>
          <svg viewBox={`0 0 ${b.W} ${b.H}`} aria-hidden="true">
            <defs>{m === "done" && b.inside.map((x) => <linearGradient key={x.id} id={`wm-${x.id}`} gradientUnits="userSpaceOnUse" x1={x.a.x} y1={x.a.y} x2={x.b.x} y2={x.b.y}><stop offset="0" stopColor={x.ca} stopOpacity=".25" /><stop offset="1" stopColor={x.cb} /></linearGradient>)}</defs>
            <ellipse cx={b.cx} cy={b.cy} rx={b.rx} ry={b.ry} className={s.orbit} /><ellipse cx={b.cx} cy={b.cy} rx={b.rx * .56} ry={b.ry * .56} className={s.orbit} />
            {[...b.inside].reverse().map((x, i) => (
              <g key={x.id} className={s.move} data-off={b.mine(x) ? undefined : "1"} style={{ ["--i" as string]: i }}>
                <path d={x.path} pathLength={m === "done" ? 1 : undefined} strokeWidth={x.width} stroke={m === "done" ? `url(#wm-${x.id})` : x.tone} />
                <polygon points={x.tip} fill={m === "done" ? x.cb : x.tone} />
              </g>
            ))}
            {b.spokes.map((x) => <path key={x.id} d={x.path} className={s.spoke} style={{ stroke: x.tone }} />)}
          </svg>
          <div className={s.mid} style={pc({ x: b.cx, y: b.cy })}>
            {club ? <><img src={club.logo} alt="" /><b>{clubShort(club.team)}</b></> : <strong>{m === "done" ? money(sum.spend) : d.links.length}</strong>}
            {m === "done" ? <span><i>{club ? `지출 ${money(sum.spend)}` : `영입 ${sum.in}명`}</i><i>{club ? `수입 ${money(sum.income)}` : `방출 ${sum.out}명`}</i></span>
              : <span>{club ? `이적설 ${d.links.filter((x) => b.mine(x)).length}건` : "진행 중인 이적설"}</span>}
          </div>
          {b.clubs.map((c) => (
            <button type="button" key={c.team} className={s.club} aria-pressed={sel === c.team} data-off={sel && sel !== c.team ? "1" : undefined} onClick={() => setSel(sel === c.team ? null : c.team)}
              style={{ ...pc(c.p), ["--d" as string]: `${c.size.toFixed(0)}px`, ["--c" as string]: c.c }} title={`${c.rank}위 ${c.team} · 지출 ${money(c.spend)}`} aria-label={`${c.team} 이적만 보기`}>
              {c.logo ? <img src={c.logo} alt="" /> : <em>{c.team.slice(0, 2)}</em>}
            </button>
          ))}
          {b.faces.map((x) => face(x, "in"))}
          {b.spokes.map((x) => face(x, "sp"))}
        </div>
      </div>
      {club ? <ClubMoves d={d} club={club.team} scope={scope} onPick={onPick} onClose={() => setSel(null)} open={open} /> : children}
    </>
  );
}

/** 고른 구단의 영입 · 방출 · 이적설 */
function ClubMoves({ d, club, scope, onPick, onClose, open }: { d: LeagueWindow; club: string; scope: string; onPick: (t: string) => void; onClose: () => void;
  open: (e: React.MouseEvent<HTMLElement>, x: { player: string; to: string; from: string; photo: string; link?: WinLink }) => void }) {
  const xs = d.deals.filter((x) => scope === "all" || x.window === scope), lk = d.links.filter((x) => x.from === club || x.to === club);
  const by = Object.entries(d.teams.find((t) => t.team === club)!.by).filter(([w]) => scope === "all" || w === scope).map(([, v]) => v), n = (k: "in" | "out") => by.reduce((a, v) => a + v[k], 0), e = (k: "spend" | "income") => by.reduce((a, v) => a + v[k], 0);
  const row = (x: WinDeal | WinLink, i: number, side: "in" | "out", right: ReactNode) => {
    const other = side === "in" ? x.from : x.to, logo = d.teams.find((t) => t.team === other)?.logo ?? d.others[other]?.logo;
    return (
      <li key={x.player + i}><button type="button" onClick={(ev) => open(ev, "stage" in x ? { ...x, link: x } : x)}>
        {x.photo ? <Photo src={x.photo} alt="" /> : <em>{surname(x.player).slice(0, 2)}</em>}
        <span><b>{x.player}</b><small>{side === "in" ? "←" : "→"} {logo && <img src={logo} alt="" />}{other ? clubShort(other) : "무소속"}</small></span>{right}
      </button></li>
    );
  };
  const fee = (x: WinDeal) => <strong>{x.loan ? "임대" : feeLabel(x.fee_eur, x.fee_text)}</strong>;
  const list = (title: string, ko: string, total: string, items: ReactNode[], none: string, all = items.length) => (
    <section className="card"><h3>{title}<span>{ko}</span><b>{total}</b></h3>{items.length ? <ul>{items}</ul> : <p className="muted">{none}</p>}{items.length > 0 && all > items.length && <p className="muted">이적료가 적거나 없는 {all - items.length}명 더</p>}</section>
  );
  const ins = xs.filter((x) => x.to === club), outs = xs.filter((x) => x.from === club);
  return (
    <div className={s.detail}>
      <div className={s.dh}><b>{club}</b><button type="button" onClick={() => onPick(club)}>팀 화면 →</button><button type="button" onClick={onClose}>전체 보기</button></div>
      <div className={s.lists}>
        {list("IN", `영입 ${n("in")}명`, money(e("spend")), ins.map((x, i) => row(x, i, "in", fee(x))), "이 기간 영입 없음", n("in"))}
        {list("OUT", `방출 ${n("out")}명`, money(e("income")), outs.map((x, i) => row(x, i, "out", fee(x))), "이 기간 방출 없음", n("out"))}
        {list("LINKS", "이적설", `${lk.length}건`, lk.map((x, i) => row(x, i, x.to === club ? "in" : "out", <strong style={{ color: stageOf(x).c }}>{stageOf(x).ko}</strong>)), "진행 중인 이적설 없음")}
      </div>
    </div>
  );
}
