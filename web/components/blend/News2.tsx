"use client";
import { useEffect, useMemo, useState } from "react";
import { getNews, type Article, type News, type NewsStory, type NewsTrack, type Overview } from "@/lib/api";
import AiNote from "../AiNote";
import EnOriginal from "../EnOriginal";
import Icon from "../Icon";
import { KIND, KindTag, md, outletRate, pct, STAGE, StageMeter, stageNote, TrackRecord } from "../NewsTab";
import SectionHead from "../SectionHead";
import Faces from "../news/Faces";
import { SkelTab } from "../Skeleton";
import { Badge, Face } from "../v2/kit";
import { outletName } from "@/lib/names";

// News 2.0 — 요약 → 여러 매체가 다룬 이야기 → 사진 기사(왼쪽) + 헤드라인(오른쪽) → 매체 적중률.
const ICON: Record<string, string> = { transfer: "swap", injury: "medic", match: "calendar", interview: "mic", official: "fileCheck", other: "file" }, day = (s?: string) => (s ? `${Number(s.slice(5, 7))}/${Number(s.slice(8, 10))}` : "");

/** 기사를 몇 개씩 쌓은 묶음으로 — 휴대폰에서는 묶음 하나가 옆으로 넘기는 한 장, 넓은 화면에서는 묶음이 안 보이고(display: contents) 한 격자. first = 첫 묶음 수(맨 앞 기사를 크게). */
function stacks(xs: Article[], row: (a: Article, lead?: boolean) => React.ReactNode, n: number, first = 0) {
  const cuts = xs.reduce<Article[][]>((o, a) => { const last = o[o.length - 1]; if (!last || last.length >= (o.length === 1 && first ? first : n)) o.push([a]); else last.push(a); return o; }, []);
  return cuts.map((g, i) => <li key={g[0].link} className="nz2-u"><ul>{g.map((a, k) => row(a, first > 0 && i === 0 && k === 0))}</ul></li>);
}

