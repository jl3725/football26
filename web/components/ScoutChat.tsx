"use client";
import { pct3 } from "@/lib/match";
import { composing } from "@/lib/search";
import { useEffect, useRef, useState } from "react";
import { getScout, fmtEur, type Scout } from "@/lib/api";
import { hexA, tier } from "@/lib/ui";
import { formMeaning, scoreMeaning, TONE } from "@/lib/meaning";
import { MeaningTag } from "./Meaning";
import Bar from "./Bar";
import Info from "./Info";
import Photo from "./v2/Photo";
import Md from "./v2/Md";

type Msg = { role: "user" | "assistant"; text: string; data?: Scout };

const EXAMPLES = [
  "이 팀 요즘 흐름 어때?",
  "여름 보강 우선순위 짜줘",
  "이 팀은 어떤 팀이야?",
  "de Jong 이 팀 CM으로 맞아?",
  "Pedri랑 비슷한 선수",
  "이 팀에 Arteta 오면?",
];
const VERDICT_KO: Record<string, string> = { within: "적정", stretch: "무리", "over-budget": "예산초과" };
const TAG_KO: Record<string, string> = {
  "high-press": "고압박", possession: "점유", "chance-creation": "찬스메이킹", attacking: "공격적",
  "aerial-strong": "공중강세", "disruptive-defense": "수비압박", "reactive/low-block": "로우블록", balanced: "균형",
  press: "고압박", direct: "직선·역습", low_block: "로우블록", wing: "측면", aerial: "세트피스·공중",
};

function Chip({ t, accent }: { t: string; accent: string }) {
  return <span style={{ fontSize: "var(--t1)", padding: "2px 7px", borderRadius: "var(--r0)", background: hexA(accent, 0.14), color: accent }}>{t}</span>;
}

