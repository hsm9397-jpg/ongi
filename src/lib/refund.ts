import { pipeline, visitsReady } from "./visits";
export * from "./refundCalc";
import { statusOf, type RefundRecord, type RefundStatus } from "./refundCalc";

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
/** 상태 변경. 순서: 승인 대기 → 승인/반려 → 처리 완료. 처리 완료는 승인된 건만. */
export async function setRefundStatus(id: string, to: RefundStatus, by: string, note: string): Promise<string | null> {
  const r = (await readRefunds()).find((x) => x.id === id);
  if (!r) return "기록을 찾지 못했어요.";
  const now = new Date().toISOString();
  const cur = statusOf(r);
  if (to === "done" && cur !== "approved") return "대표 승인 후에 처리 완료로 바꿀 수 있어요.";
  if ((to === "approved" || to === "rejected") && cur === "done") return "이미 처리 완료된 건이에요.";
  const next: RefundRecord = { ...r, status: to };
  if (to === "approved") Object.assign(next, { approvedBy: by, approvedAt: now, rejectNote: undefined });
  if (to === "rejected") Object.assign(next, { approvedBy: by, approvedAt: now, rejectNote: note });
  if (to === "done") Object.assign(next, { done: now, doneBy: by, doneNote: note });
  if (to === "requested") Object.assign(next, { approvedBy: undefined, approvedAt: undefined, rejectNote: undefined, done: undefined, doneBy: undefined, doneNote: undefined });
  await saveRefund(next);
  return null;
}
