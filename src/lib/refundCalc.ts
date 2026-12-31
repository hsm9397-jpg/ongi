// 환불 처리 (2026-12-31 대표): 직원 화면에서 계산·기록.
// 환불금 = 등록 총액 − 위약금(등록 총액의 10%) − 사용 횟수 × 1회 정가. 계좌이체·카드는 부가세 포함가(1회 11만·5회 49.5만·10회 88만, 정가 11만),
// 현금은 부가세 뺀 기존가(10만·45만·80만, 정가 10만)로 계산 (2026-12-31 대표).

// price·unit은 부가세 별도 기준. dur: 시간(분). 선릉점만 25·80분 (2026-12-31 대표)
export type RefundProgram = { id: string; label: string; sessions: number; price: number; unit: number; dur: 25 | 50 | 80 };
export const REFUND_PROGRAMS: RefundProgram[] = [
  { id: "1", label: "근막이완 1회", sessions: 1, price: 100000, unit: 100000, dur: 50 },
  { id: "5", label: "근막이완 5회", sessions: 5, price: 450000, unit: 100000, dur: 50 },
  { id: "10", label: "근막이완 10회", sessions: 10, price: 800000, unit: 100000, dur: 50 },
  { id: "25-1", label: "25분 집중 이완 1회", sessions: 1, price: 60000, unit: 60000, dur: 25 },
  { id: "25-5", label: "25분 집중 이완 5회", sessions: 5, price: 280000, unit: 60000, dur: 25 },
  { id: "25-10", label: "25분 집중 이완 10회", sessions: 10, price: 540000, unit: 60000, dur: 25 },
  { id: "80-1", label: "80분 전신 케어 1회", sessions: 1, price: 160000, unit: 160000, dur: 80 },
  { id: "80-5", label: "80분 전신 케어 5회", sessions: 5, price: 720000, unit: 160000, dur: 80 },
  { id: "80-10", label: "80분 전신 케어 10회", sessions: 10, price: 1280000, unit: 160000, dur: 80 },
];
export const progId = (dur: number, sessions: number) => (dur === 50 ? String(sessions) : `${dur}-${sessions}`);
export const UNIT_PRICE = 100000;
export type PayMethod = "transfer" | "card" | "cash";
export const PAY_LABEL: Record<PayMethod, string> = { transfer: "계좌이체", card: "카드 결제", cash: "현금" };

export const TRIAL_PRICE = 77000;
// 카드는 부분취소가 안 돼 전액 취소 + 차액 입금 (2026-12-31 대표). 체험 함께 결제면 체험비 77,000원도 차액에 더함.
export function calcRefund(programId: string, used: number, method: PayMethod, trialWith = false) {
  const p = REFUND_PROGRAMS.find((x) => x.id === programId);
  if (!p) return null;
  const v = method === "cash" ? 1 : 1.1;
  const price = Math.round(p.price * v);
  const unit = Math.round(p.unit * v);
  const penalty = Math.round(price * 0.1);
  const deduct = used * unit;
  const base = Math.max(0, price - penalty - deduct);
  const vat = 0;
  // 약관 3번: 전체 회차의 50% 이상 이용 시 환불 불가 (경고만 표시)
  const overHalf = used * 2 >= p.sessions;
  const total = base;
  const paid = method === "card" ? price + (trialWith ? TRIAL_PRICE : 0) : 0;
  const diff = method === "card" ? Math.max(0, paid - total) : 0;
  return { program: p.label, price, unit, penalty, used, deduct, base, vat, total, overHalf, paid, diff, trialWith: method === "card" && trialWith };
}

export type RefundRecord = {
  id: string; at: string; method: PayMethod; name: string; trainer: string; program: string; used: number;
  branch?: string; regDate?: string; reason?: string; cardType?: string; trialWith?: boolean; diff?: number;
  account?: string; approval?: string; approvalDate?: string; total: number; base: number; vat: number; penalty: number; deduct: number; done?: string;
  // 검증 단계 (2026-12-31 대표): 접수 → 대표 승인/반려 → 처리 완료
  status?: RefundStatus; checks?: string[]; approvedBy?: string; approvedAt?: string; rejectNote?: string; doneBy?: string; doneNote?: string;
};
export type RefundStatus = "requested" | "approved" | "rejected" | "done";
export const STATUS_LABEL: Record<RefundStatus, string> = { requested: "⏳ 승인 대기", approved: "🟢 승인됨 · 처리 대기", rejected: "⛔ 반려", done: "✅ 처리 완료" };
export const statusOf = (r: RefundRecord): RefundStatus => r.status ?? (r.done ? "done" : "requested");
/** 실제로 나가는 금액 기준 (카드는 차액 입금 후 전액 취소라 실질 환불 = total) */
export const refundAmount = (r: RefundRecord) => r.total;

