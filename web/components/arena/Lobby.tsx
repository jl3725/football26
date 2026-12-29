"use client";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { clubName, clubOf, levelOf, NAME, REP, tidyName, XP, xpOf } from "@/lib/arena/act";
import { COLORS, initials, MARKS, PATTERNS, SHAPES, type Badge } from "@/lib/arena/club";
import { units } from "@/lib/arena/engine";
import { PRICE } from "@/lib/arena/pack";
import { mySide } from "@/lib/arena/rivals";
import { better, slotOvr } from "@/lib/arena/squad";
import { REWARD, type Save } from "@/lib/arena/store";
import { emptyTN, left, type Night } from "@/lib/arena/tonight";
import { STYLE, TIERS, type Card, type Data } from "@/lib/arena/types";
import type { Run } from "@/lib/arena/useSave";
import { still } from "@/lib/motion";
import { FORMATIONS } from "@/lib/xi";
import Info from "../Info";
import { unseen } from "./Tonight";
import { Full, PCard } from "./ui";
import a from "./arena.module.css";
import l from "./lobby.module.css";

// 로비 — ARENA 첫 화면의 맨 위. 구단 정체성(이름·문장·레벨), 지금 할 일 하나, 밤 경기장에 선 MY XI, 오늘 할 일로 가는 여섯 길.
// 경기장은 CSS·SVG 로 직접 그린 것이고 문장은 lib/arena/club.ts 의 모양·무늬·색 조합이다(실제 구단 그림 없음).

/** 내 구단 문장 — 모양 안에 바탕색·무늬색·표식. 폭은 바깥에서 정한다. */
export function ClubBadge({ b, name = "", size, className = "" }: { b: Badge; name?: string; size?: number; className?: string }) {
  const id = useId().replace(/:/g, ""), s = SHAPES[b.s], pat = PATTERNS[b.p], m = MARKS[b.m], t = m.text ? initials(name) : "";
  return (
    <svg className={`${l.badge} ${className}`} viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" focusable="false">
      <defs><clipPath id={`${id}c`}><path d={s.d} /></clipPath><linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".3" /><stop offset=".5" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".3" /></linearGradient></defs>
      <g clipPath={`url(#${id}c)`}><rect width="100" height="100" fill={COLORS[b.a][1]} />{pat.d && <path d={pat.d} fill={COLORS[b.b][1]} />}<rect width="100" height="100" fill={`url(#${id}g)`} /><path d={s.d} fill="none" stroke="#06080c" strokeOpacity=".46" strokeWidth="9" /></g>
      <path d={s.d} fill="none" stroke="#f4f6fa" strokeOpacity=".92" strokeWidth="2.4" strokeLinejoin="round" />
      {(m.fill || m.line || t) && <g transform={`translate(50 ${s.cy})`}>
        {m.line && <><path d={m.line} fill="none" stroke="#06080c" strokeOpacity=".6" strokeWidth="6" strokeLinecap="round" /><path d={m.line} fill="none" stroke="#f6f7fa" strokeWidth="3" strokeLinecap="round" /></>}
        {m.fill && <path d={m.fill} fill="#f6f7fa" stroke="#06080c" strokeOpacity=".66" strokeWidth="2.6" strokeLinejoin="round" paintOrder="stroke" />}
        {t && <text className={l.ini} data-n={Array.from(t).length} y="1" textAnchor="middle" dominantBaseline="central" fill="#f6f7fa" stroke="#06080c" strokeOpacity=".66" strokeWidth="2.6" paintOrder="stroke">{t}</text>}
      </g>}
    </svg>
  );
}

