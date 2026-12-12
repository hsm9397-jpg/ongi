"use client";
// 네이버 애널리틱스 (2026-12-12 대표 계정 hsm9397, 사이트 www.온기.com). 직원 화면은 제외.
import Script from "next/script";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

const WA = "34aea07fe6e5c2";
type W = Window & { wcs?: { inflow?: (d?: string) => void }; wcs_add?: Record<string, string>; wcs_do?: () => void };

export default function NaverAnalytics() {
  const path = usePathname();
  // 페이지 이동(같은 사이트 안)마다 한 번씩 기록
  useEffect(() => {
    if (path.startsWith("/staff")) return;
    const w = window as W;
    w.wcs_add = w.wcs_add || {};
    w.wcs_add["wa"] = WA;
    if (w.wcs && w.wcs_do) w.wcs_do();
  }, [path]);
  if (path.startsWith("/staff")) return null;
  return (
    <Script
      src="https://wcs.pstatic.net/wcslog.js"
      strategy="afterInteractive"
      onLoad={() => {
        const w = window as W;
        w.wcs_add = w.wcs_add || {};
        w.wcs_add["wa"] = WA;
        w.wcs_do?.();
      }}
    />
  );
}
