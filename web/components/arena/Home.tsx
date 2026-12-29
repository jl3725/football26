"use client";
import { useMemo, useState, type CSSProperties } from "react";
import { units } from "@/lib/arena/engine";
import { PITY, PRICE } from "@/lib/arena/pack";
import { foeOf, mySide } from "@/lib/arena/rivals";
import { better, slotOvr } from "@/lib/arena/squad";
import { fromCode, points, REWARD, toCode, type Save } from "@/lib/arena/store";
import type { Run } from "@/lib/arena/useSave";
import { STYLE, type Card, type Data } from "@/lib/arena/types";
import { leagueName } from "@/lib/leagues";
import { FORMATIONS } from "@/lib/xi";
import Info from "../Info";
import { clubBg } from "../player/format";
import { Face } from "../v2/kit";
import { Foil, Odds } from "./Pack";
import { FormBand } from "./Form";
import { NightBand } from "./Tonight";
import type { Night } from "@/lib/arena/tonight";
import { Coin, Crest, Full, PCard } from "./ui";
import a from "./arena.module.css";

/** 기록 옮기기 — 이 브라우저에만 저장되므로, 글자 코드로 내보내고 다른 기기에서 불러온다. */
export function Move({ save, put, onClose }: { save?: Save; put?: (s: Save) => void; onClose: () => void }) {
  const [code, setCode] = useState(""), [text, setText] = useState(""), [msg, setMsg] = useState(""), [sure, setSure] = useState<Save | null>(null);
  const out = async () => { if (!save) return; const c = await toCode(save).catch(() => ""); setCode(c); if (!c) { setMsg("이 브라우저에서는 코드를 만들 수 없음"); return; } try { await navigator.clipboard.writeText(c); setMsg("코드 복사 완료"); } catch { setMsg("아래 코드를 길게 눌러 복사"); } };
  const inn = async () => { const s = await fromCode(text); if (!s) { setMsg("올바르지 않은 코드"); setSure(null); } else { setSure(s); setMsg(`카드 ${Object.keys(s.own).length}장 · 코인 ${s.coins.toLocaleString()} 기록. ${save ? "불러오면 지금 기록은 사라짐" : "불러오기 준비 완료"}`); } };
  return (
    <Full label="기록 옮기기" onClose={onClose} className={a.modal}><div>
      <header><h2>TRANSFER SAVE <span>기록 옮기기</span></h2><button type="button" className={a.x} onClick={onClose} aria-label="닫기">×</button></header>
      <p>{put ? "기록은 이 브라우저에만 저장. 아이폰 사파리는 7일 동안 방문이 없으면 지울 수 있어 코드 보관 권장" : "계정에 저장 중. 코드는 보관용 사본"}</p>
      {save && <button type="button" className={a.cta} onClick={out}>기록 코드 복사</button>}{code && <textarea readOnly value={code} rows={3} aria-label="기록 코드" onFocus={(e) => e.target.select()} />}
      {put && <><label>다른 기기의 코드<textarea value={text} rows={3} onChange={(e) => { setText(e.target.value); setSure(null); }} placeholder="ARENA1. 으로 시작하는 코드" /></label>
      {sure ? <button type="button" className={a.cta} onClick={() => { put(sure); onClose(); }}>이 기록으로 바꾸기</button> : <button type="button" className={a.sub} onClick={inn} disabled={!text.trim()}>코드 확인</button>}</>}
      {msg && <p role="status">{msg}</p>}</div></Full>
  );
}
export default function Home({ save, run, d, xi, go, onPack, onPlay, night, onMove }: { onMove: () => void; night: { n: Night | null; err: boolean; onPlay: () => void; onResult: () => void; onPractice: () => void }; save: Save; run: Run; d: Data; xi: (Card | null)[]; go: (t: "tonight" | "form" | "squad" | "packs" | "cards") => void; onPack: (premium: boolean) => void; onPlay: (i: number) => void }) {
  const ready = xi.every(Boolean), side = useMemo(() => (ready ? mySide(xi as Card[], save.form, save.style) : null), [xi, ready, save.form, save.style]), foes = useMemo(() => save.rivals.map((r) => foeOf(d, r)), [d, save.rivals]), own = useMemo(() => Object.keys(save.own).flatMap((id) => { const c = d.byId.get(id); return c ? [c] : []; }), [save.own, d]), best = useMemo(() => better(own, xi, save.form), [own, xi, save.form]), left = save.games.filter((g) => !g).length, r = save.rec, n = r.w + r.d + r.l;
  const order = FORMATIONS[save.form].map((s, i) => ({ s, i })).sort((p, q) => q.s.y - p.s.y || p.s.x - q.s.x).reverse();
  return (
    <>
      <NightBand save={save} d={d} go={() => go("tonight")} {...night} />
      <section className={a.top}>
        <button type="button" className={a.free} onClick={() => (save.free ? go("packs") : onPack(false))} data-done={save.free ? "1" : undefined}>
          <Foil kind="daily" /><span><small>DAILY PACK</small><b>{save.free ? "내일 다시 도착" : "오늘의 무료 팩"}</b><i>{save.free ? "매일 자정에 하나" : "선수 카드 5장"}</i>{!save.free && <em>개봉</em>}</span></button>
        <div className={a.day}>
          <header><h2>TODAY'S FIXTURES <span>{left ? `남은 경기 ${left}` : "오늘 경기 완료"}</span></h2></header>
          <ul>{foes.map((f, i) => { const g = save.games[i], live = save.live?.i === i; if (!f) return null; const win = g ? (g.gf > g.ga ? "w" : g.gf === g.ga ? "d" : "l") : ""; return (
            <li key={i}><button type="button" onClick={() => onPlay(i)} disabled={!!g || (!ready && !live) || (!!save.live && !live)} data-r={win} style={{ "--c": clubBg(f.color) } as CSSProperties}>
              {f.crest && <img className={a.ghost} src={f.crest} alt="" aria-hidden="true" />}
              <span className={a.lv} data-lv={i}>{REWARD[i].key}</span><Crest src={f.crest} name={f.name} color={f.color} size={58} /><b>{f.name}</b><small>{f.kind === "club" ? leagueName(f.league) : f.note}</small>
              <span className={a.meta}><i>OVR <b>{f.ovr.toFixed(1)}</b></i><i>{STYLE[f.style].ko}</i></span>
              <span className={a.stars}>{[...f.side.xi].sort((p, q) => q.ovr - p.ovr).slice(0, 3).map((m, j) => <Face key={m.name} club={m.club} league={m.league} name={m.name} color={clubBg(f.color)} size={j ? 62 : 82} />)}</span>
              {g ? <span className={a.res}><b>{g.gf}–{g.ga}</b><Coin n={g.coin} plus /></span> : <span className={a.res}><em>{live ? "이어서 보기" : ready ? "경기 시작" : "선발 빈 자리"}</em><Coin n={REWARD[i].w} plus /></span>}
            </button></li>); })}</ul>
        </div>
      </section>
      <section className={a.block}>
        <header><h2>MY XI <span>{save.form} · {STYLE[save.style].ko}{side ? ` · 전력 ${units(side).all.toFixed(1)}` : ""}</span></h2><span className={a.pair}>{best.gain >= 0.05 && <button type="button" className={a.sub} onClick={() => void run({ t: "xi", form: best.form, xi: best.xi })}>자동 구성 <b className={a.plus}>+{best.gain.toFixed(1)}</b></button>}<button type="button" className={a.link} onClick={() => go("squad")}>스쿼드 편집 ›</button></span></header>
        <button type="button" className={a.strip} onClick={() => go("squad")} aria-label="스쿼드 편집">{order.map(({ s, i }) => <span key={i}>{xi[i] ? <PCard c={xi[i]!} v={slotOvr(xi[i]!, s.role)} role={s.role} quiet /> : <span className={a.hole}>{s.role}</span>}</span>)}</button>
      </section>
      <FormBand save={save} d={d} go={() => go("form")} />
      <section className={a.duo}>
        <div className={a.block}><header><h2>SEASON {save.month.replace("-", ".")} <span>한 달이 한 시즌</span></h2></header>
          <dl className={a.season}><div><dt>승점</dt><dd>{points(r)}</dd></div><div><dt>경기</dt><dd>{n}</dd></div><div><dt>승·무·패</dt><dd>{r.w}·{r.d}·{r.l}</dd></div><div><dt>득실</dt><dd>{r.gf - r.ga > 0 ? "+" : ""}{r.gf - r.ga}</dd></div></dl>
          {save.past.length > 0 && <p className={a.past}>{save.past.slice(0, 4).map((p) => <span key={p.month}>{p.month.replace("-", ".")} <b>승점 {points(p.rec)}</b></span>)}</p>}</div>
        <div className={a.block}><header><h2>STAR PACK <span>82 이상 한 장 확정</span><Odds /></h2></header>
          <div className={a.shop}><Foil kind="star" /><div><p>86 이상 확정까지 <b>{PITY - save.miss}팩</b></p><u role="img" aria-label={`${PITY}팩 중 ${save.miss}팩`}><i style={{ width: `${(save.miss / PITY) * 100}%` }} /></u><button type="button" className={a.cta} disabled={save.coins < PRICE} onClick={() => onPack(true)}><Coin n={PRICE} /> 개봉</button><small>{save.coins < PRICE ? `${(PRICE - save.coins).toLocaleString()} 코인 부족` : `보유 ${save.coins.toLocaleString()} 코인`}</small></div></div></div>
      </section>
      <footer className={a.foot}><button type="button" onClick={onMove}>기록 옮기기</button><span>카드 OVR·포지션·소속은 SCOUT.AI 값 그대로, 매일 갱신</span><Info label="ARENA 안내"><p>실제 선수 데이터로 만든 비공식 게임. 코인은 경기로만 얻으며 결제 기능 없음</p></Info></footer>
    </>
  );
}
