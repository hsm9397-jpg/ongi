import type { MetadataRoute } from "next";

/** 바탕화면에 추가(앱처럼 설치)용 정보: 아이콘을 누르면 회원 페이지로 바로 열림 (2026-12-03 대표) */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "온기 회원 페이지",
    short_name: "온기",
    start_url: "/member",
    scope: "/",
    display: "standalone",
    background_color: "#f8f4ee",
    theme_color: "#f8f4ee",
    icons: [
      { src: "/app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
