"use client";
// 직원 화면 '환불 처리' (2026-12-31 대표): 결제 방식 → 회원 정보 → 프로그램·사용 횟수 → 환불금 자동 계산 → 기록 저장
import { useCallback, useEffect, useState } from "react";
import { PAY_LABEL, REFUND_PROGRAMS, progId, STATUS_LABEL, calcRefund, statusOf, type PayMethod, type RefundRecord, type RefundStatus } from "@/lib/refundCalc";

type Found = { name: string; trainer: string; regs: { date: string; program: string; total: number; branch: string }[]; used: number | null };
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;

export default function RefundDesk({ staffKey }: { staffKey: string }) {
  const [method, setMethod] = useState<PayMethod>("transfer");
  const [name, setName] = useState("");
  const [account, setAccount] = useState("");
  const [approval, setApproval] = useState("");
  const [cardType, setCardType] = useState("");
  const [trialWith, setTrialWith] = useState(false);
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
  const [picked, setPicked] = useState<Found | null>(null);
  const [edit, setEdit] = useState(false);
  const br = branches.find((b) => b.id === branch);
  const trainers = br?.trainers ?? [];
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const h = { "x-staff-key": staffKey, "Content-Type": "application/json" };
  const [pin, setPin] = useState("");
  const [pinIn, setPinIn] = useState("");
  const [locked, setLocked] = useState(true);
  useEffect(() => { setPin(sessionStorage.getItem("ongi-refund-pin") ?? ""); }, []);
  const load = useCallback(() => {
    fetch("/api/staff/refunds", { headers: { "x-staff-key": staffKey, "x-refund-pin": pin } }).then((r) => r.json()).then((j) => { setItems(j.items ?? []); setBranches(j.branches ?? []); setLocked(!!j.locked); }).catch(() => setItems([]));
  }, [staffKey, pin]);
  useEffect(load, [load]);
  const p = REFUND_PROGRAMS.find((x) => x.id === program)!;
  useEffect(() => { if (used >= p.sessions) setUsed(Math.max(0, p.sessions - 1)); }, [p.sessions, used]);
  const c = calcRefund(program, used, method, trialWith);
  const [copied, setCopied] = useState(false);
  // 회원 안내 문구 (2026-12-31 대표 가이드)
  const guide = (() => {
    if (!c) return "";
    const A = c.price, B = c.penalty, C = c.deduct;
    const n = (x: number) => `${x.toLocaleString("ko-KR")}원`;
    const lines = [
      "[환불 안내]",
      `· 등록 총액: ${n(A)}`,
      `· 위약금 (등록 총액의 10%): ${n(B)}`,
      `· 사용 횟수 차감 (${c.used}회 × 정가 ${n(c.unit)}): ${n(C)}`,
    ];
    if (method === "card") return [
      ...lines,
      ...(c.trialWith ? [`· 첫 방문 금액: ${n(77000)}`] : []),
      `→ 입금해 주실 차액: ${n(c.diff)} (부가세 포함)`,
      "",
      `카드 결제는 부분 취소가 되지 않아, 위 차액을 입금해 주시면 기존 카드 결제 ${n(c.paid)}을 전액 취소해 드립니다.`,
      `결과적으로 ${n(c.total)}을 환불받으시게 됩니다.`,
      "",
      "입금 계좌: 우리은행 1005-904-902579 (예금주 현승민, 온기 근막이완)",
      "입금이 확인되는 대로 카드 결제 취소를 진행해 드리겠습니다.",
    ].join("\n");
    return [
      ...lines,
      `→ 환불 금액: ${n(c.total)}${method === "cash" ? "" : " (부가세 포함)"}`,
      "",
      "환불받으실 계좌(은행·계좌번호·예금주)를 남겨 주시면 처리해 드리겠습니다.",
    ].join("\n");
  })();
  const copyGuide = () => { navigator.clipboard?.writeText(guide).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }).catch(() => null); };
  // 약관: 회원권 1회당 1주의 환불 가능 기한 (예: 10회 → 10주), 등록일 기준 (2026-12-31 대표)
  const period = (() => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(regDate)) return null;
    const until = new Date(`${regDate}T00:00:00+09:00`).getTime() + p.sessions * 7 * 86_400_000;
    const today = new Date(new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10) + "T00:00:00+09:00").getTime();
    const d = (t: number) => new Date(t + 9 * 3600_000).toISOString().slice(2, 10).replace(/-/g, ".");
    return { ok: today <= until, until: d(until), reg: d(new Date(`${regDate}T00:00:00+09:00`).getTime()), days: Math.round((until - today) / 86_400_000) };
  })();
  const search = () => {
    if (!name.trim()) return;
    setSearching(true); setFound(null);
    fetch(`/api/staff/refunds?branch=${branch}&q=${encodeURIComponent(name.trim())}`, { headers: { "x-staff-key": staffKey } })
      .then((r) => r.json()).then((j) => { const ps: Found[] = j.people ?? []; setFound(ps); setPicked(null); if (ps.length === 1 && ps[0].regs.length) choose(ps[0]); }).catch(() => setFound([])).finally(() => setSearching(false));
  };
  const pickReg = (f: Found, g: Found["regs"][number]) => {
    setName(f.name); setTrainer(trainers.includes(f.trainer) ? f.trainer : ""); setRegDate(g.date);
    const curDur = REFUND_PROGRAMS.find((x) => x.id === program)?.dur ?? 50;
    const prog = REFUND_PROGRAMS.find((x) => x.id === progId(branch === "sl" ? curDur : 50, g.total));
    if (prog) setProgram(prog.id);
    const isLatest = f.regs[f.regs.length - 1] === g;
    if (isLatest && f.used != null) setUsed(Math.min(f.used, (prog?.sessions ?? 10) - 1));
    setPicked(f);
  };
  // 회원을 고르면 가장 최근 등록으로 자동 입력 (2026-12-31 대표: 계좌·사유만 적으면 되게)
  const choose = (f: Found) => pickReg(f, f.regs[f.regs.length - 1]);
  const ready = !!branch && !!picked && !!name.trim() && !!trainer && (method === "card" ? !!cardType.trim() && !!approval.trim() && !!approvalDate : !!account.trim());
  const save = async () => {
    setBusy(true); setMsg("");
    const r = await fetch("/api/staff/refunds", { method: "POST", headers: h, body: JSON.stringify({ method, name, account, cardType, trialWith, approval, approvalDate, trainer, program, used, branch: br?.name, regDate, reason }) }).then((x) => x.json()).catch(() => ({ error: "저장하지 못했어요." }));
    setBusy(false);
    if (r.error) return setMsg(r.error);
    setMsg("저장했어요. 대표님께 알림이 가고, 승인 후 처리하면 돼요."); setName(""); setRegDate(""); setReason(""); setPicked(null); setFound(null); setEdit(false); setAccount(""); setApproval(""); setCardType(""); setTrialWith(false); setApprovalDate(""); setUsed(0); load();
  };
  return (
    <div className="refund">
      <div className="branch visits">
        <h3>지점</h3>
        <div className="toolbar att-tools">
          {branches.map((b) => <button key={b.id} className="att-btn" aria-pressed={branch === b.id} onClick={() => { setBranch(b.id); setTrainer(""); setFound(null); if (b.id !== "sl") setProgram(String(REFUND_PROGRAMS.find((x) => x.id === program)?.sessions ?? 10)); }}>{b.name}</button>)}
        </div>
        {!branch && <p className="vnote">지점을 먼저 골라 주세요.</p>}
      </div>
      {branch && <div className="branch visits">
        <h3>결제 방식</h3>
        <div className="toolbar att-tools">
          {(Object.keys(PAY_LABEL) as PayMethod[]).map((m) => <button key={m} className="att-btn" aria-pressed={method === m} onClick={() => setMethod(m)}>{PAY_LABEL[m]}</button>)}
        </div>
        <div className="rf-grid">
          <label className="field"><span>회원명 검색</span>
            <span style={{ display: "flex", gap: 6 }}>
              <input style={{ flex: 1 }} value={name} onChange={(e) => { setName(e.target.value); setPicked(null); }} onKeyDown={(e) => e.key === "Enter" && search()} placeholder="이름 입력 후 검색" />
              <button type="button" className="btn-ghost" style={{ minHeight: 40, padding: "4px 14px" }} onClick={search}>{searching ? "…" : "검색"}</button>
            </span>
          </label>
          {method !== "card" && <label className="field"><span>환불받을 계좌번호 (은행·예금주 포함)</span><input value={account} onChange={(e) => setAccount(e.target.value)} placeholder="예: 우리 1002-000-000000 홍길동" /></label>}
          {method === "card" && <label className="field"><span>카드 종류</span><input list="rf-cards" value={cardType} onChange={(e) => setCardType(e.target.value)} placeholder="예: 신한카드" />
            <datalist id="rf-cards">{["신한카드", "삼성카드", "현대카드", "KB국민카드", "롯데카드", "하나카드", "우리카드", "BC카드", "NH농협카드", "카카오뱅크"].map((x) => <option key={x} value={x} />)}</datalist></label>}
          {method === "card" && <label className="field"><span>승인번호</span><input value={approval} onChange={(e) => setApproval(e.target.value)} /></label>}
          {method === "card" && <label className="field"><span>승인날짜</span><input type="date" value={approvalDate} onChange={(e) => setApprovalDate(e.target.value)} /></label>}
        </div>
        {method === "card" && <div className="rf-trial">
          <b>첫 방문 비용 (7.7만원)을 이 카드로 같이 결제했나요?</b>
          <button className="att-btn" aria-pressed={trialWith} onClick={() => setTrialWith(true)}>함께 결제</button>
          <button className="att-btn" aria-pressed={!trialWith} onClick={() => setTrialWith(false)}>별도 결제</button>
        </div>}
        {found && !picked && (
          <div className="rf-found">
            {!found.length && <p className="vnote">이 지점 담당 회원 중에 그 이름이 없어요.</p>}
            {found.length > 1 && <p className="vnote">여러 명이 찾아졌어요. 회원을 골라 주세요.</p>}
            {found.map((f) => (
              <button key={f.name + f.trainer} className="btn-ghost" style={{ minHeight: 36, padding: "4px 14px", alignSelf: "flex-start" }} disabled={!f.regs.length} onClick={() => choose(f)}>
                {f.name} · {f.trainer}{f.regs.length ? "" : " (매출 현황에 등록 기록 없음)"}
              </button>
            ))}
          </div>
        )}
        {picked && (
          <div className="rf-found">
            <div className="rf-auto">
              <div><small>등록일</small><b>{regDate ? regDate.slice(2).replace(/-/g, ".") : "-"}</b></div>
              <div><small>담당자</small><b>{trainer || picked.trainer}</b></div>
              <div><small>등록 프로그램</small><b>{p.label}</b></div>
              <div><small>사용 횟수</small><b>{used}회</b></div>
            </div>
            {branch === "sl" && (
              <div className="toolbar att-tools">
                <small className="vnote">시간:</small>
                {([25, 50, 80] as const).map((d) => <button key={d} className="att-btn" aria-pressed={p.dur === d} onClick={() => setProgram(progId(d, p.sessions))}>{d}분</button>)}
              </div>
            )}
            {picked.regs.length > 1 && (
              <div className="toolbar att-tools">
                <small className="vnote">다른 등록:</small>
                {picked.regs.map((g, i) => <button key={i} className="btn-ghost" aria-pressed={g.date === regDate} style={{ minHeight: 30, padding: "2px 10px", fontSize: 13 }} onClick={() => pickReg(picked, g)}>{g.date.slice(2).replace(/-/g, ".")} · {g.program}</button>)}
              </div>
            )}
            <button className="btn-ghost" style={{ minHeight: 30, padding: "2px 10px", fontSize: 13, alignSelf: "flex-start" }} onClick={() => setEdit(!edit)}>{edit ? "수정 닫기" : "내용이 다르면 직접 수정"}</button>
            {edit && (
              <div className="rf-grid">
                <label className="field"><span>등록일</span><input type="date" value={regDate} onChange={(e) => setRegDate(e.target.value)} /></label>
                <label className="field"><span>담당자</span>
                  <select value={trainer} onChange={(e) => setTrainer(e.target.value)}><option value="">선택</option>{trainers.map((t) => <option key={t}>{t}</option>)}</select>
                </label>
                <label className="field"><span>등록 프로그램</span>
                  <select value={program} onChange={(e) => setProgram(e.target.value)}>{REFUND_PROGRAMS.filter((x) => branch === "sl" || x.dur === 50).map((x) => <option key={x.id} value={x.id}>{x.label} ({won(method === "cash" ? x.price : Math.round(x.price * 1.1))})</option>)}</select>
                </label>
                <label className="field"><span>사용 횟수</span>
                  <select value={used} onChange={(e) => setUsed(Number(e.target.value))}>
                    {Array.from({ length: 10 }, (_, i) => i).filter((i) => i < p.sessions).map((i) => <option key={i} value={i}>{i === 0 ? "없음" : `${i}회`}</option>)}
                  </select>
                </label>
              </div>
            )}
          </div>
        )}
        <label className="field" style={{ marginTop: 12 }}><span>환불 사유</span><textarea rows={3} value={reason} onChange={(e) => { setReason(e.target.value); const t = e.target; t.style.height = "auto"; t.style.height = `${t.scrollHeight + 2}px`; }} placeholder="예: 이사로 이용이 어려움" /></label>
      </div>}
      {branch && picked && c && (
        <div className="branch visits rf-calc">
          <h3>환불 금액</h3>
          <ul>
            <li><span>등록 총액 {method === "cash" ? "(현금: 부가세 제외)" : "(부가세 포함)"}</span><b>{won(c.price)}</b></li>
            <li><span>위약금 (등록 총액의 10%)</span><b>− {won(c.penalty)}</b></li>
            <li><span>사용 공제 ({c.used}회 × 정가 {won(c.unit)})</span><b>− {won(c.deduct)}</b></li>
            <li className="rf-total"><span>최종 환불금</span><b>{won(c.total)}</b></li>
          </ul>
          {method === "card" && <>
            <p className="vnote">카드는 부분취소가 안 돼서, 차액을 먼저 입금받고 카드 결제를 전액 취소해요.</p>
            <ul>
              <li><span>카드 결제 금액 (등록 총액{c.trialWith ? " + 첫 방문 7.7만" : ""})</span><b>{won(c.paid)}</b></li>
              <li><span>최종 환불금</span><b>− {won(c.total)}</b></li>
              <li className="rf-total"><span>입금받을 차액</span><b>{won(c.diff)}</b></li>
            </ul>
          </>}
          <div className="rf-warns">
          {period && (period.ok
            ? <p className="rf-ok">✅ 환불 가능 기간이에요. 등록일 {period.reg}부터 {p.sessions}주, <b>{period.until}까지</b> ({period.days}일 남음)</p>
            : <p className="err">⚠️ 환불 가능 기간이 지났어요. 등록일 {period.reg}부터 {p.sessions}주, {period.until}에 마감됐어요.</p>)}
          {c.overHalf && c.used > 0 && <p className="err">⚠️ 전체 회차의 50% 이상을 이용했어요. 약관상 환불 불가 대상이에요.</p>}
          </div>
          <label className="field" style={{ marginTop: 10 }}><span>회원 안내 문구</span><textarea rows={method === "card" ? 13 : 7} readOnly value={guide} onFocus={(e) => e.target.select()} /></label>
          <button className="btn-ghost" style={{ minHeight: 40, padding: "6px 16px", alignSelf: "flex-start", margin: "14px 0 22px" }} onClick={copyGuide}>{copied ? "복사했어요 ✓" : "📋 안내 문구 복사"}</button>
          <button className="primary" disabled={!ready || busy} onClick={save}>{busy ? "저장 중…" : "환불 기록 저장"}</button>
          {msg && <p className="vnote">{msg}</p>}
        </div>
      )}
      {locked ? (
        <div className="branch visits">
          <h3>환불 통계 · 기록 <small>대표 전용</small></h3>
          <div className="rf-act">
            <input type="password" value={pinIn} onChange={(e) => setPinIn(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (sessionStorage.setItem("ongi-refund-pin", pinIn), setPin(pinIn))} placeholder="승인 번호" />
            <button className="primary" style={{ minHeight: 38 }} onClick={() => { sessionStorage.setItem("ongi-refund-pin", pinIn); setPin(pinIn); }}>열기</button>
          </div>
          {pin && <p className="err">승인 번호가 맞지 않아요.</p>}
        </div>
      ) : (<>
        <RefundStats items={items ?? []} />
        <RefundRecords items={items} staffKey={staffKey} pin={pin} reload={load} />
      </>)}
    </div>
  );
}