const LAMPS = [100, 300, 500, 700, 900, 1100], roofY = (x: number) => { const t = x / 1200; return 90 - 104 * t * (1 - t); };          // 지붕 윗선의 높이
const FLAG = "M516 90H684V142q-10 -3 -21 -1t-21 0t-21 1t-21 -1t-21 0t-21 0t-21 1t-21 -1z";          // 응원 깃발 — 아랫단이 물결친다
const FLASH = [[212, 122, 0], [388, 138, 1.7], [540, 112, 3.1], [655, 131, 0.8], [824, 118, 2.4], [990, 136, 4.2], [130, 176, 3.6], [470, 182, 1.2], [760, 174, 4.8], [1080, 180, 2.9]];
/** 밤 경기장 — 지붕과 조명탑, 두 층 관중석(구단 두 색), 응원 깃발, 광고판, 잔디. 좁은 화면에서는 가운데만 보인다. */
function Stadium({ b }: { b: Badge }) {
  const c1 = COLORS[b.a][1], c2 = COLORS[b.b][1], up = "M0 100Q600 48 1200 100V152H0Z";
  return (
    <svg className={l.stadium} viewBox="0 30 1200 270" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="lob-crowd" width="6" height="5" patternUnits="userSpaceOnUse"><circle cx="1.6" cy="1.6" r="1" fill="#fff" opacity=".3" /><circle cx="4.6" cy="4.1" r="1" fill="#fff" opacity=".15" /></pattern>
        <pattern id="lob-fans" width="18" height="15" patternUnits="userSpaceOnUse"><circle cx="4.6" cy="4.1" r="1.3" fill={c1} /><circle cx="13.6" cy="11.6" r="1.3" fill={c2} /></pattern>
        <pattern id="lob-box" width="16" height="8" patternUnits="userSpaceOnUse"><rect x="3" y="2.5" width="10" height="3" fill="#ffe7a8" opacity=".55" /></pattern>
        <linearGradient id="lob-stand" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#26314c" /><stop offset="1" stopColor="#0c111c" /></linearGradient>
        <radialGradient id="lob-glow"><stop offset="0" stopColor="#fff" stopOpacity=".95" /><stop offset=".2" stopColor="#dfe9ff" stopOpacity=".42" /><stop offset="1" stopColor="#dfe9ff" stopOpacity="0" /></radialGradient>
        <linearGradient id="lob-beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#eaf1ff" stopOpacity=".26" /><stop offset="1" stopColor="#eaf1ff" stopOpacity="0" /></linearGradient>
        <linearGradient id="lob-grass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1b6b41" /><stop offset="1" stopColor="#0c3420" /></linearGradient>
        <linearGradient id="lob-shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#05070b" stopOpacity="0" /><stop offset="1" stopColor="#05070b" stopOpacity=".6" /></linearGradient>
        <linearGradient id="lob-haze" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#dfe9ff" stopOpacity="0" /><stop offset=".5" stopColor="#dfe9ff" stopOpacity=".12" /><stop offset="1" stopColor="#dfe9ff" stopOpacity="0" /></linearGradient>
        <clipPath id="lob-up"><path d={up} /></clipPath><clipPath id="lob-flag"><path d={FLAG} /></clipPath><clipPath id="lob-bd"><path d={SHAPES[b.s].d} /></clipPath>
      </defs>
      {/* 윗 관중석 — 구역마다 구단 두 색 */}
      <path d={up} fill="url(#lob-stand)" />
      <g clipPath="url(#lob-up)">
        {Array.from({ length: 12 }, (_, i) => { const w = (x: number, y: number) => 600 + (x - 600) * (1 + (y - 48) * 0.0006); return <path key={i} d={`M${w(i * 100, 48)} 48L${w(i * 100 + 100, 48)} 48L${w(i * 100 + 100, 152)} 152L${w(i * 100, 152)} 152Z`} fill={i % 2 ? c2 : c1} opacity={i % 2 ? 0.16 : 0.3} />; })}
        <rect y="30" width="1200" height="126" fill="url(#lob-crowd)" /><rect y="30" width="1200" height="126" fill="url(#lob-fans)" opacity=".85" />
        {Array.from({ length: 11 }, (_, i) => { const x = (i + 1) * 100; return <path key={x} d={`M${x} 48L${600 + (x - 600) * 1.062} 152`} stroke="#070a11" strokeWidth="2.6" />; })}
        {/* 응원 깃발 */}
        <g className={l.tifo}><path d={FLAG} fill={c1} /><path d="M516 90h40v56h-40zM644 90h40v56h-40z" fill={c2} clipPath="url(#lob-flag)" /><svg x="579" y="93" width="42" height="42" viewBox="0 0 100 100"><path d={SHAPES[b.s].d} fill={c1} />{PATTERNS[b.p].d && <path d={PATTERNS[b.p].d} fill={c2} clipPath="url(#lob-bd)" />}<path d={SHAPES[b.s].d} fill="none" stroke="#f4f6fa" strokeWidth="5" /></svg><path d={FLAG} fill="url(#lob-crowd)" opacity=".45" /><path d={FLAG} fill="url(#lob-shade)" opacity=".6" /><path d={FLAG} fill="none" stroke="#05070b" strokeOpacity=".5" strokeWidth="1.5" /></g>
        <rect y="30" width="1200" height="126" fill="url(#lob-shade)" />
      </g>
      {/* 지붕 */}
      <path d="M0 90Q600 38 1200 90V100Q600 48 0 100Z" fill="#2a3552" /><path d="M0 100Q600 48 1200 100" fill="none" stroke="#fff" strokeOpacity=".34" strokeWidth="1.2" />
      {/* 가운데 층 — 불 켜진 관람실 */}
      <rect y="152" width="1200" height="9" fill="#0c111b" /><rect y="152.5" width="1200" height="8" fill="url(#lob-box)" /><path d="M0 152H1200" stroke="#fff" strokeOpacity=".22" strokeWidth="1" />
      {/* 아래 관중석 */}
      <rect y="161" width="1200" height="40" fill="url(#lob-stand)" />{Array.from({ length: 12 }, (_, i) => <rect key={i} x={i * 100} y="161" width="100" height="40" fill={i % 2 ? c1 : c2} opacity={i % 2 ? 0.26 : 0.14} />)}<rect y="161" width="1200" height="40" fill="url(#lob-crowd)" /><rect y="161" width="1200" height="40" fill="url(#lob-fans)" /><rect y="161" width="1200" height="40" fill="url(#lob-shade)" />
      {/* 조명탑과 빛줄기 */}
      {LAMPS.map((x) => { const y = roofY(x) - 8, k = (600 - x) * 0.45; return <g key={x}><path d={`M${x - 18} ${y}L${x + 18} ${y}L${x + 130 + k} 300L${x - 130 + k} 300Z`} fill="url(#lob-beam)" /><circle cx={x} cy={y - 7} r="74" fill="url(#lob-glow)" /><path d={`M${x} ${y}V${roofY(x)}`} stroke="#2a3552" strokeWidth="5" /><rect x={x - 24} y={y - 14} width="48" height="14" rx="2" fill="#0d1220" stroke="#9fb0d0" strokeOpacity=".55" strokeWidth=".8" />{[0, 1].map((r) => [0, 1, 2, 3, 4, 5].map((c) => <circle key={`${r}${c}`} cx={x - 18.5 + c * 7.4} cy={y - 10.4 + r * 6.6} r="2.2" fill="#fff" />))}</g>; })}
      {/* 광고판 */}
      <rect y="201" width="1200" height="12" fill="#080b12" />{Array.from({ length: 12 }, (_, i) => <rect key={i} x={i * 100 + 2} y="202.5" width="96" height="9" fill={i % 2 ? c2 : c1} opacity=".78" />)}<rect y="201" width="1200" height="1" fill="#fff" opacity=".3" />
      {/* 잔디 */}
      <rect y="213" width="1200" height="87" fill="url(#lob-grass)" />
      {Array.from({ length: 9 }, (_, i) => { const x0 = -200 + i * 200, x1 = x0 + 100, w = (x: number) => 600 + (x - 600) * 1.7; return <path key={i} d={`M${x0} 213H${x1}L${w(x1)} 300H${w(x0)}Z`} fill="#fff" opacity=".05" />; })}
      <path d="M0 216H1200" stroke="#fff" strokeOpacity=".45" strokeWidth="1.6" /><path d="M600 216V300" stroke="#fff" strokeOpacity=".3" strokeWidth="1.6" /><ellipse cx="600" cy="268" rx="136" ry="34" fill="none" stroke="#fff" strokeOpacity=".3" strokeWidth="1.6" />
      <rect y="186" width="1200" height="60" fill="url(#lob-haze)" />
      {FLASH.map(([x, y, t]) => <circle key={`${x}${y}`} className={l.flash} cx={x} cy={y} r="2.2" fill="#fff" style={{ animationDelay: `${t}s` }} />)}
    </svg>
  );
}

