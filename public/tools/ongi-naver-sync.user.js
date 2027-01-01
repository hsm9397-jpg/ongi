// ==UserScript==
// @name         온기 · 네이버 간편예약관리 캘린더 맞추기
// @namespace    https://www.온기.com
// @version      0.2
// @description  간편예약관리 화면에서 "첫 방문" 상품 스위치를 온기 구글 캘린더 빈자리에 맞춰 켜고 끈다. 먼저 미리보기, 확인 후 적용.
// @match        https://partner.booking.naver.com/bizes/*/simple-management*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      www.xn--ok0bn86b.com
// ==/UserScript==

(function () {
  "use strict";
  const API = "https://www.xn--ok0bn86b.com/api/naver-plan";
  const PRODUCT = /첫\s*방문/; // 맞출 상품 칸 제목

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const center = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };

  function getKey() {
    let k = GM_getValue("ongiKey", "");
    if (!k) {
      k = (prompt("온기 직원 화면 > 네이버 연동 탭의 key를 붙여 넣어 주세요 (처음 한 번만)") || "").trim();
      if (k) GM_setValue("ongiKey", k);
    }
    return k;
  }

  function fetchPlan(biz, date) {
    return new Promise((res, rej) => {
      GM_xmlhttpRequest({
        method: "GET",
        url: `${API}?key=${encodeURIComponent(getKey())}&biz=${biz}&date=${date}`,
        onload: (r) => {
          try {
            const j = JSON.parse(r.responseText);
            if (r.status === 401) { GM_setValue("ongiKey", ""); return rej(new Error("key가 틀렸어요. 다시 눌러서 key를 새로 넣어 주세요.")); }
            if (r.status !== 200) return rej(new Error(j.error || `오류 ${r.status}`));
            res(j);
          } catch (e) { rej(e); }
        },
        onerror: () => rej(new Error("온기 서버에 연결하지 못했어요")),
      });
    });
  }

  /** 화면 위쪽 날짜 "27. 1. 4. 월" → 2027-01-04 */
  function shownDate() {
    const els = [...document.querySelectorAll("body *")].filter((e) => e.children.length === 0);
    for (const e of els) {
      const m = (e.textContent || "").trim().match(/^(\d{2,4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*[월화수목금토일]?$/);
      if (m) { const y = m[1].length === 2 ? "20" + m[1] : m[1]; return `${y}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`; }
    }
    return null;
  }

  /** 상품 칸 제목 요소 (가장 작은 요소) */
  function productHeader() {
    const c = [...document.querySelectorAll("body *")].filter((e) => PRODUCT.test(e.textContent || "") && [...e.children].every((k) => !PRODUCT.test(k.textContent || "")));
    return c[0] || null;
  }

  /** 시간 줄 "08:00" 요소들 */
  function timeLabels() {
    return [...document.querySelectorAll("body *")]
      .filter((e) => e.children.length === 0 && /^\d{2}:\d{2}$/.test((e.textContent || "").trim()))
      .map((e) => ({ time: e.textContent.trim(), el: e }));
  }

  /** 스위치 후보: role=switch, checkbox, aria-checked/aria-pressed 버튼 */
  function switches() {
    return [...document.querySelectorAll('[role="switch"], input[type="checkbox"], button[aria-checked], button[aria-pressed]')]
      .map((el) => (el.tagName === "INPUT" && el.getBoundingClientRect().width < 4 ? el.closest("label") || el.parentElement : el))
      .filter((el) => el && el.getBoundingClientRect().width > 0);
  }

  function isOn(el) {
    const inp = el.matches("input") ? el : el.querySelector('input[type="checkbox"]');
    if (inp) return inp.checked;
    const a = el.getAttribute("aria-checked") ?? el.getAttribute("aria-pressed");
    if (a != null) return a === "true";
    return /\b(on|active|checked|is-on|selected)\b/i.test(el.className || "");
  }

  /** 줄별로 첫 방문 칸의 스위치를 찾는다 (화면 위치 기준) */
  function rows() {
    const h = productHeader();
    if (!h) throw new Error('"첫 방문" 상품 칸을 찾지 못했어요');
    const hr = h.getBoundingClientRect();
    // 칸 너비: 제목 기준 좌우로 넓게 (다음 칸 제목 전까지)
    // 칸 범위: 제목 왼쪽 ~ 제목 왼쪽+280px (옆 상품 칸 스위치가 섞이지 않게), 같은 줄에서 제목 왼쪽에 가장 가까운 스위치
    const colL = hr.left - 60, colR = hr.left + 280;
    const sw = switches();
    return timeLabels().map(({ time, el }) => {
      const t = center(el);
      const same = sw.filter((x) => { const c = center(x); return Math.abs(c.y - t.y) < Math.max(t.r.height, 30) && c.x > colL && c.x < colR; });
      same.sort((a, b) => Math.abs(center(a).x - hr.left) - Math.abs(center(b).x - hr.left));
      return { time, sw: same[0] || null };
    });
  }

  const box = document.createElement("div");
  box.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:99999;background:#fff;border:2px solid #8c6849;border-radius:12px;padding:12px;width:300px;font:14px/1.5 sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.2)";
  box.innerHTML = '<b style="color:#8c6849">온기 캘린더 맞추기</b><div id="ongi-out" style="max-height:320px;overflow:auto;margin:8px 0;white-space:pre-line"></div><button id="ongi-prev">미리보기</button> <button id="ongi-apply" disabled>적용</button>';
  document.body.appendChild(box);
  const out = box.querySelector("#ongi-out");
  let plan = null;

  async function preview() {
    plan = null; box.querySelector("#ongi-apply").disabled = true;
    try {
      const biz = location.pathname.match(/bizes\/(\d+)/)[1];
      const date = shownDate();
      if (!date) throw new Error("화면의 날짜를 읽지 못했어요");
      out.textContent = `${date} 캘린더 읽는 중…`;
      const j = await fetchPlan(biz, date);
      const want = new Map((j.dates[date] || []).map((s) => [s.time, s.open]));
      const list = rows();
      const changes = [], lines = [`${j.branch} · ${date}`];
      for (const r of list) {
        if (!r.sw) continue;
        const target = want.has(r.time) ? want.get(r.time) : false; // 근무 밖 시간은 닫기
        const now = isOn(r.sw);
        if (now !== target) changes.push({ ...r, target });
        lines.push(`${r.time}  ${now ? "켜짐" : "꺼짐"} → ${target ? "켜기" : "끄기"}${now === target ? " (그대로)" : " ✱"}`);
      }
      if (!list.some((r) => r.sw)) throw new Error("스위치를 찾지 못했어요. 화면 캡처를 온기 담당에게 보내 주세요.");
      lines.push("", changes.length ? `바꿀 곳 ${changes.length}개 (✱). 맞으면 [적용]` : "이미 캘린더와 같아요");
      out.textContent = lines.join("\n");
      plan = changes;
      box.querySelector("#ongi-apply").disabled = !changes.length;
    } catch (e) { out.textContent = "⚠ " + e.message; }
  }

  async function apply() {
    if (!plan) return;
    box.querySelector("#ongi-apply").disabled = true;
    for (const c of plan) {
      c.sw.click();
      await sleep(700);
      // 확인 창이 뜨면 "확인" 버튼 누르기
      const ok = [...document.querySelectorAll("button")].find((b) => /^(확인|적용|저장)$/.test((b.textContent || "").trim()) && !box.contains(b) && b.getBoundingClientRect().width > 0);
      if (ok) { ok.click(); await sleep(700); }
    }
    out.textContent += "\n\n적용했어요. 다시 확인합니다…";
    await sleep(1500);
    await preview();
  }

  box.querySelector("#ongi-prev").onclick = preview;
  box.querySelector("#ongi-apply").onclick = apply;
})();