export default function News2({ ov, accent }: { ov: Overview; accent: string }) {
  const team = ov.team, [d, setD] = useState<News | null>(null), [err, setErr] = useState(false), [n, again] = useState(0), [kind, setKind] = useState("all"), [src, setSrc] = useState("");
  useEffect(() => { let a = true; setD(null); setErr(false); setKind("all"); setSrc(""); getNews(team).then((x) => a && setD(x)).catch(() => a && setErr(true)); return () => { a = false; }; }, [team, n]);
  const by = useMemo(() => new Map((d?.articles ?? []).map((a) => [a.link, a])), [d]);
  if (err) return <div className="placeholder"><div className="ph-title">뉴스를 못 불러옴</div><div className="ph-sub">서버가 깨어나는 중일 수 있음(1~2분)</div><button type="button" className="loan-more" onClick={() => again((x) => x + 1)}>다시 시도</button></div>;
  if (!d) return <SkelTab />;
  if (!d.articles.length) return <div className="placeholder"><div className="ph-title">뉴스 없음</div><div className="ph-sub">이 구단의 최근 기사가 아직 없음</div></div>;
  const kinds = Object.keys(KIND).filter((k) => (d.kinds?.[k] ?? 0) > 0), sources = d.sources ?? [], stories = d.stories ?? [], shown = d.articles.filter((a) => (kind === "all" || (a.kind ?? "other") === kind) && (!src || a.source === src)), photo = shown.filter((a) => a.image), text = shown.filter((a) => !a.image), side = photo.length ? Math.max(6, Math.round((445 + Math.ceil((photo.length - 1) / 2) * 345) / 126)) : text.length;
  // 글 기사가 먼저 끝나면 오른쪽 절반이 비지 않게 — 글 높이(한 줄 약 126px, 사진 줄 345px)만큼만 왼쪽에 두고 남은 사진 기사는 전체 폭으로
  const fit = 1 + 2 * Math.max(1, Math.round((Math.min(text.length, side) * 126 - 445) / 345)), lead = text.length && photo.length - fit >= 2 ? fit : photo.length;   // 사진 단이 끝나는 높이까지만 옆에, 나머지는 아래 넓게
  const face = (p: string, size: number) => <Face key={p} club={team} league={ov.league} name={p} size={size} />;
  const people = (js: string[] = [], ps: string[] = []) => (js.length > 0 || ps.length > 0) && <span className="nz2-p">{js.map((j) => <i key={j} title="기사에 인용된 기자·인사이더"><Icon name="mic" size={12} />{j}</i>)}{ps.slice(0, 4).map((p) => <i key={p}>{p}</i>)}</span>;
  const meta = (a: Article) => { const o = outletRate(a.source, d.track); return <span className="nz2-m">{a.is_new && <b style={{ background: accent }}>NEW</b>}{outletName(a.source)} · {day(a.published)}{o && <em title={`이 매체 이적 루머 적중 ${o.hits}/${o.n}(지난 닫힌 시장)`}>적중 {pct(o.rate)}</em>}</span>; };
  const tags = (a: Article) => <span className="nz2-t"><KindTag k={a.kind ?? "other"} />{a.kind === "transfer" && <StageMeter stage={a.stage ?? ""} track={d.track} />}</span>;
  const pic = (a: Article, lead = false) => <li key={a.link} data-lead={lead || undefined}><a href={a.link} target="_blank" rel="noreferrer"><span className="nz2-i"><img src={a.image} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.display = "none"; e.currentTarget.parentElement!.dataset.no = "1"; }} /><b aria-hidden="true">{outletName(a.source)}</b>{(a.players?.length ?? 0) > 0 && <span className="nz2-f">{a.players!.slice(0, 3).map((p) => face(p, 40))}</span>}</span><span className="nz2-b">{meta(a)}{tags(a)}<b>{a.headline}<EnOriginal text={a.headline_en} ko={a.headline} /></b>{a.descr && <small>{a.descr}</small>}{people(a.journalists, a.players)}</span></a></li>;
  const line = (a: Article, lead = false) => <li key={a.link} data-lead={lead || undefined}><a href={a.link} target="_blank" rel="noreferrer">{a.players?.length ? face(a.players[0], 44) : <span className={`nz2-k k-${a.kind ?? "other"}`}><Icon name={ICON[a.kind ?? "other"] ?? "file"} size={19} /></span>}<span className="nz2-b">{meta(a)}<b>{a.headline}<EnOriginal text={a.headline_en} ko={a.headline} /></b>{a.descr && <small>{a.descr}</small>}{tags(a)}{people(a.journalists, a.players)}</span></a></li>;
  return (
    <div className="fade tb2">
      {d.ai && <AiNote lines={d.ai.lines} at={d.ai.at} label="TODAY'S BRIEF" sub={`AI · 48시간 · ${d.ai.n ?? ""}건`} />}
      {d.faces && <Faces xs={d.faces} team={team} league={ov.league} accent={accent} track={d.track} />}
      {stories.length > 0 && <section className="card"><SectionHead title="STORIES" kr="여러 매체가 다룬 이야기" meta={`최근 14일 · ${stories.length}건`} info={<><p>최근 14일 기사 중 같은 선수·같은 제목을 다룬 기사를 한 이야기로 묶음.</p><p className="muted">이적 이야기는 단계(관심 → 협상 → 합의 → 확정)와 지난 시장의 그 단계 성사율을 함께 표시.</p></>} /><ul className="st3" data-n={stories.length % 4 === 0 ? 4 : Math.min(3, stories.length)}>{stories.map((s) => <Story key={s.id} s={s} by={by} track={d.track} logo={ov.logo} face={face} people={people} />)}</ul></section>}
      <section className="card">
        <SectionHead title="ALL NEWS" kr="전체 기사" meta={`${shown.length}건 · 매체 ${sources.length}곳`} />
        <div className="ix2-c" role="group" aria-label="종류"><button type="button" aria-pressed={kind === "all"} onClick={() => setKind("all")}><Icon name="inbox" size={15} />전체<em>{d.articles.length}</em></button>{kinds.map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}><Icon name={ICON[k]} size={15} />{KIND[k][1]}<em>{d.kinds?.[k]}</em></button>)}</div>
        {sources.length > 1 && <div className="nz2-s" role="group" aria-label="매체"><button type="button" aria-pressed={!src} onClick={() => setSrc("")}>전체 매체</button>{sources.slice(0, 12).map((s) => { const o = outletRate(s.name, d.track); return <button key={s.name} type="button" aria-pressed={src === s.name} onClick={() => setSrc(src === s.name ? "" : s.name)}>{s.name}<em>{s.n}</em>{o && <i>적중 {pct(o.rate)}</i>}</button>; })}</div>}
        {d.sparse && <p className="pv-empty">관련 기사 적음</p>}
        {!shown.length ? <p className="pv-empty">이 조건의 기사 없음</p> : <div className="nz2" data-one={!photo.length || !text.length ? "1" : undefined}>
          {photo.length > 0 && <ul className="nz2-g">{stacks(photo.slice(0, lead), pic, 4, 3)}</ul>}
          {text.length > 0 && <ul className="nz2-l">{stacks(text.slice(0, side), line, 5, 5)}</ul>}
          {photo.length > lead && <ul className="nz2-g" data-wide="1">{stacks(photo.slice(lead), pic, 4)}</ul>}
          {text.length > side && <ul className="nz2-l" data-wide="1">{stacks(text.slice(side), line, 5)}</ul>}
        </div>}
      </section>
      {d.track && <section className="card nz2-r"><TrackRecord track={d.track} names={sources.map((x) => x.name)} jnames={[...new Set(d.articles.flatMap((a) => a.journalists ?? []))]} /></section>}
    </div>
  );
}

