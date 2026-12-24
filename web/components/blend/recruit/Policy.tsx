"use client";
import { fmtEur, type Identity, type TransferItem, type TransferPolicy } from "@/lib/api";
import { surname } from "@/lib/names";
import { AGE_KO, SPEND_KO, TIER_KO } from "../../IdentityCard";
import { usePeek } from "../../PlayerPeek";
import SectionHead from "../../SectionHead";
import { useWidth } from "../../v2/kit";
import { Who } from "../kit";

// 이적 정책 — 이 구단이 '몇 살을, 얼마에' 사는지. 실제 영입을 나이 × 이적료 위에 얼굴로 세우고, 주력 나이대(띠)와 한 명 상한(점선)을 겹친다.
type P = { p?: TransferPolicy | null; id: Identity | null; tin: TransferItem[]; team: string; league: string; color: string };
export default function Policy(x: P) { return x.p || x.id?.recruitment || x.id?.budget ? <Board {...x} /> : null; }

function Board({ p, id, tin, team, league, color }: P) {
  const [box, w] = useWidth<HTMLDivElement>(680), peek = usePeek(), rc = id?.recruitment, bg = id?.budget;
  const buys = [...tin.map((x) => ({ n: x.player, age: x.age, fee: x.fee_eur ?? 0, from: x.club, photo: x.photo })), ...(p?.big ?? []).filter((b) => !tin.some((x) => x.player === b.player) && b.age != null).map((b) => ({ n: b.player, age: b.age!, fee: b.fee, from: b.from, photo: "" }))].filter((x) => x.age);
  const H = w < 560 ? 270 : 330, L = 52, B = 34, T = 20, R = 26, cap = bg?.price_ceiling_eur ?? 0, mx = Math.max(1, cap * 1.08, ...buys.map((b) => b.fee * 1.12)), a0 = Math.min(17, ...buys.map((b) => b.age)) - 1, a1 = Math.max(33, ...buys.map((b) => b.age)) + 1, X = (a: number) => L + ((a - a0) / (a1 - a0)) * (w - L - R), Y = (v: number) => H - B - (v / mx) * (H - B - T), sz = w < 560 || buys.length > 7 ? 34 : 44;
  const put: { x: number; y: number }[] = [], step = [0, ...Array.from({ length: 12 }, (_, i) => (i % 2 ? -1 : 1) * Math.ceil((i + 1) / 2) * 14)], tries = step.flatMap((dx) => step.map((dy) => [dx, dy] as const)).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));   // 겹치면 가장 가까운 빈자리로
  const dots = [...buys].sort((a, b) => b.fee - a.fee).map((b) => { const px = X(b.age), py = Y(b.fee), ok = tries.map(([dx, dy]) => ({ x: Math.max(L + sz / 2 + 6, Math.min(w - sz / 2 - 8, px + dx)), y: Math.max(T + sz * 0.5, Math.min(H - B - sz * 0.25, py + dy)) })).find((q) => !put.some((o) => Math.abs(o.x - q.x) < sz + 16 && Math.abs(o.y - q.y) < sz + 15)) ?? { x: px, y: py }; put.push(ok); return { ...b, ...ok }; });
  const split = rc?.u23_ratio != null ? ([["23세 이하", rc.u23_ratio, color], ["24~29세", rc.prime_ratio ?? 0, "#8fc0f0"], ["30세 이상", rc.veteran_ratio ?? 0, "#6d7889"]] as const) : null, src = p?.sources ?? [], sm = Math.max(1, ...src.map((s) => s.n));
  return (
    <section className="card pl2" id="rc-policy" aria-label="이적 정책">
      <SectionHead title="TRANSFER POLICY" kr="이적 정책 · 예산" meta={p ? `최근 2시즌 영입 ${p.n}명` : undefined} info={<><p>얼굴 = 이번 시즌 영입과 최근 2시즌 고액 영입. 띠 = 주력 영입 나이대, 노란 점선 = 한 명 가격 상한(최고 이적료와 스쿼드 가치 12% 중 큰 값).</p><p><b>예산</b>은 실제 구단 예산이 아니라 스쿼드 시장가치와 드러난 이적료로 본 추정치.</p><p><b>등급</b> = 스쿼드 가치의 전 리그 백분위(엘리트 상위 20%).</p></>} />
      <div className="pl2-g">
        <div className="pl2-f" ref={box} style={{ height: H }}>
          {p?.age_lo != null && p.age_hi != null && <span className="pl2-b" style={{ left: X(p.age_lo - 0.4), width: X(p.age_hi + 0.4) - X(p.age_lo - 0.4), bottom: B }}><b>{p.age_lo}~{p.age_hi}세</b></span>}
          {[0.25, 0.5, 0.75].map((v) => <i key={v} style={{ top: Y(mx * v), left: L }}><b>{fmtEur(mx * v)}</b></i>)}<i data-0="1" style={{ top: Y(0), left: L }}><b>€0</b></i>
          {cap > 0 && <i data-cap="1" style={{ top: Y(cap), left: L }}><em>상한 {fmtEur(cap)}</em></i>}
          {[18, 21, 24, 27, 30, 33].filter((a) => a > a0 && a < a1).map((a) => <small key={a} style={{ left: X(a) }}>{a}세</small>)}
          {dots.map((b) => <button key={b.n} type="button" title={`${b.n} · ${b.age}세 · ${b.fee ? fmtEur(b.fee) : "이적료 없음"} · ${b.from}`} style={{ left: b.x, top: b.y, zIndex: Math.round(b.y) }} onClick={(e) => peek(e, { name: b.n, club: team })}><Who club={team} league={league} name={b.n} photo={b.photo} size={sz} /><span>{surname(b.n)}</span></button>)}
        </div>
        <div className="pl2-s">
          {bg && <dl className="pl2-m"><div><dt>등급</dt><dd>{TIER_KO[bg.spend_tier] || bg.spend_tier}</dd></div><div><dt>스쿼드 가치</dt><dd>{fmtEur(bg.squad_value_eur)}</dd></div><div><dt>{bg.net_spend_eur > 0 ? "순지출" : bg.net_spend_eur < 0 ? "순수익" : "수지 균형"}</dt><dd>{fmtEur(Math.abs(bg.net_spend_eur))}</dd></div><div><dt>최고 이적료</dt><dd>{fmtEur(bg.max_fee_paid_eur)}</dd></div></dl>}
          {rc && <p className="pl2-t"><b>{AGE_KO[rc.age_profile] || rc.age_profile} · {SPEND_KO[rc.spend_profile] || rc.spend_profile}</b><span>평균 {rc.avg_age ?? "—"}세 · 평균 이적료 {rc.avg_fee_eur ? fmtEur(rc.avg_fee_eur) : "—"}{p?.fee_med != null && ` · 중앙값 ${fmtEur(p.fee_med)}`}</span></p>}
          {split && <div className="pl2-a"><span>{split.map(([l, v, c]) => v > 0 && <i key={l} style={{ flexGrow: v, background: c }} />)}</span><p>{split.map(([l, v, c]) => <em key={l}><i style={{ background: c }} />{l} <b>{Math.round(v * 100)}%</b></em>)}</p></div>}
          {src.length > 0 && <ul className="pl2-o"><li><b>출신 리그</b><span>국내 {Math.round(p!.domestic_share * 100)}% · 유료 {Math.round(p!.paid_share * 100)}%</span></li>{src.slice(0, 4).map((s) => <li key={s.league}><em>{s.league}</em><i><i style={{ width: `${(s.n / sm) * 100}%` }} /></i><b>{s.n}</b></li>)}</ul>}
        </div>
      </div>
    </section>
  );
}
