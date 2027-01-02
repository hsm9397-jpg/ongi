// 네이버 예약 자동 등록 (2026-12-30 대표)
// 매장 안드로이드 폰의 스마트플레이스 앱 알림을 MacroDroid가 /api/naver-hook 으로 보낸다.
// 알림 예: 제목 "온기 PT&근막이완 상담 및 체험 신청" / 내용 "현승민님, 첫 방문 예약(현재 대기 예약), 2026.12.30.(수) 오전 8:00, 새로운 예약이 …"
// → 지점(업체명)·이름·상품·일시·새 예약/취소를 읽어 빈 선생님 캘린더에 "이름 체험"을 넣고(취소면 지움), 선생님에게 알림톡.
// 알림에는 연락처가 없어서 고객 알림톡은 보내지 않는다 (네이버가 고객에게 확정 문자를 보냄).
import crypto from "node:crypto";
import { BRANCHES, Branch, Trainer, calendarIdOf, phoneOf } from "@/config/branches";
import { pickTrainer } from "./availability";
import { createEvent, deleteEvent, listEvents } from "./google";
import { alimtalk, alimVariables, sendAlim, STAFF_TEMPLATES, ALIMTALK_TEMPLATES } from "./alimtalk";
import { adminSms, fmtWhen } from "./notify";
import { pipeline, visitsReady } from "./visits";
import { addDays, kstDate } from "./time";

/** 자동 등록을 켠 지점. 대표 테스트 끝나면 다른 지점 추가 (2026-12-30 대표: 1호점만) */
// 2026-12-30 대표: 전 지점 켬 (선릉은 상품 2개로 나눈 뒤 18:55에 켬)
export const NAVER_LIVE = new Set(["main", "pt", "priv", "sbp", "sl"]);

/** 상품별 담당 후보 (순서 = 우선순위). 2026-12-30 대표: 선릉은 "여자 선생님 희망" 상품 → 이정민, 그 외(첫 방문 30%) → 허재성 우선, 비어 있지 않으면 송효재 */
function poolFor(p: NaverParsed): Trainer[] {
  const by = (ids: string[]) => ids.map((id) => p.branch.trainers.find((t) => t.id === id)).filter((t): t is Trainer => !!t);
  if (p.branch.id === "sl") return /여자|여성/.test(p.product) ? by(["ljm"]) : by(["hjs", "shj"]);
  return p.male ? p.branch.trainers.filter((t) => !t.femaleOnly) : p.branch.trainers;
}

export type NaverParsed = { branch: Branch; name: string; product: string; date: string; hour: number; action: "new" | "cancel" | "change" | "other"; male: boolean };
export type NaverLog = { at: string; branch: string; name: string; product: string; when: string; action: string; result: string; trainer?: string; raw: string };

/** 직원 화면에 보여줄 MacroDroid용 열쇠 (STAFF_PASSWORD에서 만든 값이라 따로 환경변수가 필요 없음) */
export function naverHookKey(): string {
  const pw = process.env.STAFF_PASSWORD ?? "";
  return pw ? crypto.createHmac("sha256", pw).update("naver-hook").digest("hex").slice(0, 24) : "";
}

/** 업체명이 가장 길게 맞는 지점 ("온기 근막이완 선릉점"이 "온기 근막이완"보다 우선) */
export function findBranch(title: string, text: string): Branch | undefined {
  const all = `${title}\n${text}`.replace(/\s+/g, " ");
  let best: { b: Branch; n: number } | undefined;
  for (const b of BRANCHES) for (const s of b.naverStore ?? []) if (s && all.includes(s) && s.length > (best?.n ?? 0)) best = { b, n: s.length };
  return best?.b;
}

