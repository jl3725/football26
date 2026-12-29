"use client";
import { useEffect, useState } from "react";
import { getPredictionLeague, type PredPick, type PredictionLeague as PL, type PredRecent } from "@/lib/api";
import SectionHead from "./SectionHead";
import Info from "./Info";
import { Skel } from "./Skeleton";
import { TONE } from "@/lib/meaning";
import { clubShort } from "@/lib/names";
import PredictionCheck from "./PredictionCheck";

// 세 결과에 1/3씩 걸면 브라이어 (2/3)²+(1/3)²+(1/3)² = 0.667 — 확률 오차의 '찍기' 수준
const RANDOM_BRIER = 0.667;
// 순위 색 — 셋이 같은 경기를 두고 겨룬 결과(예전 '무작위 33% 대비' 꼬리표는 셋 다 '크게 높음'이라 변별력이 없었다, 2026-10-19)
const RANK_TONE = [TONE.best, TONE.avg, TONE.weak];

// 홈 'PREDICTION LEAGUE' — 팬 투표 vs 우리 모델 vs Elo 기준, 누가 더 잘 맞히나(경기 전 기록 → 결과 대조)
//   왼쪽: 출처별 적중률·브라이어(낮을수록 좋음) / 오른쪽: 다가오는 경기 중 팬과 모델의 픽이 갈린 경기 / 아래: 최근 결과 채점표
const PICK_KO = (p: PredPick, home: string, away: string) =>
  !p ? "—" : p.pick === "H" ? `${home} 승` : p.pick === "A" ? `${away} 승` : "무승부";
// 좁은 표 — 구단 이름 줄이기(lib/names.clubShort: 'Newcastle United' → 'Newcastle', 같은 도시 두 팀이면 그대로)
const short = (t: string, other = "") => clubShort(t, [other]);

function Mark({ p, r, why }: { p: PredPick; r: PredRecent["result"]; why?: string }) {
  if (!p) return <i className="pl5-mk none" title={why}>—</i>;
  return <i className={`pl5-mk ${p.pick === r ? "hit" : "miss"}`}>{p.pick === r ? "✓" : "✗"}</i>;
}

