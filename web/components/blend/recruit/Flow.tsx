"use client";
import { feeLabel, fmtEur, type TransferItem, type Transfers } from "@/lib/api";
import { surname } from "@/lib/names";
import Info from "../../Info";
import { usePeek } from "../../PlayerPeek";
import SectionHead from "../../SectionHead";
import { Badge, useWidth } from "../../v2/kit";
import { Who } from "../kit";

// 이적 흐름 — 들어온 돈과 나간 선수가 구단 문장을 지나간다. 줄 굵기 = 이적료. 이적료가 없는 이동(자유 이적·임대·비공개)은 아래에 모아 둔다.
export default function Flow({ d, team, league, logo }: { d: Transfers; team: string; league: string; logo: string }) {
  const [box, w] = useWidth<HTMLDivElement>(1000), peek = usePeek(), wide = w >= 700, paid = (xs: TransferItem[]) => xs.filter((x) => x.fee_eur > 0).sort((a, b) => b.fee_eur - a.fee_eur), rest = (xs: TransferItem[]) => xs.filter((x) => !(x.fee_eur > 0)), IN = paid(d.in), OUT = paid(d.out), s = d.summary, net = s.net;
  const RH = 58, H = Math.max(3, IN.length, OUT.length) * RH, top = Math.max(1, ...[...IN, ...OUT].map((x) => x.fee_eur)), tk = (v: number) => 3 + (v / top) * Math.min(40, H / Math.max(4, IN.length + 1)), open = (x: TransferItem, dir: "in" | "out") => (e: React.MouseEvent) => peek(e, { name: x.player, club: dir === "in" ? team : x.club, hint: { photo: x.photo, pos: x.pos, age: x.age, nationality: x.nat } });
  const row = (x: TransferItem, dir: "in" | "out") => <li key={x.player + x.club}><button type="button" onClick={open(x, dir)}><Who club={dir === "in" ? team : x.club} league={league} name={x.player} photo={x.photo} size={42} /><span><b>{surname(x.player)}{!!x.age && <em>{x.age}세</em>}</b><small>{x.club && x.club !== "Without Club" ? x.club : "—"}</small></span><strong>{feeLabel(x.fee_eur, x.fee_text)}</strong>{!wide && <i><i style={{ width: `${(x.fee_eur / top) * 100}%` }} /></i>}</button></li>;
  const band = (xs: TransferItem[], left: boolean) => { const tot = xs.reduce((a, x) => a + tk(x.fee_eur), 0), off = (H - xs.length * RH) / 2; let acc = H / 2 - tot / 2; return (
    <svg viewBox={`0 0 200 ${H}`} preserveAspectRatio="none" style={{ height: H }} aria-hidden="true" data-in={left ? "1" : undefined}>{xs.map((x, i) => { const t = tk(x.fee_eur), y0 = off + i * RH + RH / 2, y1 = acc + t / 2; acc += t; const [a, b] = left ? [y0, y1] : [y1, y0]; return <path key={x.player} d={`M0,${a - t / 2} C100,${a - t / 2} 100,${b - t / 2} 200,${b - t / 2} L200,${b + t / 2} C100,${b + t / 2} 100,${a + t / 2} 0,${a + t / 2}Z`} />; })}</svg>); };
  const free = (xs: TransferItem[], dir: "in" | "out", l: string) => rest(xs).length > 0 && <div><h4>{l} <span>{rest(xs).length}명</span></h4><ul>{rest(xs).map((x) => <li key={x.player + x.club}><button type="button" onClick={open(x, dir)}><Who club={dir === "in" ? team : x.club} league={league} name={x.player} photo={x.photo} size={32} /><span>{surname(x.player)}<small>{x.club && x.club !== "Without Club" ? `${x.club} · ` : ""}{feeLabel(x.fee_eur, x.fee_text)}</small></span></button></li>)}</ul></div>;
  const hub = <div className="fl-c"><Badge src={logo} size={wide ? 84 : 52} /><dl><div data-k="in"><dt>지출</dt><dd>{fmtEur(s.spend)}</dd></div><div data-k="out"><dt>수입</dt><dd>{fmtEur(s.income)}</dd></div><div><dt>{net > 0 ? "순지출" : net < 0 ? "순수익" : "수지 균형"}</dt><dd>{fmtEur(Math.abs(net))}</dd></div></dl></div>;
  const head = (l: string, ko: string, n: number, k: string) => <h3 data-k={k}>{l}<span>{ko} {n}명</span></h3>;
  return (
    <section className="card fl2" id="rc-flow" aria-label="이적 흐름">
      <SectionHead title="TRANSFER FLOW" kr="이적 흐름" meta={d.window?.is_open && d.window_has_data ? `${d.window.label} 창` : `${d.data_season} 시즌`} info={<><p>줄 굵기 = 이적료. 왼쪽 = 영입, 오른쪽 = 방출.</p><p><b>순지출</b> = 쓴 돈이 번 돈보다 많음, <b>순수익</b> = 번 돈이 쓴 돈보다 많음.</p></>} />
      <div ref={box} className="fl-g" data-wide={wide ? "1" : undefined}>
        {!wide && hub}
        <div className="fl-l">{head("IN", "영입", d.in.length, "in")}<ul style={wide ? { minHeight: H } : undefined}>{IN.map((x) => row(x, "in"))}{!IN.length && <li className="pv-empty">이적료를 낸 영입 없음</li>}</ul></div>
        {wide && <><div className="fl-v">{band(IN, true)}</div>{hub}<div className="fl-v">{band(OUT, false)}</div></>}
        <div className="fl-l" data-out="1">{head("OUT", "방출", d.out.length, "out")}<ul style={wide ? { minHeight: H } : undefined}>{OUT.map((x) => row(x, "out"))}{!OUT.length && <li className="pv-empty">이적료를 받은 방출 없음</li>}</ul></div>
      </div>
      {(rest(d.in).length > 0 || rest(d.out).length > 0) && <div className="fl-x">{free(d.in, "in", "FREE · LOAN IN")}{free(d.out, "out", "FREE · LOAN OUT")}</div>}
    </section>
  );
}
