"use client";
import type { Placement } from "@/lib/api";
import { surname } from "@/lib/names";
import { usePeek } from "../PlayerPeek";
import { Face, Ovr, useWidth } from "../v2/kit";
import { court, Ground, W, type P } from "../v2/court";
import s from "./team.module.css";

// 선발 — 원근 경기장(v2/court) 위에 얼굴. 휴대폰은 높고 원근이 약하게.
const WIDE = { ...court(500, 0.5), gap: 0.23, step: 98, zig: 13, wing: 0 }, TALL = { ...court(690, 0.26), gap: 0.255, step: 132, zig: 20, wing: 18 };

/** 선수 자리 — 줄(수비·중원·공격)을 화면에서 같은 간격으로 두어 앞줄 얼굴이 뒷줄 이름을 덮지 않는다. */
export function seats(xs: Placement[], c: typeof WIDE): P[] {
  const px = xs.map((a) => a.x / 100), py = xs.map(() => 0), rows: number[][] = [];
  xs.map((_, j) => j).sort((a, b) => xs[a].y - xs[b].y).forEach((j) => { const r = rows[rows.length - 1]; if (r && xs[j].y - xs[r[0]].y < 9) r.push(j); else rows.push([j]); });
  const n = rows.length - 1, step = Math.min(c.step, (c.last - c.first) / Math.max(1, n));
  rows.forEach((r, k) => {
    const mean = r.reduce((t, j) => t + xs[j].y, 0) / r.length;
    r.sort((a, b) => xs[a].x - xs[b].x).forEach((j) => { py[j] = c.last - (n - k) * step + (xs[j].y - mean) * 1.2; });
    // 이름판이 부딪히면 가운데 기준으로 넓히고, 다섯이면 고르게 펴서 높이를 엇갈린다
    if (r.length >= 5) { r.forEach((j, i) => { px[j] = 0.08 + (0.84 * i) / (r.length - 1); py[j] += i % 2 ? c.zig : -c.zig; }); return; }
    if (r.length === 4) r.forEach((j, i) => { py[j] += i % 3 ? c.wing : -c.wing; });      // 좁은 화면 — 양쪽 측면을 조금 앞으로
    const gap = Math.min(1, ...r.slice(1).map((j, i) => px[j] - px[r[i]]));
    if (gap < c.gap && r.length === 4) r.forEach((j, i) => { px[j] = 0.1 + 0.8 * (i / 3); });
    else if (gap > 0 && gap < c.gap) r.forEach((j) => { px[j] = Math.max(0.09, Math.min(0.91, 0.5 + (px[j] - 0.5) * (c.gap / gap))); });
  });
  return xs.map((_, j) => [px[j], c.vAt(py[j])]);
}

/** rating = 숫자가 OVR 이 아니라 평점(시즌 베스트) — 등급 색을 쓰지 않는다. */
export default function Pitch({ xs, club, color, rating }: { xs: Placement[]; club: string; color: string; rating?: boolean }) {
  const peek = usePeek(), [box, w] = useWidth<HTMLDivElement>(), c = w < 480 ? TALL : WIDE, uv = seats(xs, c);
  return (
    <div className={s.pitch} ref={box}>
      <Ground c={c} />
      {xs.map((a, i) => {
        const real = !!a.player && a.player !== "—" && a.player !== "영입 필요", [u, v] = uv[i], [x, y] = c.at(u, v);
        return (
          <button key={a.slot + i} type="button" disabled={!real} data-out={a.injured ? "1" : undefined} style={{ left: `${(x / W) * 100}%`, top: `${(y / c.H) * 100}%`, zIndex: Math.round(v * 20) + 1 }}
            title={real ? `${a.player} · ${a.slot}${a.injured ? " · 결장 중" : ""}` : undefined} onClick={(e) => peek(e, { name: a.player, club: a.club ?? club, hint: { photo: a.photo, ovr: rating ? undefined : a.ovr ?? undefined } })}>
            <Face club={a.club ?? club} name={real ? a.player : "?"} color={color} size={Math.round(38 + 12 * c.sc(v))} />
            <span>{rating ? <b>{a.ovr?.toFixed(1)}</b> : <Ovr v={a.ovr} />}{real ? surname(a.player) : "공석"}</span>
          </button>
        );
      })}
    </div>
  );
}
