"use client";
// 직원 화면 '환불 처리' (2026-12-31 대표): 결제 방식 → 회원 정보 → 프로그램·사용 횟수 → 환불금 자동 계산 → 기록 저장
import { useCallback, useEffect, useState } from "react";
import { PAY_LABEL, REFUND_PROGRAMS, calcRefund, type PayMethod, type RefundRecord } from "@/lib/refundCalc";

const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export default function RefundDesk({ staffKey }: { staffKey: string }) {
  const [method, setMethod] = useState<PayMethod>("transfer");
  const [name, setName] = useState("");
  const [account, setAccount] = useState("");
  const [approval, setApproval] = useState("");
  const [approvalDate, setApprovalDate] = useState("");
  const [trainer, setTrainer] = useState("");
  const [program, setProgram] = useState("10");
  const [used, setUsed] = useState(0);
  const [items, setItems] = useState<RefundRecord[] | null>(null);
  const [trainers, setTrainers] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const h = { "x-staff-key": staffKey, "Content-Type": "application/json" };
  const load = useCallback(() => {
    fetch("/api/staff/refunds", { headers: { "x-staff-key": staffKey } }).then((r) => r.json()).then((j) => { setItems(j.items ?? []); setTrainers(j.trainers ?? []); }).catch(() => setItems([]));
  }, [staffKey]);
  useEffect(load, [load]);
  const p = REFUND_PROGRAMS.find((x) => x.id === program)!;
  useEffect(() => { if (used >= p.sessions) setUsed(Math.max(0, p.sessions - 1)); }, [p.sessions, used]);
  const c = calcRefund(program, used, method);
  const ready = !!name.trim() && !!trainer && (method === "transfer" ? !!account.trim() : method === "card" ? !!approval.trim() && !!approvalDate : true);
  const save = async () => {
    setBusy(true); setMsg("");
    const r = await fetch("/api/staff/refunds", { method: "POST", headers: h, body: JSON.stringify({ method, name, account, approval, approvalDate, trainer, program, used }) }).then((x) => x.json()).catch(() => ({ error: "저장하지 못했어요." }));
    setBusy(false);
    if (r.error) return setMsg(r.error);
    setMsg("저장했어요."); setName(""); setAccount(""); setApproval(""); setApprovalDate(""); setUsed(0); load();
  };
  const toggle = async (id: string, done: boolean) => {
    await fetch("/api/staff/refunds", { method: "PATCH", headers: h, body: JSON.stringify({ id, done }) }).catch(() => null);
    load();
  };
  const md = (iso: string) => new Date(iso).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", year: "2-digit", month: "numeric", day: "numeric" });
  return (
    <div className="refund">
      <div className="branch visits">
        <h3>결제 방식</h3>
        <div className="toolbar att-tools">
          {(Object.keys(PAY_LABEL) as PayMethod[]).map((m) => <button key={m} className="att-btn" aria-pressed={method === m} onClick={() => setMethod(m)}>{PAY_LABEL[m]}</button>)}
        </div>
        <div className="rf-grid">
          <label className="field"><span>회원명</span><input value={name} onChange={(e) => setName(e.target.value)} /></label>
          {method === "transfer" && <label className="field"><span>계좌번호 (은행·예금주 포함)</span><input value={account} onChange={(e) => setAccount(e.target.value)} placeholder="예: 우리 1002-000-000000 홍길동" /></label>}
          {method === "card" && <label className="field"><span>승인번호</span><input value={approval} onChange={(e) => setApproval(e.target.value)} /></label>}
          {method === "card" && <label className="field"><span>승인날짜</span><input type="date" value={approvalDate} onChange={(e) => setApprovalDate(e.target.value)} /></label>}
          <label className="field"><span>담당자</span>
            <select value={trainer} onChange={(e) => setTrainer(e.target.value)}><option value="">선택</option>{trainers.map((t) => <option key={t}>{t}</option>)}</select>
          </label>
          <label className="field"><span>등록 프로그램</span>
            <select value={program} onChange={(e) => setProgram(e.target.value)}>{REFUND_PROGRAMS.map((x) => <option key={x.id} value={x.id}>{x.label} ({won(x.price)})</option>)}</select>
          </label>
          <label className="field"><span>사용 횟수</span>
            <select value={used} onChange={(e) => setUsed(Number(e.target.value))}>
              {Array.from({ length: 10 }, (_, i) => i).filter((i) => i < p.sessions).map((i) => <option key={i} value={i}>{i === 0 ? "없음" : `${i}회`}</option>)}
            </select>
          </label>
        </div>
      </div>
      {c && (
        <div className="branch visits rf-calc">
          <h3>환불 금액</h3>
          <ul>
            <li><span>등록 총액</span><b>{won(c.price)}</b></li>
            <li><span>위약금 (등록 총액의 10%)</span><b>− {won(c.penalty)}</b></li>
            <li><span>사용 공제 ({c.used}회 × 정가 10만원)</span><b>− {won(c.deduct)}</b></li>
            <li><span>공제 후 금액</span><b>{won(c.base)}</b></li>
            <li><span>{method === "cash" ? "부가세 (현금은 미포함)" : "부가세 10%"}</span><b>{method === "cash" ? "0원" : `+ ${won(c.vat)}`}</b></li>
            <li className="rf-total"><span>최종 환불금</span><b>{won(c.total)}</b></li>
          </ul>
          {c.overHalf && c.used > 0 && <p className="err">⚠️ 전체 회차의 50% 이상을 이용했어요. 약관상 환불 불가 대상이에요.</p>}
          <button className="primary" disabled={!ready || busy} onClick={save}>{busy ? "저장 중…" : "환불 기록 저장"}</button>
          {msg && <p className="vnote">{msg}</p>}
        </div>
      )}
      <div className="branch visits">
        <h3>환불 기록 <small>{items?.length ?? 0}건</small></h3>
        {items && !items.length && <p className="vnote">아직 기록이 없어요.</p>}
        <ul className="sc-list">
          {(items ?? []).map((r) => (
            <li key={r.id}>
              <b>{r.done ? "✅" : "⏳"} {r.name} · {won(r.total)}</b>
              <small>{md(r.at)} · {PAY_LABEL[r.method]} · {r.program} · 사용 {r.used}회 · 담당 {r.trainer}</small>
              <small>{r.method === "transfer" ? `계좌: ${r.account}` : r.method === "card" ? `승인 ${r.approval} (${r.approvalDate})` : "현금 환불"}</small>
              <button className="btn-ghost" style={{ minHeight: 34, padding: "4px 14px", alignSelf: "flex-start" }} onClick={() => toggle(r.id, !r.done)}>{r.done ? "처리 완료 취소" : "처리 완료로 표시"}</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
