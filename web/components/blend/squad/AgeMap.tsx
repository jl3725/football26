"use client";
import { useMemo, useState, type CSSProperties } from "react";
import type { Overview } from "@/lib/api";
import { leagueSeasonLabel } from "@/lib/leagues";
import { surname } from "@/lib/names";
import { ageText } from "@/lib/ui";
import { usePeek } from "../../PlayerPeek";
import SectionHead from "../../SectionHead";
import { Face, useWidth } from "../../v2/kit";

// 나이 지도 — 가로 나이, 세로 출전 비중, 얼굴 크기 OVR. 시즌을 넘기면 지금 선수단이 그대로 나이만 먹는다(폰은 가로세로를 바꿔 나이가 아래로).
type P = Overview["squad_ratings"][number];
const A0 = 16, BAND = [["u23", "U23", "#4fc27f"], ["prime", "24–29", "#6aa6e0"], ["vet", "30+", "#e0a05e"]] as const;
const tone = (a: number) => (a <= 23 ? "#4fc27f" : a <= 29 ? "#6aa6e0" : "#e0a05e");
const season = (s: string, n: number) => { const m = /^(\d\d)\/(\d\d)$/.exec(s); return m ? `${String((+m[1] + n) % 100).padStart(2, "0")}/${String((+m[2] + n) % 100).padStart(2, "0")}` : /^\d{4}$/.test(s) ? String(+s + n) : `+${n}`; };
type Dot = { p: P; x: number; y: number; r: number; label: false | "on" | "top" | "right" | "left" };

/** 겹치면 나이 반 칸 안에서만 옮긴다 — 나이·출전 비중이 잘못 읽히지 않게. 이름은 얼굴·다른 이름과 겹치면 생략. */
function place(ps: P[], at: (p: P) => [number, number], shift: [number, number][], rad: (p: P) => number, beside: boolean, W: number, keep: number[][] = []): Dot[] {
  const out: Dot[] = [];
  for (const p of [...ps].sort((a, b) => b.minutes - a.minutes)) {
    const [x, y] = at(p), r = rad(p); let best = shift[0], bad = Infinity;
    for (const t of shift) { const hit = out.reduce((n, q) => n + Math.max(0, (q.r + r) * 0.92 - Math.hypot(q.x - x - t[0], q.y - y - t[1])), 0); if (hit < bad - 0.5) { bad = hit; best = t; } if (hit === 0) break; }
    out.push({ p, x: x + best[0], y: y + best[1], r, label: false });
  }
  const box = [...keep, ...out.map((d) => [d.x - d.r + 2, d.y - d.r + 2, d.x + d.r - 2, d.y + d.r - 2])];
  for (const d of out) {
    const w = surname(d.p.player).length * 6.6 + 4, tries: [Dot["label"], number[]][] = beside ? [["on", [d.x + d.r + 2, d.y - 7, d.x + d.r + 2 + w, d.y + 7]], ["left", [d.x - d.r - 2 - w, d.y - 7, d.x - d.r - 2, d.y + 7]]] : [["on", [d.x - w / 2, d.y + d.r + 1, d.x + w / 2, d.y + d.r + 14]],
      ["top", [d.x - w / 2, d.y - d.r - 17, d.x + w / 2, d.y - d.r - 3]], ["right", [d.x + d.r + 3, d.y - 7, d.x + d.r + 3 + w, d.y + 7]], ["left", [d.x - d.r - 3 - w, d.y - 7, d.x - d.r - 3, d.y + 7]]];
    for (const [k, b] of tries) { if (b[0] < 2 || b[2] > W - 2 || box.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) continue; box.push(b); d.label = k; break; }
  }
  return out;
}

