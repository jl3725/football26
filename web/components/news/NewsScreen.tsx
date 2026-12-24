"use client";
import { useEffect, useMemo, useState } from "react";
import { getNews, type Article, type News, type NewsStory, type NewsTrack } from "@/lib/api";
import { CutLeague } from "@/lib/cutouts";
import { surname } from "@/lib/names";
import EnOriginal from "../EnOriginal";
import Info from "../Info";
import { md } from "../player/format";
import p from "../player/player.module.css";
import { Face, Fold } from "../v2/kit";
import s from "./news.module.css";

// 뉴스(v2) — 신문 한 면: 큰 사진 기사 + 오늘 세 줄 → 여러 매체가 다룬 이야기 → 사진 기사 줄 → 나머지는 제목만.
const KIND: Record<string, string> = { transfer: "이적", injury: "부상", match: "경기", interview: "인터뷰", official: "구단 발표", other: "기타" };
const STAGES = ["interest", "talks", "agreed", "done"], STAGE: Record<string, string> = { interest: "관심", talks: "협상", agreed: "합의", done: "확정", denied: "부인" };
const pct = (x: number) => `${Math.round(x * 100)}%`;
const By = ({ a }: { a: Article }) => <small className={s.by}><b>{a.source}</b> {md(a.published.slice(0, 10))} · {KIND[a.kind ?? "other"] ?? KIND.other}{a.stage && STAGE[a.stage] ? ` ${STAGE[a.stage]}` : ""}</small>;

/** 사진 — 원본이 막혀 있으면 빈 칸을 남기지 않고 글만. */
function Shot({ a, big, onBad }: { a: Article; big?: boolean; onBad: (link: string) => void }) {
  return (
    <a className={big ? s.lead : s.shot} href={a.link} target="_blank" rel="noreferrer">
      <span><img src={a.image} alt="" loading={big ? "eager" : "lazy"} onError={() => onBad(a.link)} /></span>
      <h4>{a.headline}</h4>{big && a.descr && <p>{a.descr}</p>}<By a={a} />
    </a>
  );
}

/** 이적 단계 — 관심 → 협상 → 합의 → 확정. 부인은 빨간 글자. */
function Stage({ k }: { k: string }) {
  if (k === "denied") return <span className={`${s.stage} ${p.weak}`}>부인</span>;
  const at = STAGES.indexOf(k);
  return at < 0 ? null : <span className={s.stage}><i aria-hidden="true">{STAGES.map((x, i) => <u key={x} data-on={i <= at ? "1" : undefined} />)}</i>{STAGE[k]}</span>;
}

function Story({ x, by, team, color }: { x: NewsStory; by: Map<string, Article>; team: string; color: string }) {
  const [open, setOpen] = useState(false), arts = x.links.flatMap((l) => by.get(l) ?? []);
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {x.players[0] ? <Face club={team} name={x.players[0]} color={color} size={48} /> : <b className={s.n}>{x.sources.length}<small>매체</small></b>}
        <span><b>{x.title}</b><small>{x.first === x.last ? md(x.last) : `${md(x.first)}–${md(x.last)}`} · {x.sources.slice(0, 3).join(" · ")}{x.sources.length > 3 ? ` 외 ${x.sources.length - 3}곳` : ""}</small></span>
        {x.kind === "transfer" && x.stage ? <Stage k={x.stage} /> : <span className={s.stage}>{KIND[x.kind] ?? ""}</span>}
      </button>
      {open && <ul>{arts.map((a) => <li key={a.link}><a href={a.link} target="_blank" rel="noreferrer">{a.headline}</a><small>{a.source} {md(a.published.slice(0, 10))}</small></li>)}</ul>}
    </li>
  );
}

function Record({ t, names, jn }: { t: NewsTrack; names: string[]; jn: string[] }) {
  const rows = (o: NewsTrack["outlets"], xs: string[]) => xs.flatMap((n) => (o?.[n] && !o[n].few ? [[n, o[n]] as const] : [])).sort((a, b) => b[1].score - a[1].score).slice(0, 8);
  const st = [...STAGES, "denied"].filter((k) => t.stages[k]), blocks = [["매체", rows(t.outlets, names)], ["기자", rows(t.journalists, jn)]] as const;
  return (
    <div className={s.record}>
      <div><h5>단계별 실제 성사</h5><ul>{st.map((k) => <li key={k}><span>{STAGE[k]}{k === "denied" ? " 보도 적중" : ""}</span><p><i style={{ width: pct(t.stages[k].rate) }} /></p><b>{pct(t.stages[k].rate)}</b><small>{t.stages[k].hits}/{t.stages[k].n}</small></li>)}</ul></div>
      {blocks.map(([ko, xs]) => xs.length > 0 && <div key={ko}><h5>{ko}별 적중</h5><ul>{xs.map(([n, o]) => <li key={n}><span>{n}</span><p><i style={{ width: pct(o.rate) }} /></p><b>{pct(o.rate)}</b><small>{o.hits}/{o.n}</small></li>)}</ul></div>)}
    </div>
  );
}

