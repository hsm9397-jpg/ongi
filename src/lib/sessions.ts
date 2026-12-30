// 회차권 잔여 횟수 계산 (2026-11-07 대표 규칙)
// - 지점 매출 현황 DB에서 회원의 등록 이력(날짜 + 프로그램 회수)을 찾는다. 체험·PT는 제외.
// - 회원 페이지의 '방문 기록' DB에서 회차 숫자를 읽는다. '체험', '리뷰' 등 숫자가 아닌 회차는 세지 않는다.
// - 회원권을 다 쓰면 회차를 1부터 다시 적는다. 그래서 마지막 '1' 이후의 최대 회차가 현재 회원권의 사용 횟수.
// - 마지막 '1' 날짜 이전(같은 날 포함) 마지막 등록 = 지금 쓰는 회원권, 그 뒤 등록분은 아직 시작 전이라 통째로 남는다.
import { normName, notion, plainText, schemaOf } from "./notion";
import { linkedGroup } from "./members";

type Prop = { type: string; [k: string]: unknown };
type Row = { id: string; properties: Record<string, Prop> };
type Block = { id: string; type: string; has_children?: boolean; child_database?: { title: string } };

const SALES_DBS = () =>
  (process.env.NOTION_SALES_DBS ||
    "28346121f7658009936ef563ffe67ab9,3c646121f76580a4a078fe1e650b3b7b,34f46121f76580889991f2be9c2e1b95,25c1832e36d34eb0800f3a5e3d61e521")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export type Reg = { date: string; total: number };
export type Visit = { date: string; n: number };

const dateOf = (p?: Prop) => ((p?.date as { start?: string } | null)?.start ?? "").slice(0, 10);

/** "10회", "근막이완10회(1주년)" → 10. 체험·PT·숫자 없음 → null */
export function totalOf(program: string): number | null {
  if (/체험|PT/i.test(program)) return null;
  const m = program.match(/(\d+)\s*회/);
  return m ? Number(m[1]) : null;
}

const programCache = new Map<string, string>();
async function programTitle(pageId: string): Promise<string> {
  const hit = programCache.get(pageId);
  if (hit !== undefined) return hit;
  const p = await notion<Row>(`/pages/${pageId}`);
  const t = plainText(Object.values(p.properties).find((x) => x.type === "title"));
  programCache.set(pageId, t);
  return t;
}

export type HistoryRow = { date: string; program: string; branch: string; total: number | null };

const BRANCH_OF: Record<string, string> = {
  "28346121f7658009936ef563ffe67ab9": "온기 PT&근막이완 (잠원동 1호점)",
  "3c646121f76580a4a078fe1e650b3b7b": "온기 근막이완 (잠원동 2호점)",
  "34f46121f76580889991f2be9c2e1b95": "신반포스퀘어점",
  "25c1832e36d34eb0800f3a5e3d61e521": "선릉점",
};

async function historyIn(db: string, name: string): Promise<HistoryRow[]> {
  const out: HistoryRow[] = [];
  const { titleProp } = await schemaOf(db);
  const r = await notion<{ results: Row[] }>(`/databases/${db}/query`, {
    method: "POST",
    body: JSON.stringify({ filter: { property: titleProp, title: { contains: name.slice(0, 10) } }, page_size: 100 }),
  });
  await Promise.all(
    r.results.map(async (row) => {
      if (normName(plainText(row.properties[titleProp])) !== name) return;
      const props = Object.entries(row.properties);
      const date = dateOf(props.find(([, p]) => p.type === "date")?.[1]);
      const rel = props.find(([n, p]) => p.type === "relation" && (n.includes("서비스") || n.includes("프로그램")))?.[1];
      const ids = ((rel?.relation as { id: string }[]) ?? []).map((x) => x.id);
      if (!date || !ids.length) return;
      const program = await programTitle(ids[0]);
      out.push({ date, program, branch: BRANCH_OF[db] ?? "", total: totalOf(program) });
    })
  );
  return out;
}

