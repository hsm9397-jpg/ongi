// 유효 회원 = '근막이완 회원 통합 리스트'와 '금액권(멤버쉽) 회원 리스트'에 있는 회원.
// 지점별 회원현황(누적) DB에만 있는 회원은 만료 회원으로 본다. (2026-11-06 대표 결정)
import crypto from "node:crypto";
import { BRANCHES, memberDbIdsOf } from "@/config/branches";
import { findMember, normName, notion, plainText, schemaOf } from "./notion";

type Prop = { type: string; [k: string]: unknown };
type Page = { id: string; url: string; public_url?: string | null; properties: Record<string, Prop> };

export type ValidMember = { id: string; name: string; group: string; url: string; sharers?: Sharer[]; sharerOf?: string; trainer?: string; plain?: boolean; linked?: string[] };
export type Sharer = { name: string; last4: string; trainer?: string };

/** 금액권 '공유자' 칸: "김은수3509, 현재상1209"처럼 이름+뒷번호 4자리.
 *  뒤에 담당 선생님 이름을 붙이면 그 선생님 일정으로 예약 (예: "장미림6692 황사라", "정인6349(배태성)") */
function parseSharers(text: string): Sharer[] {
  const out: Sharer[] = [];
  const trainers = [...new Set(BRANCHES.flatMap((b) => b.trainers.map((t) => t.name)))];
  for (const m of text.matchAll(/([가-힣A-Za-z]{2,})\s*\(?\s*(?:\d{3}-?\d{3,4}-?)?(\d{4})\)?/g)) {
    const after = text.slice((m.index ?? 0) + m[0].length).replace(/^[\s(:\/-]*(담당)?[\s:]*/, "");
    const trainer = trainers.find((t) => after.startsWith(t));
    out.push({ name: normName(m[1]), last4: m[2], ...(trainer ? { trainer } : {}) });
  }
  return out;
}

// 유효 회원 DB 목록. "DB아이디:담당" 형식이면 담당 칸이 없는 DB의 기본 담당으로 씀
// (현승민 PT 회원 리스트는 담당 칸이 없어서 기본 담당을 현승민으로, 2026-11-26)
// 끝에 ":plain"이면 이 DB 회원 예약은 캘린더 제목에 " PT"/" 근막"을 붙이지 않고 이름만 (대표 요청)
const PT_DB = "30546121f76580d89603e1f561b188a3:현승민:plain";
const VALID_DBS = () =>
  [...new Set([...(process.env.NOTION_VALID_DBS || "fcb46121f765830ea8d501a3a6eb51ee,32946121f765801a8bf9c58f847716c9").split(","), PT_DB])]
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const [id, group, flag] = s.split(":");
      return { id: id.trim(), group: group?.trim() || undefined, plain: flag?.trim() === "plain" };
    });

/** 한 줄에 여러 명("김선우/송경아", "강혜정 고희영")이면 각자 이름으로 */
function splitNames(raw: string): string[] {
  const base = raw.replace(/\(.*?\)/g, "").replace(/(회원님|회원|님)\s*$/, "").trim();
  const parts = base.split(/[\/,·\s]+/).map((x) => normName(x)).filter(Boolean);
  if (parts.length > 1 && parts.every((x) => /^[가-힣]{2,4}$/.test(x))) return parts;
  const one = normName(raw);
  return one ? [one] : [];
}

const PUBLIC_SITE = () => process.env.NOTION_PUBLIC_SITE || "https://tabby-character-dd3.notion.site";

const DEMO: ValidMember[] = [
  { id: "demo1", name: "김온기", group: "현승민", url: "https://www.notion.so" },
  { id: "demo2", name: "이경신", group: "현승민", url: "https://www.notion.so" },
  { id: "demo3", name: "박선영", group: "황사라", url: "https://www.notion.so" },
  { id: "demo4", name: "조은비", group: "금액권", url: "https://www.notion.so", sharers: [{ name: "조은솔", last4: "5678" }] },
];

let cache: { at: number; list: ValidMember[] } | null = null;

