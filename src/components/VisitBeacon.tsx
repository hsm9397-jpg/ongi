"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

/** 방문자 수 세기 (직원 화면은 제외) */
export default function VisitBeacon() {
  const path = usePathname();
  useEffect(() => {
    if (path.startsWith("/staff")) return;
    // 2026-12-12: 회원 확인(로그인)을 한 기기는 방문자 수에서 뺀다. 신규가 회원 페이지를 둘러보는 건 그대로 셈 (대표)
    let member = false;
    // 2026-12-14: 같은 기기 판별을 IP 대신 기기별 무작위 번호로 (휴대폰 데이터는 IP가 자주 바뀌어 한 사람이 여러 번 세짐)
    let vid = "";
    try {
      member = !!localStorage.getItem("ongi-member");
      vid = localStorage.getItem("ongi-vid") ?? "";
      if (!vid) {
        vid = Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem("ongi-vid", vid);
      }
    } catch {}
    // 기존 회원은 '회원 방문'으로 따로 셈
    fetch("/api/visit", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(member ? { member: true, vid } : { vid }) }).catch(() => {});
  }, [path]);
  // 네이버 예약(체험·PT 상담) 버튼 누름을 센다
  useEffect(() => {
    const on = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest?.("a[href*='booking.naver.com']") as HTMLAnchorElement | null;
      if (!a) return;
      const body = JSON.stringify({ href: a.href });
      if (!navigator.sendBeacon?.("/api/visit", new Blob([body], { type: "application/json" })))
        fetch("/api/visit", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body }).catch(() => {});
    };
    document.addEventListener("click", on, true);
    return () => document.removeEventListener("click", on, true);
  }, []);
  return null;
}
