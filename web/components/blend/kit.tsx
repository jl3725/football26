"use client";
import { useCutouts } from "@/lib/cutouts";
import { LEAGUE_LIST } from "@/lib/leagues";
import { rankMeaning } from "@/lib/meaning";
import { useId } from "react";
import Photo from "../v2/Photo";
import { Face } from "../v2/kit";

/** 순위 자 — 칸 하나가 한 팀. 왼쪽 끝이 1위. prev 가 있으면 지난 시즌 자리도 옅게. */
export function RankLadder({ rank, n, prev, label = true }: { rank: number; n: number; prev?: number | null; label?: boolean }) {
  const m = rankMeaning(rank, n);
  return (
    <div className="rl" role="img" aria-label={`리그 ${n}팀 중 ${rank}위${prev ? `, 지난 시즌 ${prev}위` : ""}`}>
      <span>{Array.from({ length: n }, (_, i) => <i key={i} data-prev={prev === i + 1 && prev !== rank ? "1" : undefined} style={i + 1 === rank ? { background: m.c, height: 16 } : undefined} />)}</span>
      {label && <b style={{ color: m.c }}>{rank}위</b>}
    </div>
  );
}

/** 리그 이름(분데스리가·BUNDESLIGA·Bundesliga) → 코드. */
export const leagueKey = (s?: string | null) => (s ? LEAGUE_LIST.find((l) => [l.key, l.name, l.label, l.short, l.abbr, l.ko].includes(s) || l.ko.replace(/\s/g, "") === s.replace(/\s/g, ""))?.key : undefined);

/** 얼굴 — 배경 없는 사진이 없으면 원본 사진을 둥글게(다른 리그로 간 선수처럼 우리 표에 없는 사람). */
export function Who({ club, name, league, photo, size }: { club: string; name: string; league?: string | null; photo?: string; size: number }) {
  const cut = useCutouts(league)(club, name);
  return cut === null && photo ? <span className="who" style={{ width: size, height: size }} aria-hidden="true"><Photo src={photo} alt="" loading="lazy" /></span> : <Face club={club} league={league} name={name} size={size} />;
}

/** 얼굴·문장과 이름표가 서로 가리지 않을 만큼만 밀어낸다(제자리에 가깝게). */
export function relax<T extends { x: number; y: number }>(xs: T[], nx: number, ny: number, b: { l: number; r: number; t: number; b: number }, fixed = 0) {
  for (let n = 0; n < 90; n++) {
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
      const p = xs[i], q = xs[j], dx = (q.x - p.x) / nx || 0.01, dy = (q.y - p.y) / ny || 0.01, h = Math.hypot(dx, dy); if (h >= 1) continue;
      const g = (1 - h) / h / (i < fixed ? 1 : 2); if (i >= fixed) { p.x -= dx * g * nx; p.y -= dy * g * ny; } q.x += dx * g * nx; q.y += dy * g * ny;
    }
    xs.forEach((o, i) => { if (i < fixed) return; o.x = Math.max(b.l, Math.min(b.r, o.x)); o.y = Math.max(b.t, Math.min(b.b, o.y)); });
  }
  return xs;
}

/** 기울어진 무대 바닥 — 고리마다 한 단계. MATCHDAY 경기장과 같은 조명. */
export function Floor({ W, H, rings, color, y = 0.5 }: { W: number; H: number; rings: [number, number][]; color: string; y?: number }) {
  const id = `fl${useId().replace(/:/g, "")}`, cx = W / 2, cy = H * y;
  return (
    <svg className="floor" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
      <defs><radialGradient id={`${id}a`} cx=".5" cy={y} r=".62"><stop offset="0" stopColor={color} stopOpacity=".62" /><stop offset=".45" stopColor={color} stopOpacity=".24" /><stop offset="1" stopColor="#05080a" stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}b`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".015" /><stop offset="1" stopColor="#fff" stopOpacity=".075" /></linearGradient></defs>
      <rect width={W} height={H} fill="#070b10" /><rect width={W} height={H} fill={`url(#${id}a)`} />
      {[...rings].reverse().map(([rx, ry], i) => <g key={i}><ellipse cx={cx} cy={cy + 7} rx={rx} ry={ry} fill="#04070a" fillOpacity=".55" /><ellipse cx={cx} cy={cy} rx={rx} ry={ry} fill={`url(#${id}b)`} stroke="#fff" strokeOpacity={0.1 + i * 0.06} strokeWidth="1.4" /></g>)}
    </svg>
  );
}

/** 소식 종류 → 선 아이콘(이모지 대신). */
export const MSG_ICON: Record<string, string> = { injury_new: "medic", injury_return: "check", streak: "flame", player_form: "trend", finishing: "target", congestion: "calendar", match_next: "calendar", match_last: "fileCheck", lineup_drop: "swap", risk: "alert", youth: "zap", veteran: "clock", contract: "file", resign: "fileCheck", value: "tag", manager: "user" };
