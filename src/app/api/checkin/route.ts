import { NextResponse, after } from "next/server";
import { autoVisit, autoWalletUse, remainingOf, visits, walletOf, walletUsesToday } from "@/lib/sessions";
import { BRANCHES, calendarIdOf, phoneOf } from "@/config/branches";
import { listEvents } from "@/lib/google";
import { namesInTitle } from "@/lib/noshow";
import { normName } from "@/lib/notion";
import { LAST_SESSION_TEMPLATE, sendAlim } from "@/lib/alimtalk";
import { memberToken, readMemberSharer, readMemberToken, validMembers } from "@/lib/members";
import { logAutoVisit, kioskToken, readKioskToken, findAnyByLast4, belongsTo, recordAttendance, saveConsent, saveRegTerms } from "@/lib/checkin";
import { hasAgreed, recordAgree } from "@/lib/termsLog";
import { addDays, kstDate, todayKst, toKstIso } from "@/lib/time";
import { cleanName, clientIp, digitsOnly, tooMany } from "@/lib/validate";

export const dynamic = "force-dynamic";

const str = (v: unknown, n = 30) => (typeof v === "string" ? v.replace(/[\r\n\t]/g, " ").trim().slice(0, n) : "");

/** 매장 태블릿 출석: action = find(뒷번호) | member(회원 출석) | new(신규 동의 + 출석) */
type PassInfo = ({ kind: "sessions"; today: string; left: number; total: number; recorded: boolean; slots: number } | { kind: "wallet"; balance: string; slots: number }) & { review?: number };
/** 오늘 담당 선생님 캘린더에 이 회원 일정이 몇 타임인지 (최소 1, 최대 3) — 2타임 회원 (2026-12-30 대표) */
type Slots = { paid: number; review: number };
/** 캘린더 제목에 "리뷰"가 있는 일정은 리뷰 이벤트 무상 회차: 회차 차감 없이 노션 회차 칸에 "리뷰" (2026-12-30 대표) */
async function slotsToday(names: string[], trainerName: string | undefined, now: Date): Promise<Slots> {
  const t = BRANCHES.flatMap((b) => b.trainers).find((x) => x.name === trainerName);
  const cal = t ? calendarIdOf(t) : undefined;
  if (!cal) return { paid: 1, review: 0 };
  const date = todayKst(now);
  const want = new Set(names.map((n) => normName(n)));
  const evs = await listEvents(cal, kstDate(date, 0), kstDate(addDays(date, 1), 0)).catch(() => []);
  const mine = evs.filter((e) => !e.allDay && e.blocks && namesInTitle(e.summary).some((x) => want.has(x)));
  // 2시간짜리 일정 1개 = 2타임 (1시간 = 1타임, 반올림, 최소 1) — 2026-12-30 대표
  const len = (e: { start: Date; end: Date }) => Math.max(1, Math.round((e.end.getTime() - e.start.getTime()) / 3_600_000));
  const review = Math.min(3, mine.filter((e) => /리뷰/.test(e.summary)).reduce((s, e) => s + len(e), 0));
  const paid = Math.min(3, mine.filter((e) => !/리뷰/.test(e.summary)).reduce((s, e) => s + len(e), 0));
  return paid + review ? { paid, review } : { paid: 1, review: 0 };
}
const WALLET_FASCIA = 88000;
async function lastSessionAlert(name: string, trainerName: string, branchName: string, left: number) {
  if (!LAST_SESSION_TEMPLATE) return;
  const t = BRANCHES.flatMap((b) => b.trainers).find((x) => x.name === trainerName);
  const ph = t ? phoneOf(t) : undefined;
  if (!ph || ph.replace(/\D/g, "").length < 10) return;
  await sendAlim(ph, LAST_SESSION_TEMPLATE, { "#{회원명}": name, "#{지점}": branchName, "#{잔여}": String(left), "#{담당자}": trainerName });
}
async function passInfo(m: { id: string; name: string; group: string }, slots = 1, review = 0): Promise<PassInfo | null> {
  if (m.group === "금액권") {
    const w = (await walletOf(m.id))[0];
    if (!w || w.balance == null) return null;
    const num = typeof w.balance === "number" ? w.balance : Number(String(w.balance).replace(/[^\d.-]/g, ""));
    if (!Number.isFinite(num)) return { kind: "wallet", balance: String(w.balance), slots };
    // 2026-12-30 대표: 오늘 1회(근막이완 8.8만원)를 미리 뺀 금액. 노션 방문 기록에 오늘 회차가 이미 있으면 빼지 않음
    const today = todayKst();
    const done = await walletUsesToday(m.id, today).catch(() => 0);
    const after = Math.max(0, num - WALLET_FASCIA * Math.max(0, slots - done));
    return { kind: "wallet", balance: `${after.toLocaleString("ko-KR")}원`, slots, review };
  }
  const left = await remainingOf(m.name, m.id);
  if (!left) return null;
  const today = todayKst();
  const done = process.env.DEMO_MODE === "1" ? 0 : (await visits(m.id).catch(() => [])).filter((v) => v.date === today).length;
  // 선생님이 아직 안 적은 오늘 타임만큼 빼고 보여줌 (2타임이면 "3·4회차")
  const add = Math.max(0, slots - done);
  const used = left.total - left.remaining;
  const nums = Array.from({ length: slots }, (_, i) => used + add - slots + 1 + i).filter((x) => x > 0);
  return { kind: "sessions", today: nums.join("·"), left: Math.max(0, left.remaining - add), total: left.total, recorded: add === 0, slots, review };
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
      const trainerName = m?.trainer ?? m?.group;
      const sl: Slots = m ? await slotsToday([name, ...(sharer ? [sharer] : [])], trainerName, now).catch(() => ({ paid: 1, review: 0 })) : { paid: 1, review: 0 };
      const slots = sl.paid;
      const info = m ? await Promise.race([passInfo(m, slots, sl.review), new Promise<null>((r) => setTimeout(() => r(null), 5000))]).catch(() => null) : null;
      const left = info?.kind === "sessions" ? info.left : undefined;
      await recordAttendance(todayKst(now), { at, branch: branch.id, name: sharer ?? name, kind: "member", ...(sharer ? { sharer: name } : {}), trainer: trainerName, terms, ...(left != null ? { left } : {}) }, { id, sharer });
      // 남은 횟수 1회 이하 → 담당 선생님께 재등록 상담 알림톡 (템플릿 검수 후 LAST_SESSION_TEMPLATE에 ID 넣으면 발송)
      if (left != null && left <= 1 && trainerName) await lastSessionAlert(sharer ?? name, trainerName, branch.name, left).catch(() => null);
      // 노션 방문 기록 자동 입력 (횟수권만, 응답 뒤에 처리)
      // 금액권: 이용 기록 줄 + 멤버쉽 현황 연결 (리뷰 타임은 차감 없음이라 쓰지 않음)
      if (m && m.group === "금액권") after(async () => { const r = await autoWalletUse(m.id, sharer ?? name, todayKst(now), slots).catch((e) => ({ ok: false, reason: String(e).slice(0, 120) })); await logAutoVisit(sharer ?? name, `금액권 · ${r.reason}`, r.ok); });
      if (m && m.group !== "금액권") after(async () => { const r = await autoVisit(m.name, m.id, todayKst(now), slots, sl.review).catch((e) => ({ ok: false, reason: String(e).slice(0, 120) })); await logAutoVisit(sharer ?? name, r.reason, r.ok); });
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
