import type { Metadata } from "next";
import { publicBranches } from "@/config/branches";
import CheckinKiosk from "@/components/CheckinKiosk";
import "./checkin.css";

// 태블릿 홈 화면에 추가하면 주소창 없이 전체 화면으로 열림 (2026-12-29 대표)
export const metadata: Metadata = { title: "출석 | 온기", robots: { index: false, follow: false }, manifest: "/checkin.webmanifest" };

export const dynamic = "force-dynamic";

export default function CheckinPage() {
  const branches = publicBranches().filter((b) => !b.hidden).map((b) => ({ id: b.id, name: b.name }));
  return <CheckinKiosk branches={branches} />;
}
