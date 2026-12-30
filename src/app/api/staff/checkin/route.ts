import { NextResponse } from "next/server";
import { staffAuthorized } from "@/lib/staffAuth";
import { BRANCHES } from "@/config/branches";
import { readAutoVisitLog, readAttendance, readAttendanceDays, readConsents, readMemberAttendance, readRegTerms } from "@/lib/checkin";
import { phonesFor, validMembers } from "@/lib/members";
import { isValidDate, todayKst } from "@/lib/time";

export const dynamic = "force-dynamic";
const names = () => Object.fromEntries(BRANCHES.map((b) => [b.id, b.name]));
const NO = { headers: { "Cache-Control": "no-store" } };

/** 직원 화면 출석: ?date=날짜별 | ?q=회원 이름 검색 | ?month=YYYY-MM 엑셀(CSV) | ?consents=1 신규 동의서 */
export async function GET(req: Request) {
  if (!staffAuthorized(req)) return NextResponse.json({ error: "비밀번호가 맞지 않아요." }, { status: 401 });
  const u = new URL(req.url).searchParams;
  try {
    const q = (u.get("q") ?? "").trim();
    if (q) {
      const list = (await validMembers()) ?? [];
      type Hit = { id: string; name: string; trainer: string; sharer?: string; owner?: string };
      const hits: Hit[] = [
        ...list.filter((m) => m.name.includes(q)).map((m) => ({ id: m.id, name: m.name, trainer: m.trainer ?? m.group })),
        ...list.flatMap((m) => (m.sharers ?? []).filter((x) => x.name.includes(q)).map((x) => ({ id: m.id, name: x.name, sharer: x.name, owner: m.name, trainer: x.trainer ?? m.trainer ?? m.group }))),
      ];
      const seen = new Set<string>();
      const uniq = hits.filter((h) => { const k = h.id + h.name; return seen.has(k) ? false : (seen.add(k), true); }).slice(0, 20);
      const people = await Promise.all(uniq.map(async (h) => ({ ...h, visits: await readMemberAttendance(h.id, h.sharer) })));
      return NextResponse.json({ people, names: names() }, NO);
    }
    const month = u.get("month");
    if (month && /^\d{4}-\d{2}$/.test(month)) {
      const [y, m] = month.split("-").map(Number);
      const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
      const dates = Array.from({ length: days }, (_, i) => `${month}-${String(i + 1).padStart(2, "0")}`);
      const rows = await readAttendanceDays(dates);
      const bn = names();
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const lines = [["날짜", "시각", "지점", "이름", "구분", "담당", "공유", "약관"].map(esc).join(",")];
      for (const r of rows) lines.push([r.at.slice(0, 10), r.at.slice(11, 16), bn[r.branch] ?? r.branch, r.name, r.kind === "new" ? "신규" : "회원", r.trainer ?? "", r.sharer ?? "", r.terms === "now" ? "출석 때 동의" : ""].map(esc).join(","));
      return new NextResponse("\uFEFF" + lines.join("\r\n"), { headers: { "Content-Type": "text/csv; charset=utf-8", "Cache-Control": "no-store" } });
    }
    if (u.get("terms")) {
      const [rt, list] = await Promise.all([readRegTerms(), validMembers()]);
      const valid = new Set((list ?? []).flatMap((m) => [m.name, ...(m.sharers ?? []).map((x) => x.name)]));
      const items = await Promise.all(rt.map(async (r) => ({
        ...r,
        member: valid.has(r.name) && (process.env.DEMO_MODE === "1" || (await phonesFor(r.name).catch(() => [] as string[])).includes(r.phone)),
      })));
      return NextResponse.json({ items, names: names() }, NO);
    }
    if (u.get("consents")) {
      const [cs, list, rt] = await Promise.all([readConsents(), validMembers(), readRegTerms()]);
      const regPhones = new Set(rt.map((r) => r.phone));
      const valid = new Set((list ?? []).flatMap((m) => [m.name, ...(m.sharers ?? []).map((x) => x.name)]));
      const items = await Promise.all(cs.map(async (c) => {
        const member = valid.has(c.name) && (process.env.DEMO_MODE === "1" || (await phonesFor(c.name).catch(() => [] as string[])).includes(c.phone));
        // 등록 = 노션 유효 회원 확인 또는 태블릿 등록 약관 동의(같은 번호) — 전환율용 (2026-12-30)
        return { name: c.name, phone: c.phone, at: c.at, branch: c.branch, paths: c.paths ?? [], referrer: c.referrer ?? "", care: c.care, member, reg: member || regPhones.has(c.phone) };
      }));
      return NextResponse.json({ items, names: names() }, NO);
    }
    if (u.get("avlog")) return NextResponse.json({ items: await readAutoVisitLog() }, NO);
    const ns = u.get("noshow");
    if (ns && isValidDate(ns)) {
      const { noShows } = await import("@/lib/noshow");
      return NextResponse.json({ ...(await noShows(ns)), names: names() }, NO);
    }
    const d = u.get("date");
    const date = isValidDate(d) ? d : todayKst();
    return NextResponse.json({ date, rows: await readAttendance(date), names: names() }, NO);
  } catch (e) {
    console.error("staff/checkin", e);
    return NextResponse.json({ error: "출석 기록을 불러오지 못했어요." }, { status: 502 });
  }
}