/** 등록 이력 전체 (체험·PT 포함, 날짜순) */
export async function historyOf(name: string): Promise<HistoryRow[]> {
  if (process.env.DEMO_MODE === "1") return [{ date: "2026-07-10", program: "체험(7)", branch: "신반포스퀘어점", total: null }, { date: "2026-07-10", program: "10회", branch: "신반포스퀘어점", total: 10 }];
  const all = (await Promise.all(SALES_DBS().map((db) => historyIn(db, name)))).flat();
  return all.sort((a, b) => a.date.localeCompare(b.date));
}

async function registrations(name: string): Promise<Reg[]> {
  return (await historyOf(name)).filter((h) => h.total).map((h) => ({ date: h.date, total: h.total! }));
}

/** 회원 페이지 안의 '방문 기록' DB (최상위 또는 칸 나누기 안) */
async function visitDb(pageId: string): Promise<string | null> {
  const kids = async (id: string) => (await notion<{ results: Block[] }>(`/blocks/${id}/children?page_size=100`)).results;
  const top = await kids(pageId);
  const find = (bs: Block[]) => bs.find((b) => b.type === "child_database" && (b.child_database?.title ?? "").includes("방문"));
  let hit = find(top);
  if (hit) return hit.id;
  for (const cl of top.filter((b) => b.type === "column_list")) {
    for (const col of await kids(cl.id)) {
      hit = find(await kids(col.id));
      if (hit) return hit.id;
    }
  }
  return null;
}

export async function visits(pageId: string): Promise<Visit[]> {
  const db = await visitDb(pageId);
  if (!db) return [];
  const out: Visit[] = [];
  let cursor: string | undefined;
  do {
    const r = await notion<{ results: Row[]; has_more: boolean; next_cursor: string | null }>(`/databases/${db}/query`, {
      method: "POST",
      body: JSON.stringify({ page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }),
    });
    for (const row of r.results) {
      const raw = plainText(row.properties["회차"]).trim();
      if (!/^\d+$/.test(raw)) continue; // 체험, 리뷰 등은 세지 않음
      const date = dateOf(Object.values(row.properties).find((p) => p.type === "date"));
      if (date) out.push({ date, n: Number(raw) });
    }
    cursor = r.has_more ? r.next_cursor ?? undefined : undefined;
  } while (cursor);
  return out;
}

/** 규칙만 담은 계산 (테스트하기 쉽게 분리) */
export function computeRemaining(regs: Reg[], vs: Visit[]): { remaining: number; total: number } | null {
  if (!regs.length) return null;
  const sorted = [...vs].sort((a, b) => a.date.localeCompare(b.date) || a.n - b.n);
  let one = -1;
  sorted.forEach((v, i) => v.n === 1 && (one = i));
  const latest = regs[regs.length - 1];
  if (one < 0) return { remaining: latest.total, total: latest.total };
  const oneDate = sorted[one].date;
  const used = Math.max(...sorted.slice(one).map((v) => v.n));
  const cur = [...regs].reverse().find((r) => r.date <= oneDate);
  const later = regs.filter((r) => r.date > oneDate);
  const remaining = (cur ? Math.max(0, cur.total - used) : 0) + later.reduce((s, r) => s + r.total, 0);
  return { remaining, total: later.length ? later[later.length - 1].total : cur?.total ?? latest.total };
}

