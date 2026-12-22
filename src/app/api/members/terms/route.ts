import { NextResponse } from "next/server";
import { readMemberSharer, readMemberToken, validMembers } from "@/lib/members";
import { hasAgreed, recordAgree } from "@/lib/termsLog";

export const dynamic = "force-dynamic";

/** 회원이 약관 첫 팝업에서 체크하고 닫음 → 동의 기록 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const id = readMemberToken(body.token);
  if (!id) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const list = await validMembers();
  const m = list?.find((x) => x.id === id);
  const sharer = readMemberSharer(body.token) ?? undefined;
  // 2026-12-22 대표: 서버에 동의 기록이 없는 회원은 다시 팝업 → 회원 페이지가 먼저 물어본다
  if (body.check) {
    const agreed = await hasAgreed(id, sharer).catch(() => null);
    return NextResponse.json({ agreed });
  }
  try {
    const ok = await recordAgree({ id, name: m?.name ?? String(body.name ?? "").slice(0, 20), ...(sharer ? { sharer } : {}), at: new Date().toISOString(), ua: (req.headers.get("user-agent") ?? "").slice(0, 160) });
    return NextResponse.json({ ok });
  } catch (e) {
    console.error("terms agree", e);
    return NextResponse.json({ ok: false }, { status: 502 });
  }
}
