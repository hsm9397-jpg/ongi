import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { handleNaver, log, naverHookKey } from "@/lib/naver";

export const dynamic = "force-dynamic";

/** 매장 폰 MacroDroid → 스마트플레이스 알림 전달 (2026-12-30). body: { key, title, text } 또는 같은 이름의 폼 값 */
export async function POST(req: Request) {
  const ct = req.headers.get("content-type") ?? "";
  let body: Record<string, string> = {};
  // 주소 뒤에 ?key=…&title=…&text=… 로 보내도 됨 (MacroDroid 본문 탭을 못 쓸 때, 2026-12-30)
  const qs = new URL(req.url).searchParams;
  const fromQuery = qs.has("text") || qs.has("title");
  try {
    if (fromQuery) {
      qs.forEach((v, k) => { body[k] = v; });
      // MacroDroid는 알림 글자를 주소용으로 바꾸지 않아서 업체명의 "&"(PT&근막이완)에서 잘림 → title=…&text= 사이를 통째로 읽는다
      const rawQ = new URL(req.url).search;
      const m = rawQ.match(/[?&]title=([\s\S]*?)&text=([\s\S]*)$/);
      const dec = (x: string) => { try { return decodeURIComponent(x.replace(/\+/g, " ")); } catch { return x; } };
      if (m) { body.title = dec(m[1]); body.text = dec(m[2]); }
    }
    else if (ct.includes("json")) body = await req.json();
    else { const f = await req.formData(); f.forEach((v, k) => { body[k] = String(v); }); }
  } catch {
    // 연결 확인용: 본문 형식이 틀려도 기록을 남긴다 (2026-12-30)
    await log({ at: new Date().toISOString(), branch: "", name: "", product: "", when: "", action: "", result: "본문 형식 오류 (JSON 확인)", raw: "" });
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }
  const want = naverHookKey();
  const got = String(body.key ?? new URL(req.url).searchParams.get("key") ?? "");
  if (!want || want.length !== got.length || !timingSafeEqual(Buffer.from(want), Buffer.from(got))) {
    await log({ at: new Date().toISOString(), branch: "", name: "", product: "", when: "", action: "", result: `key가 틀림 (받은 값 ${got.length}자리)`, raw: String(body.title ?? "").slice(0, 60) });
    return NextResponse.json({ error: "key" }, { status: 401 });
  }
  const title = String(body.title ?? "").slice(0, 200);
  const text = String(body.text ?? "").slice(0, 600);
  if (!text) {
    await log({ at: new Date().toISOString(), branch: "", name: "", product: "", when: "", action: "", result: "연결 성공 · 알림 내용이 비어 있음 (테스트면 정상)", raw: title });
    return NextResponse.json({ error: "empty" }, { status: 400 });
  }
  try {
    return NextResponse.json(await handleNaver(title, text));
  } catch (e) {
    console.error("naver-hook", e);
    return NextResponse.json({ ok: false, result: "처리 오류" }, { status: 500 });
  }
}
