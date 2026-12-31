"use client";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { still } from "@/lib/motion";
import { sweep } from "@/lib/holo";
import { better } from "@/lib/arena/squad";
import { formOf } from "@/lib/arena/shape";
import type { Save } from "@/lib/arena/store";
import { stack } from "@/lib/arena/copies";
import { GAP, onSale, priceOf, SERIES, SHELF } from "@/lib/arena/special";
import { pidOf, tierOf, type Card, type Data, type Issue, type Sp } from "@/lib/arena/types";
import type { Run } from "@/lib/arena/useSave";
import { surname } from "@/lib/names";
import Info from "../Info";
import { FieldGround, XITV } from "../v2/field";
import { deed } from "./card";
import { Raised } from "./Finish";
import Fx, { FX_IN } from "./Fx";
import { PackArt, PackIntro } from "./Pack";
import { Back, Coin, Crest, Full, PCard, useCrest } from "./ui";
import a from "./arena.module.css";
import f from "./form.module.css";

const day = (s: string) => `${+s.slice(5, 7)}.${+s.slice(8, 10)}`;
export const period = (i: { from: string; to: string }) => `${day(i.from)}~${day(i.to)}`;
/** 자리 — 선발 11명을 4-3-3 그림 위에. 센터백 둘과 미드필더 셋은 뽑힌 순서대로. */
const SPOT: Record<string, [number, number][]> = { GK: [[50, 89]], LB: [[13, 63.5]], CB: [[37, 67], [63, 67]], RB: [[87, 63.5]], MID: [[50, 43.5], [23, 40], [77, 40]], LW: [[18, 16]], ST: [[50, 13]], RW: [[82, 16]] };
export function spots(cards: Card[]): { c: Card; x: number; y: number }[] { const n: Record<string, number> = {}; return cards.filter((c) => c.sp!.first).map((c) => { const r = c.sp!.role, i = (n[r] = (n[r] ?? -1) + 1), [x, y] = SPOT[r][i]; return { c, x, y }; }); }
/** 다음 주간 호가 나올 때가 지났는지 — 대표팀 기간은 다음 주와 합쳐 낸다(src/arena_special.py MIN_POOL). 발행은 그 주 월요일 이틀 안. */
const late = (i: Issue) => i.kind === "form" && Date.now() - Date.parse(`${i.to}T00:00:00Z`) > 9 * 864e5;
/** 뽑힌 이유 — 저장된 기록만으로. */
export function why(s: Sp): string[] {
  const d = deed(s.g, s.a), out: string[] = []; if (s.kind === "form") out.push(d ? `${s.min}분 ${[s.g && `${s.g}골`, s.a && `${s.a}도움`].filter(Boolean).join(" ")}` : s.cs ? `${s.min}분 무실점` : `${s.min}분 출전`); else out.push(`${s.n}경기 ${[s.g && `${s.g}골`, s.a && `${s.a}도움`, s.cs && `무실점 ${s.cs}`].filter(Boolean).join(" ") || `${s.min}분`}`);
  if (s.avg != null && s.r - s.avg >= .1) out.push(`시즌 평균보다 +${(s.r - s.avg).toFixed(1)}`); return out.map((x) => x.replace(/ /g, "\u00a0"));
}
export const Rules = () => (
  <Info label="선정 기준" wide><p>평점에 상대 수준을 더하고 뺀 뒤, 같은 자리 선수의 시즌 평균과 비교한 순위. 20분 이상 출전한 경기만 사용</p><ul><li>주간 — 화요일~월요일. 경기가 적은 주는 다음 주와 합산. 선발 +2, 벤치 +1</li><li>월간 — 3경기 이상. 선발 +3, 벤치 +2</li><li>한 구단에서 주간 3명, 월간 2명까지</li><li>카드의 OVR과 기록은 발행 때 그대로 보존. 지금 OVR이 더 높아지면 경기에는 높은 쪽 적용</li></ul></Info>
);
export const FormOdds = ({ kind }: { kind: Sp["kind"] }) => <Info label="팩 확률"><p>기준 카드 한 장을 미보유 카드에서 같은 확률로 뽑고, OVR 차이 {GAP} 이내이면서 자리가 다른 두 장을 더해 세 장 구성. 그중 한 장 선택. 이미 가진 카드는 나오지 않음. 최근 {SHELF}개 {kind === "form" ? "주" : "달"}까지 개봉 가능</p></Info>;

