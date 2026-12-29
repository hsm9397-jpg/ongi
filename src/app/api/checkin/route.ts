import { NextResponse } from "next/server";
import { BRANCHES } from "@/config/branches";
import { memberToken, readMemberSharer, readMemberToken, validMembers } from "@/lib/members";
import { kioskToken, readKioskToken, findAnyByLast4, belongsTo, recordAttendance, saveConsent, saveRegTerms } from "@/lib/checkin";
import { hasAgreed, recordAgree } from "@/lib/termsLog";
import { todayKst, toKstIso } from "@/lib/time";
import { cleanName, clientIp, digitsOnly, tooMany } from "@/lib/validate";

export const dynamic = "force-dynamic";

const str = (v: unknown, n = 30) => (typeof v === "string" ? v.replace(/[\r\n\t]/g, " ").trim().slice(0, n) : "");

/** 매장 태블릿 출석: action = find(뒷번호) | member(회원 출석) | new(신규 동의 + 출석) */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  // 태블릿 등록: 직원 비밀번호 1번 → 기기 열쇠
  if (body.action === "register") {
    if (tooMany(`ckreg:${clientIp(req)}`, 10)) return NextResponse.json({ error: "잠시 후 다시 시도해 주세요." }, { status: 429 });
    const want = process.env.STAFF_PASSWORD ?? "";
    const b = BRANCHES.find((x) => x.id === body.branch);
    if (!b || !want || body.password !== want) return NextResponse.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
    return NextResponse.json({ key: kioskToken(b.id) });
  }
  const branch = BRANCHES.find((b) => b.id === readKioskToken(body.key));
  if (!branch) return NextResponse.json({ error: "태블릿 등록이 필요해요. 선생님께 말씀해 주세요.", unregistered: true }, { status: 401 });
  const now = new Date();
  const at = toKstIso(now);
  const ua = (req.headers.get("user-agent") ?? "").slice(0, 160);
  try {
    if (body.action === "find") {
      if (tooMany(`ckfind:${clientIp(req)}`, 60)) return NextResponse.json({ error: "잠시 후 다시 시도해 주세요." }, { status: 429 });
      const last4 = digitsOnly(body.last4);
      if (last4.length !== 4) return NextResponse.json({ error: "뒷번호 4자리를 눌러 주세요." }, { status: 400 });
      // 이 지점 담당 선생님 회원만 (2026-12-29 대표)
      const tn = branch.trainers.map((t) => t.name);
      const found = (await findAnyByLast4(last4)).filter((m) => belongsTo(m, tn));
      // 매장 태블릿이라 이름을 가리지 않고 전부 보여줌 (2026-12-29 대표)
      const labels = found.map((m) => m.name);
      const items = await Promise.all(found.map(async (m, i) => ({
        label: labels[i],
        token: memberToken(m.id, m.sharerOf ? m.name : undefined),
        agreed: await hasAgreed(m.id, m.sharerOf ? m.name : undefined).catch(() => null),
      })));
      return NextResponse.json({ items });
    }
    if (body.action === "member") {
      const id = readMemberToken(body.token);
      if (!id) return NextResponse.json({ error: "다시 시도해 주세요." }, { status: 400 });
      const sharer = readMemberSharer(body.token) ?? undefined;
      const m = (await validMembers())?.find((x) => x.id === id);
      const name = m?.name ?? "회원";
      let terms: "already" | "now" = "already";
      if (!(await hasAgreed(id, sharer).catch(() => null))) {
        if (!body.agree) return NextResponse.json({ needTerms: true });
        await recordAgree({ id, name, ...(sharer ? { sharer } : {}), at: now.toISOString(), ua: "출석 태블릿 " + ua });
        terms = "now";
      }
      await recordAttendance(todayKst(now), { at, branch: branch.id, name: sharer ?? name, kind: "member", ...(sharer ? { sharer: name } : {}), trainer: m?.trainer ?? m?.group, terms }, { id, sharer });
      return NextResponse.json({ ok: true, name: sharer ?? name });
    }
    if (body.action === "terms") {
      const name = cleanName(body.name);
      const phone = digitsOnly(body.phone);
      if (!name || phone.length < 10 || phone.length > 11) return NextResponse.json({ error: "성명과 연락처를 확인해 주세요." }, { status: 400 });
      await saveRegTerms({ name, phone, branch: branch.id, at });
      return NextResponse.json({ ok: true });
    }
    if (body.action === "new") {
      const name = cleanName(body.name);
      const phone = digitsOnly(body.phone);
      const sign = cleanName(body.sign);
      if (!name || phone.length < 10 || phone.length > 11) return NextResponse.json({ error: "성명과 연락처를 확인해 주세요." }, { status: 400 });
      if (body.privacy !== true) return NextResponse.json({ error: "필수 동의를 확인해 주세요." }, { status: 400 });
      if (sign.replace(/\s/g, "") !== name.replace(/\s/g, "")) return NextResponse.json({ error: "서명란에 성명을 똑같이 적어 주세요." }, { status: 400 });
      const care = body.care === "ask" ? "ask" : "ok";
      const proc = body.proc === "ask" ? "ask" : "ok";
      const paths = Array.isArray(body.paths) ? body.paths.map((x: unknown) => str(x, 10)).filter(Boolean).slice(0, 7) : [];
      await saveConsent({
        name, phone, birth: str(body.birth, 12) || undefined, gender: str(body.gender, 2) || undefined, region: str(body.region, 20) || undefined,
        paths, referrer: str(body.referrer, 20) || undefined, privacy: true, care, proc, terms: false, sign, branch: branch.id, at,
      });
      await recordAttendance(todayKst(now), { at, branch: branch.id, name, kind: "new", care, proc, phone });
      return NextResponse.json({ ok: true, name });
    }
    return NextResponse.json({ error: "bad action" }, { status: 400 });
  } catch (e) {
    console.error("checkin", e);
    return NextResponse.json({ error: "잠시 후 다시 시도해 주세요." }, { status: 502 });
  }
}
