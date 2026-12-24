import { NextResponse } from "next/server";
import { parseGoals } from "@/lib/goalScene";

// 골 장면 재료 — 경기 리뷰와 같은 원천(ESPN 경기 상세)의 문자 중계에서 골마다 슛 위치·골문 지점·방식만 추려 준다.
// 원본은 500KB 안팎이라 화면이 직접 받지 않는다. 받은 원본은 30분 저장해 같은 경기를 거듭 요청하지 않는다(몰리면 ESPN 앞단이 403).
export const dynamic = "force-dynamic";
/** 원천 실패는 실패로 답한다 — 빈 목록으로 답하면 "좌표 없는 경기"로 캐시에 남아 장면이 사라진다. */
const fail = (id: string, why: string) => { console.error(`goal-scenes ${id}: ${why}`); return NextResponse.json({ goals: [] }, { status: 502, headers: { "Cache-Control": "no-store" } }); };
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("event") ?? "";
  if (!/^\d{5,12}$/.test(id)) return NextResponse.json({ goals: [] }, { status: 400 });
  try {
    const r = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${id}`, { next: { revalidate: 1800 }, signal: AbortSignal.timeout(9000) });
    if (!r.ok) return fail(id, `HTTP ${r.status}`);
    const s = await r.json(), over = s?.header?.competitions?.[0]?.status?.type?.completed === true;
    return NextResponse.json({ goals: parseGoals(s) }, { headers: { "Cache-Control": over ? "public, s-maxage=86400, stale-while-revalidate=604800" : "public, s-maxage=60" } });
  } catch (e) { return fail(id, e instanceof Error ? `${e.name} ${(e.cause as { code?: string } | undefined)?.code ?? e.message}` : "unknown"); }
}
