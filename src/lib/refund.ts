import { pipeline, visitsReady } from "./visits";
export * from "./refundCalc";
import type { PayMethod } from "./refundCalc";

import type { RefundRecord } from "./refundCalc";
const KEY = "refunds";
export async function saveRefund(r: RefundRecord) {
  if (!visitsReady()) return false;
  await pipeline([["HSET", KEY, r.id, JSON.stringify(r)]]);
  return true;
}
export async function readRefunds(): Promise<RefundRecord[]> {
  if (!visitsReady()) return [];
  const [flat] = (await pipeline([["HGETALL", KEY]])) as (string[] | null)[];
  const out: RefundRecord[] = [];
  for (let i = 1; i < (flat ?? []).length; i += 2) { try { out.push(JSON.parse(flat![i])); } catch { /* skip */ } }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
export async function markRefund(id: string, done: boolean) {
  const all = await readRefunds();
  const r = all.find((x) => x.id === id);
  if (!r) return false;
  await saveRefund({ ...r, done: done ? new Date().toISOString() : undefined });
  return true;
}