export function parseNaver(title: string, text: string): NaverParsed | { error: string } {
  let branch = findBranch(title, text);
  if (!branch) return { error: "지점을 모르는 업체명" };
  // 1호점 업체의 PT 상담 상품은 PT 상담 일정(김정화)으로
  if (branch.id === "main" && /PT\s*상담|상담·평가|상담\/평가/.test(text)) branch = BRANCHES.find((b) => b.id === "pt") ?? branch;
  const t = text.replace(/\s+/g, " ").trim();
  const m = t.match(/^(.+?)님,\s*(.+?),\s*(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*\([^)]*\)\s*(오전|오후)\s*(\d{1,2}):(\d{2})\s*,?\s*(.*)$/);
  if (!m) return { error: "알림 형식을 못 읽음" };
  const [, rawName, product, y, mo, d, ampm, hh, mm, rest] = m;
  let hour = Number(hh) % 12 + (ampm === "오후" ? 12 : 0);
  if (Number(mm) >= 30) hour += 0.5;
  // "새로운 예약"·"예약 확정" 둘 다 등록으로 (이미 있으면 건너뜀). 업체 취소·고객 취소·거절·반려 모두 캘린더에서 지움 (2026-12-30 대표)
  const action = /취소|거절|반려|예약 ?불가/.test(rest) ? "cancel" : /변경/.test(rest) ? "change" : /새로운 예약|확정|접수|신규/.test(rest) ? "new" : "other";
  return {
    branch,
    name: rawName.trim(),
    product: product.trim(),
    date: `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`,
    hour,
    action,
    male: /남성|남자/.test(product),
  };
}

export async function log(entry: NaverLog) {
  if (!visitsReady()) return;
  await pipeline([["LPUSH", "nvlog", JSON.stringify(entry)], ["LTRIM", "nvlog", 0, 499]]).catch(() => null);
}
export async function readNaverLog(): Promise<NaverLog[]> {
  if (!visitsReady()) return [];
  const [rows] = (await pipeline([["LRANGE", "nvlog", 0, 199]])) as (string[] | null)[];
  return (rows ?? []).flatMap((r) => { try { return [JSON.parse(r) as NaverLog]; } catch { return []; } });
}

/** 같은 알림이 두 번 와도 한 번만 처리 (7일) */
async function firstTime(raw: string): Promise<boolean> {
  if (!visitsReady()) return true;
  const h = crypto.createHash("sha1").update(raw).digest("hex").slice(0, 20);
  const [r] = (await pipeline([["SET", `nv:${h}`, "1", "NX", "EX", 7 * 86400]])) as (string | null)[];
  return r === "OK";
}