function Story({ s, by, track, logo, face, people }: { s: NewsStory; by: Map<string, Article>; track?: NewsTrack | null; logo: string; face: (p: string, n: number) => React.ReactNode; people: (js?: string[], ps?: string[]) => React.ReactNode }) {
  const [open, setOpen] = useState(false), arts = s.links.flatMap((l) => by.get(l) ?? []), img = arts.find((a) => a.image)?.image, st = s.kind === "transfer" && s.stage ? track?.stages?.[s.stage] : undefined;
  return (
    <li className={`k-${s.kind}`}><div className="st3-i">{img ? <img src={img} alt="" loading="lazy" /> : <span>{s.players.length ? s.players.slice(0, 3).map((p) => face(p, 92)) : <Badge src={logo} size={84} />}</span>}<em>매체 {s.sources.length}곳</em></div>
      <div className="st3-b"><span className="nz2-t"><KindTag k={s.kind} /><StageMeter stage={s.stage} track={track} /></span><b>{s.title}<EnOriginal text={s.title_en} ko={s.title} /></b>
        <small>{s.first === s.last ? md(s.last) : `${md(s.first)}–${md(s.last)}`} · {s.sources.slice(0, 4).join(" · ")}{s.sources.length > 4 ? ` 외 ${s.sources.length - 4}` : ""}</small>
        {st && <p title={stageNote(s.stage, track)}><span>{s.stage === "denied" ? "보도 적중률" : `'${STAGE[s.stage][1]}' 단계 성사율`}</span><i><i style={{ width: pct(st.rate) }} /></i><strong>{pct(st.rate)}</strong></p>}
        {people(s.journalists, s.players)}
        {arts.length > 0 && <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "접기" : `기사 ${arts.length}건 보기`}</button>}
        {open && <ul>{arts.map((a) => <li key={a.link}><a href={a.link} target="_blank" rel="noreferrer">{a.headline}</a><small>{a.source} · {day(a.published)}{a.stage ? ` · ${STAGE[a.stage]?.[1] ?? ""}` : ""}</small></li>)}</ul>}</div></li>
  );
}