/** 유효 회원 전체 (5분 캐시). 노션 연결이 안 돼 있으면 null */
export async function validMembers(): Promise<ValidMember[] | null> {
  if (process.env.DEMO_MODE === "1") return DEMO;
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.list;
  try {
    const list: ValidMember[] = [];
    let okDbs = 0;
    for (const { id: db, group: dbGroup, plain } of VALID_DBS()) {
      let cursor: string | undefined;
      // DB 하나가 연결 안 돼 있어도 나머지는 읽는다
      try {
      do {
        const r = await notion<{ results: Page[]; has_more: boolean; next_cursor: string | null }>(`/databases/${db}/query`, {
          method: "POST",
          body: JSON.stringify({ page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }),
        });
        for (const p of r.results) {
          const title = Object.values(p.properties).find((x) => x.type === "title");
          const rawTitle = plainText(title);
          const names = splitNames(rawTitle);
          if (!names.length || rawTitle.includes("복사용")) continue;
          const sel = Object.entries(p.properties).find(([k, x]) => k.includes("담당") && x.type === "select")?.[1];
          const group = sel ? ((sel.select as { name?: string } | null)?.name ?? "") : dbGroup ?? "금액권";
          const id = p.id.replace(/-/g, "");
          const shareProp = Object.entries(p.properties).find(([k]) => k.includes("공유자"))?.[1];
          // 횟수권 공유: '메모' 칸에 "공유: 김은수3509, 현재상1209"처럼 '공유' 뒤에 적은 이름+뒷번호 (2026-11-13)
          const memoProp = Object.entries(p.properties).find(([k]) => k === "메모")?.[1];
          const memoShare = memoProp ? plainText(memoProp).split(/공유자?\s*[:：]?/).slice(1).join(" ") : "";
          const sharers = [...(shareProp ? parseSharers(plainText(shareProp)) : []), ...(memoShare ? parseSharers(memoShare) : [])];
          // 금액권 회원 담당: '메모' 칸에 "담당 황사라"처럼 적으면 그 선생님 버튼으로 로그인하고 그 선생님 일정이 열림 (2026-11-23)
          const memoText = memoProp ? plainText(memoProp) : "";
          const trainerNames = [...new Set(BRANCHES.flatMap((b) => b.trainers.map((t) => t.name)))];
          const tm = !sel ? memoText.match(/담당\s*(?:선생님)?\s*[:：]?\s*([가-힣]{2,4})/) : null;
          const trainer = tm && trainerNames.includes(tm[1]) ? tm[1] : undefined;
          // 회차 공유(각자 노션 페이지): '메모' 칸에 "회차공유: 홍길동"처럼 적으면 두 회원의 등록·방문 기록을 합쳐 잔여 회차를 셈 (2026-12-09)
          const lm = memoText.match(/회차\s*공유\s*[:：]?\s*([가-힣][가-힣,\/\s]*)/);
          const linked = lm ? lm[1].split(/[,\/\s]+/).map((x) => normName(x)).filter((x) => /^[가-힣]{2,4}$/.test(x)) : [];
          // 한 줄에 "김선우/송경아"처럼 여러 명을 적은 회원권(가족 등)은 각자 이름으로 로그인·예약되게 나눔 (2026-11-23)
          for (const one of names) {
            list.push({ id, name: one, group: group || "미지정", url: p.public_url || `${PUBLIC_SITE()}/${id}`, ...(sharers.length ? { sharers } : {}), ...(trainer ? { trainer } : {}), ...(plain ? { plain } : {}), ...(linked.length ? { linked } : {}) });
          }
        }
        cursor = r.has_more ? r.next_cursor ?? undefined : undefined;
      } while (cursor);
      okDbs++;
      } catch (e) {
        console.error("validMembers db", db, e);
      }
    }
    if (!okDbs) throw new Error("no member db readable");
    cache = { at: Date.now(), list };
    return list;
  } catch (e) {
    console.error("validMembers", e);
    return null;
  }
}

