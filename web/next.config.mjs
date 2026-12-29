/** @type {import('next').NextConfig} */
// 백엔드(FastAPI) 주소. 로컬은 127.0.0.1:8000, 배포는 Vercel 환경변수 API_BASE 에
// Render 백엔드 URL 지정(예: https://football26-api.onrender.com). 프론트는 항상 /api/* 로만
// 호출하고 여기서 실제 백엔드로 프록시 → 브라우저는 same-origin(=CORS 불필요).
const API_BASE = process.env.API_BASE || "http://127.0.0.1:8000";

const nextConfig = {
  reactStrictMode: true,
  // QA 용 두 번째 개발 서버가 기본 서버(.next)와 빌드 폴더를 나눠 쓰게(NEXT_DIST_DIR=.next-qa)
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // 카드 금속 그림 — 한 화면에 수십 장이라 볼 때마다 다시 묻지 않게 일주일 보관(그림을 바꾸면 card.tsx 의 v 를 올린다)
  async headers() {
    return [{ source: "/arena/c/:file*", headers: [{ key: "Cache-Control", value: "public, max-age=604800, stale-while-revalidate=2592000" }] }];
  },
  async rewrites() {
    return [
      { source: "/api/:path*", destination: `${API_BASE}/api/:path*` },
    ];
  },
};
export default nextConfig;
