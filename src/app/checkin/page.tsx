import type { Metadata } from "next";
import { publicBranches } from "@/config/branches";
import CheckinKiosk from "@/components/CheckinKiosk";
import "./checkin.css";

export const metadata: Metadata = { title: "출석 | 온기", robots: { index: false, follow: false } };

export default function CheckinPage() {
  const branches = publicBranches().filter((b) => !b.hidden).map((b) => ({ id: b.id, name: b.name }));
  return <CheckinKiosk branches={branches} />;
}
