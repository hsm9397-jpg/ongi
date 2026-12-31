import { NextResponse } from "next/server";
import { staffAuthorized } from "@/lib/staffAuth";
import { sessionCheck } from "@/lib/sessionCheck";
import { probeMember } from "@/lib/sessions";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** 직원 화면: 회차 번호 점검 (빠진 번호·겹친 번호) */
export async function GET(req: Request) {
  if (!staffAuthorized(req)) return NextResponse.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
  const probe = new URL(req.url).searchParams.get("probe")?.trim().slice(0, 10);
  if (probe) {
    try { return NextResponse.json(await probeMember(probe), { headers: { "Cache-Control": "no-store" } }); }
    catch (e) { return NextResponse.json({ error: String((e as Error).message).slice(0, 300) }, { status: 502 }); }
  }
  try {
    const fresh = new URL(req.url).searchParams.get("fresh") === "1";
    return NextResponse.json(await sessionCheck(fresh), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("staff/sessions", e);
    return NextResponse.json({ error: "회차 기록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요." }, { status: 502 });
  }
}
