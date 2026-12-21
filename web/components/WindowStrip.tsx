"use client";
import { fmtEur, type Window } from "@/lib/api";
import { windowInfo, mmdd, dLabel } from "@/lib/window";
import { lgEn } from "@/lib/match";

// 전체 홈 맨 위 TRANSFER WINDOW 띠 — 이적시장이 열려 있는 동안(2026-12-21 사용자 '이적시장 때는 이적 화면이 눈에 띄어야').
// 열림: 마감까지 D-n · 확정 영입 수·지출 · 방금 들어온 소식 3건(최신순). 열리기 2주 전: 한 줄 예고.
// 데이터는 /api/home/all 그대로(window·summary·buzz) — 새 요청 없음.
type Wire = { title: string; source: string; tier: string; link: string; league: string; league_name: string };
const TIER: Record<string, { en: string; cls: string }> = {
  done: { en: "DONE", cls: "up" }, agreed: { en: "AGREED", cls: "up" }, terms: { en: "TERMS", cls: "neutral" },   // 선수 개인 조건 합의
  talks: { en: "TALKS", cls: "neutral" },
};

export default function WindowStrip({ w, spend, signings, wire, onDeals }: {
  w: Window | null | undefined; spend: number; signings: number; wire: Wire[]; onDeals?: () => void;
}) {
  const info = windowInfo(w);
  if (!info || info.phase === "closed") return null;

  if (info.phase === "soon") {
    return (
      <div className="ws ws-soon" role="note">
        <span className="ws-dot soon" aria-hidden="true" />
        <b className="ws-name">{info.en} WINDOW</b>
        <span className="ws-kr">{info.kr} 이적시장 개장</span>
        <span className="ws-d">{dLabel(info.days)}</span>
        <span className="ws-date">{mmdd(info.date)} 개장</span>
      </div>
    );
  }

  // 최신순 3건 — '확정 먼저'로 올리면 뉴스 단계 오분류('1월 이적 앞두고' 기사가 DONE)가 맨 위에서 더 크게 보였다
  const top = wire.slice(0, 3);
  return (
    <section className={`ws ws-open${info.phase === "deadline" ? " ws-deadline" : ""}`} aria-label={`${info.en} transfer window`}>
      <div className="ws-id">
        <span className="ws-live"><span className="ws-dot" aria-hidden="true" />{info.phase === "deadline" ? "DEADLINE" : "OPEN"}</span>
        <h2 className="ws-name">{info.en} WINDOW</h2>
        <span className="ws-kr">{info.kr} 이적시장 · {w?.label}</span>
      </div>
      <div className="ws-clock">
        <b>{dLabel(info.days)}</b>
        <span>마감 {mmdd(info.date)}</span>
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
    </section>
  );
}
