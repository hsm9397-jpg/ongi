import { NextResponse, after } from "next/server";
import { autoVisit, remainingOf, visits, walletOf } from "@/lib/sessions";
import { BRANCHES, phoneOf } from "@/config/branches";
import { LAST_SESSION_TEMPLATE, sendAlim } from "@/lib/alimtalk";
import { memberToken, readMemberSharer, readMemberToken, validMembers } from "@/lib/members";
import { kioskToken, readKioskToken, findAnyByLast4, belongsTo, recordAttendance, saveConsent, saveRegTerms } from "@/lib/checkin";
import { hasAgreed, recordAgree } from "@/lib/termsLog";
import { todayKst, toKstIso } from "@/lib/time";
import { cleanName, clientIp, digitsOnly, tooMany } from "@/lib/validate";

export const dynamic = "force-dynamic";

const str = (v: unknown, n = 30) => (typeof v === "string" ? v.replace(/[\r\n\t]/g, " ").trim().slice(0, n) : "");

/** 매장 태블릿 출석: action = find(뒷번호) | member(회원 출석) | new(신규 동의 + 출석) */
type PassInfo = { kind: "sessions"; today: number; left: number; total: number; recorded: boolean } | { kind: "wallet"; balance: string };
const WALLET_FASCIA = 88000;
async function lastSessionAlert(name: string, trainerName: string, branchName: string, left: number) {
  if (!LAST_SESSION_TEMPLATE) return;
  const t = BRANCHES.flatMap((b) => b.trainers).find((x) => x.name === trainerName);
  const ph = t ? phoneOf(t) : undefined;
  if (!ph || ph.replace(/\D/g, "").length < 10) return;
  await sendAlim(ph, LAST_SESSION_TEMPLATE, { "#{회원명}": name, "#{지점}": branchName, "#{잔여}": String(left), "#{담당자}": trainerName });
}
async function passInfo(m: { id: string; name: string; group: string }): Promise<PassInfo | null> {
  if (m.group === "금액권") {
    const w = (await walletOf(m.id))[0];
    if (!w || w.balance == null) return null;
    const num = typeof w.balance === "number" ? w.balance : Number(String(w.balance).replace(/[^\d.-]/g, ""));
    if (!Number.isFinite(num)) return { kind: "wallet", balance: String(w.balance) };
    // 2026-12-30 대표: 오늘 1회(근막이완 8.8만원)를 미리 뺀 금액. 노션 방문 기록에 오늘 회차가 이미 있으면 빼지 않음
    const today = todayKst();
    const recorded = process.env.DEMO_MODE === "1" ? false : (await visits(m.id).catch(() => [])).some((v) => v.date === today);
    const after = recorded ? num : Math.max(0, num - WALLET_FASCIA);
    return { kind: "wallet", balance: `${after.toLocaleString("ko-KR")}원` };
  }
  const left = await remainingOf(m.name, m.id);
  if (!left) return null;
  const today = todayKst();
  const recorded = process.env.DEMO_MODE === "1" ? false : (await visits(m.id).catch(() => [])).some((v) => v.date === today);
  // 선생님이 오늘 회차를 아직 안 적었으면 오늘 몫(1회)을 빼고 보여줌
  const used = left.total - left.remaining;
  return recorded
    ? { kind: "sessions", today: used, left: left.remaining, total: left.total, recorded }
    : { kind: "sessions", today: used + 1, left: Math.max(0, left.remaining - 1), total: left.total, recorded };
}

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
      // 출석 완료 화면에 오늘 회차·남은 횟수 (금액권은 잔액) — 늦으면 생략 (2026-12-30 대표)
      const info = m ? await Promise.race([passInfo(m), new Promise<null>((r) => setTimeout(() => r(null), 5000))]).catch(() => null) : null;
      const left = info?.kind === "sessions" ? info.left : undefined;
      const trainerName = m?.trainer ?? m?.group;
      await recordAttendance(todayKst(now), { at, branch: branch.id, name: sharer ?? name, kind: "member", ...(sharer ? { sharer: name } : {}), trainer: trainerName, terms, ...(left != null ? { left } : {}) }, { id, sharer });
      // 남은 횟수 1회 이하 → 담당 선생님께 재등록 상담 알림톡 (템플릿 검수 후 LAST_SESSION_TEMPLATE에 ID 넣으면 발송)
      if (left != null && left <= 1 && trainerName) await lastSessionAlert(sharer ?? name, trainerName, branch.name, left).catch(() => null);
      // 노션 방문 기록 자동 입력 (횟수권만, 응답 뒤에 처리)
      if (m && m.group !== "금액권") after(async () => { const r = await autoVisit(m.name, m.id, todayKst(now)).catch((e) => ({ ok: false, reason: String(e).slice(0, 120) })); console.log("autoVisit", m.name, r.reason); });
      return NextResponse.json({ ok: true, name: sharer ?? name, info });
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
