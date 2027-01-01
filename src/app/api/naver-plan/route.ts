import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { BRANCHES } from "@/config/branches";
import { getAvailability } from "@/lib/availability";
import { naverHookKey } from "@/lib/naver";
import { addDays, todayKst } from "@/lib/time";

export const dynamic = "force-dynamic";

/** 2027-01-01 대표: 네이버 간편예약관리 맞추기용. 대표 PC 브라우저 확장(온기_네이버_간편예약관리.user.js)이 읽어서
 *  첫 방문 상품 스위치를 캘린더에 맞춰 켜고 끈다. GET ?key=(네이버 연동 key)&biz=1538431&date=2027-01-04[&days=7]
 *  open = 그 시간에 빈 선생님이 있음(근무시간·오픈·휴무 반영, 회원 예약 마감 규칙은 무시). */
const CORS = { "Access-Control-Allow-Origin": "https://partner.booking.naver.com", "Cache-Control": "no-store" };

const bizOf = (url?: string) => url?.match(/bizes\/(\d+)/)?.[1];

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const want = naverHookKey();
  const got = q.get("key") ?? "";
  if (!want || want.length !== got.length || !timingSafeEqual(Buffer.from(want), Buffer.from(got)))
    return NextResponse.json({ error: "key" }, { status: 401, headers: CORS });
  const biz = q.get("biz") ?? "";
  const branch = BRANCHES.find((b) => bizOf(b.naverTrial) === biz && b.only !== "pt");
  if (!branch) return NextResponse.json({ error: "이 업체 번호의 지점을 찾지 못했어요", biz }, { status: 404, headers: CORS });
  const today = todayKst();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q.get("date") ?? "") ? q.get("date")! : today;
  const days = Math.min(Math.max(Number(q.get("days") ?? 1) || 1, 1), 31);
  const span = Math.round((Date.parse(addDays(date, days)) - Date.parse(today)) / 86_400_000);
  if (date < today || span > 45) return NextResponse.json({ error: "오늘부터 45일 안의 날짜만 볼 수 있어요" }, { status: 400, headers: CORS });
  const all = await getAvailability(branch, undefined, new Date(), span, -1);
  const out: Record<string, { hour: number; time: string; open: boolean }[]> = {};
  for (let i = 0; i < days; i++) {
    const d = addDays(date, i);
    out[d] = (all[d] ?? []).map((s) => ({ hour: s.hour, time: `${String(Math.floor(s.hour)).padStart(2, "0")}:${s.hour % 1 ? "30" : "00"}`, open: s.available }));
  }
  return NextResponse.json({ branch: branch.short, biz, dates: out }, { headers: CORS });
}
