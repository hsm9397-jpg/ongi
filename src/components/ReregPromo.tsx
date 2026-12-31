"use client";
import { useEffect, useState } from "react";

/** 회원 페이지: 2027 회원 감사 재등록 프로모션 (2027-01-01 ~ 03-31 KST 자동 표시, 2026-12-31 대표) */
const FROM = new Date("2027-01-01T00:00:00+09:00").getTime();
const UNTIL = new Date("2027-03-31T23:59:59+09:00").getTime();
const KAKAO = "http://pf.kakao.com/_eYctn/chat";

/** hideFor: 이 선생님 담당 회원에게는 안 보임 (본점 회원 제외, 2026-12-31 대표) */
export default function ReregPromo({ hideFor = [] }: { hideFor?: string[] }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const t = Date.now();
    if (t < FROM || t > UNTIL) return;
    let token = "";
    try { token = JSON.parse(localStorage.getItem("ongi-member") || "null")?.token ?? ""; } catch {}
    if (!token) return;
    fetch("/api/members/info", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
      .then((r) => r.json())
      .then((j) => { if (!j.error && !j.expired && !hideFor.includes(j.trainer ?? "")) setOn(true); })
      .catch(() => null);
  }, [hideFor]);
  if (!on) return null;
  return (
    <div className="an" id="promo">
      <section className="mp-card an-card">
        <h2>회원님께 감사드립니다 🎍</h2>
        <p><b>새해 복 많이 받으세요.</b></p>
        <p>2026년 한 해, 온기를 믿고 찾아주신 회원님 덕분에 온기는 쉼 없이 성장할 수 있었습니다.</p>
        <p>그 마음에 보답하고자 2027년의 시작을 <b>회원 감사 재등록 프로모션</b>으로 준비했습니다.</p>
        <p>올해도 회원님의 몸이 편안하고 움직임이 자유로울 수 있도록, 온기가 늘 곁에서 함께하겠습니다.</p>
      </section>
      <section className="mp-card an-card">
        <img className="ev-img" src="/event/rereg-2027q1.webp" alt="온기 회원 감사 재등록 프로모션: 재등록 시 10% 할인, 기간 2027년 1월 1일부터 3월 31일까지, 프로모션 적용 횟수 제한 없음" />
        <dl className="an-dl" style={{ marginTop: 14 }}>
          <div><dt>혜택</dt><dd>재등록 시 <b>10% 할인</b></dd></div>
          <div><dt>기간</dt><dd>2027년 1월 1일 ~ 3월 31일</dd></div>
          <div><dt>횟수</dt><dd>적용 횟수 제한 없음<small>기간 안에 재등록하실 때마다 할인이 적용됩니다.</small></dd></div>
        </dl>
        <a className="ghost mp-book" href={KAKAO} target="_blank" rel="noreferrer" style={{ marginTop: 12 }}>카카오톡으로 재등록 문의</a>
      </section>
    </div>
  );
}
