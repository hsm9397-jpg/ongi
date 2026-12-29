import type { Metadata } from "next";
import { publicBranches } from "@/config/branches";
import CheckinKiosk from "@/components/CheckinKiosk";
import "./checkin.css";

// 태블릿 홈 화면에 추가하면 주소창 없이 전체 화면으로 열림 (2026-12-29 대표)
export const metadata: Metadata = { title: "출석 | 온기", robots: { index: false, follow: false }, manifest: "/checkin.webmanifest" };

export const dynamic = "force-dynamic";

export default function CheckinPage() {
  const branches = publicBranches().filter((b) => !b.hidden).map((b) => ({ id: b.id, name: b.name }));
  // 등록 안내 마지막 화면의 입금 계좌: Vercel 환경변수 CHECKIN_BANK (지점별은 CHECKIN_BANK_지점id), 형식 "은행|계좌번호|예금주", 여러 개는 ; 로 구분
  const banks: Record<string, string> = { "*": process.env.CHECKIN_BANK ?? "" };
  for (const b of branches) { const v = process.env[`CHECKIN_BANK_${b.id.toUpperCase()}`]; if (v) banks[b.id] = v; }
  return <CheckinKiosk branches={branches} banks={banks} />;
}