export default function NewsScreen({ team, league }: { team: string; league: string }) {
  const [d, setD] = useState<News | null>(null), [fail, setFail] = useState(false), [n, setN] = useState(0), [kind, setKind] = useState(""), [src, setSrc] = useState(""), [all, setAll] = useState(false), [bad, setBad] = useState<string[]>([]);
  useEffect(() => { let a = true; setD(null); setFail(false); getNews(team).then((x) => a && setD(x)).catch(() => a && setFail(true)); return () => { a = false; }; }, [team, n]);
  const by = useMemo(() => new Map((d?.articles ?? []).map((a) => [a.link, a])), [d]);
  if (fail) return <div className={p.flow}><p className={p.note}>뉴스 응답 없음 — 서버가 깨어나는 데 1~2분</p><button type="button" className={s.moreBtn} onClick={() => setN((x) => x + 1)}>다시 시도</button></div>;
  if (!d) return <div className={p.flow} aria-busy="true"><div className={p.wait} style={{ height: 380 }} /><div className={p.wait} style={{ height: 420 }} /></div>;
  if (!d.articles.length) return <p className={p.note}>최근 기사 없음</p>;
  const onBad = (l: string) => setBad((x) => [...x, l]), pic = (a: Article) => !!a.image && !bad.includes(a.link);
  const lead = d.articles.find((a) => pic(a) && a.descr) ?? d.articles.find(pic), stories = d.stories ?? [], sources = d.sources ?? [];
  const xs = d.articles.filter((a) => a !== lead && (!kind || (a.kind ?? "other") === kind) && (!src || a.source === src)), shots = xs.filter(pic).slice(0, 4), rest = xs.filter((a) => !shots.includes(a));
  const say = d.ai?.lines ?? [], t = d.track, top = t && STAGES.map((k) => (t.stages[k] ? `${STAGE[k]} ${pct(t.stages[k].rate)}` : "")).filter(Boolean).join(" · ");
  return (
    <CutLeague.Provider value={league}><div className={p.flow}>
      <div className={s.front} data-solo={lead ? undefined : "1"}>
        {lead && <Shot a={lead} big onBad={onBad} />}
        <section aria-labelledby="nw-brief">
          <div className={`${p.head} ${s.first}`}><h3 id="nw-brief">{say.length ? "TODAY" : "LATEST"} <span>{say.length ? "48시간 요약" : "최근 기사"}</span></h3>{say.length > 0 && <Info label="요약 기준"><p>최근 48시간 기사를 AI가 요약. 숫자·이름을 원문과 대조해 통과한 문장만 표시</p></Info>}</div>
          {say.length ? <ol className={s.brief}>{say.map((l) => <li key={l}>{l}</li>)}</ol>
            : <ul className={s.heads}>{xs.slice(0, 5).map((a) => <li key={a.link}><a href={a.link} target="_blank" rel="noreferrer">{a.headline}</a><By a={a} /></li>)}</ul>}
        </section>
      </div>
      {stories.length > 0 && <section className={p.sec} aria-labelledby="nw-st"><div className={p.head}><h3 id="nw-st">STORIES <span>여러 매체가 다룬 이야기</span></h3><Info label="이야기 묶음 기준"><p>최근 14일 기사 중 같은 선수·같은 제목을 한 이야기로 묶음. 숫자 = 매체 수</p></Info></div>
        <ul className={s.stories}>{stories.map((x) => <Story key={x.id} x={x} by={by} team={team} color={d.color} />)}</ul></section>}
      <section className={p.sec} aria-labelledby="nw-all">
        <div className={p.head}><h3 id="nw-all">ALL NEWS <span>전체 기사 {xs.length}</span></h3>
          <div className={`${p.tabs} ${s.kinds}`} role="group" aria-label="종류"><button type="button" aria-pressed={!kind} onClick={() => setKind("")}>전체</button>
            {Object.keys(KIND).filter((k) => d.kinds?.[k]).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{KIND[k]} {d.kinds![k]}</button>)}</div>
          {sources.length > 1 && <label className={s.src}><span>매체</span><select value={src} onChange={(e) => setSrc(e.target.value)}><option value="">전체</option>{sources.map((x) => <option key={x.name} value={x.name}>{x.name} {x.n}</option>)}</select></label>}</div>
        {shots.length > 1 && <div className={s.shots}>{shots.map((a) => <Shot key={a.link} a={a} onBad={onBad} />)}</div>}
        <ul className={`${s.heads} ${s.cols}`}>{(shots.length > 1 ? rest : xs).slice(0, all ? undefined : 16).map((a) => (
          <li key={a.link}><a href={a.link} target="_blank" rel="noreferrer">{a.headline}</a><EnOriginal text={a.headline_en} ko={a.headline} /><By a={a} />
            {!!a.players?.length && <small className={s.who}>{a.players.slice(0, 4).map(surname).join(" · ")}</small>}</li>))}</ul>
        {!xs.length && <p className={p.note}>이 조건의 기사 없음</p>}
        {rest.length > 16 && <button type="button" className={s.moreBtn} onClick={() => setAll((v) => !v)}>{all ? "접기" : `${rest.length - 16}건 더`}</button>}
      </section>
      {t && <div className={p.sec}><Fold id="track" title="TRACK RECORD" ko="이적 보도 적중률" answer={top || `루머 ${t.all?.n ?? 0}건 검증`}><Record t={t} names={sources.map((x) => x.name)} jn={[...new Set(d.articles.flatMap((a) => a.journalists ?? []))]} /></Fold></div>}
    </div></CutLeague.Provider>
  );
}
