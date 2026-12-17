import { NextResponse } from "next/server";
import { staffAuthorized } from "@/lib/staffAuth";
import { validMembers } from "@/lib/members";
import { readAgrees, TERMS_VERSION } from "@/lib/termsLog";

export const dynamic = "force-dynamic";

/** 직원 화면: 약관 동의한 회원 / 아직 안 한 회원 (담당별) */
export async function GET(req: Request) {
  if (!staffAuthorized(req)) return NextResponse.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
  try {
    const [rows, list] = await Promise.all([readAgrees(), validMembers()]);
    const agreedIds = new Set(rows.filter((r) => !r.sharer).map((r) => r.id));
    const members = list ?? [];
    const groupOf = new Map(members.map((m) => [m.id, m.trainer ?? m.group]));
    const agreed = rows
      .map((r) => ({ name: r.sharer ? `${r.sharer} (${r.name} 공유)` : r.name, trainer: groupOf.get(r.id) ?? "기타", at: r.at }))
      .sort((a, b) => b.at.localeCompare(a.at));
    const seen = new Set<string>();
    const pending = members
      .filter((m) => !agreedIds.has(m.id) && !seen.has(m.id) && (seen.add(m.id), true))
      .map((m) => ({ name: m.name, trainer: m.trainer ?? m.group }));
    return NextResponse.json({ version: TERMS_VERSION, agreed, pending, total: seen.size + agreedIds.size }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("staff/terms", e);
    return NextResponse.json({ error: "동의 기록을 불러오지 못했어요." }, { status: 502 });
  }
}
