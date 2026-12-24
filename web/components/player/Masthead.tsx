"use client";
import { useState, type CSSProperties, type ReactNode } from "react";
import { fmtEur, type PlayerCard, type PlayerDetail } from "@/lib/api";
import { useCutouts } from "@/lib/cutouts";
import { ovrBand } from "@/lib/meaning";
import { surname } from "@/lib/names";
import Info from "../Info";
import { Face } from "../v2/kit";
import { clubBg, contractLeft, glyphs, inkOn, ym } from "./format";
import s from "./player.module.css";

// 맨 위 띠. 명단에 이미 있는 값(이름·사진·OVR)은 상세를 기다리지 않고 바로 바꾼다
// (예전엔 선수를 바꾸면 전체가 회색 뼈대로 깜빡였다).
export default function Masthead({ team, card, d, color, children }: { team: string; card: PlayerCard; d: PlayerDetail | null; color: string; children?: ReactNode }) {
  const [broken, setBroken] = useState("");
  const last = surname(card.player);
  const first = card.player === last ? "" : card.player.endsWith(last) ? card.player.slice(0, -last.length).trim() : card.player.slice(last.length).trim();
  const lastFirst = !!first && !card.player.endsWith(last);        // 'Son Heung-min' — 성이 앞
  const ovr = d?.ovr ?? card.ovr, band = ovrBand(ovr);
  const pos = d?.positions ?? [];
  const age = d?.age || card.age, nat = d?.nationality || card.nationality, value = d?.value_eur || card.value_eur;
  // 배경 없는 상반신(EPL) → 없으면 원 위로 나온 얼굴(팀 포스터와 같은 규칙)
  const cut = useCutouts()(team, card.player), bust = cut?.full && cut.full !== broken ? cut.full : "", ink = inkOn(color);
  const facts: [string, string, string?][] = [];
  if (value > 0) facts.push(["VALUE 시장가치", fmtEur(value)]);
  if (d?.contract_until) facts.push(["CONTRACT 계약", `~${ym(d.contract_until)}`, contractLeft(d.contract_until)]);
  if (card.role) facts.push(["ROLE 역할", card.role, card.big_match ? "유럽대항전 검증" : undefined]);
  const small = <span className={s.first}>{first}</span>;
  return (
    <header className={s.mast} data-light={ink !== "#ffffff" ? "1" : undefined}
      style={{ "--club": clubBg(color), "--on": ink, "--n": glyphs(last) } as CSSProperties}>
      {bust ? <img data-hero="cut" className={s.bust} src={bust} alt="" onError={() => setBroken(bust)} /> : cut !== undefined && <span data-hero="round" className={s.disc}><Face club={team} name={card.player} size={188} /></span>}
      <div className={s.id}>
        <p className={s.kick}>{[d?.main_pos || card.pos, age > 0 ? `${age}세` : "", nat].filter(Boolean).join(" · ")}</p>
        <h2 className={s.name}>{!lastFirst && small}<b>{last}</b>{lastFirst && small}</h2>
      </div>
      <div className={s.ovr}>
        <b>{ovr}</b>
        <span title={band.desc}>OVR <em>{band.ko}</em></span>
      </div>
      <dl className={s.facts}>
        {pos.length > 1 && (
          <div>
            <dt>POSITIONS 포지션별 <Info wide label="포지션별 OVR">
              <p><b>포지션별 OVR</b> — 그 자리 핵심 지표(같은 OVR 선수 대비)와 익숙함으로 계산. 대표 = 가장 높은 자리.</p>
              <p><b>익숙함</b> — 최근 두 시즌 그 자리 선발(지난 시즌은 절반) · TM 커리어 포지션. 덜 뛴 자리일수록 낮음(최대 −8).</p>
              <p className="muted">흐린 자리 = 익숙함 60% 미만</p>
            </Info></dt>
            <dd>{pos.map((p) => <span key={p.role} className={p.fam < 0.6 ? s.dim : ""} title={`익숙함 ${Math.round(p.fam * 100)}%`}>{p.role} {p.ovr}</span>)}</dd>
          </div>
        )}
        {facts.map(([k, v, sub]) => <div key={k}><dt>{k}</dt><dd>{v}{sub && <i>{sub}</i>}</dd></div>)}
      </dl>
      <div className={s.acts}>{children}</div>
    </header>
  );
}
