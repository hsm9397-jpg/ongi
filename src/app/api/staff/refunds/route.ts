import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { staffAuthorized } from "@/lib/staffAuth";
import { calcRefund, readRefunds, saveRefund, setRefundStatus, REFUND_PROGRAMS, type PayMethod, type RefundRecord, type RefundStatus } from "@/lib/refund";
import { adminSms } from "@/lib/notify";
import { after } from "next/server";
import { BRANCHES } from "@/config/branches";
import { validMembers } from "@/lib/members";
import { historyOf, remainingOf } from "@/lib/sessions";

export const dynamic = "force-dynamic";
const NO = { headers: { "Cache-Control": "no-store" } };
const s = (v: unknown, n = 40) => (typeof v === "string" ? v.replace(/[\r\n\t]/g, " ").trim().slice(0, n) : "");

/** 직원 화면 환불 처리: GET 기록 목록 · POST 저장 · PATCH 처리 완료 표시 */
export async function GET(req: Request) {
  if (!staffAuthorized(req)) return NextResponse.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
  const u = new URL(req.url).searchParams;
  // 회원 검색: 지점 담당 선생님 회원 중 이름 포함 → 등록 이력(횟수권)과 지금 회원권 사용 횟수 (2026-12-31 대표)
  const q = s(u.get("q"), 20);
  if (q) {
    const b = BRANCHES.find((x) => x.id === u.get("branch"));
    const names = new Set((b?.trainers ?? []).map((t) => t.name));
    const list = ((await validMembers()) ?? []).filter((m) => m.group !== "금액권" && m.name.includes(q) && (!b || names.has(m.trainer ?? m.group))).slice(0, 8);
    const people = await Promise.all(list.map(async (m) => {
      const [hist, left] = await Promise.all([historyOf(m.name, m.id).catch(() => []), remainingOf(m.name, m.id).catch(() => null)]);
      const regs = hist.filter((h) => h.total).map((h) => ({ date: h.date, program: h.program, total: h.total!, branch: h.branch }));
      return { name: m.name, trainer: m.trainer ?? m.group, regs, used: left ? Math.max(0, left.total - left.remaining) : null };
    }));
    return NextResponse.json({ people }, NO);
  }
  const branches = BRANCHES.filter((b) => b.open && !b.hidden).map((b) => ({ id: b.id, name: b.short, trainers: [...new Set(b.trainers.map((t) => t.name))] }));
  // 환불 기록·통계는 대표만 (2026-12-31): 승인 번호(REFUND_ADMIN_PIN)가 맞을 때만 내려줌
  if (!pinOk(req.headers.get("x-refund-pin"))) return NextResponse.json({ items: [], locked: true, branches }, NO);
  return NextResponse.json({ items: await readRefunds(), branches }, NO);
}

export async function POST(req: Request) {
  if (!staffAuthorized(req)) return NextResponse.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const method: PayMethod = b.method === "card" ? "card" : b.method === "cash" ? "cash" : "transfer";
  const used = Math.max(0, Math.min(9, Number(b.used) || 0));
  const c = calcRefund(String(b.program), used, method, b.trialWith === true);
  const name = s(b.name, 20), trainer = s(b.trainer, 10);
  if (!c || !name || !trainer) return NextResponse.json({ error: "회원명·담당자·프로그램을 확인해 주세요." }, { status: 400 });
  if (method !== "card" && !s(b.account)) return NextResponse.json({ error: "계좌번호를 적어 주세요." }, { status: 400 });
  if (method === "card" && (!s(b.cardType) || !s(b.approval) || !s(b.approvalDate, 10))) return NextResponse.json({ error: "카드 종류·승인번호·승인날짜를 적어 주세요." }, { status: 400 });
  const all = await readRefunds();
  const checks = await autoChecks({ name, method, used, program: String(b.program), regDate: s(b.regDate, 10), account: s(b.account, 60), approvalDate: s(b.approvalDate, 10), all });
  const rec: RefundRecord = {
    id: crypto.randomUUID(), status: "requested", checks, at: new Date().toISOString(), method, name, trainer, program: c.program, used,
    ...(method !== "card" ? { account: s(b.account, 60) } : {}),
    ...(method === "card" ? { cardType: s(b.cardType, 20), trialWith: c.trialWith, diff: c.diff, approval: s(b.approval, 30), approvalDate: s(b.approvalDate, 10) } : {}),
    total: c.total, base: c.base, vat: c.vat, penalty: c.penalty, deduct: c.deduct,
    branch: s(b.branch, 40) || undefined, regDate: s(b.regDate, 10) || undefined, reason: s(b.reason, 300) || undefined,
  };
  const ok = await saveRefund(rec);
  if (ok) after(() => adminSms(smsText(rec, c.paid)).catch(() => null));
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "저장하지 못했어요. 잠시 후 다시 시도해 주세요." }, { status: 502 });
}