function fmtCell(v: unknown): string {
  if (v == null) return "-";
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : v.toFixed(2);
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

// intent 별 컴팩트 결과 카드(자세히는 Overview/Recruit 탭)
function ResultCard({ d, accent, onNavigate }: { d: Scout; accent: string; onNavigate?: (t: string, l?: string) => void }) {
  const r = d.result;
  if (!r) return null;
  if (r.available === false) return <div style={{ fontSize: "var(--t1)", opacity: 0.6 }}>데이터 준비 중 · 잠시 후 다시 시도하세요</div>;
  if (r.error) return <div style={{ fontSize: "var(--t1)", opacity: 0.6 }}>{r.error}</div>;
  const box: React.CSSProperties = { marginTop: 8, padding: "10px 12px", borderRadius: "var(--r0)", background: hexA("#ffffff", 0.04), border: `1px solid ${hexA(accent, 0.15)}` };

  if (d.intent === "recommend") {
    const picks = (r.recommendations || []).slice(0, 6);
    return (
      <div style={box}>
        {r.weakest?.label && <div style={{ fontSize: "var(--t1)", opacity: 0.6, marginBottom: 6 }}>약점 라인: {r.weakest.label}</div>}
        {picks.map((p: any, i: number) => {
          const shown: number = p.projected_ovr || p.ovr;   // 우리 리그 기준 예상 OVR — 색도 이 숫자로
          const t = tier(shown);
          return (
            <div key={i} onClick={() => p.squad && onNavigate?.(p.squad, p.source_league)} title={p.squad ? `${p.squad} 보기` : ""}
              style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0", cursor: onNavigate && p.squad ? "pointer" : "default", borderBottom: i < picks.length - 1 ? `1px solid ${hexA("#fff", 0.05)}` : "none" }}>
              {p.photo ? <Photo src={p.photo} alt="" style={{ width: 26, height: 26, borderRadius: "50%", objectFit: "cover" }} /> : <span style={{ width: 26 }} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: "var(--t2)", fontWeight: 600 }}>{p.player} <span style={{ opacity: 0.5, fontWeight: 400 }}>{p.squad}</span></div>
                <div style={{ fontSize: "var(--t1)", opacity: 0.6 }}>{p.pos} · {fmtEur(p.value_eur)}{p.cross_league ? ` · ↗${p.source_league}` : ""}
                  {p.style_fit != null ? <span style={{ color: scoreMeaning(p.style_fit).c }}> · 스타일 유사도 {p.style_fit}</span> : null}</div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}
                title={p.cross_league && p.current_ovr != null ? `현재 OVR ${p.current_ovr} → 이 팀 리그 기준 예상 ${shown} · ${t.ko}` : `OVR ${shown} · ${t.ko}`}>
                <div style={{ fontSize: "var(--t3)", fontWeight: 800, lineHeight: 1.1, color: t.light }}>{shown}</div>
                <div style={{ fontSize: "var(--t1)", fontWeight: 700, color: t.light, opacity: 0.85 }}>{t.ko}</div>
              </div>
            </div>
          );
        })}
      </div>
    );
  }
  if (d.intent === "fit") {
    const c = r.components; if (!c) return null;
    const af = r.affordability;
    const fm = scoreMeaning(r.fit_score);
    return (
      <div style={box}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div style={{ textAlign: "center", flexShrink: 0 }} title="FIT SCORE 0~100 — 종합 적합도(높을수록 잘 맞음)">
            <div style={{ fontSize: "var(--t6)", fontWeight: 800, lineHeight: 1.05, color: fm.c }}>{r.fit_score}</div>
            <MeaningTag sm m={fm} />
          </div>
          <div style={{ fontSize: "var(--t1)" }}>
            <div><b>{r.candidate}</b> → {r.target_club} / {r.role}</div>
            <div style={{ opacity: 0.6 }}>{r.signing_type} · Risk {r.risk_level} · OVR {r.base_ovr}→{r.proj_ovr}</div>
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "3px 10px", marginTop: 8, fontSize: "var(--t1)" }}>
          {[["역할", c.RoleFit], ["전술", c.TacticalFit], ["니즈", c.TeamNeed], ["성장", c.Potential], ["가격", c.PriceRealism], ["영입성향", c.RecruitFit]].map(([k, v]: any) => (
            <span key={k} style={{ opacity: 0.8 }}>{k} <b style={{ color: scoreMeaning(v).c }} title={scoreMeaning(v).label}>{v}</b></span>
          ))}
          <Info label="FIT 점수 설명">
            <p><b>FIT SCORE</b> 0~100 — 종합 적합도(높을수록 잘 맞음).</p>
            <p>항목 점수 0~100 · 45+ 보통 · 65+ 높음 · 80+ 매우 높음.</p>
            <p className="muted">OVR 현재 → 이 팀 리그 수준으로 보정한 예상값.</p>
          </Info>
        </div>
        {af && <div style={{ fontSize: "var(--t1)", opacity: 0.7, marginTop: 6 }}>예산: {af.likely_fee_eur ? fmtEur(af.likely_fee_eur) : "?"} / 상한 {af.ceiling_eur ? fmtEur(af.ceiling_eur) : "?"} → {VERDICT_KO[af.verdict] || af.verdict}</div>}
      </div>
    );
  }
  if (d.intent === "similar") {
    const res = (r.results || []).slice(0, 6);
    return (
      <div style={box}>
        {res.map((p: any, i: number) => {
          const sv = Math.round((p.score || 0) * 100);
          const sm = scoreMeaning(sv);
          return (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "4px 0", fontSize: "var(--t1)" }}>
              <span>{p.player} <span style={{ opacity: 0.5 }}>{p.squad} · {p.pos}</span></span>
              <span style={{ whiteSpace: "nowrap", color: sm.c }} title={`스타일 유사도 ${sv}% (${sm.label})`}>
                <span style={{ fontSize: "var(--t1)", opacity: 0.7, marginRight: 3 }}>유사도</span><b>{sv}%</b>
              </span>
            </div>
          );
        })}
      </div>
    );
  }
  if (d.intent === "managersim") {
    return (
      <div style={box}>
        <div style={{ fontSize: "var(--t1)", fontWeight: 600, marginBottom: 6 }}>{r.target_club} ← {r.new_manager}
          {(r.vector_changes || []).length > 0 && <Info label="전술 지수 설명"><p>전술 지수 0~99 · 50 = 리그 평균. ▲▼ = 새 감독에서 늘거나 줄어든 정도.</p></Info>}
        </div>
        {(r.vector_changes || []).slice(0, 4).map((c: any) => (
          <div key={c.axis} style={{ fontSize: "var(--t1)", opacity: 0.8 }}>{c.axis}: {c.from}→<b>{c.to}</b>{" "}
            {c.delta !== 0 && <span style={{ color: TONE.avg.c, fontWeight: 700 }}>{c.delta > 0 ? "▲" : "▼"}{Math.abs(c.delta)}</span>}</div>
        ))}
        {(r.priorities || []).slice(0, 2).map((p: any, i: number) => (
          <div key={i} style={{ fontSize: "var(--t1)", marginTop: 5 }}><b>{p.role}</b>: {(p.candidates || []).slice(0, 3).join(", ") || "-"}</div>
        ))}
      </div>
    );
  }
  if (d.intent === "graph") {
    const rows: Record<string, unknown>[] = r.rows || [];
    if (r.error) return <div style={{ fontSize: "var(--t1)", opacity: 0.6 }}>{r.error}</div>;
    if (rows.length === 0) return <div style={{ fontSize: "var(--t1)", opacity: 0.6, ...box }}>결과 없음</div>;
    const cols = Object.keys(rows[0]);
    return (
      <div style={box}>
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", fontSize: "var(--t1)", width: "100%" }}>
            <thead><tr>{cols.map((c) => <th key={c} style={{ textAlign: "left", padding: "3px 8px", opacity: 0.6, borderBottom: `1px solid ${hexA(accent, 0.3)}`, whiteSpace: "nowrap" }}>{c.replace(/^[a-z]\./, "")}</th>)}</tr></thead>
            <tbody>{rows.slice(0, 15).map((row, i) => (
              <tr key={i}>{cols.map((c) => <td key={c} style={{ padding: "3px 8px", borderBottom: `1px solid ${hexA("#fff", 0.05)}`, whiteSpace: "nowrap" }}>{fmtCell(row[c])}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
        {r.count > 15 ? <div style={{ fontSize: "var(--t1)", opacity: 0.5, marginTop: 4 }}>+{r.count - 15}건 더</div> : null}
      </div>
    );
  }
  if (d.intent === "identity") {
    const tc = r.tactics, rc = r.recruitment, bg = r.budget;
    return (
      <div style={box}>
        {tc && <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 6 }}>
          <span style={{ fontSize: "var(--t1)", opacity: 0.6, alignSelf: "center" }}>{tc.manager} ·</span>
          {(tc.current_tags || []).map((t: string, i: number) => <Chip key={i} t={TAG_KO[t] || t} accent={accent} />)}</div>}
        {rc && <div style={{ fontSize: "var(--t1)" }}>영입 성향: <b>{rc.profile}</b> · 평균영입 {rc.avg_age}세</div>}
        {bg && <div style={{ fontSize: "var(--t1)", opacity: 0.8 }}>예산: {bg.spend_tier} tier · 가격상한 {fmtEur(bg.price_ceiling_eur)}</div>}
      </div>
    );
  }
  // 실시간 도구 — 팀의 지금(다음 경기 예측·부상) · 선수 뉴스 · 리그 이번 주
  const tri = (p: { h: number; d: number; a: number }) => { const q = pct3(p); return `${q.h}%·${q.d}%·${q.a}%`; };
  if (d.intent === "team_now") {
    return (
      <div style={box}>
        {(r.next || []).slice(0, 1).map((m: any, i: number) => (
          <div key={i} style={{ fontSize: "var(--t1)", marginBottom: 6 }}>
            <b>{m.home} vs {m.away}</b> <span style={{ opacity: 0.6 }}>{m.date} · {m.comp}</span>
            <div style={{ opacity: 0.85 }}>
              {m.model && <>MODEL {tri(m.model)} </>}
              {m.fans && <>· 팬 {tri(m.fans)} </>}
              {m.elo && <>· Elo {tri(m.elo)}</>}
            </div>
          </div>
        ))}
        {(r.injuries || []).length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
            <span style={{ fontSize: "var(--t1)", opacity: 0.6, alignSelf: "center" }}>결장 ·</span>
            {r.injuries.slice(0, 6).map((x: any, i: number) => <Chip key={i} t={x.player} accent={accent} />)}
          </div>
        )}
      </div>
    );
  }
  if (d.intent === "news") {
    return (
      <div style={box}>
        {(r.articles || []).slice(0, 4).map((a: any, i: number) => (
          <a key={i} href={a.link} target="_blank" rel="noreferrer" style={{ display: "block", fontSize: "var(--t1)", color: "inherit", marginBottom: 4 }}>
            {a.headline} <span style={{ opacity: 0.55 }}>· {a.source}</span>
          </a>
        ))}
        {(r.articles || []).length === 0 && <div style={{ fontSize: "var(--t1)", opacity: 0.6 }}>최근 기사 없음</div>}
      </div>
    );
  }
  // 폼(P2 ⑦) — 선수: 최근 5경기 평점 막대 + 폼 지수 단어 · 팀: 최근 5경기 결과 + 폼 좋은·떨어진 선수
  if (d.intent === "pform") {
    const rc = r.recent || {}, se = r.season || {};
    const ms: any[] = (rc.matches || []).slice().reverse();          // 과거 → 최근(왼쪽 → 오른쪽)
    const rate = (v: number) => (v >= 7.5 ? TONE.best.c : v >= 7.0 ? TONE.good.c : v >= 6.5 ? TONE.avg.c : TONE.bad.c);
    return (
      <div style={box}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: "var(--t1)", marginBottom: 6 }}>
          <span>최근 폼 <b>{rc.form ?? "—"}</b></span>{rc.form != null && <MeaningTag sm m={formMeaning(rc.form)} />}
          <span style={{ opacity: 0.7 }}>· 시즌 {se.form ?? "—"}</span>
          {rc.avg5_fotmob != null && <span style={{ opacity: 0.7 }}>· 최근 평균 {rc.avg5_fotmob}</span>}
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "flex-end", height: 54 }}>
          {ms.map((m, i) => (
            <div key={i} title={`${m.date} ${m.opponent} · ${m.minutes}′ · 평점 ${m.rating}`} style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
              <div style={{ fontSize: "var(--t1)", fontWeight: 700, color: rate(m.rating ?? 0) }}>{m.rating ?? "—"}</div>
              <div style={{ height: Math.max(4, ((m.rating ?? 6) - 5.5) * 12), background: rate(m.rating ?? 0), borderRadius: "var(--rx)", opacity: 0.8 }} />
              <div style={{ fontSize: "var(--t1)", opacity: 0.6, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{String(m.opponent || "").split(" ")[0]}</div>
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (d.intent === "tform") {
    const rc = r.record5 || {};
    const col = (x: string) => (x === "W" ? TONE.best : x === "D" ? TONE.avg : TONE.bad);
    return (
      <div style={box}>
        <div style={{ display: "flex", gap: 4, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
          {(r.last5 || []).map((m: any, i: number) => (
            <span key={i} title={`${m.date} ${m.opp} ${m.score} · ${m.comp}`}
              style={{ fontSize: "var(--t1)", fontWeight: 800, padding: "2px 6px", borderRadius: "var(--r0)", color: col(m.result).c, background: col(m.result).bg }}>{m.result}</span>
          ))}
          <span style={{ fontSize: "var(--t1)", opacity: 0.75, marginLeft: 4 }}>{rc.W ?? 0}승 {rc.D ?? 0}무 {rc.L ?? 0}패 · 득 {rc.gf ?? 0} 실 {rc.ga ?? 0}</span>
          {r.elo && <span style={{ fontSize: "var(--t1)", opacity: 0.75 }}>· Elo {r.elo.now}{r.elo.change_30d != null ? ` (${r.elo.change_30d > 0 ? "+" : ""}${r.elo.change_30d})` : ""}</span>}
        </div>
        {(r.hot || []).length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 4 }}>
            <span style={{ fontSize: "var(--t1)", opacity: 0.6, alignSelf: "center" }}>폼 ▲</span>
            {r.hot.map((x: any) => <Chip key={x.player} t={`${x.player} ${x.recent_form}`} accent={accent} />)}
          </div>
        )}
        {(r.cold || []).length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
            <span style={{ fontSize: "var(--t1)", opacity: 0.6, alignSelf: "center" }}>폼 ▼</span>
            {r.cold.map((x: any) => <Chip key={x.player} t={`${x.player} ${x.season_form}→${x.recent_form}`} accent={TONE.weak.c} />)}
          </div>
        )}
      </div>
    );
  }
  if (d.intent === "week") {
    return (
      <div style={box}>
        <div style={{ fontSize: "var(--t1)" }}>폼 ▲ {(r.risers || []).slice(0, 3).map((x: any) => `${x.player} +${x.delta}`).join(" · ") || "—"}</div>
        <div style={{ fontSize: "var(--t1)" }}>폼 ▼ {(r.fallers || []).slice(0, 3).map((x: any) => `${x.player} ${x.delta}`).join(" · ") || "—"}</div>
        <div style={{ fontSize: "var(--t1)", opacity: 0.8 }}>부상 {r.injuries?.n_new ?? 0} · 복귀 {r.injuries?.n_back ?? 0} · 루머 {r.rumors?.n ?? 0}건</div>
      </div>
    );
  }
  return null;
}

// 대화는 이 브라우저 창 안에서만 이어진다(sessionStorage 최근 24개) — 예전엔 닫거나 새로고침하면 사라졌다
const KEEP = "scout_msgs";
const recall = (): Msg[] => { try { return JSON.parse(sessionStorage.getItem(KEEP) || "[]") as Msg[]; } catch { return []; } };

export default function ScoutChat({ team, league, accent, onNavigate, embedded, open }:
  { open?: boolean; team: string; league: string; accent: string; onNavigate?: (t: string, l?: string) => void; embedded?: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>(recall);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [token, setToken] = useState("");
  const [needAuth, setNeedAuth] = useState(false);
  const [pw, setPw] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { setToken(localStorage.getItem("scout_token") || ""); }, []);
  useEffect(() => { try { sessionStorage.setItem(KEEP, JSON.stringify(msgs.slice(-24))); } catch { /* 저장 공간 없음 — 이 화면에서만 */ } }, [msgs]);
  useEffect(() => { if (open !== false) endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [msgs, loading, open]);

  const send = (q = input, tok = token) => {
    const text = q.trim();
    if (!text || loading) return;
    const hist = msgs.map((m) => ({ role: m.role, content: m.text }));   // 대화 메모리(후속 질문용)
    setMsgs((m) => [...m, { role: "user", text }]);
    setInput(""); setLoading(true);
    getScout(text, team, league, tok, hist)
      .then((d) => {
        if (d.auth_required) { setNeedAuth(true); setMsgs((m) => [...m, { role: "assistant", text: "접근 비밀번호가 필요합니다" }]); return; }
        // 서버 내부 사유(키·환경 설정 등)는 그대로 보여 주지 않는다
        setMsgs((m) => [...m, { role: "assistant", text: d.answer || (d.available === false ? "지금은 답할 수 없어요 · 잠시 후 다시 시도하세요" : d.error) || "응답 없음", data: d }]);
      })
      .catch(() => setMsgs((m) => [...m, { role: "assistant", text: "요청 실패 · 잠시 후 다시 시도하세요" }]))
      .finally(() => setLoading(false));
  };
  const saveToken = () => {
    const t = pw.trim(); if (!t) return;
    localStorage.setItem("scout_token", t); setToken(t); setNeedAuth(false); setPw("");
  };

  return (
    <div className="fade" style={{ display: "flex", flexDirection: "column", height: embedded ? "100%" : "calc(100vh - 190px)" }}>
      {!embedded && (
        <div className="card" style={{ marginBottom: 10 }}>
          <h3><Bar c={accent} />Ask Scout <span style={{ fontSize: "var(--t1)", fontWeight: 400, opacity: 0.5 }}>· {team}</span></h3>
        </div>
      )}
      {embedded && (team || msgs.length > 0) && <div className="ask-top"><span>{team && <>현재 팀 <b>{team}</b></>}</span>{msgs.length > 0 && <button type="button" onClick={() => setMsgs([])}>새 대화</button>}</div>}

      {/* 메시지 */}
      <div style={{ flex: 1, overflowY: "auto", paddingRight: 4 }}>
        {msgs.length === 0 && (
          <div style={{ textAlign: "center", opacity: 0.5, marginTop: 30, fontSize: "var(--t2)" }}>
            예: “아스날 6번 추천해줘”, “이 선수 왜 추천했어?”, “비슷한데 더 싼 선수 없나?”
          </div>
        )}
        {msgs.map((m, i) => (
          <div key={i} style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start", margin: "10px 0" }}>
            <div style={{ maxWidth: "82%", padding: "9px 13px", borderRadius: "var(--r1)", fontSize: "var(--t2)", lineHeight: 1.55,
              background: m.role === "user" ? hexA(accent, 0.18) : hexA("#ffffff", 0.05),
              border: m.role === "user" ? `1px solid ${hexA(accent, 0.3)}` : `1px solid ${hexA("#ffffff", 0.07)}` }}>
              {m.role === "assistant" && <span style={{ fontSize: "var(--t1)", fontWeight: 700, letterSpacing: 0.3, opacity: 0.5, marginRight: 6, color: accent }}>CHIEF SCOUT</span>}
              {m.role === "assistant" && m.data?.engine === "rules" && (
                <span style={{ fontSize: "var(--t1)", opacity: 0.5, marginRight: 6 }} title="AI 없이 질문에서 팀·선수·의도를 찾아 데이터 값으로 답합니다">
                  규칙 기반
                </span>
              )}
              {m.role === "assistant" ? <Md text={m.text} /> : <span style={{ whiteSpace: "pre-wrap" }}>{m.text}</span>}
              {m.data && <ResultCard d={m.data} accent={accent} onNavigate={onNavigate} />}
            </div>
          </div>
        ))}
        {loading && <div style={{ opacity: 0.55, fontSize: "var(--t1)", margin: "10px 0" }}>스카우트가 데이터를 분석하는 중…</div>}
        <div ref={endRef} />
      </div>

      {/* 예시 칩 */}
      {msgs.length === 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "8px 0" }}>
          {EXAMPLES.map((e) => (
            <button key={e} onClick={() => send(e)} style={{ fontSize: "var(--t1)", padding: "4px 10px", borderRadius: "var(--r1)", cursor: "pointer",
              background: hexA(accent, 0.1), border: `1px solid ${hexA(accent, 0.25)}`, color: "inherit" }}>{e}</button>
          ))}
        </div>
      )}

      {/* 비밀번호 게이트 */}
      {needAuth && (
        <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center", padding: "8px 10px", borderRadius: "var(--r0)", background: hexA("#e0a53a", 0.1), border: `1px solid ${hexA("#e0a53a", 0.4)}` }}>
          <span style={{ fontSize: "var(--t1)" }}>접근 비밀번호</span>
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !composing(e) && saveToken()}
            placeholder="비밀번호" style={{ flex: 1, padding: "6px 10px", borderRadius: "var(--r0)", fontSize: "var(--t1)", background: hexA("#ffffff", 0.06), border: `1px solid ${hexA(accent, 0.3)}`, color: "inherit" }} />
          <button onClick={saveToken} style={{ padding: "6px 14px", borderRadius: "var(--r0)", fontSize: "var(--t1)", fontWeight: 700, cursor: "pointer", border: "none", background: accent, color: "#0a0a0a" }}>저장</button>
        </div>
      )}

      {/* 입력 */}
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !composing(e) && send()}
          placeholder="스카우트에게 질문… (예: 이 팀 여름 보강 우선순위)"
          style={{ flex: 1, padding: "10px 13px", borderRadius: "var(--r0)", fontSize: "var(--t2)", background: hexA("#ffffff", 0.06),
            border: `1px solid ${hexA(accent, 0.3)}`, color: "inherit" }} />
        <button className="ask-send" onClick={() => send()} disabled={!input.trim() || loading}
          style={{ padding: "10px 20px", borderRadius: "var(--r0)", fontSize: "var(--t2)", fontWeight: 700, cursor: "pointer", border: "none",
            background: accent, color: "#0a0a0a", opacity: (!input.trim() || loading) ? 0.5 : 1 }}>보내기</button>
      </div>
    </div>
  );
}