const XpInfo = () => (
  <Info label="구단 레벨 안내" wide><p>경기와 새 카드로 쌓는 구단 경험치. 다음 레벨까지 필요한 값은 레벨마다 {XP.step}씩 증가</p><ul>
    <li>경기 — {REWARD.map((r, i) => `${r.key} 승 ${XP.game[i].w} · 무 ${XP.game[i].d} · 패 ${XP.game[i].l}`).join(" / ")}</li>
    <li>새 카드 — {[...TIERS].reverse().map((t) => `${t.en} ${XP.card[t.key]}`).join(" · ")}. 이미 가진 카드는 제외</li>
    <li>평판 — {[...REP].reverse().map((r) => `LV ${r.lv} ${r.en}`).join(" · ")}</li>
    <li>레벨 보상 — 문장 표식 해금({MARKS.filter((m) => m.lv > 1).map((m) => `LV ${m.lv} ${m.en}`).join(" · ")}). 코인·카드 지급 없음</li></ul></Info>
);

/** 구단 이름·문장 정하기 — 처음 한 번, 그 뒤로는 언제든 다시. 저장은 act.ts 의 club 한 길. */
function ClubEdit({ save, run, onClose }: { save: Save; run: Run; onClose: () => void }) {
  const now = useMemo(() => clubOf(save), [save]), lv = levelOf(xpOf(save)).lv, [name, setName] = useState(now.name), [b, setB] = useState<Badge>(now.badge), [msg, setMsg] = useState(""), [busy, setBusy] = useState(false), n = Array.from(tidyName(name)).length, ok = clubName(name) !== null;
  const set = (k: keyof Badge, v: number) => setB((x) => ({ ...x, [k]: v }));
  const dice = () => { const r = (k: number) => Math.floor(Math.random() * k), open = MARKS.flatMap((m, i) => (m.lv <= lv ? [i] : [])), c = r(COLORS.length); setB({ s: r(SHAPES.length), p: r(PATTERNS.length), m: open[r(open.length)], a: c, b: (c + 1 + r(COLORS.length - 1)) % COLORS.length }); };
  const done = async (e: FormEvent) => { e.preventDefault(); if (!ok || busy) return; setBusy(true); setMsg(""); const o = await run({ t: "club", name, badge: b }); setBusy(false); if ("err" in o) setMsg(o.err); else onClose(); };
  return (
    <Full label="구단 이름·문장" onClose={onClose} className={`${a.modal} ${l.sheet}`}><div className={l.edit}>
      <header><h2>{save.club ? "CLUB IDENTITY" : "FOUND YOUR CLUB"} <span>구단 이름·문장</span></h2><button type="button" className={a.x} onClick={onClose} aria-label="닫기">×</button></header>
      <form onSubmit={done}>
        <div className={l.preview} style={{ "--c1": COLORS[b.a][1] } as CSSProperties}><ClubBadge b={b} name={name} /><div><label>CLUB NAME<input value={name} onChange={(e) => setName(e.target.value)} maxLength={NAME.max * 2} autoComplete="off" spellCheck={false} placeholder={`${NAME.min}~${NAME.max}자`} /></label><small data-bad={name && !ok ? "1" : undefined}>{n} / {NAME.max}자 · 언제든 변경 가능</small></div></div>
        <fieldset className={l.set}><legend>SHAPE <span>모양</span></legend><div className={l.opts}>{SHAPES.map((x, i) => <button key={x.en} type="button" aria-pressed={b.s === i} aria-label={x.ko} title={x.ko} onClick={() => set("s", i)}><ClubBadge b={{ ...b, s: i }} name={name} /></button>)}</div></fieldset>
        <fieldset className={l.set}><legend>PATTERN <span>무늬</span></legend><div className={l.opts}>{PATTERNS.map((x, i) => <button key={x.en} type="button" aria-pressed={b.p === i} aria-label={x.ko} title={x.ko} onClick={() => set("p", i)}><ClubBadge b={{ ...b, p: i, m: 0 }} /></button>)}</div></fieldset>
        <fieldset className={l.set}><legend>MARK <span>표식</span></legend><div className={l.opts}>{MARKS.map((x, i) => <button key={x.en} type="button" aria-pressed={b.m === i} aria-label={x.lv > lv ? `${x.ko} — LV ${x.lv}부터` : x.ko} title={x.ko} disabled={x.lv > lv} onClick={() => set("m", i)}><ClubBadge b={{ ...b, m: i }} name={name || "FC"} />{x.lv > lv && <i>LV {x.lv}</i>}</button>)}</div></fieldset>
        {([["a", "BASE", "바탕색"], ["b", "TRIM", "무늬색"]] as const).map(([k, en, ko]) => <fieldset key={k} className={l.set}><legend>{en} <span>{ko}</span></legend><div className={`${l.opts} ${l.hues}`}>{COLORS.map(([nm, hex], i) => <button key={nm} type="button" aria-pressed={b[k] === i} aria-label={nm} title={nm} style={{ "--h": hex } as CSSProperties} onClick={() => set(k, i)} />)}</div></fieldset>)}
        <p className={l.acts}><button type="button" className={a.sub} onClick={dice}>무작위</button><button type="submit" className={a.cta} disabled={!ok || busy}>{busy ? "저장 중" : "저장"}</button></p>
        {msg && <p role="status" className={l.msg}>{msg}</p>}
      </form>
    </div></Full>
  );
}

