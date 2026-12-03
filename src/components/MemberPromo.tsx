"use client";
import { useState } from "react";
import { PROMOS } from "@/config/site";

/** 회원 페이지: 진행 중인 프로모션 (내용은 site.ts PROMOS, 비어 있으면 '준비 중') · 2026-12-03 대표 */
export default function MemberPromo() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="ghost mp-book mp-c-promo" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        🎁 진행 중인 프로모션
      </button>
      {open && (
        <div className="mp-info mp-promo">
          {PROMOS.length ? (
            PROMOS.map((p, i) => (
              <div key={i} className="promo-item">
                <h4>{p.title}</h4>
                {p.period && <small>{p.period}</small>}
                {p.body.map((line, j) => <p key={j}>{line}</p>)}
              </div>
            ))
          ) : (
            <p className="note">지금 진행 중인 프로모션을 준비하고 있어요. 곧 안내해 드릴게요.</p>
          )}
          <p className="mp-hint">자세한 내용은 담당 선생님께 문의해 주세요.</p>
        </div>
      )}
    </>
  );
}