/** 예약할 때: 유효 회원인지. 확인할 수 없으면(노션 연결 전) 막지 않는다. */
export async function isValidName(name: string): Promise<boolean> {
  const list = await validMembers();
  if (!list) return true;
  const n = normName(name);
  return list.some((m) => m.name === n || m.sharers?.some((x) => x.name === n));
}

/** 공유자로 등록된 뒷번호인지 (회원권 주인 이름 + 공유자 뒷번호) */
export async function isSharerOf(ownerName: string, last4: string): Promise<boolean> {
  const n = normName(ownerName);
  return ((await validMembers()) ?? []).some((m) => m.name === n && (m.sharers ?? []).some((x) => x.last4 === last4));
}

/** 이 이름 + 뒷번호가 지점 누적 회원 DB에 있는지 */
export async function phoneMatches(name: string, last4: string): Promise<boolean> {
  if (process.env.DEMO_MODE === "1") return last4 === "1234";
  for (const b of BRANCHES.filter((b) => b.open || b.hidden)) {
    const ids = memberDbIdsOf(b);
    if (ids.length && (await findMember(ids, name, last4)).length) return true;
  }
  return false;
}

export function mask(name: string): string {
  const c = [...name];
  if (c.length <= 1) return name;
  if (c.length === 2) return c[0] + "*";
  return c[0] + "*".repeat(c.length - 2) + c[c.length - 1];
}

/** 여러 명을 가린 이름으로 보여줄 때, 가린 결과가 겹치면 겹치는 사람만 가운데 글자를 보여준다 */
export function maskAll(names: string[]): string[] {
  const m = names.map(mask);
  return names.map((n, i) => (m.filter((x) => x === m[i]).length > 1 ? n : m[i]));
}

// 한 번 확인한 기기를 기억하기 위한 서명값
const key = () =>
  crypto.createHash("sha256").update("member|" + (process.env.MANAGE_SECRET || process.env.GOOGLE_SERVICE_ACCOUNT_KEY || "ongi-demo")).digest();
const sig = (s: string) => crypto.createHmac("sha256", key()).update(s).digest("base64url").slice(0, 22);
// 공유자가 로그인하면 열쇠에 공유자 이름도 함께 담는다 ("페이지id~공유자")
export const memberToken = (id: string, sharer?: string) => {
  const raw = sharer ? `${id}~${Buffer.from(sharer, "utf8").toString("base64url")}` : id;
  return `${raw}.${sig(raw)}`;
};
function readRaw(t: unknown): string | null {
  if (typeof t !== "string") return null;
  const [raw, s] = t.split(".");
  if (!raw || !s) return null;
  const e = sig(raw);
  return s.length === e.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(e)) ? raw : null;
}
export function readMemberToken(t: unknown): string | null {
  return readRaw(t)?.split("~")[0] ?? null;
}
/** 공유자로 로그인한 열쇠면 공유자 이름 */
export function readMemberSharer(t: unknown): string | null {
  const as = readRaw(t)?.split("~")[1];
  return as ? Buffer.from(as, "base64url").toString("utf8") : null;
}

/** who 서명값 안의 "주인|공유자" → 회원권 주인 이름, 공유자 이름 */
export function splitWho(s: string | null | undefined): { name: string; sharer?: string } {
  const [name, sharer] = (s ?? "").split("|");
  return sharer ? { name, sharer } : { name };
}

/** 공유자 이름 + 뒷번호 → 회원권 주인 이름 (없으면 null) */
export async function ownerOfSharer(sharer: string, last4: string): Promise<string | null> {
  const n = normName(sharer);
  return ((await validMembers()) ?? []).find((m) => (m.sharers ?? []).some((x) => x.name === n && x.last4 === last4))?.name ?? null;
}

// 이름을 화면에 그대로 보내지 않고 서명값으로 주고받기 위한 토큰
export const nameToken = (name: string) => {
  const id = Buffer.from(name, "utf8").toString("base64url");
  return `${id}.${sig("n|" + id)}`;
};
export function readNameToken(t: unknown): string | null {
  if (typeof t !== "string") return null;
  const [id, s] = t.split(".");
  if (!id || !s) return null;
  const e = sig("n|" + id);
  if (s.length !== e.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(e))) return null;
  return Buffer.from(id, "base64url").toString("utf8");
}