export async function handleNaver(title: string, text: string, now = new Date()): Promise<{ ok: boolean; result: string }> {
  const raw = `${title}\n${text}`.slice(0, 500);
  if (!(await firstTime(raw))) return { ok: true, result: "이미 처리한 알림" };
  const p = parseNaver(title, text);
  const at = now.toISOString();
  if ("error" in p) {
    // 예약 알림이 아닌 것(리뷰, "확정이 필요한 예약건" 안내 등)은 기록만, "○○님, … 오전/오후" 모양인데 못 읽으면 관리자 문자
    if (/님,/.test(text) && /오전|오후/.test(text)) await adminSms(`[온기 네이버 자동 등록] 알림을 읽지 못했어요 (${p.error}). 직접 확인해 주세요.\n${raw.slice(0, 120)}`);
    const ignore = !/님,/.test(text);
    await log({ at, branch: "", name: "", product: "", when: "", action: "", result: ignore ? "예약 알림 아님 (무시)" : p.error, raw });
    return { ok: false, result: p.error };
  }
  const start = kstDate(p.date, Math.floor(p.hour), p.hour % 1 ? 30 : 0);
  const when = fmtWhen(start);
  const base = { at, branch: p.branch.id, name: p.name, product: p.product, when, action: p.action, raw };
  if (!NAVER_LIVE.has(p.branch.id)) {
    await log({ ...base, result: "테스트 기간이라 건너뜀 (캘린더·알림 없음)" });
    return { ok: true, result: "테스트 기간이라 건너뜀" };
  }

  // 2027-01-02 대표: 매장 폰 + 대표 폰 두 대가 같은 알림을 보내도 한 번만 처리 (2분 안 같은 지점·이름·시각·종류)
  const kind = p.action === "cancel" ? "c" : p.action === "change" ? "m" : p.action === "new" ? "n" : "o";
  if (kind !== "o") {
    const dupKey = `nvdup:${p.branch.id}:${p.name}:${p.date}:${p.hour}:${kind}`;
    const [got] = (await pipeline([["SET", dupKey, "1", "NX", "EX", "120"]]).catch(() => ["OK"])) as (string | null)[];
    if (got === null) return { ok: true, result: "다른 폰에서 이미 받음" };
  }

  // 변경: 같은 이름의 자동 등록 일정(앞뒤 60일)을 지우고 새 시간으로 다시 등록. 없으면 새로 등록 (2026-12-30)
  let moved = "";
  if (p.action === "change") {
    for (const t of p.branch.trainers) {
      const cal = calendarIdOf(t);
      if (!cal) continue;
      const evs = await listEvents(cal, new Date(now.getTime() - 86_400_000), new Date(now.getTime() + 60 * 86_400_000), undefined, { naver: "1" }).catch(() => []);
      for (const e of evs.filter((e) => e.props?.name === p.name)) {
        if (Math.abs(e.start.getTime() - start.getTime()) < 31 * 60_000) { await log({ ...base, trainer: t.name, result: "이미 그 시간에 등록됨" }); return { ok: true, result: "이미 그 시간에 등록됨" }; }
        await deleteEvent(cal, e.id);
        moved = fmtWhen(e.start);
      }
    }
  }

  if (p.action === "new" || p.action === "change") {
    const pool = poolFor(p);
    if (!pool.length) {
      await adminSms(`[온기 네이버] ${p.branch.short} ${when} ${p.name}님 (남성) — 남성 고객 받는 선생님이 설정돼 있지 않아 캘린더에 넣지 못했어요.`);
      await log({ ...base, result: "남성 담당 선생님 없음" });
      return { ok: false, result: "남성 담당 선생님 없음" };
    }
    // 같은 예약이 이미 들어가 있으면 (새 예약 → 확정 알림 두 번) 건너뜀
    for (const t of p.action === "new" ? p.branch.trainers : []) {
      const cal = calendarIdOf(t);
      if (!cal) continue;
      const evs = await listEvents(cal, kstDate(p.date, 0), kstDate(addDays(p.date, 1), 0), undefined, { naver: "1" }).catch(() => []);
      if (evs.some((e) => e.props?.name === p.name && Math.abs(e.start.getTime() - start.getTime()) < 31 * 60_000)) {
        await log({ ...base, trainer: t.name, result: "이미 등록됨" });
        return { ok: true, result: "이미 등록됨" };
      }
    }
    // 빈 선생님 중 그날 일정이 가장 적은 선생님 (남성이면 남성 받는 선생님만, 선릉은 poolFor 순서대로)
    let pick: { trainer: Trainer; start: Date; end: Date } | null = null;
    if (pool.length === p.branch.trainers.length) pick = await pickTrainer(p.branch, p.date, p.hour, undefined, now, 400, -48);
    else for (const t of pool) { pick = await pickTrainer(p.branch, p.date, p.hour, t.id, now, 400, -48); if (pick) break; }
    if (!pick) {
      // 선생님이 이미 직접 캘린더에 넣어 둔 경우 (제목에 이름) → 문자 없이 기록만
      for (const t of p.branch.trainers) {
        const cal = calendarIdOf(t);
        if (!cal) continue;
        const evs = await listEvents(cal, kstDate(p.date, 0), kstDate(addDays(p.date, 1), 0)).catch(() => []);
        if (evs.some((e) => e.summary.includes(p.name) && Math.abs(e.start.getTime() - start.getTime()) < 31 * 60_000)) {
          await log({ ...base, trainer: t.name, result: "이미 캘린더에 있음 (직접 등록)" });
          return { ok: true, result: "이미 캘린더에 있음" };
        }
      }
      await adminSms(`[온기 네이버] ${p.branch.short} ${when} ${p.name}님 첫 방문 예약 — 그 시간에 빈 선생님이 없어 캘린더에 넣지 못했어요. 지점 선생님들께도 알림톡을 보냈어요.`);
      // 2026-12-30 대표: 겹치면 캘린더엔 안 넣고 그 지점 선생님 전원에게 알림톡 → 누가 받을지 정함
      const vars = alimVariables({ type: "new", branch: p.branch, trainer: { ...p.branch.trainers[0], name: "미배정 (자리 겹침, 확인 필요)" }, name: `${p.name}(네이버 첫 방문)`, phone: "", when: start });
      for (const t of p.branch.trainers) { const ph = phoneOf(t); if (ph && ph.length >= 10) await sendAlim(ph, STAFF_TEMPLATES.new ?? ALIMTALK_TEMPLATES.new, vars).catch(() => false); }
      await log({ ...base, result: "빈 선생님 없음 (겹침) · 지점 선생님 전원 알림" });
      return { ok: false, result: "빈 선생님 없음" };
    }
    const cal = calendarIdOf(pick.trainer)!;
    await createEvent(cal, {
      summary: `${p.name} 체험`,
      start: pick.start,
      end: pick.end,
      description: [`[네이버 예약] ${p.product}`, `지점: ${p.branch.name}`, "연락처는 네이버 예약 관리에서 확인해 주세요.", "자동 등록 (스마트플레이스 알림)"].join("\n"),
      kind: "trial",
      phone: "",
      name: p.name,
      branch: p.branch.id,
      extra: { naver: "1" },
      colorId: "6", // 주황(귤색) — 네이버 첫 방문 (2026-12-30 대표)
    });
    await alimtalk({ type: "new", branch: p.branch, trainer: pick.trainer, name: `${p.name}(네이버 첫 방문${moved ? ` · ${moved}에서 변경` : ""})`, phone: "", when: pick.start });
    await log({ ...base, trainer: pick.trainer.name, result: moved ? `캘린더 등록 (${moved} 일정에서 변경)` : "캘린더 등록" });
    return { ok: true, result: `${pick.trainer.name} 선생님 캘린더 등록` };
  }

  if (p.action === "cancel") {
    const from = kstDate(p.date, 0), to = kstDate(addDays(p.date, 1), 0);
    for (const t of p.branch.trainers) {
      const cal = calendarIdOf(t);
      if (!cal) continue;
      const evs = await listEvents(cal, from, to, undefined, { naver: "1" }).catch(() => []);
      const ev = evs.find((e) => e.props?.name === p.name && Math.abs(e.start.getTime() - start.getTime()) < 31 * 60_000);
      if (ev) {
        await deleteEvent(cal, ev.id);
        await alimtalk({ type: "cancel", branch: p.branch, trainer: t, name: `${p.name}(네이버 첫 방문)`, phone: "", when: ev.start });
        await log({ ...base, trainer: t.name, result: "캘린더 삭제" });
        return { ok: true, result: `${t.name} 선생님 캘린더에서 삭제` };
      }
    }
    await adminSms(`[온기 네이버] ${p.branch.short} ${when} ${p.name}님 취소 알림 — 자동 등록된 일정을 못 찾았어요. 캘린더를 직접 확인해 주세요.`);
    await log({ ...base, result: "취소할 일정 못 찾음" });
    return { ok: false, result: "취소할 일정 못 찾음" };
  }

  if (p.action === "other") {
    await log({ ...base, result: "기록만 (처리할 내용 없음)" });
    return { ok: true, result: "기록만" };
  }
  // 변경 알림은 새 시간만 알려줘서 이전 일정을 확실히 찾기 어려움 → 관리자에게 알림만
  await adminSms(`[온기 네이버] ${p.branch.short} ${p.name}님 예약 ${p.action === "change" ? "변경" : "알림"} (${when}). 캘린더를 직접 확인해 주세요.`);
  await log({ ...base, result: "직접 확인 요청" });
  return { ok: true, result: "직접 확인 요청" };
}