export default function PredictionLeague() {
  const [d, setD] = useState<PL | null | undefined>(undefined);
  useEffect(() => { let a = true; getPredictionLeague().then((x) => a && setD(x)).catch(() => a && setD(null)); return () => { a = false; }; }, []);
  if (d === undefined) return <Skel h={240} r={14} />;
  if (!d || !d.available) return null;
  const shown = d.sources.filter((s) => s.n > 0);
  const c = d.common;
  // 순위 = 확률 오차 순 — 화면이 직접 정렬(배포 직후 몇 분은 적중 수로 줄 세운 예전 서버 응답이 온다)
  const order = c ? [...c.rank].sort((a, b) => (c.scores[a]?.brier ?? 9) - (c.scores[b]?.brier ?? 9)) : [];
  const best = c ? order[0] : shown.length > 1 ? [...shown].sort((a, b) => (a.brier ?? 9) - (b.brier ?? 9))[0].key : null;
  const lead = c ? c.scores[order[0]] : null;
  return (
    <section className="h5-sec">
      <SectionHead title="PREDICTION LEAGUE" kr="팬 vs 모델" meta={`${d.since?.slice(5).replace("-", "/")}부터`}
        info={<>
          <p>경기 전에 남긴 예측을 결과와 대조해 누가 더 잘 맞히나 겨룹니다.</p>
          <p><b>MODEL</b> 이 사이트의 통계 모델(xG·득실·선수 평점·Elo) · <b>FANS</b> Sofascore 팬 투표 · <b>ELO</b> 팀 Elo 만으로 낸 단순 예측(비교 기준, 그 경기 날 아침 Elo)</p>
          {d.legacy_clubelo && <p className="muted">예전 세 번째 칸은 ClubElo 였습니다(10/15~10/24 · {d.legacy_clubelo.n}경기 적중 {Math.round((d.legacy_clubelo.acc ?? 0) * 100)}%). 10/25 부터 사이트가 자동 접근을 막아 바꿨습니다.</p>}
          <p className="muted">재미용 — 베팅 정보가 아닙니다</p>
        </>} />
      <div className="pl5">
        <div className="card pl5-board">
          <div className="pl5-cols">
            {d.sources.map((s) => {
              // 같은 경기 맞대결 값(셋 다 예측한 경기) — 없으면 출처별 전체 값
              const cs = c?.scores[s.key];
              const v = cs ?? s;
              const rk = c ? order.indexOf(s.key) : -1;
              const tone = rk >= 0 ? RANK_TONE[Math.min(rk, 2)] : null;
              const gap = lead && cs && rk > 0 && lead.brier != null && cs.brier != null ? cs.brier - lead.brier : null, same = rk > 0 && c?.clear?.[s.key] === false;
              return (
                <div className={`pl5-src ${s.key}${best === s.key ? " best" : ""}`} key={s.key}>
                  <em>{s.en}</em>
                  <b>{v.acc != null ? `${Math.round(v.acc * 100)}%` : "—"}</b>
                  <span>{v.n ? `${v.hits}/${v.n} 적중` : "기록 없음"}</span>
                  {tone && (
                    <span className="mn-tag sm" style={{ color: tone.c, background: tone.bg, whiteSpace: "normal", alignSelf: "flex-start", borderRadius: "var(--r0)" }}
                      title={`같은 ${c!.n}경기의 확률 정확도(브라이어) 순위`}>
                      {rk + 1}위{rk === 0 ? <i>가장 정확</i> : same ? <i>오차 범위</i> : gap != null ? <i>오차 +{gap.toFixed(3)}</i> : null}
                    </span>
                  )}
                  <small title={`브라이어 점수 — 확률이 결과와 얼마나 가까웠나(0 = 완벽, 낮을수록 좋음 · ${RANDOM_BRIER} = 세 결과에 1/3씩 건 찍기 수준)`}>{v.brier != null ? `브라이어 ${v.brier.toFixed(3)}` : ""}</small>
                  {cs && s.n !== cs.n && <small style={{ opacity: 0.65 }}>전체 {s.hits}/{s.n}</small>}
                </div>
              );
            })}
          </div>
          <p className="pl5-note" style={{ marginTop: 8 }}>
            {c ? <>같은 <b>{c.n}경기</b> 맞대결{c.n < 30 ? " · 표본 적음" : ""}</> : <>출처별 전체 기록</>}
            <Info label="순위 기준">
              <p>{c ? <>셋 다 예측한 같은 {c.n}경기의 확률 정확도(브라이어) 순. 적중 수는 몇 경기 차라 순위로 쓰지 않음.</> : <>셋이 함께 예측한 경기가 아직 없어 출처별 전체 기록입니다.</>}</p>
              <p><b>브라이어</b> = 확률이 결과와 얼마나 가까웠나. 0 = 완벽, 낮을수록 정확, {RANDOM_BRIER} = 세 결과에 1/3씩 건 찍기 수준.</p>
              {c && c.n < 30 && <p className="muted">아직 표본이 작아 우열을 단정하기 이릅니다.</p>}
            </Info>
          </p>
          {c?.v3 && (
            <p className="pl5-h2h">
              <b>MODEL v3</b> · {c.v3.n}경기 <b>{c.v3.acc != null ? `${Math.round(c.v3.acc * 100)}%` : "—"}</b> 적중 · 브라이어 <b>{c.v3.brier?.toFixed(3)}</b>
              <Info label="모델 v3 설명">
                <p>v3 = 최근 흐름 가중 · 자체 Elo · 부상 결장 반영.</p>
                {d.v3_since && <p>{d.v3_since.slice(5).replace("-", "/")} 경기부터 실시간 기록.</p>}
                {c.v3_live < c.v3.n && <p className="muted">그 이전 경기는 경기 전 데이터만으로 다시 계산한 값(부상 명단 제외, 팀 OVR 은 지금 값)이라 참고용.</p>}
              </Info>
            </p>
          )}
          <div className="pl5-recent">
            <div className="pl5-rh"><span>최근 결과
              <Info label="최근 결과 표 설명">
                <p>✓ 맞힘 · ✗ 틀림 · — 예측 없음</p>
                <p><b>모델 —</b> 수록 리그 밖 팀(예: 슬로반 브라티슬라바·사바 FK)이 낀 경기는 그 팀 선수·경기 데이터가 없어 모델 예측을 하지 않습니다.</p>
              </Info></span><em>팬</em><em>모델</em><em>Elo</em></div>
            {d.recent.slice(0, 8).map((r) => (
              <div className="pl5-rr" key={r.event_id}>
                <span className="pl5-m">
                  {r.home_logo ? <img src={r.home_logo} alt="" /> : <i className="ph" />}
                  <b>{short(r.home, r.away)}</b><strong>{r.hg}-{r.ag}</strong><b>{short(r.away, r.home)}</b>
                  {r.away_logo ? <img src={r.away_logo} alt="" /> : <i className="ph" />}
                </span>
                <Mark p={r.fans} r={r.result} /><Mark p={r.model} r={r.result} why={r.outside ? "수록 리그 밖 팀 — 모델 예측 없음" : undefined} /><Mark p={r.elo} r={r.result} />
              </div>
            ))}
          </div>
        </div>
        <div className="card pl5-split">
          <div className="pl5-st">SPLIT PICKS<span>의견 갈린 경기</span><Info label="의견 갈린 경기 기준"><p>다가오는 경기 중 팬과 모델의 예상 결과가 다르거나, 같아도 확률이 20%p 이상 차이 나는 경기.</p></Info></div>
          {d.split.length ? d.split.map((x) => (
            <div className="pl5-sr" key={x.event_id}>
              <div className="pl5-sm">
                {x.home_logo ? <img src={x.home_logo} alt="" /> : <i className="ph" />}<b title={x.home}>{short(x.home, x.away)}</b>
                <em>vs</em><b title={x.away}>{short(x.away, x.home)}</b>{x.away_logo ? <img src={x.away_logo} alt="" /> : <i className="ph" />}
                <span className="pl5-d">{x.date.slice(5).replace("-", "/")}</span>
              </div>
              <div className="pl5-sp">
                <span className="fans">FANS <b>{PICK_KO(x.fans, short(x.home, x.away), short(x.away, x.home))}</b> {x.fans ? `${Math.round(x.fans.p * 100)}%` : ""}</span>
                {x.kind === "confidence" && x.model_on_fan_pick != null
                  ? <span className="model">MODEL <b>같은 예상</b> {Math.round(x.model_on_fan_pick * 100)}% <em className="pl5-gap">차이 {Math.round(x.gap * 100)}%p</em></span>
                  : <span className="model">MODEL <b>{PICK_KO(x.model, short(x.home, x.away), short(x.away, x.home))}</b> {x.model ? `${Math.round(x.model.p * 100)}%` : ""}</span>}
              </div>
            </div>
          )) : <p className="pv-empty">이번 주는 팬과 모델의 예상과 확률이 비슷합니다</p>}
        </div>
      </div>
      {d.detail && <PredictionCheck d={d.detail} />}
    </section>
  );
}
