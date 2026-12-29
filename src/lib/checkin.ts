// 매장 태블릿 출석 (2026-12-29 대표): 회원은 뒷번호로 출석, 신규 고객은 사전 동의서 + 이용 약관 동의 후 출석.
// Redis: att:{날짜} 해시(칸=시각-난수, 값=출석 한 줄), cs:{연락처} 사전 동의서 (마지막 방문일로부터 1년 보관)
import { namesByLast4, validMembers, type ValidMember } from "./members";
import crypto from "node:crypto";
import { pipeline, visitsReady } from "./visits";

// 태블릿 등록 열쇠: 처음 지점 고를 때 직원 비밀번호 1번 → 그 기기에 저장, 이후 로그인 없음.
// 공개 주소에서 뒷번호만으로 회원 실명을 알아내지 못하게 하려는 것 (2026-12-29)
const kkey = () => crypto.createHash("sha256").update("kiosk|" + (process.env.MANAGE_SECRET || process.env.GOOGLE_SERVICE_ACCOUNT_KEY || "ongi-demo")).digest();
export const kioskToken = (branch: string) => `${branch}.${crypto.createHmac("sha256", kkey()).update(branch).digest("base64url").slice(0, 22)}`;
export function readKioskToken(t: unknown): string | null {
  if (typeof t !== "string") return null;
  const [b] = t.split(".");
  const want = kioskToken(b);
  return t.length === want.length && crypto.timingSafeEqual(Buffer.from(t), Buffer.from(want)) ? b : null;
}

export type AttRow = {
  at: string; branch: string; name: string; kind: "member" | "new";
  sharer?: string; trainer?: string; terms?: "already" | "now";
  care?: "ok" | "ask"; proc?: "ok" | "ask";
};
export type Consent = {
  name: string; phone: string; birth?: string; gender?: string; region?: string; paths?: string[]; referrer?: string;
  privacy: true; care: "ok" | "ask"; proc: "ok" | "ask"; terms: true; sign: string; branch: string; at: string;
};

const YEAR = 366 * 24 * 3600;
const demoAtt: AttRow[] = [];

export async function recordAttendance(date: string, row: AttRow) {
  if (process.env.DEMO_MODE === "1") { demoAtt.push(row); return true; }
  if (!visitsReady()) return false;
  const k = `att:${date}`;
  await pipeline([["HSET", k, `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, JSON.stringify(row)], ["EXPIRE", k, YEAR]]);
  return true;
}

export async function readAttendance(date: string): Promise<AttRow[]> {
  const rows = process.env.DEMO_MODE === "1"
    ? demoAtt.filter((r) => r.at.startsWith(date))
    : !visitsReady() ? [] : ((await pipeline([["HVALS", `att:${date}`]]))[0] as string[] | null ?? []).flatMap((s) => { try { return [JSON.parse(s) as AttRow]; } catch { return []; } });
  return rows.sort((a, b) => a.at.localeCompare(b.at));
}

export async function saveConsent(c: Consent) {
  if (process.env.DEMO_MODE === "1" || !visitsReady()) return process.env.DEMO_MODE === "1";
  await pipeline([["SET", `cs:${c.phone}`, JSON.stringify(c), "EX", YEAR]]);
  return true;
}

/** 뒷번호로 전체 유효 회원(공유자 포함) 찾기 — 담당 선생님을 고르지 않는다 */
export async function findAnyByLast4(last4: string): Promise<(ValidMember & { sharerOf?: string })[]> {
  const list = (await validMembers()) ?? [];
  const shared = list.flatMap((m) => (m.sharers ?? []).filter((x) => x.last4 === last4).map((x) => ({ ...m, name: x.name, sharerOf: m.name })));
  const owners = process.env.DEMO_MODE === "1"
    ? (last4 === "1234" ? list.slice(0, 1) : [])
    : await namesByLast4(last4).then((hits) => list.filter((m) => hits.has(m.name)));
  const seen = new Set<string>();
  return [...owners, ...shared].filter((m) => (seen.has(m.id + m.name) ? false : (seen.add(m.id + m.name), true)));
}
