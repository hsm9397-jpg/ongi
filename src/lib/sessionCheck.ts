// 직원 화면 '회차 점검': 유효 회원 전체의 방문 기록에서 회차 번호가 건너뛰었거나 겹친 회원 (2026-12-10 대표)
import { linkedGroup, validMembers } from "./members";
import { allRegistrations, computeOrdinal, computeRemaining, numberingIssues, visits, type Visit } from "./sessions";

export type CheckItem = { names: string[]; trainer: string; nums: number[]; missing: number[]; dup: number[]; since: string; last: string };
export type RuleDiff = { names: string[]; trainer: string; now: number | null; next: number | null; regs: string; ones: string; note?: string };
export type CheckResult = { at: number; checked: number; failed: string[]; items: CheckItem[]; rule?: RuleDiff[] };

let cache: CheckResult | null = null;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function visitsRetry(id: string): Promise<Visit[]> {
  for (let i = 0; ; i++) {
    try {
      return await visits(id);
    } catch (e) {
      // 노션 API 속도 제한(429)이면 잠깐 쉬었다가 다시
      if (i >= 3 || !/429|rate/i.test((e as Error).message ?? "")) throw e;
      await sleep(1500 * (i + 1));
    }
  }
}

export async function sessionCheck(fresh = false): Promise<CheckResult> {
  if (!fresh && cache && Date.now() - cache.at < 30 * 60_000) return cache;
  const list = ((await validMembers()) ?? []).filter((m) => m.group !== "금액권");
  // 같은 노션 페이지(한 줄에 여러 이름)·회차 공유 회원은 한 묶음으로
  const groups = new Map<string, { names: string[]; ids: string[]; trainer: string }>();
  for (const m of list) {
    const g = await linkedGroup(m.name, m.id).catch(() => [{ name: m.name, id: m.id }]);
    const ids = [...new Set(g.map((x) => x.id))].sort();
    const key = ids.join("+");
    const cur = groups.get(key) ?? { names: [], ids, trainer: m.group };
    for (const x of g) if (!cur.names.includes(x.name)) cur.names.push(x.name);
    groups.set(key, cur);
  }
  const pages = [...new Set([...groups.values()].flatMap((g) => g.ids))];
  const byPage = new Map<string, Visit[]>();
  const failed: string[] = [];
  // 노션 속도 제한(초당 3회)에 맞춰 3개씩
  for (let i = 0; i < pages.length; i += 3) {
    await Promise.all(
      pages.slice(i, i + 3).map(async (id) => {
        try {
          byPage.set(id, await visitsRetry(id));
        } catch {
          failed.push(id);
        }
      })
    );
  }
  const items: CheckItem[] = [];
  const failedNames: string[] = [];
  const rule: RuleDiff[] = [];
  const regMap = await allRegistrations().catch(() => null);
  for (const g of groups.values()) {
    if (g.ids.some((id) => failed.includes(id))) {
      failedNames.push(g.names.join("/"));
      continue;
    }
    const r = numberingIssues(g.ids.flatMap((id) => byPage.get(id) ?? []));
    if (r) items.push({ names: g.names, trainer: g.trainer, ...r });
    if (regMap) {
      const vs = g.ids.flatMap((id) => byPage.get(id) ?? []);
      const regs = g.names.flatMap((n) => regMap.get(n) ?? []).sort((a, b) => a.date.localeCompare(b.date));
      const a = computeRemaining(regs, vs), b = computeOrdinal(regs, vs);
      if ((a?.remaining ?? null) !== (b?.remaining ?? null) || b?.note) {
        const d = (x: string) => x.slice(2).replace(/-/g, ".");
        rule.push({
          names: g.names, trainer: g.trainer, now: a?.remaining ?? null, next: b?.remaining ?? null, note: b?.note,
          regs: regs.map((x) => `${d(x.date)} ${x.total}회`).join(", "),
          ones: vs.filter((v) => v.n === 1).map((v) => d(v.date)).sort().join(", "),
        });
      }
    }
  }
  items.sort((a, b) => a.trainer.localeCompare(b.trainer) || b.last.localeCompare(a.last));
  rule.sort((a, b) => a.trainer.localeCompare(b.trainer));
  cache = { at: Date.now(), checked: groups.size, failed: failedNames, items, ...(regMap ? { rule } : {}) };
  return cache;
}