// 지점 누적 회원 DB 전체의 '이름·연락처·DB' 목록 (5분 캐시)
type Entry = { name: string; phone: string; dbId: string };
let phoneCache: { at: number; list: Entry[] } | null = null;
async function phoneBook(): Promise<Entry[]> {
  if (process.env.DEMO_MODE === "1") return [{ name: "김온기", phone: "01012341234", dbId: "demo" }];
  if (phoneCache && Date.now() - phoneCache.at < 5 * 60_000) return phoneCache.list;
  const list: Entry[] = [];
  const ids = new Set<string>();
  for (const b of BRANCHES) for (const id of memberDbIdsOf(b)) ids.add(id);
  for (const db of ids) {
    const { titleProp, phoneProp } = await schemaOf(db);
    let cursor: string | undefined;
    do {
      const r = await notion<{ results: Page[]; has_more: boolean; next_cursor: string | null }>(`/databases/${db}/query`, {
        method: "POST",
        body: JSON.stringify({ page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }),
      });
      for (const p of r.results) {
        const title = plainText(p.properties[titleProp]);
        const raw = phoneProp ? plainText(p.properties[phoneProp]) : "";
        // 2:1 회원처럼 번호가 둘이면 "010-1111-2222, 010-3333-4444"로 적어도 각각 읽는다
        const phones = (raw.match(/\d[\d-\s]{8,}\d/g) ?? []).map((x) => x.replace(/\D/g, "")).filter((x) => x.length >= 10 && x.length <= 11);
        if (!phones.length) phones.push(raw.replace(/\D/g, "") || title.replace(/\D/g, ""));
        const n = normName(title);
        for (const phone of phones) {
          if (!n || phone.length < 4) continue;
          list.push({ name: n, phone, dbId: db });
        }
      }
      cursor = r.has_more ? r.next_cursor ?? undefined : undefined;
    } while (cursor);
  }
  phoneCache = { at: Date.now(), list };
  return list;
}

/** 누적 회원 DB에서 뒷번호가 일치하는 회원: 이름 → 그 회원이 있는 DB들 */
export async function namesByLast4(last4: string): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>();
  for (const e of await phoneBook()) {
    if (!e.phone.endsWith(last4)) continue;
    out.set(e.name, (out.get(e.name) ?? new Set()).add(e.dbId));
  }
  return out;
}

/** 담당 선생님(또는 금액권) 회원 중 뒷번호가 일치하는 회원 */
export async function findByLast4(group: string, last4: string): Promise<ValidMember[]> {
  const found = await findByLast4Once(group, last4);
  // 방금 노션에 추가한 회원은 5분 캐시에 없을 수 있어, 못 찾으면 30초 넘은 캐시는 버리고 한 번 더 찾는다
  if (found.length || process.env.DEMO_MODE === "1") return found;
  const old = (c: { at: number } | null) => !c || Date.now() - c.at > 30_000;
  if (!old(cache) && !old(phoneCache)) return found;
  cache = null;
  phoneCache = null;
  return findByLast4Once(group, last4);
}

