"use client";
import { createContext, useContext, useState, type CSSProperties, type ReactNode } from "react";
import { useCutouts } from "@/lib/cutouts";
import { surname } from "@/lib/names";
import { nat3 } from "@/lib/arena/nat";
import { kick, type Grade } from "@/lib/arena/tonight";
import type { Print } from "@/lib/arena/copies";
import { tierOf, type Card } from "@/lib/arena/types";
import k from "./card.module.css";

// ARENA 선수 카드 — 재질은 OVR(동·은·청강·금·흑금), 빛은 경기 등급, 특별판은 HOT FORM·MONTHLY. 모양은 card.module.css, 금속 그림은 public/arena/c.
export const Crests = createContext<Record<string, [string, string]>>({});
export const useCrest = (club: string): [string, string] => useContext(Crests)[club] ?? ["", "#4a5a78"];
/** 카드마다 받은 등급(TONIGHT PACK) — 스쿼드·보유 카드 어디서나 같은 모습. at = 그 경기 날짜(봉인이면 킥오프). */
export type Mark = Grade | "sealed";
export type Got = { g: Mark; r?: number; at?: string };
export const Marks = createContext<Map<string, Got>>(new Map());
/** 카드마다의 FINISH(모은 장수) — 재질 = OVR, 빛 = 경기 등급, 만듦새 = 장수. 셋은 서로 다른 자리에 그린다: 테두리와 이름판 색 / 바깥 빛과 평점 / 안쪽 바탕·선·보석 눈금. */
export const Prints = createContext<Map<string, Print>>(new Map());
const LABEL: Partial<Record<Mark, string>> = { prime: "PRIME", hot: "ON FIRE", phenom: "PHENOMENAL", historic: "HISTORIC" }, url = (s: string) => `url(/arena/c/${s}.webp?v=1)`;
/** 골·도움 짧은 표기 — 없으면 무실점, 그것도 없으면 빈 글자. */
export const deed = (g: number, a: number, cs = 0, n = 1) => [g ? `${g}G` : "", a ? `${a}A` : ""].filter(Boolean).join(" ") || (cs ? (n > 1 ? `${cs} CS` : "CLEAN SHEET") : "");

/** 로마 숫자(I·V·X) — 글꼴에 기대지 않고 그린다. 높이 10 기준의 획과 폭. */
const ROMAN: Record<string, [string, number]> = { I: ["M.2 0H3.4V.7H2.5V9.3H3.4V10H.2V9.3H1.1V.7H.2Z", 3.6], V: ["M0 0H3.4V.7H2.6L4.3 7.4 5.9.7H4.9V0H7.4V.7H6.7L4.2 10H3.3L.8.7H0Z", 7.4], X: ["M0 0H3.3V.7H2.6L4 3.6 5.4.7H4.5V0H7.2V.7H6.4L4.4 4.5 6.9 9.3H7.5V10H4.2V9.3H4.9L3.5 6.3 2 9.3H3V10H0V9.3H.9L3.1 5.2.7.7H0Z", 7.5] };
export const roman = (n: number) => ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"][n] ?? "";
function Numeral({ n, cx, cy, w, h, e }: { n: number; cx: number; cy: number; w: number; h: number; e: "cut" | "top" }) {
  const t = roman(n), gap = .7, full = [...t].reduce((s, c) => s + ROMAN[c][1] + gap, -gap), z = Math.min(w / full, h / 10); let x = cx - (full * z) / 2;
  const at = [...t].map((c) => { const p = { d: ROMAN[c][0], x }; x += (ROMAN[c][1] + gap) * z; return p; }), put = (dx: number, dy: number, k_: string) => at.map((p, i) => <path key={k_ + i} data-e={k_} d={p.d} transform={`translate(${p.x + dx} ${cy - 5 * z + dy}) scale(${z})`} />);
  return e === "top" ? <>{put(0, 0, "top")}</> : <g opacity=".62">{put(.34, .42, "hi")}{put(-.3, -.36, "lo")}{put(0, 0, "in")}</g>;       // 새긴 글자 = 아래 밝은 모서리 + 위 어두운 모서리 + 금
}
/** 달이 도는 눈금판 — 그 달의 칸만 금으로. */
function Dial({ m }: { m: number }) {
  const [a, b] = [m * 30 - 14.4, m * 30 + 14.4].map((v) => (v * Math.PI) / 180), p = (r: number, t: number) => `${(50 + r * Math.sin(t)).toFixed(2)} ${(62 - r * Math.cos(t)).toFixed(2)}`;
  return <svg className={k.dial} viewBox="0 0 100 142" aria-hidden="true"><path data-e="arc" d={`M${p(40, a)}A40 40 0 0 1 ${p(40, b)}L${p(45.2, b)}A45.2 45.2 0 0 0 ${p(45.2, a)}Z`} /><Numeral n={m} cx={50} cy={70} w={84} h={46} e="cut" /></svg>;
}

