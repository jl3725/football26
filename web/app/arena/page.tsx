import type { Metadata } from "next";
import Arena from "@/components/arena/Arena";

export const metadata: Metadata = { title: "ARENA — SCOUT.AI", description: "실제 선수 카드로 짜는 11명 — 하루 세 경기, 무료 팩 하나. 카드 OVR 은 SCOUT.AI 값 그대로." };
export default function Page() { return <Arena />; }