export async function PATCH(req: Request) {
  if (!staffAuthorized(req)) return NextResponse.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const to = (["requested", "approved", "rejected", "done"] as RefundStatus[]).find((x) => x === b.status) ?? (b.done === true ? "done" : null);
  if (!to) return NextResponse.json({ error: "상태를 확인해 주세요." }, { status: 400 });
  // 승인·반려는 대표 비밀번호(REFUND_ADMIN_PIN, 2026-12-31 Vercel 설정 완료)가 있어야 함
  if (!pinOk(s(b.pin, 40))) return NextResponse.json({ error: "승인 번호가 맞지 않아요." }, { status: 403 });
  const by = s(b.by, 10) || "대표"; // 처리는 대표만 (2026-12-31)
  if (to === "rejected" && !s(b.note, 200)) return NextResponse.json({ error: "반려 사유를 적어 주세요." }, { status: 400 });
  if (to === "done" && !s(b.note, 200)) return NextResponse.json({ error: "처리 내용을 적어 주세요. 예: 이체 완료, 차액 입금 확인 후 카드 취소" }, { status: 400 });
  const err = await setRefundStatus(s(b.id, 60), to, by, s(b.note, 200));
  return err ? NextResponse.json({ error: err }, { status: 400 }) : NextResponse.json({ ok: true });
}

function pinOk(got: string | null) {
  const want = process.env.REFUND_ADMIN_PIN ?? "";
  if (!want || !got) return false;
  const a = Buffer.from(want), c = Buffer.from(got);
  return a.length === c.length && crypto.timingSafeEqual(a, c);
}

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const kstToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);

/** 자동 검증: 저장 시 서버가 노션 기록과 약관 기준으로 다시 확인 (2026-12-31 대표 검증 프로토콜) */
async function autoChecks(a: { name: string; method: PayMethod; used: number; program: string; regDate: string; account: string; approvalDate: string; all: RefundRecord[] }): Promise<string[]> {
  const out: string[] = [];
  const p = REFUND_PROGRAMS.find((x) => x.id === a.program);
  if (p && /^\d{4}-\d{2}-\d{2}$/.test(a.regDate)) {
    const until = new Date(`${a.regDate}T00:00:00+09:00`).getTime() + p.sessions * 7 * 86_400_000;
    if (new Date(`${kstToday()}T00:00:00+09:00`).getTime() > until) out.push("환불 가능 기간 지남");
  }
  if (p && a.used * 2 >= p.sessions && a.used > 0) out.push("50% 이상 이용");
  if (!a.regDate) out.push("등록일 없음");
  if (a.all.some((r) => r.name === a.name && r.status !== "rejected")) out.push("같은 회원 이전 환불 기록 있음");
  if (a.method !== "card" && a.account && !a.account.includes(a.name)) out.push("예금주가 회원명과 다름(확인 필요)");
  if (a.method === "card" && a.regDate && a.approvalDate && a.regDate !== a.approvalDate) out.push("승인날짜와 등록일 다름");
  try {
    const m = ((await validMembers()) ?? []).find((x) => x.name === a.name && x.group !== "금액권");
    if (!m) out.push("노션 유효 회원에서 못 찾음");
    else {
      const [hist, left] = await Promise.all([historyOf(m.name, m.id).catch(() => []), remainingOf(m.name, m.id).catch(() => null)]);
      const regs = hist.filter((h) => h.total);
      const last = regs[regs.length - 1];
      if (last && a.regDate && last.date !== a.regDate) out.push(`노션 최근 등록일(${last.date})과 다름`);
      if (last && p && last.total !== p.sessions) out.push(`노션 최근 등록(${last.total}회)과 프로그램 다름`);
      if (left) { const u = Math.max(0, left.total - left.remaining); if (u !== a.used) out.push(`노션 사용 횟수(${u}회)와 다름`); }
    }
  } catch { out.push("노션 확인 실패"); }
  return out;
}

function smsText(r: RefundRecord, paid: number) {
  return [
    "[온기 환불 접수]",
    `${r.branch ?? ""} · ${r.name} (담당 ${r.trainer})`,
    `${r.program} · 사용 ${r.used}회 · ${r.method === "card" ? "카드" : r.method === "cash" ? "현금" : "계좌이체"}`,
    r.method === "card" ? `환불 ${won(r.total)} / 차액 입금 ${won(r.diff ?? 0)} (카드 ${won(paid)} 전액 취소)` : `환불 ${won(r.total)}`,
    r.reason ? `사유: ${r.reason}` : "",
    r.checks?.length ? `확인 필요: ${r.checks.join(", ")}` : "자동 검증 이상 없음",
    "직원 화면 > 환불 처리에서 승인해 주세요.",
  ].filter(Boolean).join("\n");
}
