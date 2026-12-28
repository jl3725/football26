"use client";
import { fmtEur, type Window, type Windows } from "@/lib/api";
import { LEAGUE_LIST } from "@/lib/leagues";
import { windowInfo, mmdd, dLabel } from "@/lib/window";
import { lgEn } from "@/lib/match";

// 전체 홈 맨 위 TRANSFER WINDOW 띠 — 이적시장이 열려 있는 동안(2026-12-21 사용자 '이적시장 때는 이적 화면이 눈에 띄어야').
// 열림: 마감까지 D-n · 확정 영입 수·지출 · 방금 들어온 소식 3건(최신순). 열리기 2주 전: 한 줄 예고.
// 큰 숫자는 대부분의 리그가 쓰는 날짜, 날짜가 다른 리그는 아래 작은 줄(세리에A 12.28 개장 · 스위스 02.15 마감 …).
// 데이터는 /api/home/all 그대로(window·windows·summary·buzz) — 새 요청 없음.
type Wire = { title: string; source: string; tier: string; link: string; league: string; league_name: string };
const TIER: Record<string, { en: string; cls: string }> = {
  done: { en: "DONE", cls: "up" }, agreed: { en: "AGREED", cls: "up" }, terms: { en: "TERMS", cls: "neutral" },   // 선수 개인 조건 합의
  talks: { en: "TALKS", cls: "neutral" },
};

const LATE = 14;                       // 대부분 닫힌 뒤엔 2주 안에 닫는 리그만(MLS 는 3월 말까지라 한 달 넘게 남는다)
function Leagues({ xs, title }: { xs: { key: string; label: string; t: string; hot?: boolean }[]; title: string }) {
  if (!xs.length) return null;
  return <div className="ws-lgs"><span>{title}</span><ul>{xs.map((x) => <li key={x.key} data-hot={x.hot ? "1" : undefined}><b>{x.label}</b>{x.t}</li>)}</ul></div>;
}

export default function WindowStrip({ w, windows, board, spend, signings, wire, onDeals }: {
  w: Window | null | undefined; windows?: Windows; board?: boolean /* 아래에 DEADLINE DAY 가 있나 — 리그별 남은 날은 거기서 */; spend: number; signings: number; wire: Wire[]; onDeals?: () => void;
}) {
  const info = windowInfo(w);
  if (!info) return null;
  const each = LEAGUE_LIST.flatMap((l) => { const x = windows?.[l.key], i = windowInfo(x); return x && i ? [{ key: l.key, label: l.label, w: x, i }] : []; });
  const openNow = each.filter((x) => x.w.is_open && x.i.phase !== "shut").sort((a, b) => (a.i.days ?? 0) - (b.i.days ?? 0));

  if (info.phase === "closed") {
    const late = openNow.filter((x) => (x.i.days ?? 99) <= LATE);
    if (!late.length) return null;
    return (
      <div className="ws ws-soon" role="note">
        <span className="ws-dot soon" aria-hidden="true" />
        <b className="ws-name">STILL OPEN</b>
        <span className="ws-kr">아직 열린 {late[0].i.kr} 이적시장</span>
        <Leagues title="" xs={late.map((x) => ({ key: x.key, label: x.label, t: `${dLabel(x.i.days)} · ${mmdd(x.i.date)} 마감`, hot: x.i.phase === "deadline" }))} />
      </div>
    );
  }

  if (info.phase === "soon") {
    return (
      <div className="ws ws-soon" role="note">
        <span className="ws-dot soon" aria-hidden="true" />
        <b className="ws-name">{info.en} WINDOW</b>
        <span className="ws-kr">{info.kr} 이적시장 개장</span>
        <span className="ws-d">{dLabel(info.days)}</span>
        <span className="ws-date">{mmdd(info.date)} 개장</span>
        <Leagues title="먼저 열린 리그" xs={openNow.map((x) => ({ key: x.key, label: x.label, t: `OPEN · ${mmdd(x.w.closes)} 마감` }))} />
      </div>
    );
  }

  // 최신순 3건 — '확정 먼저'로 올리면 뉴스 단계 오분류('1월 이적 앞두고' 기사가 DONE)가 맨 위에서 더 크게 보였다
  const top = wire.slice(0, 3), hot = info.phase === "deadline";
  const other = each.filter((x) => (x.w.is_open ? x.w.closes !== w?.closes : x.i.phase === "soon"))
    .sort((a, b) => Number(!a.w.is_open) - Number(!b.w.is_open) || (a.i.days ?? 0) - (b.i.days ?? 0));
  return (
    <section className={`ws ws-open${hot ? " ws-deadline" : ""}`} aria-label={`${info.en} transfer window`}>
      <div className="ws-id">
        <span className="ws-live"><span className="ws-dot" aria-hidden="true" />{hot ? "DEADLINE" : info.phase === "shut" ? "CLOSED" : "OPEN"}</span>
        <h2 className="ws-name">{info.en} WINDOW</h2>
        <span className="ws-kr">{info.kr} 이적시장 · {w?.label}</span>
      </div>
      <div className="ws-clock">
        <b>{dLabel(info.days)}</b>
        <span>{info.phase === "shut" ? "막판 발표 반영 중" : `마감 ${mmdd(info.date)}`}</span>
      </div>
      <div className="ws-kpis">
        <button className="ws-kpi" onClick={onDeals} title="이번 창 빅딜 보기">
          <b>{signings}</b><span>CONFIRMED · 영구 이적</span>
        </button>
        <div className="ws-kpi"><b>{spend < 1e6 ? "€0" : fmtEur(spend)}</b><span>SPEND · 이적료 합</span></div>
      </div>
      <div className="ws-wire">
        {top.length === 0 && <p className="ws-empty">새 이적 소식 대기 중</p>}
        {top.map((b, i) => {
          const t = TIER[b.tier] ?? { en: "RUMOUR", cls: "neutral" };
          return (
            <a className="ws-item" key={i} href={b.link || undefined} target="_blank" rel="noopener noreferrer">
              <span className={`bdg ${t.cls}`}>{t.en}</span>
              <span className="ws-t">{b.title}</span>
              <span className="ws-src">{lgEn(b.league) || b.league_name}</span>
            </a>
          );
        })}
      </div>
      {!board && <Leagues title="날짜가 다른 리그" xs={other.map((x) => ({ key: x.key, label: x.label, t: x.i.phase === "shut" ? "CLOSED" : `${dLabel(x.i.days)} · ${mmdd(x.i.date)} ${x.w.is_open ? "마감" : "개장"}`, hot: x.i.phase === "deadline" }))} />}
    </section>
  );
}
