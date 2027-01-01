import { pipeline } from "./visits";
import { adminSms } from "./notify";

/** 2027-01-01 대표: 네이버 간편예약관리 자동 맞추기(대표 노트북 Tampermonkey)가 살아 있는지.
 *  스크립트가 자동 확인할 때마다 beat → Redis 해시 nvbeat {업체번호: JSON}. 1시간 넘게 없으면 관리자 문자 1번. */
export type Beat = { biz: string; branch: string; at: string; ok: boolean; msg: string; alerted?: boolean; failSince?: string };
const KEY = "nvbeat";
const STALE_MIN = 60;

export async function saveBeat(b: Omit<Beat, "alerted" | "failSince">) {
  const prev = (await readBeats()).find((x) => x.biz === b.biz);
  // 멈췄다가 다시 살아나면 알림 표시 지우고 한 번 알려 줌
  if (prev?.alerted && b.ok) await adminSms(`[온기 네이버 맞추기] ${b.branch} 다시 작동해요.`).catch(() => null);
  const failSince = b.ok ? undefined : prev?.failSince ?? b.at;
  await pipeline([["HSET", KEY, b.biz, JSON.stringify({ ...b, failSince, alerted: b.ok ? false : !!prev?.alerted })]]);
}

export async function readBeats(): Promise<Beat[]> {
  const [raw] = (await pipeline([["HGETALL", KEY]]).catch(() => [null])) as (string[] | null)[];
  const out: Beat[] = [];
  for (let i = 0; raw && i < raw.length; i += 2) { try { out.push(JSON.parse(raw[i + 1])); } catch {} }
  return out.sort((a, b) => a.branch.localeCompare(b.branch));
}

/** 10분 크론에서: 1시간 넘게 신호 없거나, 마지막 확인이 30분 넘게 오류면 문자 (멈출 때마다 1번) */
export async function checkBeats(now = Date.now()) {
  const stale: string[] = [];
  for (const b of await readBeats()) {
    if (b.alerted) continue;
    const age = (now - Date.parse(b.at)) / 60_000;
    const failMin = b.failSince ? (now - Date.parse(b.failSince)) / 60_000 : 0;
    const bad = age > STALE_MIN ? `${Math.round(age)}분째 신호 없음` : failMin > 30 ? `${Math.round(failMin)}분째 오류` : null;
    if (!bad) continue;
    stale.push(`${b.branch}: ${bad}${b.ok ? "" : ` (마지막 오류: ${b.msg.slice(0, 40)})`}`);
    await pipeline([["HSET", KEY, b.biz, JSON.stringify({ ...b, alerted: true })]]);
  }
  if (stale.length) await adminSms(`[온기 네이버 맞추기] 자동이 멈춘 것 같아요. 노트북·Chrome·네이버 로그인을 확인해 주세요.\n${stale.join("\n")}`).catch(() => null);
  return stale;
}
