import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { staffAuthorized } from "@/lib/staffAuth";
import { calcRefund, markRefund, readRefunds, saveRefund, type PayMethod } from "@/lib/refund";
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
      const [hist, left] = await Promise.all([historyOf(m.name).catch(() => []), remainingOf(m.name, m.id).catch(() => null)]);
      const regs = hist.filter((h) => h.total).map((h) => ({ date: h.date, program: h.program, total: h.total!, branch: h.branch }));
      return { name: m.name, trainer: m.trainer ?? m.group, regs, used: left ? Math.max(0, left.total - left.remaining) : null };
    }));
    return NextResponse.json({ people }, NO);
  }
  const branches = BRANCHES.filter((b) => b.open && !b.hidden).map((b) => ({ id: b.id, name: b.short, trainers: [...new Set(b.trainers.map((t) => t.name))] }));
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
  const ok = await saveRefund({
    id: crypto.randomUUID(), at: new Date().toISOString(), method, name, trainer, program: c.program, used,
    ...(method !== "card" ? { account: s(b.account, 60) } : {}),
    ...(method === "card" ? { cardType: s(b.cardType, 20), trialWith: c.trialWith, diff: c.diff, approval: s(b.approval, 30), approvalDate: s(b.approvalDate, 10) } : {}),
    total: c.total, base: c.base, vat: c.vat, penalty: c.penalty, deduct: c.deduct,
    branch: s(b.branch, 40) || undefined, regDate: s(b.regDate, 10) || undefined, reason: s(b.reason, 300) || undefined,
  });
  return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "저장하지 못했어요. 잠시 후 다시 시도해 주세요." }, { status: 502 });
}

export async function PATCH(req: Request) {
  if (!staffAuthorized(req)) return NextResponse.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  return NextResponse.json({ ok: await markRefund(s(b.id, 60), !!b.done) });
}
