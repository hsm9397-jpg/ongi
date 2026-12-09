"use client";
// 홈 시안(/new): 긴 한 페이지를 장(章)으로 나눠 한 번에 한 장만 보여 줌. 내용은 기존 홈 그대로 (2026-12-09 대표)
import { useEffect, useState } from "react";

const BOOK = "go"; // 예약하기가 있는 장

export type Chapter = { id: string; label: string };

export default function Chapters({ chapters }: { chapters: Chapter[] }) {
  const [active, setActive] = useState(chapters[0].id);

  useEffect(() => {
    const panes = () => Array.from(document.querySelectorAll<HTMLElement>("[data-ch]"));
    const show = (id: string, scrollTo?: HTMLElement | null, noScroll?: boolean) => {
      panes().forEach((p) => p.classList.toggle("on", p.dataset.ch === id));
      document.querySelectorAll<HTMLElement>("[data-ch-tab]").forEach((t) => t.classList.toggle("on", t.dataset.chTab === id));
      document.querySelector(`[data-ch-tab="${id}"]`)?.scrollIntoView({ block: "nearest", inline: "center" });
      setActive(id);
      if (noScroll) return;
      requestAnimationFrame(() => {
        const el = scrollTo ?? document.querySelector<HTMLElement>(`[data-ch="${id}"]`);
        if (!el) return;
        const y = el.getBoundingClientRect().top + window.scrollY - (scrollTo ? 64 : 56);
        window.scrollTo({ top: Math.max(0, y), behavior: "smooth" });
      });
    };
    // 어떤 링크(#trial, #branches 등)를 눌러도 그 내용이 있는 장을 열고 그 위치로
    const goHash = (hash: string) => {
      const id = decodeURIComponent(hash.replace(/^#/, ""));
      if (!id || id === "top") return false;
      if (chapters.some((c) => c.id === id)) return show(id), true;
      const el = document.getElementById(id);
      const pane = el?.closest<HTMLElement>("[data-ch]");
      if (!el || !pane) return false;
      show(pane.dataset.ch!, el);
      return true;
    };
    const onClick = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      const go = t.closest<HTMLElement>("[data-ch-go]");
      if (go) {
        e.preventDefault();
        show(go.dataset.chGo!);
        return;
      }
      const a = t.closest<HTMLAnchorElement>("a[href^='#']");
      // 예약 버튼(#trial, #pt)은 예약 장만 열고 스크롤은 예약 화면이 직접 함
      if (a && /^#(trial|pt)$/.test(a.getAttribute("href")!)) {
        show(BOOK, null, true);
        return;
      }
      if (a && goHash(a.getAttribute("href")!)) {
        e.preventDefault();
        history.replaceState(null, "", a.getAttribute("href")!);
      }
    };
    document.addEventListener("click", onClick, true);
    const onHash = () => (/^#(trial|pt)$/.test(location.hash) ? show(BOOK, null, true) : goHash(location.hash));
    window.addEventListener("hashchange", onHash);
    if (location.hash) setTimeout(onHash, 50);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("hashchange", onHash);
    };
  }, [chapters]);

  const i = chapters.findIndex((c) => c.id === active);
  return (
    <div className="ch-progress" aria-hidden="true">
      {chapters.map((c, k) => <span key={c.id} className={k <= i ? "done" : ""} />)}
    </div>
  );
}