const cache = new Map<string, { at: number; v: { remaining: number; total: number } | null }>();
/** 회원 이름 + 회원 페이지 ID로 잔여 회차. 확인할 수 없으면 null (화면에 안 보임) */
export async function remainingOf(name: string, pageId: string): Promise<{ remaining: number; total: number } | null> {
  if (process.env.DEMO_MODE === "1") return { remaining: 3, total: 10 };
  const key = `${name}|${pageId}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.v;
  try {
    // 회차 공유 회원(각자 노션 페이지)이면 등록·방문 기록을 합쳐서 계산 (2026-12-09)
    const group = await linkedGroup(name, pageId).catch(() => [{ name, id: pageId }]);
    const pages = [...new Set(group.map((g) => g.id))];
    const names = [...new Set(group.map((g) => g.name))];
    const [regLists, visitLists] = await Promise.all([Promise.all(names.map(registrations)), Promise.all(pages.map(visits))]);
    const regs = regLists.flat().sort((a, b) => a.date.localeCompare(b.date));
    const vs = visitLists.flat();
    const v = computeRemaining(regs, vs);
    cache.set(key, { at: Date.now(), v });
    return v;
  } catch (e) {
    console.error("remainingOf", e);
    return null;
  }
}

// ---- 금액권: 회원 페이지 안 '멤버쉽 현황' DB의 총금액·잔액·잔여기간(노션 수식) 읽기 ----
function valueOf(p?: Prop): string | number | null {
  if (!p) return null;
  if (p.type === "number") return (p.number as number | null) ?? null;
  if (p.type === "formula" || p.type === "rollup") {
    const f = p[p.type] as { type: string; number?: number | null; string?: string | null; date?: { start?: string } | null };
    if (f.type === "number") return f.number ?? null;
    if (f.type === "string") return f.string ?? null;
    if (f.type === "date") return f.date?.start?.slice(0, 10) ?? null;
  }
  if (p.type === "date") return dateOf(p) || null;
  return plainText(p) || null;
}

export type Wallet = { user: string; total: number | null; balance: string | number | null; days: string | number | null; registered: string | null; expires: string | number | null };

export async function walletOf(pageId: string): Promise<Wallet[]> {
  if (process.env.DEMO_MODE === "1") return [{ user: "김온기", total: 1000000, balance: 320000, days: 40, registered: "2026-09-01", expires: "2026-12-17" }];
  const kids = async (id: string) => (await notion<{ results: Block[] }>(`/blocks/${id}/children?page_size=100`)).results;
  const db = (await kids(pageId)).find((b) => b.type === "child_database" && (b.child_database?.title ?? "").includes("멤버쉽"));
  if (!db) return [];
  const r = await notion<{ results: Row[] }>(`/databases/${db.id}/query`, { method: "POST", body: JSON.stringify({ page_size: 20 }) });
  return r.results.map((row) => {
    const p = row.properties;
    return {
      user: plainText(Object.values(p).find((x) => x.type === "title")),
      total: (valueOf(p["총금액"]) as number | null) ?? null,
      balance: valueOf(p["잔액"]),
      days: valueOf(p["잔여기간"]),
      registered: (valueOf(p["등록일"]) as string | null) ?? null,
      expires: valueOf(p["만료일"]),
    };
  });
}

/** 회원 예약 일정 구분: 매출 현황의 가장 최근 등록(체험 제외)이 PT면 "pt", 아니면 "fascia". 기록 없으면 "fascia" */
export async function programKindOf(name: string): Promise<"pt" | "fascia"> {
  try {
    const h = (await historyOf(normName(name))).filter((x) => !/체험/.test(x.program));
    const last = h[h.length - 1];
    return last && /PT/i.test(last.program) ? "pt" : "fascia";
  } catch {
    return "fascia";
  }
}

/** 회차 번호 점검 (2026-12-10 대표): 지금 회원권(마지막 '1' 이후)에서 빠진 번호·겹친 번호 */
export function numberingIssues(vs: Visit[]): { nums: number[]; missing: number[]; dup: number[]; since: string; last: string } | null {
  const sorted = [...vs].sort((a, b) => a.date.localeCompare(b.date) || a.n - b.n);
  let one = -1;
  sorted.forEach((v, i) => v.n === 1 && (one = i));
  if (one < 0) return null;
  const cur = sorted.slice(one);
  const nums = cur.map((v) => v.n);
  const max = Math.max(...nums);
  const count = new Map<number, number>();
  nums.forEach((n) => count.set(n, (count.get(n) ?? 0) + 1));
  const missing: number[] = [];
  for (let n = 1; n <= max; n++) if (!count.has(n)) missing.push(n);
  const dup = [...count].filter(([, c]) => c > 1).map(([n]) => n).sort((a, b) => a - b);
  if (!missing.length && !dup.length) return null;
  return { nums, missing, dup, since: cur[0].date, last: cur[cur.length - 1].date };
}

// ---- 출석 → 노션 방문 기록 자동 입력 (2026-12-30 대표) ----
// Vercel env NOTION_AUTO_VISIT=1 일 때만 작동 (노션 연결에 "콘텐츠 삽입" 권한만 필요, 업데이트 권한은 불필요). 2026-12-30 켬.
// 오늘 날짜 회차가 이미 있으면(선생님이 적음) 쓰지 않는다. 회원권을 다 썼으면 새 회원권이 있을 때만 1부터.
export async function autoVisit(name: string, pageId: string, date: string, slots = 1, review = 0): Promise<{ ok: boolean; n?: number; reason: string }> {
  if (process.env.NOTION_AUTO_VISIT !== "1" || process.env.DEMO_MODE === "1") return { ok: false, reason: "꺼져 있음" };
  const db = await visitDb(pageId);
  if (!db) return { ok: false, reason: "방문 기록 DB 없음" };
  const group = await linkedGroup(name, pageId).catch(() => [{ name, id: pageId }]);
  const [regLists, visitLists] = await Promise.all([
    Promise.all([...new Set(group.map((g) => g.name))].map(registrations)),
    Promise.all([...new Set(group.map((g) => g.id))].map(visits)),
  ]);
  const vs = visitLists.flat().sort((a, b) => a.date.localeCompare(b.date) || a.n - b.n);
  const schema = (await notion<{ properties: Record<string, { type: string }> }>(`/databases/${db}`)).properties;
  const entries = Object.entries(schema);
  const numKey = entries.find(([k]) => k.includes("회차"))?.[0];
  const dateKey = entries.find(([, v]) => v.type === "date")?.[0];
  const titleKey = entries.find(([, v]) => v.type === "title")?.[0];
  if (!numKey || !dateKey) return { ok: false, reason: "회차·날짜 칸을 못 찾음" };
  const text = (s: string) => [{ type: "text", text: { content: s } }];
  const val = (type: string, s: string) =>
    type === "number" ? { number: Number(s) } : type === "select" ? { select: { name: s } } : type === "title" ? { title: text(s) } : { rich_text: text(s) };
  const write = (n: string) => {
    const props: Record<string, unknown> = { [numKey]: val(schema[numKey].type, n), [dateKey]: { date: { start: date } } };
    if (titleKey && titleKey !== numKey) props[titleKey] = { title: text("내용보기") }; // 선생님들이 쓰는 표기 그대로 (2026-12-30 대표 화면 확인)
    return notion(`/pages`, { method: "POST", body: JSON.stringify({ parent: { database_id: db }, properties: props }) });
  };
  const done: string[] = [];
  // 리뷰 이벤트 무상 회차: 회차 칸에 "리뷰" (잔여 계산에서 빠짐). 오늘 이미 적힌 리뷰 줄 수만큼은 건너뜀
  if (review > 0 && schema[numKey].type !== "number") {
    const r = await notion<{ results: Row[] }>(`/databases/${db}/query`, { method: "POST", body: JSON.stringify({ filter: { property: dateKey, date: { equals: date } }, page_size: 20 }) });
    const have = r.results.filter((row) => /리뷰/.test(plainText(row.properties[numKey]))).length;
    for (let i = have; i < review; i++) { await write("리뷰"); done.push("리뷰"); }
  }
  // 2타임 회원은 같은 날짜 2줄 (2026-12-30 대표). 선생님이 이미 적은 줄 수만큼은 빼고 채움
  const toAdd = slots - vs.filter((v) => v.date === date).length;
  if (toAdd <= 0) return { ok: done.length > 0, reason: done.length ? "리뷰 입력" : "오늘 회차 이미 있음" };
  const regs = regLists.flat().sort((a, b) => a.date.localeCompare(b.date));
  if (!regs.length) return { ok: done.length > 0, reason: done.length ? "리뷰 입력 · 등록 이력 없음" : "등록 이력 없음" };
  const nextN = (): number | null => {
    let one = -1;
    vs.forEach((v, i) => v.n === 1 && (one = i));
    if (one < 0) return 1;
    const oneDate = vs[one].date;
    const used = Math.max(...vs.slice(one).map((v) => v.n));
    const cur = [...regs].reverse().find((r) => r.date <= oneDate);
    const later = regs.filter((r) => r.date > oneDate);
    if (cur && used < cur.total) return used + 1;
    return later.length ? 1 : null;
  };
  const ns: number[] = [];
  for (let i = 0; i < toAdd; i++) {
    const n = nextN();
    if (n == null) break;
    ns.push(n);
    vs.push({ date: n === 1 ? "9999-12-31" : date, n }); // 새 회원권 시작이면 이후 계산에서 마지막 '1'로 보이게
  }
  if (!ns.length) return { ok: done.length > 0, reason: "남은 회차 없음 (재등록 필요)" };
  for (const n of ns) await write(String(n));
  cache.clear();
  return { ok: true, n: ns[ns.length - 1], reason: `${[...done, ...ns.map((n) => `${n}회차`)].join("·")} 입력` };
}

// ---- 회차 규칙 비교 (2026-12-30 대표 점검용) ----
/** 지점 매출 현황 4개 전체를 한 번에 읽어 이름별 등록(회수 있는 것만) */
export async function allRegistrations(): Promise<Map<string, Reg[]>> {
  const out = new Map<string, Reg[]>();
  for (const db of SALES_DBS()) {
    const { titleProp } = await schemaOf(db);
    let cursor: string | undefined;
    do {
      const r = await notion<{ results: Row[]; has_more: boolean; next_cursor: string | null }>(`/databases/${db}/query`, {
        method: "POST",
        body: JSON.stringify({ page_size: 100, ...(cursor ? { start_cursor: cursor } : {}) }),
      });
      for (const row of r.results) {
        const name = normName(plainText(row.properties[titleProp]));
        const props = Object.entries(row.properties);
        const date = dateOf(props.find(([, p]) => p.type === "date")?.[1]);
        const rel = props.find(([n, p]) => p.type === "relation" && (n.includes("서비스") || n.includes("프로그램")))?.[1];
        const id = ((rel?.relation as { id: string }[]) ?? [])[0]?.id;
        if (!name || !date || !id) continue;
        const total = totalOf(await programTitle(id));
        if (!total) continue;
        out.set(name, [...(out.get(name) ?? []), { date, total }]);
      }
      cursor = r.has_more ? r.next_cursor ?? undefined : undefined;
    } while (cursor);
  }
  for (const v of out.values()) v.sort((a, b) => a.date.localeCompare(b.date));
  return out;
}

/** 새 규칙 후보: N번째 '1' = N번째 등록. 짝이 안 맞으면 null + 이유 */
export function computeOrdinal(regs: Reg[], vs: Visit[]): { remaining: number; total: number; note?: string } | null {
  if (!regs.length) return null;
  const sorted = [...vs].sort((a, b) => a.date.localeCompare(b.date) || a.n - b.n);
  const ones = sorted.map((v, i) => (v.n === 1 ? i : -1)).filter((i) => i >= 0);
  if (!ones.length) return { remaining: regs.reduce((s, r) => s + r.total, 0), total: regs[0].total };
  const k = ones.length - 1;
  if (k >= regs.length) return { remaining: 0, total: regs[regs.length - 1].total, note: `1회차 ${ones.length}번 > 등록 ${regs.length}건` };
  const used = Math.max(...sorted.slice(ones[k]).map((v) => v.n));
  const rest = regs.slice(k + 1).reduce((s, r) => s + r.total, 0);
  return { remaining: Math.max(0, regs[k].total - used) + rest, total: regs[k].total };
}