export type CardProps = { c: Card; /** 그 자리에서의 OVR */ v?: number; role?: string; /** 갖고 있지 않은 카드 — soft 는 누구인지 보이게 */ off?: boolean | "soft"; tag?: ReactNode; quiet?: boolean; /** 등급 — 안 주면 보유 카드의 등급, null 이면 없음 */ g?: Mark | null; r?: number; /** 이름표(OPENING·LIVE) */ word?: [string, string?]; /** FINISH — 안 주면 보유 카드의 것, null 이면 없음 */ fin?: Pick<Print, "f" | "n" | "need"> | null };
/** 선수 카드 한 장 — 폭만 정하면 안쪽이 같이 커진다. */
export function PCard({ c, v, role, off, tag, quiet, g, r, word, fin }: CardProps) {
  const cut = useCutouts(c.lg)(c.club, c.name), [bad, setBad] = useState<string[]>([]), [crest, color] = useCrest(c.club), [opp] = useCrest(c.sp?.opp ?? ""), sp = c.sp, had = useContext(Marks).get(c.id), pr = useContext(Prints).get(c.id), fi = off || fin === null ? undefined : fin ?? pr, fn = fi?.f || undefined, n = v ?? c.ovr;
  const pic = [sp?.pic, cut?.head, cut !== undefined ? c.photo : ""].find((x) => x && !bad.includes(x)) ?? "", box = !!pic && pic === c.photo && !/fotmob|premierleague/.test(pic), nm = surname(c.name), long = nm.length > 14 ? 4 : nm.length > 10 ? 3 : nm.length > 8 ? 2 : 1;
  const mk = off || g === null || sp ? undefined : g ?? had?.g, rt = g ? r : had?.r, at = g ? undefined : had?.at, t = tierOf(c.ovr).key, l = mk && mk !== "prime" ? mk : "base", art = sp ? `${sp.kind}_base` : mk === "historic" ? "historic_base" : `${t}_${l}`, alt = sp ? `${sp.kind}_base2` : mk === "historic" ? "historic_base2" : l === "base" ? `${t}_base2` : l === "phenom" ? `${t}_phenom2` : "";
  const m = sp?.kind === "month" ? +sp.to.slice(5, 7) : 0, d = sp ? deed(sp.g, sp.a, sp.cs, sp.n) : "";
  return (
    <span className={k.k} data-t={sp ? "sp" : t} data-s={sp?.kind} data-l={mk ?? "base"} data-f={fn} data-p={mk === "historic" || (t === "world" && !sp) || m ? "dark" : undefined} data-holo={quiet ? undefined : ""} data-off={off ? (off === "soft" ? "soft" : "1") : undefined} data-w={word ? "1" : undefined}
      style={{ "--club": color, "--bl": url(`${art}_b`), "--fl": url(`${art}_f`), "--bm": url(`${art}_b_m`), "--fm": url(`${art}_f_m`), "--f2": alt ? url(`${alt}_f`) : "none" } as CSSProperties}>
      <span className={k.o}>
        <i className={k.b} /><span className={k.in}>{crest && <img className={k.im} src={crest} alt="" loading="lazy" />}{fn && !sp && <i className={k.film} />}{fn === 3 && !sp && <em className={k.big} aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <b key={i}>{`${nm} `.repeat(Math.ceil(44 / (nm.length + 1)))}</b>)}</em>}</span>
        {m > 0 && <Dial m={m} />}{fn && <i className={k.rim} />}
        <b className={k.ov} data-down={v != null && v < c.ovr ? "1" : undefined}>{n}</b><b className={k.ps}>{role ?? c.pos}</b>
        {pic ? <img key={pic} className={k.fa} src={pic} alt="" loading="lazy" data-box={box ? "1" : undefined} onError={() => setBad((x) => [...x, pic])} /> : <em className={k.ini} aria-hidden="true">{nm.slice(0, 2).toUpperCase()}</em>}
        {sp && <i className={k.up}>+{sp.up}</i>}
        <i className={k.f} />{alt && !quiet && <i className={k.f2} />}
        {m > 0 && <svg className={k.dial} viewBox="0 0 100 142" aria-hidden="true"><Numeral n={m} cx={50} cy={13.4} w={22} h={6.2} e="top" /></svg>}{m > 0 && <i className={k.holo} aria-hidden="true" />}
        {mk === "sealed" && <i className={k.wax} />}
        <span className={k.nm} data-n={long}><b>{nm}</b></span>
        <span className={k.ft}>{sp?.kind === "form" ? <><i>{sp.tag}</i>{opp ? <img src={opp} alt="" loading="lazy" /> : <i>{nat3(sp.opp)}</i>}<b>{d || `${sp.min}′`}</b></> : sp ? <>{crest && <img src={crest} alt="" loading="lazy" />}<i>{sp.n} GAMES</i><b className={k.na}>{d}</b></> : mk === "sealed" && at ? <><i>KICK-OFF</i><b>{kick(at).d} {kick(at).t}</b></> : <>{crest && <img src={crest} alt="" loading="lazy" />}<i>{mk && at ? at.replace(/-/g, ".") : c.club.toUpperCase()}</i><em className={k.na}>{nat3(c.nat)}</em></>}</span>
        {word ? <span className={k.rt} data-word="1">{word[0]}{word[1] && <small>{word[1]}</small>}</span> : sp ? <span className={k.rt}><small>{sp.kind === "form" ? "HOT FORM" : "MONTHLY XI"}</small>{sp.r.toFixed(1)}</span> : mk && mk !== "sealed" && rt != null ? <span className={k.rt}>{rt.toFixed(1)}{LABEL[mk] && <small>{LABEL[mk]}</small>}</span> : null}
        <i className={k.gl} />{fn && <span className={k.gem} aria-hidden="true">{[1, 2, 3].slice(0, fn).map((x) => <i key={x} />)}<small>{fi!.n < fi!.need[2] ? `${fi!.n}/${fi!.need[2]}` : `x${fi!.n}`}</small></span>}{tag && <span className={k.tag}>{tag}</span>}
      </span>
    </span>
  );
}
