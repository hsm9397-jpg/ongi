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
  care?: "ok" | "ask"; proc?: "ok" | "ask"; phone?: string;
  /** 출석 후 남은 횟수 (횟수권만, 2026-12-30) */
  left?: number;
};
export type Consent = {
  name: string; phone: string; birth?: string; gender?: string; region?: string; paths?: string[]; referrer?: string;
  privacy: true; care: "ok" | "ask"; proc: "ok" | "ask"; terms: boolean; sign: string; branch: string; at: string;
  /** 등록(결제) 때 직원 화면에서 이용 약관 동의한 시각 */
  termsAt?: string;
};

const YEAR = 366 * 24 * 3600;
const demoAtt: AttRow[] = [];

/** 회원별 출석 목록 키 (공유자는 id~공유자) */
const memberKey = (id: string, sharer?: string) => `attm:${sharer ? `${id}~${sharer}` : id}`;
const demoM = new Map<string, { at: string; branch: string }[]>();

export async function recordAttendance(date: string, row: AttRow, member?: { id: string; sharer?: string }) {
  if (process.env.DEMO_MODE === "1") {
    demoAtt.push(row);
    if (member) { const k = memberKey(member.id, member.sharer); demoM.set(k, [...(demoM.get(k) ?? []), { at: row.at, branch: row.branch }]); }
    return true;
  }
  if (!visitsReady()) return false;
  const k = `att:${date}`;
  const cmds: (string | number)[][] = [["HSET", k, `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, JSON.stringify(row)], ["EXPIRE", k, YEAR]];
  if (member) { const mk = memberKey(member.id, member.sharer); cmds.push(["HSET", mk, row.at, row.branch], ["EXPIRE", mk, YEAR]); }
  if (row.kind === "new" && row.phone) cmds.push(["SADD", "cs:index", row.phone]);
  await pipeline(cmds);
  return true;
}

/** 회원 한 명의 출석 기록 (최근 1년) */
export async function readMemberAttendance(id: string, sharer?: string): Promise<{ at: string; branch: string }[]> {
  const k = memberKey(id, sharer);
  if (process.env.DEMO_MODE === "1") return [...(demoM.get(k) ?? [])].reverse();
  if (!visitsReady()) return [];
  const [r] = (await pipeline([["HGETALL", k]])) as (string[] | null)[];
  const out: { at: string; branch: string }[] = [];
  for (let i = 0; r && i < r.length; i += 2) out.push({ at: r[i], branch: r[i + 1] });
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** 여러 날짜 출석 한꺼번에 (월별 내려받기) */
export async function readAttendanceDays(dates: string[]): Promise<AttRow[]> {
  if (process.env.DEMO_MODE === "1") return demoAtt.filter((r) => dates.includes(r.at.slice(0, 10)));
  if (!visitsReady() || !dates.length) return [];
  const res = (await pipeline(dates.map((d) => ["HVALS", `att:${d}`]))) as (string[] | null)[];
  return res.flatMap((r) => (r ?? []).flatMap((s) => { try { return [JSON.parse(s) as AttRow]; } catch { return []; } })).sort((a, b) => a.at.localeCompare(b.at));
}

/** 신규 동의서 전체 (1년 지나 지워진 건 목록에서도 뺌) */
export async function readConsents(): Promise<Consent[]> {
  if (process.env.DEMO_MODE === "1") return demoCs;
  if (!visitsReady()) return [];
  const [phones] = (await pipeline([["SMEMBERS", "cs:index"]])) as (string[] | null)[];
  if (!phones?.length) return [];
  const [vals] = (await pipeline([["MGET", ...phones.map((p) => `cs:${p}`)]])) as (string | null)[][];
  const gone = phones.filter((_, i) => !vals[i]);
  if (gone.length) await pipeline([["SREM", "cs:index", ...gone]]).catch(() => null);
  return vals.flatMap((v) => { try { return v ? [JSON.parse(v) as Consent] : []; } catch { return []; } }).sort((a, b) => b.at.localeCompare(a.at));
}

export async function readAttendance(date: string): Promise<AttRow[]> {
  const rows = process.env.DEMO_MODE === "1"
    ? demoAtt.filter((r) => r.at.startsWith(date))
    : !visitsReady() ? [] : ((await pipeline([["HVALS", `att:${date}`]]))[0] as string[] | null ?? []).flatMap((s) => { try { return [JSON.parse(s) as AttRow]; } catch { return []; } });
  return rows.sort((a, b) => a.at.localeCompare(b.at));
}

const demoCs: Consent[] = [];
/** 등록(결제) 때 직원 화면에서 받은 이용 약관 동의. 해시 rterms(연락처 → 기록, 1년). 첫 방문 동의서(cs:{연락처})가 있으면 거기에도 표시 */
export type RegTerms = { name: string; phone: string; branch: string; at: string };
const demoRt: RegTerms[] = [];
export async function saveRegTerms(r: RegTerms) {
  if (process.env.DEMO_MODE === "1") { demoRt.unshift(r); const c = demoCs.find((x) => x.phone === r.phone); if (c) { c.terms = true; c.termsAt = r.at; } return true; }
  if (!visitsReady()) return false;
  const [raw] = (await pipeline([["GET", `cs:${r.phone}`]])) as (string | null)[];
  const cmds: (string | number)[][] = [["HSET", "rterms", r.phone, JSON.stringify(r)], ["EXPIRE", "rterms", YEAR]];
  if (raw) cmds.push(["SET", `cs:${r.phone}`, JSON.stringify({ ...(JSON.parse(raw) as Consent), terms: true, termsAt: r.at }), "EX", YEAR]);
  await pipeline(cmds);
  return true;
}
export async function readRegTerms(): Promise<RegTerms[]> {
  if (process.env.DEMO_MODE === "1") return demoRt;
  if (!visitsReady()) return [];
  const [flat] = (await pipeline([["HGETALL", "rterms"]])) as (string[] | null)[];
  const out: RegTerms[] = [];
  for (let i = 1; i < (flat ?? []).length; i += 2) { try { out.push(JSON.parse(flat![i])); } catch { /* skip */ } }
  return out.sort((x, y) => y.at.localeCompare(x.at));
}

export async function saveConsent(c: Consent) {
  if (process.env.DEMO_MODE === "1") { demoCs.unshift(c); return true; }
  if (!visitsReady()) return false;
  await pipeline([["SET", `cs:${c.phone}`, JSON.stringify(c), "EX", YEAR]]);
  return true;
}

/** 뒷번호로 전체 유효 회원(공유자 포함) 찾기 — 담당 선생님을 고르지 않는다 */
/** 이 지점 회원인지: 담당 선생님(trainer, 없으면 group)이 이 지점 선생님. 담당이 없는 금액권 회원은 어느 지점이든 허용 (2026-12-29 대표) */
export function belongsTo(m: { trainer?: string; group: string }, trainerNames: string[]): boolean {
  const t = m.trainer ?? m.group;
  if (!t || t === "미지정" || t === "금액권") return true;
  return trainerNames.includes(t);
}

export async function findAnyByLast4(last4: string): Promise<(ValidMember & { sharerOf?: string })[]> {
  const list = (await validMembers()) ?? [];
  const shared = list.flatMap((m) => (m.sharers ?? []).filter((x) => x.last4 === last4).map((x) => ({ ...m, name: x.name, sharerOf: m.name, ...(x.trainer ? { trainer: x.trainer } : {}) })));
  const owners = process.env.DEMO_MODE === "1"
    ? (last4 === "1234" ? list.slice(0, 1) : [])
    : await namesByLast4(last4).then((hits) => list.filter((m) => hits.has(m.name)));
  const seen = new Set<string>();
  return [...owners, ...shared].filter((m) => (seen.has(m.id + m.name) ? false : (seen.add(m.id + m.name), true)));
}

/** 노션 자동 입력 결과 기록 (직원 화면에서 확인, 최근 200건) */
export async function logAutoVisit(name: string, reason: string, ok: boolean) {
  if (process.env.DEMO_MODE === "1" || !visitsReady()) return;
  await pipeline([["LPUSH", "avlog", JSON.stringify({ at: new Date().toISOString(), name, reason, ok })], ["LTRIM", "avlog", 0, 199]]).catch(() => null);
}
export async function readAutoVisitLog(): Promise<{ at: string; name: string; reason: string; ok: boolean }[]> {
  if (process.env.DEMO_MODE === "1" || !visitsReady()) return [];
  const [r] = (await pipeline([["LRANGE", "avlog", 0, 99]])) as (string[] | null)[];
  return (r ?? []).flatMap((s) => { try { return [JSON.parse(s)]; } catch { return []; } });
}
