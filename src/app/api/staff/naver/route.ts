import { NextResponse } from "next/server";
import { staffAuthorized } from "@/lib/staffAuth";
import { naverHookKey, readNaverLog } from "@/lib/naver";
import { BRANCHES } from "@/config/branches";
import { readBeats } from "@/lib/naverBeat";

export const dynamic = "force-dynamic";

/** 직원 화면 '네이버 연동': MacroDroid에 넣을 주소·열쇠와 자동 등록 기록 */
export async function GET(req: Request) {
  if (!staffAuthorized(req)) return NextResponse.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
  const names = Object.fromEntries(BRANCHES.map((b) => [b.id, b.short]));
  const stores = BRANCHES.filter((b) => b.naverStore?.length).map((b) => ({ branch: b.short, stores: b.naverStore }));
  return NextResponse.json({ key: naverHookKey(), items: await readNaverLog(), names, stores, beats: await readBeats().catch(() => []) }, { headers: { "Cache-Control": "no-store" } });
}
