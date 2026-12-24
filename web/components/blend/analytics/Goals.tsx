"use client";
import type { GoalMix, Overview, TeamTrends } from "@/lib/api";
import { liftHex } from "@/lib/match";
import SectionHead from "../../SectionHead";

/** 득실 시간대 — 90분 줄 위아래로 득점·실점, 가운데 줄은 그 시간대의 득실 차. */
export function GoalClock({ t, color }: { t: NonNullable<TeamTrends["timing"]>; color: string }) {
  const mx = Math.max(1, ...t.scored, ...t.conceded), net = t.scored.map((v, i) => v - t.conceded[i]), sum = (a: number[]) => a.reduce((x, y) => x + y, 0), best = net.indexOf(Math.max(...net)), worst = net.indexOf(Math.min(...net));
  return (
    <section className="card gc" id="an-clock" aria-label="득실 시간대">
      <SectionHead title="GOAL CLOCK" kr="득실 시간대" meta={`전 대회 ${t.games}경기`} info={<p>위 = 득점, 아래 = 실점, 가운데 = 득실 차. 15분 단위이고 45·90분 칸은 추가시간 포함.</p>} />
      <div className="gc-g" style={{ "--c": liftHex(color) } as React.CSSProperties}>{t.buckets.map((b, i) => (
        <div key={b} data-hi={i === best && net[i] > 0 ? "best" : i === worst && net[i] < 0 ? "worst" : undefined}><span className="gc-u"><b>{t.scored[i]}</b><i style={{ height: `${(t.scored[i] / mx) * 100}%` }} /></span>
          <span className="gc-n" data-s={Math.sign(net[i])}>{net[i] > 0 ? "+" : net[i] < 0 ? "−" : ""}{Math.abs(net[i])}</span><span className="gc-d"><i style={{ height: `${(t.conceded[i] / mx) * 100}%` }} /><b>{t.conceded[i]}</b></span><small>{b}{i === 2 || i === 5 ? "+" : ""}′</small></div>))}
        <i className="gc-h" aria-hidden="true">HT</i></div>
      <p className="gc-f"><span>득점 <b>{sum(t.scored)}</b></span><span>실점 <b>{sum(t.conceded)}</b></span><span>후반 득실 <b>{sum(net.slice(3)) > 0 ? "+" : sum(net.slice(3)) < 0 ? "−" : ""}{Math.abs(sum(net.slice(3)))}</b></span></p>
    </section>
  );
}

const MIX = [["open", "오픈플레이", "#6aa6e0"], ["set_piece", "세트피스", "#f4cf5e"], ["pen", "PK", "#c792ea"]] as const;
/** 득점 유형 — 이번 시즌 골 하나가 공 하나. 유형마다 지난 시즌 경기당 골과 나란히. */
export function GoalTypes({ ov, mix }: { ov: Overview; mix?: GoalMix | null }) {
  const s = ov.snapshot, cur = mix?.cur?.total ? mix.cur : null, prev = mix?.prev?.total ? mix.prev : null, now = cur ?? (s ? { total: s.open_play + s.set_piece + s.penalty, open: s.open_play, set_piece: s.set_piece, pen: s.penalty, games: ov.standing?.played ?? 0 } : null);
  if (!now || !now.total) return null;
  const per = (v: { games: number } | null, n: number) => (v?.games ? n / v.games : 0), mx = Math.max(0.01, ...MIX.flatMap(([k]) => [per(now, now[k]), prev ? per(prev, prev[k]) : 0]));
  return (
    <section className="card gy" id="an-goals" aria-label="득점 유형">
      <SectionHead title="GOAL TYPES" kr="득점 유형" meta={`${now.total}골 · 리그 ${now.games}경기`} info={<><p>공 하나 = 골 하나(유형이 확인된 골). 막대 = 경기당 골, 위 = 이번 시즌, 아래 옅은 줄 = 지난 시즌.</p>{s?.source && <p className="muted">출처: {s.source} · FotMob</p>}</>} />
      <div className="gy-b" role="img" aria-label={MIX.map(([k, l]) => `${l} ${now[k]}골`).join(", ")}>{MIX.flatMap(([k, , c]) => Array.from({ length: now[k] }, (_, i) => <i key={k + i} style={{ "--k": c } as React.CSSProperties} />))}</div>
      <ul className="gy-l">{MIX.map(([k, l, c]) => { const a = per(now, now[k]), b = prev ? per(prev, prev[k]) : null, d = b != null ? a - b : 0; return (
        <li key={k}><span><i style={{ background: c }} />{l}</span><b>{now[k]}</b><div><i style={{ width: `${(a / mx) * 100}%`, background: c }} />{b != null && <i data-prev="1" style={{ width: `${(b / mx) * 100}%`, background: c }} />}</div><small>경기당 {a.toFixed(2)}{b != null && Math.abs(d) >= 0.05 && <em data-up={d > 0 ? "1" : "0"}>{d > 0 ? "▲" : "▼"}{Math.abs(d).toFixed(2)}</em>}</small></li>); })}</ul>
      {s && s.yellows + s.reds > 0 && <p className="gy-c"><b>DISCIPLINE</b><span className="gy-cards"><i />{s.yellows}</span><span className="gy-cards" data-red="1"><i />{s.reds}</span><small>경고 경기당 {s.yellow_per_match}</small></p>}
    </section>
  );
}