const kst = (iso: string) => new Date(new Date(iso).getTime() + 9 * 3600_000).toISOString().slice(0, 10);

/** 환불 통계 (2026-12-31 대표): 기간별 총액, 날짜별·담당자별·지점별. 반려 건은 제외. */
function RefundStats({ items }: { items: RefundRecord[] }) {
  const [range, setRange] = useState<"this" | "last" | "3m" | "all">("this");
  const today = kst(new Date().toISOString());
  const ym = today.slice(0, 7);
  const lastYm = (() => { const [y, m] = ym.split("-").map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`; })();
  const from3 = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const rows = items.filter((r) => statusOf(r) !== "rejected").filter((r) =>
    range === "this" ? kst(r.at).startsWith(ym) : range === "last" ? kst(r.at).startsWith(lastYm) : range === "3m" ? r.at >= from3 : true);
  const sum = (xs: RefundRecord[]) => xs.reduce((a, r) => a + r.total, 0);
  const group = (key: (r: RefundRecord) => string) => {
    const m = new Map<string, RefundRecord[]>();
    for (const r of rows) { const k = key(r); m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m.entries()];
  };
  const byDate = group((r) => kst(r.at)).sort((a, b) => b[0].localeCompare(a[0]));
  const byTrainer = group((r) => r.trainer).sort((a, b) => sum(b[1]) - sum(a[1]));
  const byBranch = group((r) => r.branch ?? "-").sort((a, b) => sum(b[1]) - sum(a[1]));
  const done = rows.filter((r) => statusOf(r) === "done");
  const diff = rows.filter((r) => r.method === "card").reduce((a, r) => a + (r.diff ?? 0), 0);
  const Table = ({ title, data, fmt }: { title: string; data: [string, RefundRecord[]][]; fmt?: (k: string) => string }) => (
    <div className="rf-stat-col">
      <h4>{title}</h4>
      {!data.length && <p className="vnote">없음</p>}
      <ul>{data.map(([k, xs]) => <li key={k}><span>{fmt ? fmt(k) : k}</span><span>{xs.length}건</span><b>{won(sum(xs))}</b></li>)}</ul>
    </div>
  );
  return (
    <div className="branch visits">
      <h3>환불 통계</h3>
      <div className="toolbar att-tools">
        {([["this", "이번 달"], ["last", "지난 달"], ["3m", "최근 3개월"], ["all", "전체"]] as const).map(([k, l]) => <button key={k} className="att-btn" aria-pressed={range === k} onClick={() => setRange(k)}>{l}</button>)}
      </div>
      <div className="rf-auto" style={{ marginTop: 10 }}>
        <div><small>환불 건수</small><b>{rows.length}건</b></div>
        <div><small>환불 총액</small><b>{won(sum(rows))}</b></div>
        <div><small>처리 완료</small><b>{done.length}건 · {won(sum(done))}</b></div>
        <div><small>카드 차액 입금</small><b>{won(diff)}</b></div>
      </div>
      <p className="vnote">반려 건은 빼고 계산해요. 카드 환불도 실제로 돌려주는 금액(최종 환불금) 기준이에요.</p>
      <div className="rf-stats">
        <Table title="날짜별" data={byDate} fmt={(k) => k.slice(2).replace(/-/g, ".")} />
        <Table title="담당자별" data={byTrainer} />
        <Table title="지점별" data={byBranch} />
      </div>
    </div>
  );
}

/** 환불 기록 + 검증 단계: 승인 대기 → 대표 승인/반려 → 처리 완료 */
function RefundRecords({ items, staffKey, pin, reload }: { items: RefundRecord[] | null; staffKey: string; pin: string; reload: () => void }) {
  const [tab, setTab] = useState<RefundStatus | "all">("requested");
  const [act, setAct] = useState<{ id: string; to: RefundStatus } | null>(null);
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const list = (items ?? []).filter((r) => tab === "all" || statusOf(r) === tab);
  const count = (t: RefundStatus) => (items ?? []).filter((r) => statusOf(r) === t).length;
  const md = (iso: string) => kst(iso).slice(2).replace(/-/g, ".");
  const send = async () => {
    if (!act) return;
    setErr("");
    const r = await fetch("/api/staff/refunds", { method: "PATCH", headers: { "x-staff-key": staffKey, "Content-Type": "application/json" }, body: JSON.stringify({ id: act.id, status: act.to, pin, note }) }).then((x) => x.json()).catch(() => ({ error: "저장하지 못했어요." }));
    if (r.error) return setErr(r.error);
    setAct(null); setNote(""); reload();
  };
  const ACT: Record<RefundStatus, { label: string; to: RefundStatus; ph?: string }[]> = {
    requested: [{ label: "대표 승인", to: "approved", ph: "메모 (선택)" }, { label: "반려", to: "rejected", ph: "반려 사유 (필수)" }],
    approved: [{ label: "처리 완료", to: "done", ph: "처리 내용 (필수) 예: 12/31 이체 완료 / 차액 입금 확인 후 카드 취소" }, { label: "승인 취소", to: "requested" }],
    done: [{ label: "되돌리기", to: "requested" }],
    rejected: [{ label: "다시 검토", to: "requested" }],
  };
  return (
    <div className="branch visits">
      <h3>환불 기록 · 검증</h3>
      <div className="rf-protocol">
        <b>검증 순서</b>
        <ol>
          <li><b>접수</b>: 직원이 저장하면 대표님께 문자가 가요. 사이트가 노션 기록과 약관 기준으로 자동 확인해요.</li>
          <li><b>대표 승인</b>: 자동 확인 항목과 회원 안내 내용을 보고 승인하거나 반려해요.</li>
          <li><b>처리</b>: 승인된 건만 이체하거나 카드 취소를 하고, 처리 내용을 적어 완료로 바꿔요.</li>
        </ol>
      </div>
      <div className="toolbar att-tools" style={{ marginTop: 10 }}>
        {(["requested", "approved", "done", "rejected"] as RefundStatus[]).map((t) => <button key={t} className="att-btn" aria-pressed={tab === t} onClick={() => setTab(t)}>{STATUS_LABEL[t]} {count(t)}</button>)}
        <button className="att-btn" aria-pressed={tab === "all"} onClick={() => setTab("all")}>전체 {(items ?? []).length}</button>
      </div>
      {items && !list.length && <p className="vnote">해당하는 기록이 없어요.</p>}
      <ul className="sc-list">
        {list.map((r) => {
          const st = statusOf(r);
          return (
            <li key={r.id}>
              <b>{STATUS_LABEL[st]} · {r.name} · {won(r.total)}{r.method === "card" && r.diff != null ? ` (차액 입금 ${won(r.diff)})` : ""}</b>
              <small>{md(r.at)} 접수 · {r.branch ? `${r.branch} · ` : ""}{PAY_LABEL[r.method]} · {r.program}{r.regDate ? ` (등록 ${r.regDate.slice(2).replace(/-/g, ".")})` : ""} · 사용 {r.used}회 · 담당 {r.trainer}</small>
              {r.reason && <small>사유: {r.reason}</small>}
              <small>{r.method === "card" ? `${r.cardType ? `${r.cardType} · ` : ""}승인 ${r.approval} (${r.approvalDate})${r.trialWith ? " · 첫 방문 함께 결제" : ""}` : `${r.method === "cash" ? "현금 결제 · " : ""}계좌: ${r.account ?? "-"}`}</small>
              {r.checks && (r.checks.length
                ? <div className="rf-checks">{r.checks.map((c) => <span key={c}>⚠️ {c}</span>)}</div>
                : <div className="rf-checks ok"><span>✅ 자동 검증 이상 없음</span></div>)}
              {r.approvedBy && <small>{st === "rejected" ? "반려" : "승인"}: {r.approvedBy}{r.approvedAt ? ` (${md(r.approvedAt)})` : ""}{r.rejectNote ? ` · ${r.rejectNote}` : ""}</small>}
              {r.doneBy && <small>처리: {r.doneBy}{r.done ? ` (${md(r.done)})` : ""}{r.doneNote ? ` · ${r.doneNote}` : ""}</small>}
              <div className="toolbar att-tools">
                {ACT[st].map((a) => <button key={a.to} className="btn-ghost" aria-pressed={act?.id === r.id && act.to === a.to} style={{ minHeight: 34, padding: "4px 14px" }} onClick={() => { setAct({ id: r.id, to: a.to }); setNote(""); setErr(""); }}>{a.label}</button>)}
              </div>
              {act?.id === r.id && (
                <div className="rf-act">
                  {ACT[st].find((a) => a.to === act.to)?.ph && <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={ACT[st].find((a) => a.to === act.to)?.ph} />}
                  <button className="primary" style={{ minHeight: 38 }} onClick={send}>확인</button>
                  <button className="btn-ghost" style={{ minHeight: 38 }} onClick={() => setAct(null)}>닫기</button>
                  {err && <p className="err">{err}</p>}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
