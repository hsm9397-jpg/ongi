"use client";
import { useRef, useState } from "react";
import { REVIEWS } from "@/config/site";

const TABS = ["근막이완 컨디셔닝", "PT"] as const;
const LONG = 110; // 이보다 긴 후기는 처음에 6줄까지만

export default function Reviews() {
  const [tab, setTab] = useState<(typeof TABS)[number]>(TABS[0]);
  // 2026-12-18 대표: 긴 후기 때문에 모든 카드가 같이 길어지지 않게, 카드는 내용 높이대로 + 긴 후기는 6줄까지만 보이고 '더 보기'
  const [open, setOpen] = useState<Set<string>>(new Set());
  const track = useRef<HTMLDivElement>(null);
  const list = REVIEWS.filter((r) => r.menu === tab);
  return (
    <>
      <div className="rv-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); track.current?.scrollTo({ left: 0 }); }}>
            {t}
          </button>
        ))}
      </div>
      <div className="rv-track" ref={track}>
        {list.map((r, i) => (
          <figure key={tab + i} className="rv-card">
            <span className="rv-q" aria-hidden="true">“</span>
            <blockquote className={r.text.length > LONG && !open.has(tab + i) ? "rv-clamp" : undefined}>{r.text}</blockquote>
            {r.text.length > LONG && (
              <button type="button" className="rv-toggle" onClick={() => setOpen((o) => { const n = new Set(o); if (n.has(tab + i)) n.delete(tab + i); else n.add(tab + i); return n; })}>
                {open.has(tab + i) ? "접기" : "더 보기"}
              </button>
            )}
            <figcaption><b>{r.who}</b><span>{r.menu} · {r.src ?? "네이버"} 후기</span></figcaption>
          </figure>
        ))}
      </div>
    </>
  );
}
