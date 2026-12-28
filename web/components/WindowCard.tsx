"use client";
import { useEffect, useState } from "react";
import { feeLabel, getNeeds, getRumorMap, type Needs, type RumorMap, type Transfer, type Window } from "@/lib/api";
import { windowInfo, mmdd, dLabel } from "@/lib/window";
import { TONE } from "@/lib/meaning";
import SectionHead from "./SectionHead";
import { STAGE } from "./NetRumors";
import { LEVEL } from "./ScoutNeeds";

// 팀 Overview 맨 위 WINDOW 카드 — 이적시장이 열려 있는 동안 이적 티커 자리를 대신한다(2026-12-21).
// 팬이 가장 먼저 묻는 세 가지: 누가 왔고 갔나(IN·OUT, 이번 창) · 누구와 엮였나(이적설 열기 상위) · 어디를 메워야 하나(포지션 니즈).
// 이적설·니즈는 창이 열렸을 때만 받는다(평소 Overview 첫 화면 요청을 늘리지 않게). 니즈 시급도는 이번 창 영입을 이미 반영(api _position_needs).
export default function WindowCard({ team, league, w, tin, tout, accent }: {
  team: string; league: string; w: Window; tin: Transfer[]; tout: Transfer[]; accent: string;
}) {
  const info = windowInfo(w);
  const [rm, setRm] = useState<RumorMap | null | "err">(null);
  const [nd, setNd] = useState<Needs | null | "err">(null);
  useEffect(() => {
    let live = true;
    getRumorMap(team, league).then((r) => live && setRm(r)).catch(() => live && setRm("err"));
    getNeeds(team, league).then((r) => live && setNd(r)).catch(() => live && setNd("err"));
    return () => { live = false; };
  }, [team, league]);
  if (!info) return null;

  // 완전 이적 먼저, 그다음 임대 — 1월·마감 직전은 임대가 절반이라 빼면 '영입 없음'으로 보인다. 임대 복귀는 뺀다
  const loan = (x: Transfer) => x.fee_text.toLowerCase().includes("loan");
  const pickMoves = (xs: Transfer[]) => { const real = xs.filter((x) => !x.fee_text.toLowerCase().startsWith("end of loan")), perm = real.filter((x) => !loan(x)), tmp = real.filter(loan);
    return { rows: [...perm, ...tmp].slice(0, 5), more: Math.max(0, real.length - 5), perm: perm.length, tmp: tmp.length }; };
  const ins = pickMoves(tin), outs = pickMoves(tout), hot = info.phase === "deadline", n = (m: { perm: number; tmp: number }, k: string) => `${k} ${m.perm}${m.tmp ? ` · 임대 ${m.tmp}` : ""}`;
  // 진행 중 이적설 — 공식 기록(TM)이 있는 확정은 IN 칸이 맡는다. 단계는 증거로 정한 것(src/rumor_map: 확정 = 공식 기록 또는
  // 서로 다른 매체 둘 이상, 유보 표현 제목은 낮춤 — 예전엔 기사 하나가 '확정'이면 확정이라 비니시우스 → 아스날이 DONE 이었다). 부인된 설은 뺀다
  const links = rm && rm !== "err" && rm.available
    ? rm.in.filter((l) => l.stage !== "denied" && !l.official).sort((a, b) => b.heat - a.heat).slice(0, 3) : [];
  const roles = nd && nd !== "err" ? (nd.positions ?? []).filter((p) => p.level === "urgent" || p.level === "need").slice(0, 3) : [];

  return (
    <section className="card wcd" data-hot={hot ? "1" : undefined} style={{ ["--wc" as string]: accent }}>
      <SectionHead title={hot ? "DEADLINE" : `${info.en} WINDOW`} kr={`이 팀 ${info.kr} 이적 · ${w.label}`}
        right={<span className="wcd-clock"><b>{dLabel(info.days)}</b> {info.phase === "shut" ? "막판 발표 반영 중" : `마감 ${mmdd(info.date)}`}</span>} />
      <div className="wcd-grid">
        <div className="wcd-col">
          <h3 className="wcd-h">IN <span>{n(ins, "영입")}</span></h3>
          {ins.rows.length === 0 && <p className="wcd-empty">아직 확정 영입 없음</p>}
          {ins.rows.map((x) => (
            <div className="wcd-mv in" key={x.player}><b>{x.player}</b><span>← {x.club}</span><em>{feeLabel(x.fee_eur, x.fee_text)}</em></div>
          ))}
          {ins.more > 0 && <p className="wcd-empty">외 {ins.more}명</p>}
        </div>
        <div className="wcd-col">
          <h3 className="wcd-h">OUT <span>{n(outs, "방출")}</span></h3>
          {outs.rows.length === 0 && <p className="wcd-empty">아직 확정 방출 없음</p>}
          {outs.rows.map((x) => (
            <div className="wcd-mv out" key={x.player}><b>{x.player}</b><span>→ {x.club}</span><em>{feeLabel(x.fee_eur, x.fee_text)}</em></div>
          ))}
          {outs.more > 0 && <p className="wcd-empty">외 {outs.more}명</p>}
        </div>
        <div className="wcd-col wide">
          <h3 className="wcd-h">LINKED <span>진행 중 이적설 · 열기 순</span></h3>
          {rm === null && <p className="wcd-empty">불러오는 중</p>}
          {rm !== null && links.length === 0 && <p className="wcd-empty">진행 중 영입설 없음</p>}
          {links.map((l) => {
            const st = STAGE[l.stage];
            // 합의는 종류를 나눠 — 선수 개인 조건만이면 TERMS(구단 간 이적료 합의는 아직), 구단 간이면 AGREED
            const label = l.stage === "agreed" && l.agree === "personal" ? "TERMS" : st.en;
            const tip = l.stage === "agreed" ? (l.agree === "personal" ? "선수 개인 조건 합의 보도 — 구단 간 합의는 아직" : l.agree === "club" ? "구단 간 합의(이적료) 보도" : "합의 보도") : st.ko;
            return (
              <div className="wcd-rm" key={l.player}>
                <span className="wcd-stage" style={{ ["--c" as string]: st.c }} title={tip}>{label}</span>
                <b>{l.player}{l.blocked && <em className="wcd-block" title="파는 구단이 막는다는 보도(최근 10일)">BLOCKED</em>}</b>
                <span>{l.from}{l.evidence?.outlets ? ` · 매체 ${l.evidence.outlets}곳` : ""}{l.evidence?.sources && l.evidence.sources < (l.evidence.outlets ?? 0) ? ` · 독립 ${l.evidence.sources}` : ""}</span>
                <i className="wcd-heat" title={`열기 ${l.heat}`}><i style={{ width: `${Math.max(6, l.heat)}%`, background: st.c }} /></i>
              </div>
            );
          })}
        </div>
        <div className="wcd-col wide">
          <h3 className="wcd-h">NEEDS <span>보강 필요 자리</span></h3>
          {nd === null && <p className="wcd-empty">불러오는 중</p>}
          {nd !== null && roles.length === 0 && <p className="wcd-empty">시급한 자리 없음</p>}
          {roles.map((p) => {
            const t = TONE[LEVEL[p.level].tone];
            return (
              <div className="wcd-need" key={p.role} title={p.reasons.join(" · ")}>
                <span className="wcd-role" style={{ ["--c" as string]: t.c }}>{p.role}</span>
                <span>{p.label}</span>
                <em style={{ color: t.c }}>{LEVEL[p.level].ko}</em>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
