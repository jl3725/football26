"use client";
import { useEffect, useState } from "react";
import { getPublicStatus, type OpsState, type PubFeed, type PubStatus } from "@/lib/api";
import { TONE } from "@/lib/meaning";
import Icon from "./Icon";
import s from "./status.module.css";

// DATA STATUS(공개) — 지금 이전 자료로 보이는 항목 먼저, 그 아래 분야마다 마지막 갱신·주기·출처. 관리용 원문은 /status/admin.
const ST: Record<OpsState, { ko: string; tone: keyof typeof TONE }> = {
  ok: { ko: "정상", tone: "best" }, fallback: { ko: "대체 원천", tone: "good" }, nodata: { ko: "첫 수집 전", tone: "avg" },
  down: { ko: "원천 중단", tone: "weak" }, warn: { ko: "일부 지연", tone: "weak" }, late: { ko: "갱신 지연", tone: "bad" },
};
const ORDER: OpsState[] = ["late", "warn", "down", "fallback", "nodata", "ok"];
const ICON: Record<string, string> = { match: "calendar", team: "trophy", stats: "bars", transfer: "swap", value: "tag", injury: "medic", news: "file", intl: "globe", identity: "users", analyst: "target", watchdog: "check", serving: "activity" };
const ago = (h: number | null) => (h == null ? "기록 없음" : h < 1 ? `${Math.max(1, Math.round(h * 60))}분 전` : h < 48 ? `${Math.round(h)}시간 전` : `${Math.round(h / 24)}일 전`);
const kst = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const why = (f: PubFeed) => (f.state === "fallback" ? "원천이 막혀 다른 원천으로 채움" : f.state === "down" ? `원천 사이트 중단 · ${ago(f.down_age_h ?? f.age_h)} 자료` : f.state === "warn" ? "일부 리그는 이전 자료" : f.state === "nodata" ? "첫 수집 대기" : `${ago(f.age_h)} 자료`);

export default function PublicStatus() {
  const [d, setD] = useState<PubStatus | null>(null), [err, setErr] = useState(false);
  useEffect(() => { getPublicStatus().then(setD).catch(() => setErr(true)); }, []);
  if (!d) return <main className={s.wrap}><a href="/" className={s.back}>← SCOUT.AI</a><h1>DATA STATUS</h1><p className={s.muted}>{err ? "상태를 불러오지 못함 — 잠시 뒤 새로고침" : "불러오는 중"}</p></main>;
  const all = d.agents.flatMap((a) => a.feeds.map((f) => ({ ...f, a }))), n = all.length, fine = (d.counts.ok ?? 0) + (d.counts.fallback ?? 0);
  const off = all.filter((f) => f.state !== "ok").sort((x, y) => ORDER.indexOf(x.state) - ORDER.indexOf(y.state));
  const seg = ORDER.slice().reverse().filter((k) => d.counts[k] > 0);
  return (
    <main className={s.wrap}>
      <a href="/" className={s.back}>← SCOUT.AI</a>
      <header className={s.head}>
        <div><h1>DATA STATUS<small>데이터 상태</small></h1><p className={s.muted}>{kst(d.generated)} 기준{d.check && ` · 매일 점검 ${d.check.n}개 항목 중 ${d.check.n - d.check.bad}개 정상`}</p></div>
        <p className={s.sum}><b style={{ color: TONE.best.c }}>{fine}</b><i>/ {n}</i><span>최신 자료</span></p>
      </header>
      <div className={s.bar} role="img" aria-label={seg.map((k) => `${ST[k].ko} ${d.counts[k]}`).join(", ")}>{seg.map((k) => <i key={k} style={{ flexGrow: d.counts[k], background: TONE[ST[k].tone].c }} />)}</div>
      <ul className={s.key}>{seg.map((k) => <li key={k}><i style={{ background: TONE[ST[k].tone].c }} />{ST[k].ko}<b>{d.counts[k]}</b></li>)}</ul>

      {off.length > 0 && <section className="card"><h2>UPDATES PENDING<small>최신이 아닌 자료</small></h2>
        <ul className={s.off}>{off.map((f) => <li key={f.a.key + f.key}><em style={{ color: TONE[ST[f.state].tone].c, background: TONE[ST[f.state].tone].bg }}>{ST[f.state].ko}</em><b>{f.label}</b><span>{why(f)}</span></li>)}</ul></section>}

      <div className={s.grid}>{d.agents.map((a) => (
        <section key={a.key} className="card">
          <h2><Icon name={ICON[a.key] ?? "file"} size={18} />{a.en}<small>{a.ko}</small></h2>
          <p className={s.muted}>{a.does}</p>
          <ul className={s.list}>{a.feeds.map((f) => <li key={f.key}><i style={{ background: TONE[ST[f.state].tone].c }} title={ST[f.state].ko} /><b>{f.label}</b><time>{f.state === "nodata" ? "대기" : ago(f.age_h)}</time><small>{f.cadence}</small></li>)}</ul>
          <p className={s.src}>출처 {a.sources.join(" · ")}</p>
        </section>))}</div>
    </main>
  );
}
