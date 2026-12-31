"use client";
// 직원 화면 '환불 처리' (2026-12-31 대표): 결제 방식 → 회원 정보 → 프로그램·사용 횟수 → 환불금 자동 계산 → 기록 저장
import { useCallback, useEffect, useState } from "react";
import { PAY_LABEL, REFUND_PROGRAMS, calcRefund, type PayMethod, type RefundRecord } from "@/lib/refundCalc";

type Found = { name: string; trainer: string; regs: { date: string; program: string; total: number; branch: string }[]; used: number | null };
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
  const [branches, setBranches] = useState<{ id: string; name: string; trainers: string[] }[]>([]);
  const [branch, setBranch] = useState("");
  const [regDate, setRegDate] = useState("");
  const [reason, setReason] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [searching, setSearching] = useState(false);
  const br = branches.find((b) => b.id === branch);
  const trainers = br?.trainers ?? [];
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const h = { "x-staff-key": staffKey, "Content-Type": "application/json" };
  const load = useCallback(() => {
    fetch("/api/staff/refunds", { headers: { "x-staff-key": staffKey } }).then((r) => r.json()).then((j) => { setItems(j.items ?? []); setBranches(j.branches ?? []); }).catch(() => setItems([]));
  }, [staffKey]);
  useEffect(load, [load]);
  const p = REFUND_PROGRAMS.find((x) => x.id === program)!;
  useEffect(() => { if (used >= p.sessions) setUsed(Math.max(0, p.sessions - 1)); }, [p.sessions, used]);
  const c = calcRefund(program, used, method);
  const search = () => {
    if (!name.trim()) return;
    setSearching(true); setFound(null);
    fetch(`/api/staff/refunds?branch=${branch}&q=${encodeURIComponent(name.trim())}`, { headers: { "x-staff-key": staffKey } })
      .then((r) => r.json()).then((j) => setFound(j.people ?? [])).catch(() => setFound([])).finally(() => setSearching(false));
  };
  const pickReg = (f: Found, g: Found["regs"][number]) => {
    setName(f.name); setTrainer(trainers.includes(f.trainer) ? f.trainer : ""); setRegDate(g.date);
    const prog = REFUND_PROGRAMS.find((x) => x.sessions === g.total);
    if (prog) setProgram(prog.id);
    const isLatest = f.regs[f.regs.length - 1] === g;
    if (isLatest && f.used != null) setUsed(Math.min(f.used, (prog?.sessions ?? 10) - 1));
    setFound(null);
  };
  const ready = !!branch && !!name.trim() && !!trainer && (method === "transfer" ? !!account.trim() : method === "card" ? !!approval.trim() && !!approvalDate : true);
  const save = async () => {
    setBusy(true); setMsg("");
    const r = await fetch("/api/staff/refunds", { method: "POST", headers: h, body: JSON.stringify({ method, name, account, approval, approvalDate, trainer, program, used, branch: br?.name, regDate, reason }) }).then((x) => x.json()).catch(() => ({ error: "저장하지 못했어요." }));
    setBusy(false);
    if (r.error) return setMsg(r.error);
    setMsg("저장했어요."); setName(""); setRegDate(""); setReason(""); setAccount(""); setApproval(""); setApprovalDate(""); setUsed(0); load();
  };
  const toggle = async (id: string, done: boolean) => {
    await fetch("/api/staff/refunds", { method: "PATCH", headers: h, body: JSON.stringify({ id, done }) }).catch(() => null);
    load();
  };
  const md = (iso: string) => new Date(iso).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul", year: "2-digit", month: "numeric", day: "numeric" });
  return (
    <div className="refund">
      <div className="branch visits">
        <h3>지점</h3>
        <div className="toolbar att-tools">
          {branches.map((b) => <button key={b.id} className="att-btn" aria-pressed={branch === b.id} onClick={() => { setBranch(b.id); setTrainer(""); setFound(null); }}>{b.name}</button>)}
        </div>
        {!branch && <p className="vnote">지점을 먼저 골라 주세요.</p>}
      </div>
      {branch && <div className="branch visits">
        <h3>결제 방식</h3>
        <div className="toolbar att-tools">
          {(Object.keys(PAY_LABEL) as PayMethod[]).map((m) => <button key={m} className="att-btn" aria-pressed={method === m} onClick={() => setMethod(m)}>{PAY_LABEL[m]}</button>)}
        </div>
        <div className="rf-grid">
          <label className="field"><span>회원명 (검색하면 등록일 자동 입력)</span>
            <span style={{ display: "flex", gap: 6 }}>
              <input style={{ flex: 1 }} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} />
              <button type="button" className="btn-ghost" style={{ minHeight: 40, padding: "4px 14px" }} onClick={search}>{searching ? "…" : "검색"}</button>
            </span>
          </label>
          <label className="field"><span>등록일</span><input type="date" value={regDate} onChange={(e) => setRegDate(e.target.value)} /></label>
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
        {found && (
          <div className="rf-found">
            {!found.length && <p className="vnote">이 지점 담당 회원 중에 그 이름이 없어요. 직접 입력해도 돼요.</p>}
            {found.map((f) => (
              <div key={f.name + f.trainer}>
                <b>{f.name}</b> <small>{f.trainer}{f.used != null ? ` · 지금 회원권 ${f.used}회 사용` : ""}</small>
                <div className="toolbar att-tools">
                  {f.regs.length ? f.regs.map((g, i) => <button key={i} className="btn-ghost" style={{ minHeight: 34, padding: "4px 12px" }} onClick={() => pickReg(f, g)}>{g.date.slice(2).replace(/-/g, ".")} · {g.program}</button>)
                    : <span className="vnote">매출 현황에 등록 기록이 없어요.</span>}
                </div>
              </div>
            ))}
          </div>
        )}
        <label className="field" style={{ marginTop: 12 }}><span>환불 사유</span><textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 이사로 이용이 어려움" /></label>
      </div>}
      {branch && c && (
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
              <small>{md(r.at)} · {r.branch ? `${r.branch} · ` : ""}{PAY_LABEL[r.method]} · {r.program}{r.regDate ? ` (등록 ${r.regDate.slice(2).replace(/-/g, ".")})` : ""} · 사용 {r.used}회 · 담당 {r.trainer}</small>
              {r.reason && <small>사유: {r.reason}</small>}
              <small>{r.method === "transfer" ? `계좌: ${r.account}` : r.method === "card" ? `승인 ${r.approval} (${r.approvalDate})` : "현금 환불"}</small>
              <button className="btn-ghost" style={{ minHeight: 34, padding: "4px 14px", alignSelf: "flex-start" }} onClick={() => toggle(r.id, !r.done)}>{r.done ? "처리 완료 취소" : "처리 완료로 표시"}</button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
