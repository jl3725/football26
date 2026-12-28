"use client";
import { useContext } from "react";
import { V2 } from "./v2/Photo";
// 섹션 헤더 accent 바 마커 — 이모지 대신 프로페셔널한 시각 큐.
export default function Bar({ c }: { c: string }) {
  if (useContext(V2)) return null;      // 새 모양은 색 막대 대신 글자 크기로 제목을 구분
  return <span style={{ display: "inline-block", width: 3, height: 12, borderRadius: "var(--rx)", background: c, marginRight: 8, verticalAlign: "-1px" }} />;
}
