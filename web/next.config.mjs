/** @type {import('next').NextConfig} */
// 백엔드(FastAPI) 주소. 로컬은 127.0.0.1:8000, 배포는 Vercel 환경변수 API_BASE 에
// Render 백엔드 URL 지정(예: https://football26-api.onrender.com). 프론트는 항상 /api/* 로만
// 호출하고 여기서 실제 백엔드로 프록시 → 브라우저는 same-origin(=CORS 불필요).
// 미리보기 배포(Vercel preview)에 API_BASE 를 안 넣어 두었으면 운영 백엔드를 읽는다(주소는 scripts/watchdog.py BACKEND 와 같은 것) — 빈 화면 대신 실제 카드로 시험하게.
const PROD_API = "https://football26-api.onrender.com";
const API_BASE = process.env.API_BASE || (process.env.VERCEL_ENV === "preview" ? PROD_API : "http://127.0.0.1:8000");
// ARENA 시험 모드(로그인 없이 코인 무한·시험 도구, lib/arena/lab.ts) — 미리보기 배포(Vercel 로그인 뒤에 있다)와 Vercel 밖(이 PC)에서는 단추가 늘 보인다.
// 운영 배포본은 빈 값 → /arena?test 로 한 번 연 브라우저에서만 보인다.
const ARENA_TEST = process.env.VERCEL_ENV === "preview" || !process.env.VERCEL ? "1" : "";

const nextConfig = {
  reactStrictMode: true,
  // QA 용 두 번째 개발 서버가 기본 서버(.next)와 빌드 폴더를 나눠 쓰게(NEXT_DIST_DIR=.next-qa)
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // 빌드할 때 정해 코드에 박는 값 — 주소와 스위치는 여기 한 곳에서만 정하고, 화면(ARENA_TEST)·서버 경로(API_BASE: app/account, app/live-ratings)는 받아 쓴다
  env: { API_BASE, ARENA_TEST },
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
