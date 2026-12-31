"use client";
import { useEffect, useState } from "react";
import { TermsBody } from "./Terms";
import { PRICES } from "@/config/site";
import { post, useReadEnd, CheckItem } from "./CheckinKiosk";

// 직원용 등록 안내 (2026-12-29 대표): 첫 화면 오른쪽 아래 작은 "이용 약관" → 금액 → 이용 약관 동의 → 계좌 안내
// 처음 온 고객에게는 약관을 보여주지 않고, 등록(결제)할 때만 직원이 이 화면을 띄운다.
const STEPS = ["서비스 금액", "이용 약관", "결제 방식"];
// 본점(1호점) 근막이완은 2027-01-01부터 신규 회원 금액 (MainPriceNote와 같음)
const MAIN_FROM = Date.parse("2027-01-01T00:00:00+09:00");
const MAIN_2027 = [{ name: "1회", price: "13.2만원" }, { name: "5회", price: "60.5만원" }, { name: "10회", price: "110만원" }];

export default function KioskRegister({ ckey, branch, onHome, onStay }: { ckey: string | null; branch: string; onHome: () => void; onStay: (v: boolean) => void }) {
  const [step, setStep] = useState(0);
  const [chk, setChk] = useState<Record<string, boolean>>({});
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [now, setNow] = useState(0);
  useEffect(() => setNow(Date.now()), []);
  const rd = useReadEnd(step);
  useEffect(() => { onStay(step === 2); return () => onStay(false); }, [step, onStay]);
  const tog = (k: string) => setChk((x) => ({ ...x, [k]: !x[k] }));
  const digits = phone.replace(/\D/g, "");
  const termsOk = ["t1", "t2", "t3", "t4"].every((k) => chk[k]) && name.trim().length >= 2 && /^01\d{8,9}$/.test(digits);

  const agree = async () => {
    setBusy(true); setErr("");
    try { await post({ action: "terms", key: ckey, name: name.trim(), phone: digits }); setStep(2); }
    catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  // 퍼스널 트레이닝(PT)은 태블릿 등록 안내에서 뺌 (2026-12-29 대표)
  const packages = PRICES.packages.filter((p) => !p.title.includes("PT")).map((p) => ({
    ...p,
    items: (branch === "main" && now >= MAIN_FROM && p.title.startsWith("근막이완") ? MAIN_2027 : p.items).filter((it) => !it.name.startsWith("첫 방문")),
  }));
  const w = PRICES.wallet;
  // 선릉점은 25분·50분·80분 가격표 (2026-12-31 대표 가격표 이미지, 부가세 별도가 ×1.1 = 부가세 포함가)
  const SL_TABLE: [string, string, string, string][] = [
    ["25분 집중 이완", "6.6만원", "30.8만원", "59.4만원"],
    ["50분 토탈 케어", "11만원", "49.5만원", "88만원"],
    ["80분 전신 케어", "17.6만원", "79.2만원", "140.8만원"],
  ];

  return (
    <div className="ck-card">
      <div className="ck-steps">{STEPS.map((s, i) => <span key={s} className={i <= step ? "on" : ""} />)}</div>
      <p className="ck-stepname">{step + 1} / {STEPS.length} · {STEPS[step]}</p>
      <div className="ck-scroll ck-big-text" ref={rd.ref} onScroll={rd.onScroll}>
        {step === 0 && (
          <div className="ck-price">
            {/* 2026-12-29 대표: 근막이완·금액권 박스 구분, 안내 문구 주황 강조 */}
            {branch === "sl" ? (
              <section className="ck-pbox">
                <h3>근막이완 컨디셔닝 <small>패키지권</small></h3>
                <table className="ck-ptable">
                  <thead><tr><th>프로그램</th><th>1회</th><th>5회</th><th>10회</th></tr></thead>
                  <tbody>{SL_TABLE.map(([n, a, b, c]) => <tr key={n}><td>{n}</td><td>{a}</td><td>{b}</td><td>{c}</td></tr>)}</tbody>
                </table>
                <p className="ck-em">1회당 1주의 환불 가능 기한이 주어집니다. (예: 10회 → 10주)<br />사용 기한이 없으며, 비용 없이 양도할 수 있습니다.</p>
              </section>
            ) : packages.map((p) => (
              <section key={p.title} className="ck-pbox">
                <h3>{p.title} <small>패키지권</small></h3>
                <ul>{p.items.map((it) => <li key={it.name}><span>{it.name}</span><b>{it.price}</b>{"note" in it && it.note ? <small>{String(it.note)}</small> : null}</li>)}</ul>
                <p className="ck-em">1회당 1주의 환불 가능 기한이 주어집니다. (예: 10회 → 10주)<br />사용 기한이 없으며, 비용 없이 양도할 수 있습니다.</p>
              </section>
            ))}
            <section className="ck-pbox">
              <h3>{w.title} <small>멤버십 / 차감 방식</small></h3>
              <ul>
                <li className="ck-wrow"><span>결제 <b>{w.pay}</b></span><small>{w.bonus}</small><b>총 {w.total}</b></li>
                {w.deduct.filter(([a]) => a !== "PT").map(([a, b]) => <li key={a}><span>{a}</span><b>{b}</b>{a === "근막이완" && <small>32회 분량</small>}</li>)}
              </ul>
              <p className="ck-note">이용 기간 15개월 · 가족·지인과 함께 사용 가능</p>
              <p className="ck-em">스케줄 고정 가능 · 기간 경과 후에도 금액 소멸 없음 (혜택만 소멸)</p>
            </section>
            <p className="ck-note ck-vat"><b>{PRICES.vat}</b></p>
          </div>
        )}
        {step === 1 && (
          <>
            <ol className="ck-ol ck-checks">
              <CheckItem on={!!chk["t1"]} locked={!rd.end} toggle={() => tog("t1")}>패키지권 환불 기한은 근막이완 1회당 1주입니다. 기간이 지나더라도 사용가능하지만 환불은 불가합니다.</CheckItem>
              <CheckItem on={!!chk["t2"]} locked={!rd.end} toggle={() => tog("t2")}>패키지권은 비용없이 양도, 공유 가능합니다.<br />멤버십은 결제일로부터 15개월간 유효하며, 만료 후 추가 적립금은 소멸되고 잔액은 정가 기준으로 차감됩니다.<br />금액은 소멸되지 않습니다. 기간 내 재결제 시 잔액 기간은 새 멤버십 기간으로 연장됩니다.</CheckItem>
              <CheckItem on={!!chk["t3"]} locked={!rd.end} toggle={() => tog("t3")}>환불은 위약금 등록총액의 10%와 이용 회차를 일반 정가로 산정한 금액을 공제한 후 진행합니다.<br />전체 회차의 50% 이상 이용 시 환불이 불가하지만 잔여 회차는 사용할 수 있습니다.</CheckItem>
              <CheckItem on={!!chk["t4"]} locked={!rd.end} toggle={() => tog("t4")}>예약 변경은 가능하나 당일 취소는 사유와 관계없이 1회 차감됩니다.<br />담당자 사정으로 당일 취소 시 이용 회차 1회를 추가 제공합니다.</CheckItem>
            </ol>
            <p className="ck-note">※ 패키지권·멤버십 관련 항목은 해당 상품 구매 시 적용됩니다.</p>
            <details className="ck-full"><summary>이용 약관 전문 보기</summary><TermsBody /></details>
            <div className="ck-form">
              <label>성명 *<input value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" /></label>
              <label>연락처 *<input value={phone} inputMode="numeric" placeholder="010-0000-0000" onChange={(e) => setPhone(e.target.value)} autoComplete="off" /></label>
            </div>
          </>
        )}
        {step === 2 && (
          <div className="ck-bank">
            {/* 2026-12-29 대표 */}
            <h2>결제 방식</h2>
            <ol className="ck-pay">
              <li>카드 결제</li>
              <li>서울페이</li>
              <li>계좌 이체
                <div className="ck-bankbox"><p>우리은행</p><b>1005-904-902579</b><p>예금주 현승민 (온기 근막이완)</p></div>
              </li>
              <li>현금 <small>현금영수증 발행</small></li>
            </ol>
          </div>
        )}
      </div>
      {step === 1 && !rd.end && <p className="ck-hint">↓ 약관을 끝까지 내려서 읽어 주세요</p>}
      {err && <p className="ck-err">{err}</p>}
      <div className="ck-row">
        <button className="ck-btn ck-ghost" onClick={() => (step === 1 ? setStep(0) : onHome())}>{step === 1 ? "이전" : "처음으로"}</button>
        {step === 0 && <button className="ck-btn" onClick={() => setStep(1)}>다음</button>}
        {step === 1 && <button className="ck-btn" disabled={!termsOk || busy} onClick={agree}>동의하고 다음</button>}
        {step === 2 && <button className="ck-btn" onClick={onHome}>완료</button>}
      </div>
    </div>
  );
}