type Tab = "tonight" | "form" | "squad" | "packs" | "cards";
type Next = { en: string; ko: string; cta: string; run: () => void; quiet?: boolean };
export default function Lobby({ save, run, d, xi, go, onPack, onPlay, night }: { save: Save; run: Run; d: Data; xi: (Card | null)[]; go: (t: Tab) => void; onPack: (premium: boolean) => void; onPlay: (i: number) => void; night: { n: Night | null; err: boolean; onPlay: () => void; onResult: () => void } }) {
  const ready = xi.length === 11 && xi.every(Boolean), holes = xi.filter((c) => !c).length, side = useMemo(() => (ready ? mySide(xi as Card[], save.form, save.style) : null), [xi, ready, save.form, save.style]), own = useMemo(() => Object.keys(save.own).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; }), [save.own, d]), best = useMemo(() => better(own, xi, save.form), [own, xi, save.form]);
  const club = useMemo(() => clubOf(save), [save]), xp = xpOf(save), L = levelOf(xp), [edit, setEdit] = useState(false), power = side ? units(side).all.toFixed(1) : "";
  const order = FORMATIONS[save.form].map((s, i) => ({ s, i })).sort((p, q) => q.s.y - p.s.y || p.s.x - q.s.x).reverse();
  // 방금 오른 경험치 — 로비에 있는 동안 오른 만큼만 잠깐 보여 준다(다른 기록으로 바뀐 때는 아님)
  const was = useRef({ key: save.key, xp }), [gain, setGain] = useState<{ n: number; up: boolean } | null>(null);
  useEffect(() => { const w = was.current; was.current = { key: save.key, xp }; if (w.key !== save.key || xp <= w.xp) return; setGain({ n: xp - w.xp, up: levelOf(xp).lv > levelOf(w.xp).lv }); const t = setTimeout(() => setGain(null), 7000); return () => clearTimeout(t); }, [xp, save.key]);

  const tn = save.tn ?? emptyTN, news = unseen(tn).length, todo = night.n ? left(tn).length : 0, sealed = tn.picks.filter((p) => !p.grade).length, played = save.games.filter(Boolean).length, nextI = save.games.findIndex((g, i) => !g && !!save.rivals[i]), fresh = !save.club && !save.packs && !played && !save.past.length && save.rec.w + save.rec.d + save.rec.l === 0;
  const hot = d.issues.find((i) => i.kind === "form"), mon = d.issues.find((i) => i.kind === "month"), have = (i?: { cards: Card[] }) => (i ? i.cards.filter((c) => save.own[c.id]).length : 0), isNew = (i?: { at: string }) => !!i && !!save.day && Date.parse(save.day) - Date.parse(i.at) <= 2 * 864e5, newIssue = [mon, hot].find(isNew);
  const fixtures = () => document.getElementById("arena-fixtures")?.scrollIntoView({ behavior: still() ? "auto" : "smooth", block: "start" });
  // 지금 할 일 하나 — 위에서부터 먼저 걸리는 것
  const next: Next = save.live ? { en: "MATCH IN PLAY", ko: `${save.rivals[save.live.i]?.name ?? save.live.opp.name} · 경기 진행 중`, cta: "이어서 보기", run: () => onPlay(save.live!.i) }
    : news ? { en: "MORNING REPORT", ko: `봉인 카드 ${news}장 등급 확정`, cta: "등급 확인", run: night.onResult }
    : fresh ? { en: "FOUND YOUR CLUB", ko: "구단 이름·문장 결정", cta: "구단 창단", run: () => setEdit(true) }
    : !save.free ? { en: "DAILY PACK", ko: "오늘의 무료 팩 · 선수 카드 5장", cta: "개봉", run: () => onPack(false) }
    : !ready ? { en: "STARTING XI", ko: `선발 빈 자리 ${holes}`, cta: "선발 채우기", run: () => go("squad") }
    : nextI >= 0 ? { en: `${REWARD[nextI].key} FIXTURE`, ko: `${save.rivals[nextI].name} · 오늘 ${played + 1}번째 경기`, cta: "경기 시작", run: () => onPlay(nextI) }
    : todo ? { en: "TONIGHT PACK", ko: `오늘 밤 카드 ${todo}장 선택 가능`, cta: "카드 고르기", run: night.onPlay }
    : save.coins >= PRICE ? { en: "STAR PACK", ko: `82 이상 한 장 확정 · ${PRICE.toLocaleString()} 코인`, cta: "개봉", run: () => onPack(true) }
    : { en: "ALL DONE", ko: "자정에 새 경기·무료 팩 도착", cta: "보유 카드", run: () => go("cards"), quiet: true };
  const issue = newIssue ?? hot ?? mon, tiles: { k: string; en: string; v: string; word?: boolean; ko: string; on?: boolean; run: () => void }[] = [
    { k: "fx", en: "FIXTURES", v: `${played}/${save.games.length}`, ko: played < save.games.length ? `남은 경기 ${save.games.length - played}` : "오늘 경기 완료", on: played < save.games.length, run: fixtures },
    { k: "dp", en: "DAILY PACK", v: save.free ? "DONE" : "READY", word: true, ko: save.free ? "내일 다시 도착" : "무료 팩 도착", on: !save.free, run: () => (save.free ? go("packs") : onPack(false)) },
    { k: "tn", en: "TONIGHT", v: news ? `${news}` : todo ? `${todo}` : sealed ? `${sealed}` : "–", ko: news ? "등급 확정" : todo ? "고를 카드" : sealed ? "봉인 · 경기 대기" : night.err ? "경기 정보 없음" : "고를 경기 없음", on: news > 0 || todo > 0, run: () => (news ? night.onResult() : go("tonight")) },
    { k: "hf", en: issue?.kind === "month" ? "MONTHLY XI" : "HOT FORM", v: issue?.tag ?? "–", word: true, ko: issue ? `${newIssue ? "새 호 · " : ""}보유 ${have(issue)}/${issue.cards.length}` : "첫 발행 준비 중", on: !!newIssue, run: () => go("form") },
    { k: "cd", en: "CARDS", v: `${own.length}`, ko: "보유 카드", run: () => go("cards") },
    { k: "sq", en: "SQUAD", v: power || "–", ko: ready ? (best.gain >= 0.05 ? `더 강한 구성 +${best.gain.toFixed(1)}` : "선발 편집") : `선발 빈 자리 ${holes}`, on: !ready || best.gain >= 0.05, run: () => go("squad") },
  ];
  return (
    <>
      <section className={l.lobby} aria-label="구단 로비" style={{ "--c1": COLORS[club.badge.a][1], "--c2": COLORS[club.badge.b][1] } as CSSProperties}>
        <div className={l.club}>
          <button type="button" className={l.crest} onClick={() => setEdit(true)} aria-label="구단 이름·문장 편집"><ClubBadge b={club.badge} name={club.name} /></button>
          <div className={l.id}>
            <h1><span>{club.name || "MY CLUB"}</span><button type="button" onClick={() => setEdit(true)} data-new={club.name ? undefined : "1"}>{club.name ? "편집" : "이름·문장 정하기"}</button></h1>
            <p className={l.lvl}><b data-up={gain?.up ? "1" : undefined}>LV {L.lv}</b><em>{L.rep.en}</em><span>{L.rep.ko} 구단</span><XpInfo /></p>
            <p className={l.xp} role="img" aria-label={L.need ? `레벨 ${L.lv}, 다음 레벨까지 ${L.need - L.at} 경험치` : `레벨 ${L.lv}, 최고 레벨`}><u><i style={{ width: `${L.need ? (L.at / L.need) * 100 : 100}%` }} /></u><span>{L.need ? `${L.at.toLocaleString()} / ${L.need.toLocaleString()} XP` : "MAX"}</span>{gain && <em>{gain.up ? "LEVEL UP · " : ""}+{gain.n} XP</em>}</p>
          </div>
          <div className={l.next} data-quiet={next.quiet ? "1" : undefined}><p><small>NEXT</small><b>{next.en}</b><span>{next.ko}</span></p><button type="button" className={next.quiet ? a.sub : a.cta} onClick={next.run}>{next.cta}</button></div>
        </div>
        <div className={l.stage}>
          <Stadium b={club.badge} />
          <header className={l.bar}><h2>MY XI <span>{save.form} · {STYLE[save.style].ko}{power ? ` · 전력 ${power}` : ""}</span></h2><span className={a.pair}>{best.gain >= 0.05 && <button type="button" className={a.sub} onClick={() => void run({ t: "xi", form: best.form, xi: best.xi })}>자동 구성 <b className={a.plus}>+{best.gain.toFixed(1)}</b></button>}<button type="button" className={a.link} onClick={() => go("squad")}>스쿼드 편집 ›</button></span></header>
          <button type="button" className={`${a.strip} ${l.eleven}`} onClick={() => go("squad")} aria-label="스쿼드 편집">{order.map(({ s, i }) => <span key={i}>{xi[i] ? <PCard c={xi[i]!} v={slotOvr(xi[i]!, s.role)} role={s.role} quiet /> : <span className={a.hole}>{s.role}</span>}</span>)}</button>
        </div>
        <nav className={l.dock} aria-label="오늘 할 일">{tiles.map((t) => <button key={t.k} type="button" onClick={t.run} data-on={t.on ? "1" : undefined}><small>{t.en}</small><b data-word={t.word ? "1" : undefined}>{t.v}</b><span>{t.ko}</span></button>)}</nav>
      </section>
      {edit && <ClubEdit save={save} run={run} onClose={() => setEdit(false)} />}
    </>
  );
}