export default function AgeMap({ ov }: { ov: Overview }) {
  const [box, w] = useWidth<HTMLDivElement>(900), [dt, setDt] = useState(0), peek = usePeek(), tall = w < 620;
  const ps = useMemo(() => (ov.squad_ratings ?? []).filter((p) => p.age > 14), [ov]), mx = Math.max(1, (ov.standing?.played ?? 0) * 90, ...ps.map((p) => p.minutes)), A1 = Math.max(37, ...ps.map((p) => p.age)) + 4;
  const L = tall ? 40 : 54, R = tall ? 14 : 20, T = tall ? 30 : 40, B = tall ? 20 : 32, H = tall ? 26 * (A1 - A0) + T + B : 470, yr = tall ? (H - T - B) / (A1 - A0) : (w - L - R) / (A1 - A0);
  const ax = (a: number) => (tall ? T : L) + (a - A0) * yr, sx = (v: number) => (tall ? L + 14 + v * (w - L - R - 34) : T + (1 - v) * (H - T - B - 24) + 4);
  const tot = ps.reduce((n, p) => n + p.minutes, 0) || 1, s = ov.age_summary, avg0 = s?.wavg ?? ps.reduce((n, p) => n + p.age * p.minutes, 0) / tot;
  const men = useMemo(() => {
    const big = (p: P) => Math.max(0, Math.min(1, (p.ovr - 65) / 25)), sh = (p: P) => Math.min(1, p.minutes / mx);
    return tall ? place(ps, (p) => [sx(sh(p)), ax(p.age)], [[0, 0], [8, 0], [-8, 0], [0, 8], [0, -8], [14, 0], [-14, 0], [12, 9], [-12, -9], [18, -8], [-18, 8]], (p) => 11 + big(p) * 5, true, w, [[w - 84, ax(avg0) - 27, w, ax(avg0) - 3]])
      : place(ps, (p) => [ax(p.age), sx(sh(p))], [0, 0.26, -0.26, 0.42, -0.42].flatMap((k) => [0, 7, -7, 14, -14].map((d): [number, number] => [k * yr, d])).sort((a, b) => Math.hypot(...a) - Math.hypot(...b)), (p) => 14 + big(p) * 10, false, w, [[ax(avg0) + 4, H - B - 27, ax(avg0) + 78, H - B - 4], [64, H - 54, 138, H - 38], [64, 44, 124, 60]]);
  }, [ps, mx, w, tall, avg0]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!ps.length) return null;
  const avg = avg0 + dt;
  const share = (lo: number, hi: number) => Math.round((100 * ps.filter((p) => p.age + dt >= lo && p.age + dt <= hi).reduce((n, p) => n + p.minutes, 0)) / tot);
  const parts = [dt || !s ? share(0, 23) : s.u23, dt || !s ? share(24, 29) : s.prime, dt || !s ? share(30, 99) : s.vet], old = ps.filter((p) => p.minutes >= mx / 2 && p.age + dt >= 30);
  const at = (a: number, z: number): CSSProperties => (tall ? { top: ax(a), height: z * yr, left: L, right: R } : { left: ax(a), width: z * yr, top: T, bottom: B });
  return (
    <section className="card am" id="sq-age" aria-label="나이 구조">
      <SectionHead title="AGE PROFILE" kr="나이 구조" meta="나이 × 출전 비중"
        info={<><p>{tall ? "아래로 갈수록 나이, 오른쪽일수록 출전 비중" : "가로 = 나이, 세로 = 리그 출전 비중(치른 경기 × 90분 대비)"}. 얼굴 크기 = OVR, 테두리 = 연령대.</p><p><b>시즌 넘기기</b> — 지금 선수단·출전 시간이 그대로일 때 나이만 더한 값. 이적·기량 변화는 넣지 않음.</p><p className="muted">리그 45분 이상 뛴 선수 · 이름이 겹치면 생략(누르면 선수 카드)</p></>}
        right={<div className="am-t" role="group" aria-label="시즌 넘기기">{[0, 1, 2, 3].map((n) => <button key={n} type="button" aria-pressed={dt === n} onClick={() => setDt(n)}>{season(leagueSeasonLabel(ov.league, ov.data_season ?? ""), n)}{n === 0 && <em>NOW</em>}</button>)}</div>} />
      <div className="am-k">
        <p><b>{avg.toFixed(1)}</b><span>출전 가중 평균 나이<em>{dt ? `지금보다 +${dt}` : s ? `리그에서 ${s.rank_young}번째로 젊음 · 평균 ${s.league_wavg}` : ""}</em></span></p>
        <p data-hot={dt && parts[1] < (s?.prime ?? parts[1]) - 15 ? "1" : undefined}><b>{parts[1]}%</b><span>전성기 비중<em>24–29세 출전 시간</em></span></p>
        <p data-hot={old.length > 4 ? "1" : undefined}><b>{old.length}명</b><span>30세 이상 주전<em>{old.length ? old.slice(0, 3).map((p) => surname(p.player)).join(" · ") + (old.length > 3 ? ` 외 ${old.length - 3}` : "") : "출전 비중 50% 이상"}</em></span></p>
        <div className="am-s" role="img" aria-label={BAND.map(([, l], i) => `${l} ${parts[i]}%`).join(", ")}>{BAND.map(([k, l, c], i) => <i key={k} style={{ flexGrow: Math.max(0.001, parts[i]), background: c }}>{parts[i] >= 9 && <b>{l} {parts[i]}%</b>}</i>)}</div>
      </div>
      <div className="am-f" ref={box} style={{ height: H }} data-tall={tall ? "1" : undefined}>
        <i className="am-b" style={at(24, 6)}><b>PEAK</b></i>
        {Array.from({ length: Math.floor((A1 - A0) / 2) + 1 }, (_, i) => A0 + i * 2).map((a) => <span key={a} className="am-a" style={tall ? { top: ax(a) } : { left: ax(a) }}>{a}</span>)}
        {[0.25, 0.5, 0.75, 1].map((v) => <span key={v} className="am-m" data-mid={v === 0.5 ? "1" : undefined} style={tall ? { left: sx(v) } : { top: sx(v) }}><b>{v * 100}%</b></span>)}
        <i className="am-v" style={tall ? { top: ax(avg) } : { left: ax(avg) }}><b>AVG {avg.toFixed(1)}</b></i>
        {!tall && (["신예 주전", "베테랑 주전", "유망주·백업", "베테랑 백업"] as const).map((l, i) => <span key={l} className="am-z" data-z={i}>{l}</span>)}
        <span className="am-y">{tall ? "출전 비중 →" : "출전 비중"}</span>
        {men.map((d) => { const a = d.p.age + dt, sh = dt * yr; return (
          <button key={d.p.player} type="button" className="am-p" style={{ left: d.x + (tall ? 0 : sh), top: d.y + (tall ? sh : 0), "--k": tone(a), zIndex: Math.round(d.r) } as CSSProperties} title={`${d.p.player} · ${ageText(a)} · 출전 ${Math.round((d.p.minutes / mx) * 100)}% (${d.p.minutes.toLocaleString()}′) · OVR ${d.p.ovr}`}
            onClick={(e) => peek(e, { name: d.p.player, club: ov.team, hint: { photo: d.p.photo, ovr: d.p.ovr, age: d.p.age } })}>
            <Face club={ov.team} league={ov.league} name={d.p.player} color={tone(a)} size={d.r * 2} />{d.label && <span data-at={d.label}>{surname(d.p.player)}</span>}</button>); })}
      </div>
    </section>
  );
}
