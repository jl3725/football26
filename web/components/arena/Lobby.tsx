"use client";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { clubName, clubOf, levelOf, NAME, REP, tidyName, XP, xpOf } from "@/lib/arena/act";
import { COLORS, initials, MARKS, PATTERNS, SHAPES, type Badge } from "@/lib/arena/club";
import { units } from "@/lib/arena/engine";
import { PRICE } from "@/lib/arena/pack";
import { mySide } from "@/lib/arena/rivals";
import { better, slotOvr } from "@/lib/arena/squad";
import { stand } from "@/lib/arena/stand";
import { REWARD, type Save } from "@/lib/arena/store";
import { emptyTN, left, type Night } from "@/lib/arena/tonight";
import { STYLE, TIERS, type Card, type Data } from "@/lib/arena/types";
import type { Run } from "@/lib/arena/useSave";
import { FORMATIONS } from "@/lib/xi";
import Info from "../Info";
import { unseen } from "./Tonight";
import { Full, PCard } from "./ui";
import a from "./arena.module.css";
import l from "./lobby.module.css";

// 로비 — ARENA 첫 화면의 맨 위. 구단 정체성(이름·문장·레벨), 지금 할 일 하나, 밤 경기장에 포메이션대로 선 MY XI.
// 경기장은 직접 만든 3D 장면이고 문장은 lib/arena/club.ts 의 모양·무늬·색 조합이다(실제 구단 그림 없음).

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

/** 관중석에서 터지는 카메라 플래시 — 자리(%)와 시작 시각. */
const FLASH = [[9, 31, 0], [19, 42, 1.7], [31, 21, 3.1], [42, 37, .8], [55, 18, 2.4], [63, 36, 4.2], [74, 22, 3.6], [83, 40, 1.2], [92, 30, 4.8]];
/** 밤 경기장 — 직접 만든 3D 장면을 찍은 그림(design/arena-night). 관중 옷과 전광판만 따로 뽑은 두 장에 구단 색을 물들여 겹친다. */
const Night = () => <span className={l.night} aria-hidden="true"><i data-k="base" /><i data-k="c1" /><i data-k="c2" />{FLASH.map(([x, y, t]) => <u key={x} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${t}s` }} />)}<i data-k="haze" /><i data-k="shade" /></span>;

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
export default function Lobby({ save, run, d, xi, go, onPack, onPlay, night }: { save: Save; run: Run; d: Data; xi: (Card | null)[]; go: (t: Tab, k?: "form" | "month") => void; onPack: (premium: boolean) => void; onPlay: (i: number) => void; night: { n: Night | null; err: boolean; onPlay: () => void; onResult: () => void } }) {
  const ready = xi.length === 11 && xi.every(Boolean), holes = xi.filter((c) => !c).length, side = useMemo(() => (ready ? mySide(xi as Card[], save.form, save.style) : null), [xi, ready, save.form, save.style]), own = useMemo(() => Object.keys(save.own).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; }), [save.own, d]), best = useMemo(() => better(own, xi, save.form), [own, xi, save.form]);
  const club = useMemo(() => clubOf(save), [save]), xp = xpOf(save), L = levelOf(xp), [edit, setEdit] = useState(false), power = side ? units(side).all.toFixed(1) : "";
  const spots = useMemo(() => { const wide = stand(save.form, 1200 / 540, 9.8, 83, 3.2), tall = stand(save.form, 0.9, 19.4, 87, 2.6, .76); return FORMATIONS[save.form].map((s, i) => ({ s, i, css: { "--x": `${wide[i].x}%`, "--y": `${wide[i].y}%`, "--w": `${wide[i].w}%`, "--xt": `${tall[i].x}%`, "--yt": `${tall[i].y}%`, "--wt": `${tall[i].w}%`, zIndex: Math.round(s.y) } as CSSProperties })); }, [save.form]);
  // 방금 오른 경험치 — 로비에 있는 동안 오른 만큼만 잠깐 보여 준다(다른 기록으로 바뀐 때는 아님)
  const was = useRef({ key: save.key, xp }), [gain, setGain] = useState<{ n: number; up: boolean } | null>(null);
  useEffect(() => { const w = was.current; was.current = { key: save.key, xp }; if (w.key !== save.key || xp <= w.xp) return; setGain({ n: xp - w.xp, up: levelOf(xp).lv > levelOf(w.xp).lv }); const t = setTimeout(() => setGain(null), 7000); return () => clearTimeout(t); }, [xp, save.key]);

  const tn = save.tn ?? emptyTN, news = unseen(tn).length, todo = night.n ? left(tn).length : 0, played = save.games.filter(Boolean).length, nextI = save.games.findIndex((g, i) => !g && !!save.rivals[i]), fresh = !save.club && !save.packs && !played && !save.past.length && save.rec.w + save.rec.d + save.rec.l === 0;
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
          <Night />
          <header className={l.bar}><h2>MY XI <span>{save.form} · {STYLE[save.style].ko}{power ? ` · 전력 ${power}` : ""}</span></h2><span className={a.pair}>{best.gain >= 0.05 && <button type="button" className={a.sub} onClick={() => void run({ t: "xi", form: best.form, xi: best.xi })}>자동 구성 <b className={a.plus}>+{best.gain.toFixed(1)}</b></button>}<button type="button" className={a.link} onClick={() => go("squad")}>스쿼드 편집 ›</button></span></header>
          <button type="button" className={l.eleven} onClick={() => go("squad")} aria-label="스쿼드 편집">{spots.map(({ s, i, css }) => <span key={i} style={css}>{xi[i] ? <PCard c={xi[i]!} v={slotOvr(xi[i]!, s.role)} role={s.role} quiet /> : <span className={a.hole}>{s.role}</span>}</span>)}</button>
        </div>
      </section>
      {edit && <ClubEdit save={save} run={run} onClose={() => setEdit(false)} />}
    </>
  );
}
