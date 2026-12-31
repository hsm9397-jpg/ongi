// 환불 처리 (2026-12-31 대표): 직원 화면에서 계산·기록.
// 환불금 = 등록 총액 − 위약금(등록 총액의 10%) − 사용 횟수 × 1회 정가(10만원). 계좌이체·카드는 부가세 10%를 더하고, 현금은 더하지 않음.

export const REFUND_PROGRAMS = [
  { id: "1", label: "근막이완 1회", sessions: 1, price: 100000 },
  { id: "5", label: "근막이완 5회", sessions: 5, price: 450000 },
  { id: "10", label: "근막이완 10회", sessions: 10, price: 800000 },
] as const;
export const UNIT_PRICE = 100000;
export type PayMethod = "transfer" | "card" | "cash";
export const PAY_LABEL: Record<PayMethod, string> = { transfer: "계좌이체", card: "카드 결제", cash: "현금" };

export function calcRefund(programId: string, used: number, method: PayMethod) {
  const p = REFUND_PROGRAMS.find((x) => x.id === programId);
  if (!p) return null;
  const penalty = Math.round(p.price * 0.1);
  const deduct = used * UNIT_PRICE;
  const base = Math.max(0, p.price - penalty - deduct);
  const vat = method === "cash" ? 0 : Math.round(base * 0.1);
  // 약관 3번: 전체 회차의 50% 이상 이용 시 환불 불가 (경고만 표시)
  const overHalf = used * 2 >= p.sessions;
  return { program: p.label, price: p.price, penalty, used, deduct, base, vat, total: base + vat, overHalf };
}

export type RefundRecord = {
  id: string; at: string; method: PayMethod; name: string; trainer: string; program: string; used: number;
  branch?: string; regDate?: string; reason?: string; cardType?: string;
  account?: string; approval?: string; approvalDate?: string; total: number; base: number; vat: number; penalty: number; deduct: number; done?: string;
};

