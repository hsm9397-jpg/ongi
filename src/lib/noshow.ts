// 노쇼 확인 (2026-12-30 대표): 그날 캘린더 예약 중 태블릿 출석이 없는 사람.
// 태블릿을 쓴 지점(그날 출석이 1건 이상)만 본다. 끝나지 않은 일정은 제외.
import { BRANCHES, calendarIdOf } from "@/config/branches";
import { listEvents } from "./google";
import { readAttendance } from "./checkin";
import { normName } from "./notion";
import { addDays, kstDate, kstHourMinute } from "./time";

export type NoShowItem = { branch: string; trainer: string; time: string; title: string; trial: boolean; came: boolean };
const SKIP = /오픈|휴무|휴가|오프|off|회의|교육|점심|미팅|개인|청소/i;

export function namesInTitle(summary: string): string[] {
  return summary.split(/[\/,]/).flatMap((part) => {
    const m = part.replace(/체험|상담|리뷰|근막이완|근막|PT|\d+\s*\/\s*\d+/gi, " ").trim().match(/^([가-힣](?:\s?[가-힣]){1,3})(?![가-힣])/);
    return m ? [normName(m[1])] : [];
  });
}

export async function noShows(date: string, now = new Date()): Promise<{ items: NoShowItem[]; branches: string[] }> {
  const att = await readAttendance(date);
  const active = new Set(att.map((r) => r.branch));
  const came = new Set(att.flatMap((r) => [r.name, r.sharer ?? ""]).filter(Boolean).map((n) => normName(n)));
  const items: NoShowItem[] = [];
  for (const b of BRANCHES.filter((b) => active.has(b.id))) {
    for (const t of b.trainers) {
      const cal = calendarIdOf(t);
      if (!cal) continue;
      const evs = await listEvents(cal, kstDate(date, 0), kstDate(addDays(date, 1), 0)).catch(() => []);
      for (const e of evs) {
        if (e.allDay || !e.blocks || SKIP.test(e.summary) || e.end.getTime() > now.getTime()) continue;
        const names = namesInTitle(e.summary);
        if (!names.length) continue;
        const { hour, minute } = kstHourMinute(e.start);
        items.push({ branch: b.id, trainer: t.name, time: `${hour}:${String(minute).padStart(2, "0")}`, title: e.summary, trial: /체험/.test(e.summary), came: names.some((n) => came.has(n)) });
      }
    }
  }
  items.sort((a, b) => a.branch.localeCompare(b.branch) || a.trainer.localeCompare(b.trainer) || a.time.localeCompare(b.time, undefined, { numeric: true }));
  return { items, branches: [...active] };
}
