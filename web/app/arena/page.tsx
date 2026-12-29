import type { Metadata } from "next";
import Arena from "@/components/arena/Arena";
import { config } from "@/lib/account/types";

export const metadata: Metadata = { title: "ARENA — SCOUT.AI", description: "실제 선수 카드로 짜는 11명 — 하루 세 경기, 무료 팩 하나. 카드 OVR 은 SCOUT.AI 값 그대로." };
/** 로그인 설정(공개해도 되는 값만)은 배포할 때 정해진다 — 없으면 로그인 단추가 안 보인다. */
export default function Page() { return <Arena login={config()} />; }