function Match({ c }: { c: Card }) {
  const s = c.sp!, [opp] = useCrest(s.opp), up = s.avg != null ? s.r - s.avg : 0, pos = (x: number) => `${Math.max(0, Math.min(100, ((x - 5) / 5) * 100))}%`;
  return (
    <div className={f.fact}>
      <p className={f.vs}>{s.kind === "form" ? <><Crest src={opp} name={s.opp} size={34} /><span><small>{day(s.on)} · {s.ha === "H" ? "홈" : "원정"}</small><b>{s.opp}</b></span></> : <span><small>{period(s)}</small><b>{s.n}경기</b></span>}<em>{deed(s.g, s.a, s.cs, s.kind === "form" ? 1 : 2) || `${s.min}′`}</em></p>
      <div className={f.meter} role="img" aria-label={`평점 ${s.r}${s.avg != null ? `, 시즌 평균 ${s.avg}` : ""}`}><b>{s.r.toFixed(1)}</b><span><i style={{ width: pos(s.r) }} />{s.avg != null && <u style={{ left: pos(s.avg) }} />}</span></div>
      <dl><div><dt>평점</dt><dd>{s.r.toFixed(2)}</dd></div><div><dt>시즌 평균</dt><dd>{s.avg != null ? s.avg.toFixed(2) : "–"}{up >= .05 && <i>+{up.toFixed(2)}</i>}</dd></div><div><dt>{c.pos} 순위</dt><dd>{s.rank}위 <small>/ {s.of}명</small></dd></div><div><dt>발행 OVR</dt><dd>{s.base} <i>+{s.up}</i></dd></div></dl>
    </div>
  );
}
/** 주간·월간 베스트 — 이번 호를 가운데 크게, 지난 호는 화살표로. 누르면 그 경기와 뽑힌 이유. */
export default function Form({ save, d, run, kind: ask, onKind, onHistory, onPack }: { save: Save; d: Data; run: Run; kind: Sp["kind"]; onKind: (k: Sp["kind"]) => void; onHistory: (id: string) => void; onPack: (key: string) => void }) {
  const kinds = (["form", "month"] as const).filter((k) => d.issues.some((i) => i.kind === k)), kind = kinds.includes(ask) ? ask : "form", list = useMemo(() => d.issues.filter((i) => i.kind === kind), [d, kind]), [n, setN] = useState(0), i = list[Math.min(n, list.length - 1)] as Issue | undefined, [sel, setSel] = useState(""), side = useRef<HTMLElement>(null);
  useEffect(() => { setN(0); setSel(""); }, [kind]);
  if (!i) return <p className={a.none}>첫 HOT FORM 발행 준비 중</p>;
  const on = i.cards.find((c) => c.id === sel) ?? [...i.cards].filter((c) => save.own[c.id]).sort((p, q) => q.ovr - p.ovr)[0] ?? [...i.cards].sort((p, q) => q.ovr - p.ovr)[0], have = i.cards.filter((c) => save.own[c.id]).length, sale = onSale(d, i.key), price = priceOf(save, kind), open = save.offer?.issue === i.key, other = save.offer && !open;
  const tap = (c: Card) => { setSel(c.id); if (window.matchMedia("(max-width: 900px)").matches) setTimeout(() => side.current?.scrollIntoView({ behavior: still() ? "auto" : "smooth", block: "nearest" }), 30); };
  const one = (c: Card) => <button type="button" onClick={() => tap(c)} aria-pressed={on.id === c.id} aria-label={`${c.name} ${c.ovr}${save.own[c.id] ? " 보유" : " 미보유"}`}><PCard c={c} off={save.own[c.id] ? undefined : "soft"} quiet />{save.own[c.id] && <i className={f.ok} aria-hidden="true" />}</button>;
  return (
    <div className={f.form} data-kind={kind}>
      <header className={f.top}><h2>{SERIES[kind].en} <span>{SERIES[kind].ko} 11 + 7</span><Rules /></h2>{kinds.length > 1 && <div className={a.chips}>{kinds.map((k) => <button key={k} type="button" aria-pressed={k === kind} onClick={() => onKind(k)}>{k === "form" ? "WEEKLY" : "MONTHLY"}</button>)}</div>}
        <nav aria-label="호 이동"><button type="button" onClick={() => { setN(n + 1); setSel(""); }} disabled={n >= list.length - 1} aria-label="이전 호">‹</button><p><b>{i.tag}</b><span>{period(i)}</span></p><button type="button" onClick={() => { setN(n - 1); setSel(""); }} disabled={n <= 0} aria-label="다음 호">›</button></nav></header>
      {n === 0 && late(i) && <p className={f.gap}>다음 호 준비 중 · 대표팀 기간은 다음 주와 합본</p>}
      <div className={f.cols}>
        <section className={f.board}>
          <div className={f.grass}><FieldGround f={XITV} />{spots(i.cards).map(({ c, x, y }) => <span key={c.id} style={{ left: `${x}%`, top: `${y}%` }}>{one(c)}</span>)}</div>
          <h3>BENCH <span>벤치 +{SERIES[kind].up[1]}</span></h3><ul className={f.bench}>{i.cards.filter((c) => !c.sp!.first).map((c) => <li key={c.id}>{one(c)}</li>)}</ul>
        </section>
        <aside className={f.side} ref={side}>
          <div className={f.pick} key={on.id}><span><PCard c={on} tag={save.own[on.id] ? undefined : <span data-none="1">미보유</span>} /></span><div><small>{on.sp!.first ? "BEST XI" : "BENCH"} · {on.club}</small><b>{on.name}</b><p>{why(on.sp!).join(" · ")}</p>{save.own[on.id]?.via === "tn" && <em>SCOUTED</em>}<button type="button" className={a.sub} onClick={() => onHistory(on.id)}>PLAYER HISTORY</button></div></div>
          <Match c={on} />
          <div className={f.buy}>
            <header><h3>COLLECTION <span>{have} / {i.cards.length}</span></h3>{have === i.cards.length && <em>COMPLETE</em>}</header>
            <u role="img" aria-label={`${i.cards.length}장 중 ${have}장 보유`}>{i.cards.map((c) => <i key={c.id} data-on={save.own[c.id] ? "1" : undefined} />)}</u>
            {!sale ? <p className={f.off}>팩 판매가 끝난 호</p> : have === i.cards.length ? null : <div className={f.deal}><span><PackArt kind={kind} tag={i.tag} m={+i.to.slice(5, 7)} /></span><div><p>세 장을 펼쳐 한 장 선택 <FormOdds kind={kind} /></p><button type="button" className={a.cta} disabled={!open && (!!other || save.coins < price)} onClick={() => onPack(i.key)}>{open ? "이어서 고르기" : <>{price ? <Coin n={price} /> : "무료 개봉권"} {SERIES[kind].en} PACK</>}</button><small>{open ? "" : other ? `먼저 고를 팩 있음 · ${d.issues.find((x) => x.key === save.offer!.issue)?.tag ?? ""}` : save.coins < price ? `${(price - save.coins).toLocaleString()} 코인 부족` : `보유 ${Number.isFinite(save.coins) ? save.coins.toLocaleString() : "∞"} 코인`}</small></div></div>}
          </div>
        </aside>
      </div>
    </div>
  );
}
/** 특별판 팩 — 세 장이 차례로 뒤집히고, 한 장을 고른다. 닫아도 세 장은 그대로 남는다. */
export function FormPack({ save, d, run, intro, onClose }: { save: Save; d: Data; run: Run; /** 방금 산 팩 — 팩이 열리는 장면부터. 이어서 여는 팩은 세 장이 바로 보인다 */ intro?: boolean; onClose: () => void }) {
  const [offer] = useState(save.offer), cs = useMemo(() => (offer?.ids ?? []).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; }), [offer, d]), [had] = useState(save.own), [own] = useState(() => Object.keys(save.own).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; })), [xi] = useState(() => save.xi.map((id) => (id ? d.byId.get(id) ?? null : null)));
  const gain = useMemo(() => { const f = formOf(save), b = better(own, xi, f).gain; return cs.map((c) => better([...own, c], xi, f).gain - b); }, [cs, own, xi, save.form, save.xy]), calm = still(), [pre, setPre] = useState(!!intro && !calm), [n, setN] = useState(calm || !intro ? 3 : 0), [me, setMe] = useState<number | null>(null), [got, setGot] = useState(false), [err, setErr] = useState(""), [busy, setBusy] = useState(false), i = d.issues.find((x) => x.key === offer?.issue);
  const shut = useCallback(() => setPre(false), []), box = useRef<HTMLSpanElement>(null);
  useEffect(() => { if (pre || n >= cs.length) return; const t = setTimeout(() => setN(n + 1), n ? 460 : 560); return () => clearTimeout(t); }, [pre, n, cs.length]);
  const take = async () => { if (me == null || busy) return; setBusy(true); const o = await run({ t: "take", i: me }); setBusy(false); if ("err" in o) setErr(o.err); else setGot(true); };
  if (!i) return null; const c = me != null ? cs[me] : null, win = got && !!c, fx = i.kind === "form" ? "hot" as const : "world" as const;
  return (
    <Full label={`${SERIES[i.kind].en} 팩`} onClose={onClose} className={f.pack} style={{ "--glow": i.kind === "form" ? "255 32 56" : "255 214 130" } as CSSProperties}>
      {pre && <PackIntro kind={i.kind} tag={i.tag} m={+i.to.slice(5, 7)} onEnd={shut} />}
      <h2>{SERIES[i.kind].en} PACK <span>{i.tag} · {got ? "내 카드로 추가" : "한 장 선택"}</span></h2>
      {win && c && <><div className={f.mine} data-kind={i.kind} style={{ "--in": `${calm ? 0 : FX_IN[fx]}ms` } as CSSProperties}><span ref={box}><PCard c={c} /></span><p><b>{c.name}</b><span>{why(c.sp!).join(" · ")}</span>{gain[me!] >= .05 && <em>선발 평균 +{gain[me!].toFixed(1)}</em>}</p><Raised x={stack({ ...had }, c, () => ({ n: 1, at: "", ovr: c.ovr }))} /></div><Fx kind={fx} card={box} /></>}
      {!win && <div className={f.focus} aria-hidden="true">{c ? <span key={c.id}><PCard c={c} /></span> : n >= cs.length ? "눌러서 크게 보기" : ""}</div>}
      {!pre && !win && <ul data-n={cs.length}>{cs.map((x, k) => <li key={x.id} data-me={me === k ? "1" : undefined} data-out={me != null && me !== k ? "1" : undefined}><button type="button" disabled={k >= n || got} aria-pressed={me === k} onClick={() => setMe(k)} aria-label={k < n ? `${x.name} ${x.ovr}` : "뒤집는 중"}>
        <span className={f.turn} data-on={k < n ? "1" : undefined} ref={(e) => { if (k < n && e && !e.dataset.lit) { e.dataset.lit = "1"; setTimeout(() => sweep(e.querySelector<HTMLElement>("[data-holo]")), 420); } }}><span><Back glow={tierOf(x.ovr).key} kind={i.kind} /></span><span>{k < n && <PCard c={x} />}</span></span></button>
        <p data-on={k < n ? "1" : undefined}><b>{surname(x.name)}</b><span>{why(x.sp!)[0]}</span><em data-up={gain[k] >= .05 ? "1" : undefined}>{gain[k] >= .05 ? `선발 평균 +${gain[k].toFixed(1)}` : "벤치 전력"}</em></p></li>)}</ul>}
      <footer>{err && <p role="alert">{err}</p>}{got ? <button type="button" className={a.cta} onClick={onClose}>확인</button> : <><button type="button" className={a.cta} disabled={me == null || busy} onClick={() => void take()}>{c ? `${surname(c.name)} 카드 받기` : "카드 선택"}</button><button type="button" className={a.link} onClick={onClose}>나중에 고르기</button></>}</footer>
    </Full>
  );
}
/** TONIGHT 에서 고른 선수가 그 경기로 베스트에 뽑힌 날. */
export function Scouted({ save, d, run }: { save: Save; d: Data; run: Run }) {
  const cs = (save.gift ?? []).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; }), done = () => void run({ t: "gift" }); if (!cs.length) return null;
  return <Full label="SCOUTED" onClose={done} className={f.pack} style={{ "--glow": "255 32 56" } as CSSProperties}><h2>SCOUTED <span>TONIGHT에서 고른 선수의 {SERIES.form.en} 선정</span></h2><ul data-n={cs.length}>{cs.map((c) => <li key={c.id}><PCard c={c} /><p data-on="1"><b>{surname(c.name)}</b><span>{why(c.sp!)[0]}</span></p></li>)}</ul><footer><button type="button" className={a.cta} onClick={done}>카드 받기</button></footer></Full>;
}
/** 홈의 특별판 한 칸 — 가장 새 호에서 가장 높은 세 장. */
export function FormBand({ kind, save, d, go }: { kind: Sp["kind"]; save: Save; d: Data; go: () => void }) {
  const i = d.issues.find((x) => x.kind === kind); if (!i) return null; const have = i.cards.filter((c) => save.own[c.id]).length, [x, y, z] = [...i.cards].sort((p, q) => q.ovr - p.ovr || q.sp!.r - p.sp!.r);
  return <button type="button" className={f.band} data-kind={kind} onClick={go}><span><small>{i.tag}</small><b>{SERIES[kind].en}</b><i>{SERIES[kind].ko} · {period(i)}</i><u role="img" aria-label={`${i.cards.length}장 중 ${have}장 보유`}>{i.cards.map((c) => <s key={c.id} data-on={save.own[c.id] ? "1" : undefined} />)}</u><em>보유 {have} / {i.cards.length}</em></span><span>{[y, x, z].filter(Boolean).map((c) => <i key={c.id}><PCard c={c} quiet /></i>)}</span></button>;
}
