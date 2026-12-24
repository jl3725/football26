import type { MetadataRoute } from "next";

// 설치(홈 화면에 추가)했을 때의 이름·색·아이콘
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "SCOUT.AI", short_name: "SCOUT.AI", description: "유럽 축구 구단·선수 스카우트 리포트", lang: "ko",
    start_url: "/", scope: "/", display: "standalone", background_color: "#07090d", theme_color: "#07090d",
    icons: [192, 512].flatMap((n) => [
      { src: `/icons/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "any" as const },
      { src: `/icons/mask-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "maskable" as const },
    ]),
  };
}
