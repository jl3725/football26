import type { Metadata } from "next";
import DataStatus from "@/components/DataStatus";

export const metadata: Metadata = { title: "DATA STATUS · ADMIN — SCOUT.AI", robots: { index: false, follow: false } };

// 관리 화면 — 실행 원장·실패 단계·운영 점검 원문(/api/ops/status?view=admin). 공개 화면(/status)에서 링크하지 않는다.
export default function StatusAdminPage() {
  return <DataStatus />;
}
