"use client";
// 구글 태그 관리자 GTM-5NXGNPDL (2026-12-12 대표). GA4 등 실제 측정 태그는 GTM 화면에서 설정. 직원 화면 제외.
// 네이버 예약 버튼 클릭은 dataLayer 이벤트 'naver_booking_click'(kind: trial|pt|other, branch)로 보냄 → GTM에서 GA4 이벤트로 연결
import Script from "next/script";
import { useEffect } from "react";
import { usePathname } from "next/navigation";

const GTM = "GTM-5NXGNPDL";
type W = Window & { dataLayer?: Record<string, unknown>[] };

export default function GoogleTag() {
  const path = usePathname();
  const off = path.startsWith("/staff");
  useEffect(() => {
    if (off) return;
    const w = window as W;
    w.dataLayer = w.dataLayer || [];
    w.dataLayer.push({ event: "page_view_spa", page_path: path });
  }, [path, off]);
  useEffect(() => {
    const on = (e: MouseEvent) => {
      if (location.pathname.startsWith("/staff")) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href*='booking.naver.com']") as HTMLAnchorElement | null;
      if (!a) return;
      const w = window as W;
      w.dataLayer = w.dataLayer || [];
      const label = (a.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40);
      w.dataLayer.push({ event: "naver_booking_click", kind: /PT|상담/.test(label) ? "pt" : "trial", branch: label, link_url: a.href });
    };
    document.addEventListener("click", on, true);
    return () => document.removeEventListener("click", on, true);
  }, []);
  if (off) return null;
  return (
    <Script id="gtm" strategy="afterInteractive">
      {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','${GTM}');`}
    </Script>
  );
}
