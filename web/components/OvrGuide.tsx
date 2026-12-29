"use client";
import { useEffect, useRef, useState } from "react";
import { OVR_BANDS } from "@/lib/meaning";

// OVR 기준표 — 숫자가 무엇을 뜻하는지(등급), 어떻게 계산되는지, 상한이 어디인지. 사용자 요청(2026-10-15 '기준점').
// 띠·색은 lib/meaning OVR_BANDS 하나 — tier() 색·등급 단어와 같다.
export default function OvrGuide() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    ref.current?.querySelector(".ovrg-pop")?.scrollIntoView({ block: "nearest", behavior: "smooth" });      // 화면 아래쪽에서 열면 잘렸다
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  return (
    <div className="ovrg" ref={ref}>
      <button className="ovrg-btn" onClick={() => setOpen((v) => !v)} aria-expanded={open}>OVR GUIDE <span>기준</span></button>
      {open && (
        <div className="ovrg-pop" role="dialog" aria-label="OVR 기준">
          <b className="ovrg-t">OVR SCALE <span>현재 기량(커리어 클래스) · 45~99</span></b>
          {OVR_BANDS.map((b) => (
            <div key={b.range} className="ovrg-row"><i style={{ background: b.c }} /><em>{b.range}</em><strong>{b.en}</strong><span>{b.ko} · {b.desc}</span></div>
          ))}
          {/* 긴 문단 대신 항목별 한 줄 — 폰에서도 훑어 읽기 쉽게 */}
          <p className="ovrg-p"><b>계산</b>아래 항목의 합</p>
          <ul className="ovrg-p" style={{ paddingLeft: 16, marginTop: 2 }}>
            <li>시장가치 기준점</li>
            <li>포지션 — 수비 +0.5 · 미드 −0.5</li>
            <li>경기력 — 평점 세 곳(Sofascore·FotMob·365Scores) 평균 · 이번·지난 시즌(시즌이 쌓이면 2시즌 전 이상도 작은 가중) · 리그 보정 · ±3.5 상한</li>
            <li>나이 곡선 — 지난 시즌 평점은 그새 큰 만큼(20세 +0.07) · 내려온 만큼(36세 −0.06) 옮겨 섞음</li>
            <li>나이 — 유망주 잠재력 몫 −, 30대 검증 베테랑 +</li>
            <li>유럽대항전 — 최대 +0.7</li>
          </ul>
          <p className="ovrg-p"><b>상한</b>최고 99</p>
          <ul className="ovrg-p" style={{ paddingLeft: 16, marginTop: 2 }}>
            <li>88을 넘는 부분은 0.6배로 눌러(90 = 원래 91.3) 계속 잘해도 100을 넘지 않음</li>
            <li>21세 이하 나이별 천장 — 19세 92 · 20세 93</li>
          </ul>
          <p className="ovrg-p">폼(FORM)은 이번 시즌 리그 내 순위로 OVR 과 따로 봅니다.</p>
        </div>
      )}
    </div>
  );
}
