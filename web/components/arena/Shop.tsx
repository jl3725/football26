"use client";
import { PACK, PITY, PRICE } from "@/lib/arena/pack";
import { priceOf, SERIES, shelf } from "@/lib/arena/special";
import type { Save } from "@/lib/arena/store";
import { emptyTN, ROUNDS, stage, type Night } from "@/lib/arena/tonight";
import type { Data, Issue, Sp } from "@/lib/arena/types";
import { FormOdds, period } from "./Form";
import { Odds, OddsBar, PackArt } from "./Pack";
import { envelope, NightInfo, today3, unseen, useNow } from "./Tonight";
import { Coin } from "./ui";
import a from "./arena.module.css";
import p from "./pack.module.css";

const coins = (n: number) => (Number.isFinite(n) ? n.toLocaleString() : "∞");
/** 특별판 팩 한 칸 — 지금 받을 수 있는 호(고르던 팩 → 미보유 카드가 남은 가장 새 호 → 가장 새 호). 파는 호·가격·여는 조건은 special.ts(SERIES·shelf·openForm) 그대로, 파는 호가 없어도 자리는 남긴다. */
function Special({ kind, save, d, onSpecial, go }: { kind: Sp["kind"]; save: Save; d: Data; onSpecial: (key: string) => void; go: () => void }) {
  const s = SERIES[kind], list = shelf(d, kind), got = (x: Issue) => x.cards.filter((c) => save.own[c.id]).length;
  const held = d.issues.find((x) => x.kind === kind && x.key === save.offer?.issue), i = held ?? list.find((x) => got(x) < x.cards.length) ?? list[0];
  const have = i ? got(i) : 0, n = i?.cards.length ?? 0, full = !!i && !held && have === n, other = !!save.offer && !held, price = priceOf(save, kind), short = price - save.coins, can = !!i && (!!held || (!full && !other && short <= 0));
  const [k, state] = !i ? ["no", "파는 호 없음"] : held ? ["ok", "고르던 팩 있음 · 세 장 선택 대기"] : full ? ["no", "이 호 전부 보유"] : other ? ["no", `먼저 고를 팩 있음 · ${d.issues.find((x) => x.key === save.offer!.issue)?.tag ?? ""}`] : short > 0 ? ["short", `${short.toLocaleString()} 코인 부족`] : ["ok", price ? "개봉 가능" : "무료 개봉권 1장"];
  return (
    <li className={p.bay} data-kind={kind} data-off={!i || full ? "1" : undefined}>
      <span className={p.plinth}><PackArt kind={kind} tag={i?.tag} m={i ? +i.to.slice(5, 7) : undefined} /></span>
      <div className={p.info}>
        <p className={p.name}><span>{s.en} PACK</span><span>{s.ko} 11 + 7 가운데 한 장</span></p>
        <dl className={p.spec}>
          <div><dt>판매 호</dt><dd>{i ? `${i.tag} · ${period(i)}` : "없음"}</dd></div>
          <div><dt>내용물</dt><dd>{i ? `이 호 ${n}장 가운데 ` : ""}세 장을 펼쳐 한 장 선택 <FormOdds kind={kind} /></dd></div>
          <div><dt>가격</dt><dd>{price ? <span className={p.num}><Coin n={price} /></span> : "무료 개봉권"}</dd></div>
          <div><dt>보유</dt><dd>{i ? <>{have} / {n}<u className={p.meter} role="img" aria-label={`${n}장 중 ${have}장 보유`}>{i.cards.map((c) => <i key={c.id} data-on={save.own[c.id] ? "1" : undefined} />)}</u></> : "–"}</dd></div>
          <div><dt>상태</dt><dd data-s={k}>{state}</dd></div>
        </dl>
        <p className={p.buy}>{full ? <span className={p.done}>COMPLETE</span> : i ? <><button type="button" className={a.cta} disabled={!can} onClick={() => onSpecial(i.key)}>{held ? "이어서 고르기" : price ? <><Coin n={price} /> 개봉</> : "무료 개봉권으로 개봉"}</button><small>보유 {coins(save.coins)} 코인</small></> : null}
          <button type="button" className={a.link} onClick={go}>베스트 11 보기 ›</button></p>
      </div>
    </li>
  );
}
/** PACKS 탭 — 팩 다섯 가지를 선반에. 다섯 장을 여는 팩(DAILY·STAR)과 세 장에서 한 장을 고르는 팩(TONIGHT·HOT FORM·MONTHLY XI). */
export default function Shop({ save, d, night, onPack, onSpecial, go }: { save: Save; d: Data; night: { n: Night | null; onPlay: () => void; onResult: () => void }; onPack: (premium: boolean) => void; onSpecial: (key: string) => void; go: (t: "tonight" | "form", k?: Sp["kind"]) => void }) {
  const tn = save.tn ?? emptyTN, st = stage(tn, night.n, useNow()), todo = st.k === "pick" ? st.n : 0, news = unseen(tn).length, wait = tn.picks.filter((x) => !x.grade).length, star = PITY - save.miss;
  return (
    <div className={p.shop}>
      <section>
        <header><h2>PACKS <span>코인은 경기로만 획득 · 결제 없음</span><Odds /></h2></header>
        <ul className={p.shelf}>
          <li className={p.bay} data-kind="daily" data-off={save.free ? "1" : undefined}>
            <span className={p.plinth}><PackArt kind="daily" /></span>
            <div className={p.info}>
              <p className={p.name}><span>DAILY PACK</span><span>매일 자정에 하나 도착하는 무료 팩</span></p>
              <dl className={p.spec}><div><dt>내용물</dt><dd>선수 카드 {PACK}장</dd></div><div><dt>가격</dt><dd>무료 · 하루 한 번</dd></div><div><dt>오늘</dt><dd>{save.free ? "개봉 완료" : "개봉 가능"}</dd></div></dl>
              <p className={p.buy}><button type="button" className={a.cta} disabled={save.free} onClick={() => onPack(false)}>{save.free ? "내일 다시 도착" : "무료 개봉"}</button></p>
            </div>
          </li>
          <li className={p.bay} data-kind="star">
            <span className={p.plinth}><PackArt kind="star" /></span>
            <div className={p.info}>
              <p className={p.name}><span>STAR PACK</span><span>82 이상 한 장 확정</span></p>
              <dl className={p.spec}><div><dt>내용물</dt><dd>선수 카드 {PACK}장 · 82 이상 한 장 확정</dd></div><div><dt>가격</dt><dd><span className={p.num}><Coin n={PRICE} /></span></dd></div>
                <div><dt>86 이상</dt><dd>확정까지 {star}팩<u className={p.meter} role="img" aria-label={`${PITY}팩 중 ${save.miss}팩`}>{Array.from({ length: PITY }, (_, k) => <i key={k} data-on={k < save.miss ? "1" : undefined} />)}</u></dd></div></dl>
              <p className={p.buy}><button type="button" className={a.cta} disabled={save.coins < PRICE} onClick={() => onPack(true)}><Coin n={PRICE} /> 개봉</button><small>{save.coins < PRICE ? `${(PRICE - save.coins).toLocaleString()} 코인 부족` : `보유 ${coins(save.coins)} 코인`}</small></p>
            </div>
          </li>
        </ul>
      </section>
      <OddsBar />
      <section>
        <header><h2>PICK ONE <span>세 장 가운데 한 장을 고르는 팩</span></h2></header>
        <ul className={p.shelf} data-n="3">
          <li className={p.bay} data-kind="tonight" style={{ alignContent: "start" }}>
            <span {...envelope(st.pack, p.plinth)}><PackArt kind="tonight" /></span>
            <div className={p.info}>
              <p className={p.name}><span>{st.pack}</span><span>{st.w ? `${st.w.ko} 경기하는` : "곧 경기하는"} 선수 셋 가운데 한 장</span></p>
              <dl className={p.spec}><div><dt>내용물</dt><dd>가린 세 장에서 한 장 · 하루 {ROUNDS.length}라운드 <NightInfo /></dd></div><div><dt>가격</dt><dd>무료</dd></div><div><dt>등급</dt><dd>고른 선수의 실제 경기 평점으로 확정</dd></div>
                <div><dt>경기일</dt><dd>{st.w ? st.w.ko : wait ? "경기 결과 대기" : "예정 없음"}</dd></div><div><dt>오늘</dt><dd>{news ? `등급 확정 ${news}장` : todo ? `남은 라운드 ${todo} / ${ROUNDS.length}` : wait ? `봉인 카드 ${wait}장 · 경기 뒤 공개` : save.tn && today3(save.tn).some(Boolean) ? "오늘 선택 완료" : "고를 수 있는 경기 없음"}</dd></div></dl>
              <p className={p.buy}>{news ? <button type="button" className={a.cta} onClick={night.onResult}>등급 확인</button> : night.n && todo ? <button type="button" className={a.cta} onClick={night.onPlay}>{todo === ROUNDS.length ? "카드 고르기" : `이어서 고르기 ${todo}장`}</button> : null}<button type="button" className={a.link} onClick={() => go("tonight")}>전적 보기 ›</button></p>
            </div>
          </li>
          <Special kind="form" save={save} d={d} onSpecial={onSpecial} go={() => go("form")} />
          <Special kind="month" save={save} d={d} onSpecial={onSpecial} go={() => go("form", "month")} />
        </ul>
      </section>
    </div>
  );
}
