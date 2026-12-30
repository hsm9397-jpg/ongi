import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { handleNaver, naverHookKey } from "@/lib/naver";

export const dynamic = "force-dynamic";

/** 매장 폰 MacroDroid → 스마트플레이스 알림 전달 (2026-12-30). body: { key, title, text } 또는 같은 이름의 폼 값 */
export async function POST(req: Request) {
  const ct = req.headers.get("content-type") ?? "";
  let body: Record<string, string> = {};
  try {
    if (ct.includes("json")) body = await req.json();
    else { const f = await req.formData(); f.forEach((v, k) => { body[k] = String(v); }); }
  } catch { return NextResponse.json({ error: "bad body" }, { status: 400 }); }
  const want = naverHookKey();
  const got = String(body.key ?? new URL(req.url).searchParams.get("key") ?? "");
  if (!want || want.length !== got.length || !timingSafeEqual(Buffer.from(want), Buffer.from(got))) return NextResponse.json({ error: "key" }, { status: 401 });
  const title = String(body.title ?? "").slice(0, 200);
  const text = String(body.text ?? "").slice(0, 600);
  if (!text) return NextResponse.json({ error: "empty" }, { status: 400 });
  try {
    return NextResponse.json(await handleNaver(title, text));
  } catch (e) {
    console.error("naver-hook", e);
    return NextResponse.json({ ok: false, result: "처리 오류" }, { status: 500 });
  }
}