async function findByLast4Once(group: string, last4: string): Promise<ValidMember[]> {
  const list = (await validMembers()) ?? [];
  const inGroup = list.filter((m) => m.group === group || m.trainer === group);
  // 금액권 공유자: 공유자 칸에 적힌 뒷번호로 들어오면 결제한 회원의 페이지를 함께 연다 (이름은 공유자 이름으로 표시)
  const shared = inGroup.flatMap((m) => (m.sharers ?? []).filter((x) => x.last4 === last4).map((x) => ({ ...m, name: x.name, sharerOf: m.name })));
  if (process.env.DEMO_MODE === "1") return [...(last4 === "1234" ? inGroup.slice(0, 1) : []), ...shared];
  const hits = await namesByLast4(last4);
  const mine = [...inGroup.filter((m) => hits.has(m.name)), ...shared];
  if (mine.length) return mine;
  // 고른 담당(또는 금액권)에서 못 찾으면 전체 유효 회원에서 같은 이름+뒷번호를 찾는다
  // (예: 금액권 회원이 담당 선생님 버튼을 누른 경우, 담당이 바뀐 경우)
  const seen = new Set<string>();
  // 다른 선생님 회원은 뒷번호가 같아도 열지 않는다 (뒷번호만 같은 다른 회원 페이지가 열리는 문제, 2026-11-23)
  const all = [
    ...list.filter((m) => m.group === "금액권" && hits.has(m.name)),
    ...list.flatMap((m) => (m.sharers ?? []).filter((x) => x.last4 === last4).map((x) => ({ ...m, name: x.name, sharerOf: m.name }))),
  ];
  return all.filter((m) => (seen.has(m.id + m.name) ? false : (seen.add(m.id + m.name), true)));
}

/** 회원 알림톡용: 이름 + 뒷번호로 누적 회원 DB의 전체 연락처를 찾는다 (없으면 빈 값) */
export async function fullPhoneOf(name: string, last4: string): Promise<string> {
  if (process.env.DEMO_MODE === "1") return "";
  const n = normName(name);
  try {
    const hit = (await phoneBook()).find((e) => e.name === n && e.phone.endsWith(last4))?.phone;
    if (hit) return hit;
    // 방금 등록한 회원은 5분 캐시에 없을 수 있어 한 번 새로 읽는다
    phoneCache = null;
    const again = (await phoneBook()).find((e) => e.name === n && e.phone.endsWith(last4))?.phone;
    if (again) return again;
    // 공유자가 예약한 경우: 일정은 회원권 주인 이름이지만 번호는 공유자 것 → 공유자 이름+뒷번호로 찾는다
    const sharer = ((await validMembers()) ?? []).find((m) => m.name === n)?.sharers?.find((x) => x.last4 === last4);
    return sharer ? (await phoneBook()).find((e) => e.name === sharer.name && e.phone.endsWith(last4))?.phone ?? "" : "";
  } catch {
    return "";
  }
}

/** 리마인드용: 이름(+뒷번호)으로 누적 회원 DB에서 찾은 서로 다른 전체 연락처들 */
export async function phonesFor(name: string, last4?: string): Promise<string[]> {
  const n = normName(name);
  let list = (await phoneBook()).filter((e) => e.name === n && (!last4 || e.phone.endsWith(last4)));
  if (!list.length && phoneCache && Date.now() - phoneCache.at > 60_000) {
    phoneCache = null;
    list = (await phoneBook()).filter((e) => e.name === n && (!last4 || e.phone.endsWith(last4)));
  }
  if (!list.length && last4) {
    // 공유자가 홈페이지로 예약한 일정: 주인 이름 + 공유자 뒷번호
    const sharer = ((await validMembers()) ?? []).find((m) => m.name === n)?.sharers?.find((x) => x.last4 === last4);
    if (sharer) list = (await phoneBook()).filter((e) => e.name === sharer.name && e.phone.endsWith(last4));
  }
  return [...new Set(list.map((e) => e.phone))];
}

/** 회차를 함께 쓰는 회원들 (본인 포함). 어느 한쪽 메모에만 "회차공유: 이름"이 있어도 양쪽이 묶임 */
export async function linkedGroup(name: string, id: string): Promise<{ name: string; id: string }[]> {
  const n = normName(name);
  const list = ((await validMembers()) ?? []).filter((m) => m.group !== "금액권");
  const me = list.find((m) => m.id === id && m.name === n);
  const names = new Set<string>([n, ...(me?.linked ?? [])]);
  for (const m of list) if (m.linked?.includes(n)) names.add(m.name);
  const out = [{ name: n, id }];
  for (const other of names) {
    if (other === n) continue;
    const hit = list.find((m) => m.name === other);
    if (hit && !out.some((x) => x.id === hit.id && x.name === hit.name)) out.push({ name: hit.name, id: hit.id });
  }
  return out;
}
