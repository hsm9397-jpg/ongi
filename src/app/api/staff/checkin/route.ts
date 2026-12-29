import { NextResponse } from "next/server";
import { staffAuthorized } from "@/lib/staffAuth";
import { readAttendance } from "@/lib/checkin";
import { BRANCHES } from "@/config/branches";
import { isValidDate, todayKst } from "@/lib/time";

export const dynamic = "force-dynamic";

/** 직원 화면: 날짜별 출석 기록 */
export async function GET(req: Request) {
  if (!staffAuthorized(req)) return NextResponse.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
  const d = new URL(req.url).searchParams.get("date");
  const date = isValidDate(d) ? d : todayKst();
  try {
    return NextResponse.json({ date, rows: await readAttendance(date), names: Object.fromEntries(BRANCHES.map((b) => [b.id, b.name])) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("staff/checkin", e);
    return NextResponse.json({ error: "출석 기록을 불러오지 못했어요." }, { status: 502 });
  }
}
