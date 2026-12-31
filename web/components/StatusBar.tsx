"use client";
import { useEffect, useState } from "react";
import { getCalendar, getOpsStatus, type CalEvent, type Context, type OpsState } from "@/lib/api";
import { seasonChip } from "@/lib/season";
import { leagueSeasonLabel } from "@/lib/leagues";
import { TONE } from "@/lib/meaning";
import { daysUntil, kstParts } from "@/lib/kst";
import { ddayLabel } from "@/lib/match";
import { dLabel, windowInfo } from "@/lib/window";

// DATA 칩 — 수집 에이전트 상태 한 줄 요약(지연 > 일부 실패 > 정상), 누르면 /status
const DATA_CHIP: Record<OpsState, { c: string; t: string }> = {
  late: { c: TONE.bad.c, t: "데이터 지연 있음" }, warn: { c: TONE.weak.c, t: "일부 수집 실패" },
  ok: { c: TONE.best.c, t: "수집 정상" }, nodata: { c: TONE.avg.c, t: "실행 기록 대기" },
  down: { c: TONE.avg.c, t: "외부 원천 중단 있음" },
  fallback: { c: TONE.good.c, t: "대체 원천으로 수집 중" },   // 원천은 막혔지만 FotMob 등이 채우는 중(2026-11-05)
};

export default function StatusBar({ accent, ctx, league = "EPL" }: { accent: string; ctx: Context | null; league?: string }) {
  const [now, setNow] = useState<Date | null>(null);
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [data, setData] = useState<OpsState | null>(null);

  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 15000);   // 분 단위 시계
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    let a = true; setEvents([]);                              // 앞 리그의 D-day 가 새 리그 화면에 남지 않게
    getCalendar(league).then((d) => a && setEvents(d.events)).catch(() => {});
    return () => { a = false; };
  }, [league]);
  useEffect(() => {
    getOpsStatus().then((d) => {
      const c = d.counts;
      setData(c.late ? "late" : c.warn ? "warn" : c.down ? "down" : c.fallback ? "fallback" : c.ok ? "ok" : "nodata");
    }).catch(() => {});
  }, []);

  const win = ctx?.windows?.[league] ?? ctx?.window;      // 이 리그의 이적시장
  // 날짜는 서버가 준 한국 날짜 그대로(경기는 킥오프의 한국 날짜) — 라운드 첫날은 LIVE 가 아니라 TODAY 다. 새벽 경기 전날부터
  // 온종일 LIVE 로 떠 있었다(2026-12-29). 열린 이적시장은 왼쪽 알약이 이미 말하므로 여기선 뺀다
  const chips = events.filter((e) => !(e.kind === "window" && win?.is_open)).map((e) => {
    const start = daysUntil(e.start), left = daysUntil(e.end), total = Math.max(1, left - start);
    return { ...e, live: start < 0 && left >= 0, past: left < 0, pct: Math.round((-start / total) * 100), label: e.kind === "window" ? dLabel(start) : ddayLabel(start) };
  }).filter((c) => !c.past).slice(0, 1);   // 가장 가까운 일정 하나만(2026-10-23 글 줄이기)

  // 시:분 · '10/23 금' — 예전엔 초 단위 시계·'2026년 10월 23일 금'까지 모든 화면 맨 위에 99자가 깔렸다
  // 시계도 한국 시각 — 경기 시각·D-day 가 모두 한국 기준이라 외국에서 열면 날짜가 어긋나 보였다
  const at = now && kstParts(now), timeStr = at ? at.hm : "--:--", dateStr = at ? `${at.m}/${at.d} ${at.wd}` : "";

  return (
    <div className="statusbar">
      <div className="sb-clock" title="한국 시각">
        <span className="livedot" />
        <span className="teko sb-time">{timeStr}</span>
        <span className="sb-date">{dateStr}</span>
      </div>
      {ctx && (
        <div className="sb-season">
          <span className="sb-season-done" title={seasonChip(ctx.window, leagueSeasonLabel(league, ctx.data_season))}>{seasonChip(ctx.window, leagueSeasonLabel(league, ctx.data_season), true)}</span>
          {/* 이적시장은 열렸을 때만 — '마감'은 대부분의 날에 붙는 기본 상태라 뺐다 */}
          {win?.is_open && <span className="sb-season-open" style={{ background: accent }}>{win.kr} 이적시장 {dLabel(windowInfo(win)?.days ?? null)}</span>}
        </div>
      )}
      {data && (
        <a className="sb-data" href="/status" title={`${DATA_CHIP[data].t} — DATA STATUS 열기`}>
          <i style={{ background: DATA_CHIP[data].c }} />DATA
        </a>
      )}
      <div className="sb-events">
        {chips.map((c, i) => (
          <div className="sb-chip" key={i} style={c.live ? { borderColor: accent } : undefined}>
            <span className="sb-ico">{c.icon || "📅"}</span>
            <div className="sb-chip-body">
              <div className="sb-chip-name">{c.name}</div>
              {c.live ? (
                <div className="sb-prog"><span style={{ width: `${c.pct}%`, background: accent }} /></div>
              ) : (
                <div className="sb-dday">{c.label}</div>
              )}
            </div>
            {c.live && <span className="sb-livetag" style={{ color: accent }}>LIVE</span>}
          </div>
        ))}
      </div>
    </div>
  );
}
