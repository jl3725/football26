import { NextResponse } from "next/server";
import { LEAGUES_ACTIVE } from "@/lib/leagues";

// 라이브 스코어 — ESPN scoreboard 를 Vercel 서버 라우트가 30초 캐시로 대신 받아 온다.
// Render 백엔드가 잠들어 있어도 화면은 실시간(설계도 '2 · 실시간' 단계). 일정·순위의 하루 갱신과 별개로,
// 화면은 경기 카드의 event_id(ESPN id)로 이 결과를 덮어써서 '진행 중 67'' · 'FT 3-4' 를 바로 보여 준다.
// (/api/* 는 백엔드로 프록시되므로 경로를 /live-scores 로 분리)
export const dynamic = "force-dynamic";

const CODES = [
  "eng.1", "esp.1", "ita.1", "ger.1", "fra.1", "por.1", "ned.1", "bel.1",
  "uefa.champions", "uefa.europa", "uefa.europa.conf",
  "eng.fa", "eng.league_cup", "esp.copa_del_rey", "ita.coppa_italia", "ger.dfb_pokal", "fra.coupe_de_france",
  // A매치(2026-11-12) — 국가대표 화면 경기 결과가 하루 한 번 수집(daily_data intl)에만 기대 경기 다음 날 오후에야 보였다.
  // 경기가 없는 날은 빈 응답(30초 캐시)이라 부담 작음. 대회 코드는 data/intl_windows.json 의 comps 와 같은 ESPN 표기
  "fifa.friendly", "uefa.nations", "caf.nations_qual", "concacaf.nations.league", "afc.asian.cup",
  // 라이트 리그(eng.2·tur.1·aut.1·den.1·usa.1 …) — 2026-12 FotMob API 가 막혀 일정이 ESPN 대체(경기 id = ESPN)로 바뀌었다.
  // ESPN 에 없는 리그(스위스)는 아래 FotMob 날짜별 경기가 맡는다(막혀 있으면 빈 응답)
  ...LEAGUES_ACTIVE.filter((l) => l.lite && l.espn).map((l) => l.espn),
];

type Side = { name: string; score: string | null; logo: string; winner: boolean; color: string };
export type LiveEvent = { id: string; comp: string; date: string; state: "pre" | "in" | "post"; detail: string; clock: string; home: Side; away: Side };

const ymd = (d: Date) => `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, "0")}${String(d.getUTCDate()).padStart(2, "0")}`;

async function board(code: string, date: string): Promise<LiveEvent[]> {
  const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${code}/scoreboard?dates=${date}`, { next: { revalidate: 30 } });
  if (!r.ok) return [];
  const j = await r.json();
  return (j.events ?? []).map((e: any) => {
    const c = e.competitions?.[0] ?? {};
    const side = (ha: string): Side => {
      const x = (c.competitors ?? []).find((t: any) => t.homeAway === ha) ?? {};
      return { name: x.team?.shortDisplayName ?? x.team?.displayName ?? "", score: x.score ?? null, logo: x.team?.logo ?? "", winner: !!x.winner,
        color: x.team?.color ? `#${x.team.color}` : "" };
    };
    // ESPN 은 연기·취소(STATUS_POSTPONED)도 state 'post'·0점 — 끝난 경기만 post(2026-11-16 아시안컵 2027 '0-0 종료')
    const t = e.status?.type ?? {};
    const state = t.state === "post" && t.completed === false ? "pre" : (t.state ?? "pre");
    return {
      id: String(e.id), comp: code, date: e.date, state,
      detail: e.status?.type?.shortDetail ?? "", clock: e.status?.displayClock ?? "", home: side("home"), away: side("away"),
    } as LiveEvent;
  });
}

// 라이트 리그(챔피언십·쉬페르리그·오스트리아·덴마크·스위스) — 일정의 경기 id 가 FotMob id 라 FotMob 날짜별 경기(하루 ~110KB)로.
// 리그 응답(/api/data/leagues, 1MB)은 무거워 쓰지 않는다. comp = 그 리그의 ESPN 표기(eng.2 …) — 화면의 리그 판정과 같은 코드(2026-10-23).
const FOTMOB = new Map(LEAGUES_ACTIVE.filter((l) => l.lite && l.fotmob).map((l) => [l.fotmob as number, l.espn]));

async function fotmobDay(date: string): Promise<LiveEvent[]> {
  const r = await fetch(`https://www.fotmob.com/api/data/matches?date=${date}&timezone=UTC`,
    { next: { revalidate: 30 }, headers: { "User-Agent": "Mozilla/5.0 (compatible; football26)" } });
  if (!r.ok) return [];
  const j = await r.json();
  const out: LiveEvent[] = [];
  for (const lg of j.leagues ?? []) {
    const comp = FOTMOB.get(Number(lg.primaryId));
    if (!comp) continue;
    for (const m of lg.matches ?? []) {
      const st = m.status ?? {};
      const state: LiveEvent["state"] = st.finished ? "post" : st.started && !st.cancelled ? "in" : "pre";
      const live = st.liveTime?.short ?? (state === "in" ? "LIVE" : "");   // "67’" · "HT" — 없으면 LIVE
      const side = (t: any, other: any): Side => ({
        name: t?.shortName ?? t?.name ?? "", score: state === "pre" || t?.score == null ? null : String(t.score),
        logo: t?.id ? `https://images.fotmob.com/image_resources/logo/teamlogo/${t.id}_small.png` : "",
        winner: state === "post" && t?.score != null && other?.score != null && Number(t.score) > Number(other.score), color: "",
      });
      out.push({
        id: String(m.id), comp, date: st.utcTime ?? "", state,
        detail: state === "post" ? (st.reason?.short ?? "FT") : String(live).replace("’", "'"),
        clock: state === "in" ? String(live).replace("’", "'") : "",
        home: side(m.home, m.away), away: side(m.away, m.home),
      });
    }
  }
  return out;
}

export async function GET() {
  const now = new Date();
  // 한국 아침에 보면 유럽 경기는 UTC '어제' 저녁 — 어제·오늘 두 날짜
  const dates = [ymd(new Date(now.getTime() - 86400000)), ymd(now)];
  const jobs = [...CODES.flatMap((c) => dates.map((d) => board(c, d))), ...dates.map((d) => fotmobDay(d))];
  const res = await Promise.allSettled(jobs);
  const events: Record<string, LiveEvent> = {};
  for (const r of res) if (r.status === "fulfilled") for (const e of r.value) events[e.id] = e;
  return NextResponse.json(
    { updated: now.toISOString(), events },
    { headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=30" } },
  );
}
