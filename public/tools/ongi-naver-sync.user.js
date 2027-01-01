// ==UserScript==
// @name         온기 · 네이버 간편예약관리 캘린더 맞추기
// @namespace    https://www.온기.com
// @version      0.3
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

  /** 스위치 요소 찾기: 그 점의 요소에서 위로 올라가며 스위치처럼 생긴 것 (role=switch·checkbox·aria-checked·폭 40~90 높이 18~45 둥근 것) */
  function switchAt(x, y) {
    let el = document.elementFromPoint(x, y);
    if (!el || box.contains(el)) return null;
    for (let i = 0, e = el; e && i < 6; i++, e = e.parentElement) {
      if (e.matches('[role="switch"], input[type="checkbox"], [aria-checked], [aria-pressed]')) return e;
      const inner = e.querySelector && e.querySelector('[role="switch"], input[type="checkbox"], [aria-checked]');
      if (inner && e.getBoundingClientRect().width < 120) return inner;
    }
    for (let i = 0, e = el; e && i < 6; i++, e = e.parentElement) {
      const r = e.getBoundingClientRect();
      if (r.width >= 36 && r.width <= 90 && r.height >= 16 && r.height <= 46) return e;
    }
    return null;
  }

  const rgb = (c) => (c.match(/\d+(\.\d+)?/g) || []).map(Number);
  function greenIn(el) {
    const all = [el, ...el.querySelectorAll("*")];
    for (const e of all) {
      const cs = getComputedStyle(e);
      for (const c of [cs.backgroundColor, cs.borderColor]) {
        const [r, g, b, a = 1] = rgb(c);
        if (a > 0.3 && g > 120 && g > r + 50 && g > b + 30) return true;
      }
    }
    return false;
  }

  function isOn(el) {
    const inp = el.matches("input") ? el : el.querySelector('input[type="checkbox"]');
    if (inp) return inp.checked;
    const a = el.getAttribute("aria-checked") ?? el.getAttribute("aria-pressed");
    if (a != null) return a === "true";
    return greenIn(el); // 네이버 켜짐 = 초록
  }

  function desc(el) {
    if (!el) return "없음";
    return `${el.tagName.toLowerCase()}${el.getAttribute("role") ? "[role=" + el.getAttribute("role") + "]" : ""}${el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : ""} ${Math.round(el.getBoundingClientRect().width)}x${Math.round(el.getBoundingClientRect().height)}`;
  }

  /** 줄마다: 시간 글자를 화면 가운데로 스크롤 → 그 높이 · 첫 방문 칸 스위치 위치(칸 제목 왼쪽 + 36px)의 요소 */
  async function rows() {
    const h = productHeader();
    if (!h) throw new Error('"첫 방문" 상품 칸을 찾지 못했어요');
    const list = [];
    for (const { time, el } of timeLabels()) {
      el.scrollIntoView({ block: "center" });
      await sleep(60);
      const t = el.getBoundingClientRect(), hr = h.getBoundingClientRect();
      const y = t.top + t.height / 2;
      let sw = null;
      for (const dx of [36, 28, 44, 20, 52]) { sw = switchAt(hr.left + dx, y); if (sw) break; }
      list.push({ time, sw, y });
    }
    return list;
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
      const list = await rows();
      const changes = [], lines = [`${j.branch} · ${date}`];
      for (const r of list) {
        if (!r.sw) { lines.push(`${r.time}  (스위치 없음)`); continue; }
        const target = want.has(r.time) ? want.get(r.time) : false; // 근무 밖 시간은 닫기
        const now = isOn(r.sw);
        if (now !== target) changes.push({ ...r, target });
        lines.push(`${r.time}  ${now ? "켜짐" : "꺼짐"} → ${target ? "켜기" : "끄기"}${now === target ? " (그대로)" : " ✱"}`);
      }
      if (!list.some((r) => r.sw)) throw new Error("스위치를 찾지 못했어요. 화면 캡처를 온기 담당에게 보내 주세요.");
      lines.push("", "진단: " + desc((list.find((r) => r.sw) || {}).sw), changes.length ? `바꿀 곳 ${changes.length}개 (✱). 맞으면 [적용]` : "이미 캘린더와 같아요");
      out.textContent = lines.join("\n");
      plan = changes;
      box.querySelector("#ongi-apply").disabled = !changes.length;
    } catch (e) { out.textContent = "⚠ " + e.message; }
  }

  async function apply() {
    if (!plan) return;
    box.querySelector("#ongi-apply").disabled = true;
    const fails = [];
    for (const c of plan) {
      const lab = timeLabels().find((x) => x.time === c.time);
      if (lab) { lab.el.scrollIntoView({ block: "center" }); await sleep(150); }
      const h = productHeader(), t = lab.el.getBoundingClientRect(), hr = h.getBoundingClientRect();
      const sw = switchAt(hr.left + 36, t.top + t.height / 2) || c.sw;
      if (isOn(sw) === c.target) continue;
      sw.click();
      await sleep(800);
      const ok = [...document.querySelectorAll("button")].find((b) => /^(확인|적용|저장)$/.test((b.textContent || "").trim()) && !box.contains(b) && b.getBoundingClientRect().width > 0);
      if (ok) { ok.click(); await sleep(800); }
      if (isOn(switchAt(hr.left + 36, t.top + t.height / 2) || sw) !== c.target) fails.push(c.time);
    }
    out.textContent += fails.length ? `\n\n⚠ 안 바뀐 시간: ${fails.join(", ")}` : "\n\n적용했어요. 다시 확인합니다…";
    await sleep(1500);
    if (!fails.length) await preview();
  }

  box.querySelector("#ongi-prev").onclick = preview;
  box.querySelector("#ongi-apply").onclick = apply;
})();
