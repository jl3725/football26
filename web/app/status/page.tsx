import type { Metadata } from "next";
import PublicStatus from "@/components/PublicStatus";

export const metadata: Metadata = { title: "DATA STATUS — SCOUT.AI" };

// 데이터 상태 — 무엇이 언제 갱신됐나(/api/ops/status). 상태바 DATA 칩에서 들어온다. 실행 기록·실패 단계는 /status/admin.
export default function StatusPage() {
  return <PublicStatus />;
}
