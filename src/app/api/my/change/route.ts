import { NextResponse } from "next/server";
import { BOOKING, calendarIdOf, validHour } from "@/config/branches";
import { changeDaysAhead, pickTrainer } from "@/lib/availability";
import { carveOpen, createEvent, deleteEvent, rescheduleEvent } from "@/lib/google";
import { loadOwned } from "@/lib/manage";
import { readNameToken } from "@/lib/members";
import { notify } from "@/lib/notify";
import { alimtalk } from "@/lib/alimtalk";
import { isValidDate, kstHourMinute, todayKst } from "@/lib/time";
import { logMember } from "@/lib/memberLog";
import { cleanName, clientIp, digitsOnly, tooMany } from "@/lib/validate";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (tooMany(`mychg:${clientIp(req)}`, 10)) {
    return NextResponse.json({ error: "요청이 너무 많아요. 잠시 후 다시 시도해 주세요." }, { status: 429 });
  }
  const body = await req.json().catch(() => ({}));
  const name = cleanName(body.who ? readNameToken(body.who) ?? "" : body.name);
  const last4 = digitsOnly(body.last4);
  const date = body.date;
  const hour = Number(body.hour);
  if (!isValidDate(date) || !validHour(hour)) return NextResponse.json({ error: "바꿀 날짜와 시간을 골라주세요." }, { status: 400 });
  try {
    const r = await loadOwned(body.token, name, last4, "change");
    if ("error" in r) return NextResponse.json({ error: r.error, contact: "contact" in r ? r.contact : undefined }, { status: r.status });
    if (r.branch.bookable === false) return NextResponse.json({ error: "이 지점은 현재 온라인 예약을 받지 않아요. 카카오톡으로 문의해 주세요." }, { status: 400 });
    const kind = r.ev.props?.kind === "member" ? "member" : r.ev.props?.kind === "pt" ? "pt" : "trial";
    // 당일 예약은 같은 날 다른 시간으로만 변경 (2026-11-13)
    if (kind === "member" && kstHourMinute(r.ev.start).date === todayKst() && date !== todayKst())
      return NextResponse.json({ error: "당일 예약은 오늘 다른 시간으로만 변경할 수 있어요." }, { status: 400 });
    // 회원은 같은 담당 선생님으로만. 체험은 같은 선생님을 먼저, 안 되면 같은 지점의 비어 있는 선생님
    const pick =
      (await pickTrainer(r.branch, date, hour, r.trainer.id, new Date(), kind === "member" ? changeDaysAhead(kstHourMinute(r.ev.start).date) : BOOKING.daysAhead, kind === "member" ? BOOKING.memberChangeLeadHours : BOOKING.minLeadHours)) ??
      (kind === "trial" ? await pickTrainer(r.branch, date, hour) : null);
    if (!pick) return NextResponse.json({ error: "그 시간은 예약이 어려워요. 다른 시간을 골라주세요." }, { status: 409 });
    const cal = calendarIdOf(pick.trainer)!;
    const props = r.ev.props ?? {};
    const description = `${(r.ev.description ?? "").replace(/\n?\(홈페이지에서 고객이 시간 변경\)/g, "")}\n(홈페이지에서 고객이 시간 변경)`.trim();
    // 같은 날 두 번째 변경을 막기 위해 변경한 날짜를 남김
    const extra = kind === "member" ? { chgDate: todayKst(), ...(props.sharer ? { sharer: props.sharer } : {}) } : undefined;
    if (cal === r.calendarId) {
      // 같은 선생님: 기존 일정을 그대로 옮긴다 (지우고 새로 만들면 삼성 캘린더가 못 따라오는 경우가 있음)
      await rescheduleEvent(cal, r.eventId, { start: pick.start, end: pick.end, description, props: { ...(props as Record<string, string>), ...(extra ?? {}) } });
      await carveOpen(cal, pick.start, pick.end).catch((e) => console.error("carveOpen", e));
    } else {
      await createEvent(cal, {
        summary: r.ev.summary,
        start: pick.start,
        end: pick.end,
        description,
        kind,
        phone: props.phone ?? last4,
        name: props.name ?? name,
        branch: r.branch.id,
        extra,
        colorId: kind === "member" ? r.ev.colorId ?? pick.trainer.memberColor : undefined,
      });
      await carveOpen(cal, pick.start, pick.end).catch((e) => console.error("carveOpen", e));
      await deleteEvent(r.calendarId, r.eventId);
    }
    if (kind === "member") await logMember(props.name ?? name, props.phone ?? last4, { t: "change", when: r.ev.start, toWhen: pick.start, branch: r.branch.short, trainer: pick.trainer.name });
    await notify({ type: "change", branchName: r.branch.name, trainer: pick.trainer, oldTrainer: r.trainer, team: r.branch.trainers, name: props.name ?? name, kind, when: pick.start, oldWhen: r.ev.start });
    await alimtalk({ type: "change", branch: r.branch, trainer: pick.trainer, oldTrainer: r.trainer, name: props.sharer ?? props.name ?? name, phone: props.phone ?? last4, when: pick.start, oldWhen: r.ev.start });
    return NextResponse.json({ ok: true, booking: { date, hour, minutes: BOOKING.sessionMinutes, trainerName: pick.trainer.name, branchName: r.branch.name } });
  } catch (e) {
    console.error("my/change", e);
    return NextResponse.json({ error: "변경하지 못했어요. 잠시 후 다시 시도하거나 카카오톡으로 문의해 주세요." }, { status: 502 });
  }
}
