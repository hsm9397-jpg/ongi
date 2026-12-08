"use client";
import { useEffect, useState } from "react";

/** 2027-01-01(KST)부터 자동 표시: 본점(온기PT&근막이완) 근막이완 신규 회원 금액 (2026-12-08 대표) */
const FROM = Date.parse("2027-01-01T00:00:00+09:00");

export default function MainPriceNote() {
  const [on, setOn] = useState(false);
  useEffect(() => setOn(Date.now() >= FROM), []);
  if (!on) return null;
  return (
    <div className="pr-card pr-main">
      <h3>본점 근막이완 <small>온기 PT&amp;근막이완 (잠원동 1호점) · 신규 회원</small></h3>
      <ul>
        <li><span className="pr-name">1회</span><b>13.2만원</b></li>
        <li><span className="pr-name">5회</span><b>60.5만원</b></li>
        <li><span className="pr-name">10회</span><b>110만원</b></li>
      </ul>
      <p className="pr-main-note">대표가 직접 진행하는 본점 근막이완은 2027년 1월 1일 이후 신규 회원님께 위 금액이 적용됩니다. 기존 회원님은 기존과 동일한 금액으로 이용하실 수 있습니다.</p>
    </div>
  );
}
