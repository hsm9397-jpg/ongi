// ==UserScript==
// @name         온기 · 네이버 간편예약관리 캘린더 맞추기
// @namespace    https://www.온기.com
// @version      0.9
// @description  간편예약관리 화면에서 "첫 방문" 상품 스위치를 온기 구글 캘린더 빈자리에 맞춰 켜고 끈다. 미리보기·적용 + 5분마다 자동(바뀐 날짜만), 새벽 전체 점검.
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
  const EVERY_MIN = 5; // 자동 간격
  const FULL_HOUR = 4; // 매일 이 시각(한국시간) 이후 첫 확인은 전체 점검
  const MAX_DAYS = 30;

  const biz = (location.pathname.match(/bizes\/(\d+)/) || [])[1];
  const K = (k) => `${k}:${biz}`;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const kst = () => new Date(Date.now() + 9 * 3600e3);
  const kstToday = () => kst().toISOString().slice(0, 10);
  const kstHour = () => kst().getUTCHours();
  const hm = () => kst().toISOString().slice(11, 16);

  function getKey() {
    let k = GM_getValue("ongiKey", "");
    if (!k) {
      k = (prompt("온기 직원 화면 > 네이버 연동 탭의 key를 붙여 넣어 주세요 (처음 한 번만)") || "").trim();
      if (k) GM_setValue("ongiKey", k);
    }
    return k;
  }

  function fetchPlan(date, days, product) {
    return new Promise((res, rej) => {
      GM_xmlhttpRequest({
        method: "GET",
        url: `${API}?key=${encodeURIComponent(getKey())}&biz=${biz}&date=${date}&days=${days}&product=${encodeURIComponent(product || "")}`,
        onload: (r) => {
          try {
            const j = JSON.parse(r.responseText);
            if (r.status === 401) { GM_setValue("ongiKey", ""); return rej(new Error("key가 틀렸어요. 미리보기를 눌러 key를 새로 넣어 주세요.")); }
            if (r.status !== 200) return rej(new Error(j.error || `오류 ${r.status}`));
            res(j);
          } catch (e) { rej(e); }
        },
        onerror: () => rej(new Error("온기 서버에 연결하지 못했어요")),
      });
    });
  }

  const leaves = () => [...document.querySelectorAll("body *")].filter((e) => e.children.length === 0 && !box.contains(e));

  /** 화면 위쪽 날짜 "27. 1. 4. 월" → { date: 2027-01-04, el } */
  function shownDateEl() {
    for (const e of leaves()) {
      const m = (e.textContent || "").trim().match(/^(\d{2,4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*[월화수목금토일]?$/);
      if (m) { const y = m[1].length === 2 ? "20" + m[1] : m[1]; return { date: `${y}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`, el: e }; }
    }
    return null;
  }
  const shownDate = () => (shownDateEl() || {}).date || null;

  /** 날짜 옆 < > 버튼: 날짜 글자와 같은 줄에서 왼쪽/오른쪽으로 가장 가까운 클릭 요소 */
  function arrows() {
    const d = shownDateEl();
    if (!d) return {};
    const r = d.el.getBoundingClientRect(), cy = r.top + r.height / 2;
    const cands = [...document.querySelectorAll('button, a, [role="button"]')].filter((b) => {
      if (box.contains(b)) return false;
      const br = b.getBoundingClientRect();
      return br.width > 0 && br.width < 80 && Math.abs(br.top + br.height / 2 - cy) < 30 && !/\d/.test((b.textContent || "").trim());
    });
    const prev = cands.filter((b) => b.getBoundingClientRect().right <= r.left + 2).sort((a, b) => b.getBoundingClientRect().left - a.getBoundingClientRect().left)[0];
    const next = cands.filter((b) => b.getBoundingClientRect().left >= r.right - 2).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)[0];
    return { prev, next };
  }

  /** 네이버 화면을 그 날짜로 옮긴다 */
  async function goTo(date) {
    for (let guard = 0; guard < 80; guard++) {
      const cur = shownDate();
      if (!cur) throw new Error("화면의 날짜를 읽지 못했어요");
      if (cur === date) { await sleep(700); return; }
      const a = arrows();
      const btn = cur < date ? a.next : a.prev;
      if (!btn) throw new Error("날짜 넘기기 버튼을 찾지 못했어요");
      btn.scrollIntoView({ block: "center" });
      btn.click();
      for (let w = 0; w < 30 && shownDate() === cur; w++) await sleep(150);
      await sleep(400);
    }
    throw new Error(`${date}로 넘기지 못했어요`);
  }

  /** 첫 방문 상품 칸 제목들 (선릉처럼 여러 개일 수 있음), 왼쪽부터 */
  function productHeaders() {
    return [...document.querySelectorAll("body *")]
      .filter((e) => !box.contains(e) && PRODUCT.test(e.textContent || "") && [...e.children].every((k) => !PRODUCT.test(k.textContent || "")) && e.getBoundingClientRect().width > 0)
      .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
  }
  const productNames = () => [...new Set(productHeaders().map((h) => h.textContent.trim()))];
  const headerOf = (name) => productHeaders().find((h) => h.textContent.trim() === name);

  const timeLabels = () => leaves().filter((e) => /^\d{2}:\d{2}$/.test((e.textContent || "").trim())).map((e) => ({ time: e.textContent.trim(), el: e }));

  /** 그 점의 요소에서 위로 올라가며 스위치처럼 생긴 것 */
  function switchAt(x, y) {
    const el = document.elementFromPoint(x, y);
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
    for (const e of [el, ...el.querySelectorAll("*")]) {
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
    return greenIn(el);
  }
  function desc(el) {
    if (!el) return "없음";
    const r = el.getBoundingClientRect();
    return `${el.tagName.toLowerCase()}${el.getAttribute("role") ? "[role=" + el.getAttribute("role") + "]" : ""}${typeof el.className === "string" && el.className ? "." + el.className.trim().split(/\s+/).slice(0, 2).join(".") : ""} ${Math.round(r.width)}x${Math.round(r.height)}`;
  }

  async function switchFor(label, product) {
    // 클릭 뒤 화면이 다시 그려지면 예전 요소는 사라지므로 시간 글자로 다시 찾는다
    if (!label.el.isConnected) label = timeLabels().find((x) => x.time === label.time) || label;
    label.el.scrollIntoView({ block: "center" });
    await sleep(80);
    const h = headerOf(product);
    if (!h) throw new Error(`"${product}" 상품 칸을 찾지 못했어요`);
    const t = label.el.getBoundingClientRect(), hr = h.getBoundingClientRect(), y = t.top + t.height / 2;
    for (const dx of [36, 28, 44, 20, 52]) { const s = switchAt(hr.left + dx, y); if (s) return s; }
    return null;
  }

  /** 그 줄, 그 상품 칸의 "예약수/정원" 글자가 꽉 찼는지 */
  function isFull(r, product) {
    const h = headerOf(product);
    if (!h || !r.lab.el.isConnected) return false;
    const hr = h.getBoundingClientRect(), t = r.lab.el.getBoundingClientRect(), y = t.top + t.height / 2;
    const cnt = leaves().find((e) => {
      const m = (e.textContent || "").trim().match(/^(\d+)\/(\d+)$/);
      if (!m) return false;
      const b = e.getBoundingClientRect();
      return Math.abs(b.top + b.height / 2 - y) < 30 && b.left > hr.left - 20 && b.left < hr.left + 320;
    });
    const m = cnt && cnt.textContent.trim().match(/^(\d+)\/(\d+)$/);
    return !!m && +m[2] > 0 && +m[1] >= +m[2];
  }

  async function readRows(product) {
    const rows = [];
    for (const lab of timeLabels()) rows.push({ time: lab.time, lab, sw: await switchFor(lab, product) });
    return rows;
  }

  /** 지금 화면(그 날짜)을 want(time→open)에 맞춘다 */
  async function syncShown(want, dryRun, product) {
    let rows = await readRows(product);
    // 화면이 늦게 그려질 수 있어 조금 기다렸다 한 번 더
    if (!rows.some((r) => r.sw)) { await sleep(2500); rows = await readRows(product); }
    // 스위치가 하나도 없는 날(지난 시간만 남은 오늘, 휴무일 등)은 건너뜀
    if (!rows.some((r) => r.sw)) return { changed: [], fails: [], lines: ["이 날짜는 켜고 끌 스위치가 없어요 (지난 시간·휴무일). 건너뜁니다."], none: true };
    const changed = [], fails = [], lines = [];
    for (const r of rows) {
      if (!r.sw) { lines.push(`${r.time}  (스위치 없음)`); continue; }
      const target = want.has(r.time) ? want.get(r.time) : false; // 근무 밖 시간은 닫기
      const now = isOn(r.sw);
      lines.push(`${r.time}  ${now ? "켜짐" : "꺼짐"} → ${target ? "켜기" : "끄기"}${now === target ? " (그대로)" : " ✱"}`);
      if (now === target) continue;
      // 이미 정원이 다 찬 시간(예: 1/1)은 끄지 않고 둔다 (예약이 있는 칸을 건드리지 않기 위해, 어차피 더 안 받음)
      if (!target && isFull(r, product)) { lines[lines.length - 1] = `${r.time}  켜짐 (정원 참, 그대로)`; continue; }
      changed.push(r.time);
      if (dryRun) continue;
      r.sw.click();
      await sleep(800);
      const ok = [...document.querySelectorAll("button")].find((b) => /^(확인|적용|저장)$/.test((b.textContent || "").trim()) && !box.contains(b) && b.getBoundingClientRect().width > 0);
      if (ok) { ok.click(); await sleep(800); }
      const again = await switchFor(r.lab, product);
      if (!again || isOn(again) !== target) fails.push(r.time);
    }
    lines.push("", "진단: " + desc((rows.find((r) => r.sw) || {}).sw));
    return { changed, fails, lines };
  }

  // ---------- 상자 ----------
  const box = document.createElement("div");
  box.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:99999;background:#fff;border:2px solid #8c6849;border-radius:12px;padding:12px;width:310px;font:14px/1.5 sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.2)";
  box.innerHTML = `<b style="color:#8c6849">온기 캘린더 맞추기</b>
    <div style="margin:6px 0"><label><input type="checkbox" id="ongi-auto"> 자동 (${EVERY_MIN}분마다, 바뀐 날짜만)</label><br>
    오늘부터 <input id="ongi-days" type="number" min="1" max="${MAX_DAYS}" style="width:48px"> 일<br>
    <label><input type="checkbox" id="ongi-rot"> 이 창 하나로 모든 지점 돌기</label></div>
    <div id="ongi-status" style="color:#8c6849;font-size:13px"></div>
    <div id="ongi-out" style="max-height:300px;overflow:auto;margin:8px 0;white-space:pre-line;font-size:13px"></div>
    <button id="ongi-prev">이 날짜 미리보기</button> <button id="ongi-apply" disabled>적용</button> <button id="ongi-all">전체 맞추기</button>`;
  document.body.appendChild(box);
  const $ = (s) => box.querySelector(s);
  const out = $("#ongi-out"), status = $("#ongi-status");
  const days = () => Math.min(Math.max(Number($("#ongi-days").value) || 14, 1), MAX_DAYS);
  $("#ongi-days").value = GM_getValue(K("days"), 14);
  $("#ongi-auto").checked = GM_getValue(K("auto"), false);
  $("#ongi-days").onchange = () => GM_setValue(K("days"), days());
  $("#ongi-auto").onchange = () => { GM_setValue(K("auto"), $("#ongi-auto").checked); if ($("#ongi-auto").checked) GM_setValue("bizList", [...new Set([...GM_getValue("bizList", []), biz])]); if ($("#ongi-auto").checked) tick(false); else status.textContent = "자동 꺼짐"; };

  // ---------- 한 창으로 지점 돌기 (Chrome은 안 보이는 탭을 재워서, 보이는 창 하나가 지점을 차례로 넘어감) ----------
  // 자동이 켜진 지점 목록(bizList)을 순서대로 방문: 지점 하나 맞추면 바로 다음 지점 주소로, 한 바퀴 끝나면 5분 채우고 처음으로
  const bizList = () => GM_getValue("bizList", []);
  const rotOn = () => GM_getValue("rotate", false);
  const remember = () => { const l = bizList(); if (!l.includes(biz)) { l.push(biz); GM_setValue("bizList", l); } };
  $("#ongi-rot").checked = rotOn();
  $("#ongi-rot").onchange = () => {
    GM_setValue("rotate", $("#ongi-rot").checked);
    if ($("#ongi-rot").checked) { $("#ongi-auto").checked = true; GM_setValue(K("auto"), true); remember(); if (!busy) tick(false); }
    else status.textContent = "지점 돌기 꺼짐";
  };
  let rotTimer = null;
  function rotateNext() {
    if (!rotOn() || !$("#ongi-auto").checked) return;
    const list = bizList().filter((b) => b === biz || GM_getValue(`auto:${b}`, false));
    if (list.length < 2) return; // 지점이 하나뿐이면 그냥 이 창에서 5분마다
    const i = list.indexOf(biz), next = list[(i + 1) % list.length];
    const last = i === list.length - 1;
    const wait = last ? Math.max(0, GM_getValue("cycleAt", 0) - Date.now()) : 1500;
    status.textContent += last ? ` · ${Math.ceil(wait / 60e3)}분 뒤 첫 지점부터 다시` : " · 다음 지점으로 이동";
    clearTimeout(rotTimer);
    rotTimer = setTimeout(() => { if (!busy && rotOn()) location.href = location.href.replace(/bizes\/\d+/, `bizes/${next}`); }, wait);
  }

  let busy = false, pending = null;
  const applied = () => GM_getValue(K("applied"), {}); // date → { "09:00": true, … } 마지막으로 맞춘 계획
  const saveApplied = (date, plan) => { const a = applied(); a[date] = plan; for (const d of Object.keys(a)) if (d < kstToday()) delete a[d]; GM_setValue(K("applied"), a); };
  const planObj = (slots) => Object.fromEntries((slots || []).map((s) => [s.time, s.open]));
  const plansObj = (plans) => Object.fromEntries(Object.entries(plans).map(([n, sl]) => [n, planObj(sl)]));
  const norm = (o) => JSON.stringify(Object.keys(o).sort().map((k) => [k, typeof o[k] === "object" ? norm(o[k]) : o[k]]));
  const same = (a, b) => !!a && !!b && norm(a) === norm(b);

  async function preview() {
    if (busy) return;
    busy = true; pending = null; $("#ongi-apply").disabled = true;
    try {
      const date = shownDate();
      if (!date) throw new Error("화면의 날짜를 읽지 못했어요");
      const names = productNames();
      if (!names.length) throw new Error('"첫 방문" 상품 칸을 찾지 못했어요');
      out.textContent = `${date} 캘린더 읽는 중…`;
      const lines = [], plans = {};
      let total = 0;
      for (const name of names) {
        const j = await fetchPlan(date, 1, name);
        const slots = j.dates[date] || [];
        plans[name] = slots;
        const r = await syncShown(new Map(slots.map((x) => [x.time, x.open])), true, name);
        total += r.changed.length;
        lines.push(`[${name}] ${j.branch} · ${(j.trainers || []).join("·")}`, ...r.lines, "");
      }
      out.textContent = [date, ...lines, total ? `바꿀 곳 ${total}개 (✱). 맞으면 [적용]` : "이미 캘린더와 같아요"].join("\n");
      pending = { date, plans };
      $("#ongi-apply").disabled = !total;
      if (!total) saveApplied(date, plansObj(plans));
    } catch (e) { out.textContent = "⚠ " + e.message; }
    busy = false;
  }

  async function apply() {
    if (!pending || busy) return;
    busy = true; $("#ongi-apply").disabled = true;
    try {
      if (shownDate() !== pending.date) await goTo(pending.date);
      let changed = 0; const fails = [];
      for (const [name, slots] of Object.entries(pending.plans)) {
        const r = await syncShown(new Map(slots.map((x) => [x.time, x.open])), false, name);
        changed += r.changed.length; fails.push(...r.fails.map((t) => `${t}(${name.slice(0, 12)})`));
      }
      if (!fails.length) saveApplied(pending.date, plansObj(pending.plans));
      out.textContent += fails.length ? `\n\n⚠ 안 바뀐 시간: ${fails.join(", ")}` : `\n\n적용했어요 (${changed}곳).`;
    } catch (e) { out.textContent += "\n⚠ " + e.message; }
    busy = false;
  }

  /** 온기 서버에 "살아 있음" 신호 (직원 화면 표시, 1시간 없으면 관리자 문자) */
  function beat(ok, msg) {
    const key = GM_getValue("ongiKey", "");
    if (!key) return;
    GM_xmlhttpRequest({ method: "POST", url: API, headers: { "Content-Type": "application/json" }, data: JSON.stringify({ key, biz, ok, msg }), onload: () => {}, onerror: () => {} });
  }

  /** 자동/전체: 상품별 계획을 한 번에 받아 바뀐 날짜만(full이면 전부) 네이버 화면을 넘기며 맞춘다 */
  async function tick(full) {
    if (busy) return;
    busy = true;
    const start = shownDate();
    if (rotOn()) { const l = bizList().filter((b) => b === biz || GM_getValue(`auto:${b}`, false)); if (l[0] === biz) GM_setValue("cycleAt", Date.now() + EVERY_MIN * 60e3); }
    try {
      const today = kstToday(), n = days();
      status.textContent = `${hm()} 캘린더 확인 중…`;
      const names = productNames();
      if (!names.length) throw new Error('"첫 방문" 상품 칸을 찾지 못했어요');
      const byProduct = {};
      for (const name of names) byProduct[name] = (await fetchPlan(today, n, name)).dates;
      const dates = Object.keys(byProduct[names[0]]).sort();
      const planFor = (d) => Object.fromEntries(names.map((nm) => [nm, byProduct[nm][d] || []]));
      const done = applied();
      const todo = dates.filter((d) => full || !same(done[d], plansObj(planFor(d))));
      const log = [];
      for (const [i, d] of todo.entries()) {
        status.textContent = `${hm()} ${d} 맞추는 중… (${i + 1}/${todo.length})`;
        await goTo(d);
        const parts = [], fails = [];
        let none = true;
        for (const nm of names) {
          const r = await syncShown(new Map(planFor(d)[nm].map((x) => [x.time, x.open])), false, nm);
          if (!r.none) none = false;
          if (r.changed.length) parts.push(`${names.length > 1 ? (((nm.match(/\((.*)\)/) || [])[1]) || "일반").slice(0, 6) + " " : ""}${r.changed.join(" ")}`);
          fails.push(...r.fails);
        }
        if (!fails.length) saveApplied(d, plansObj(planFor(d)));
        log.push(none ? `${d.slice(5)} 스위치 없음 (건너뜀)` : `${d.slice(5)} ${parts.length ? parts.join(" / ") + " 바꿈" : "그대로"}${fails.length ? " ⚠ " + fails.join(" ") + " 실패" : ""}`);
      }
      if (full) GM_setValue(K("fullDay"), today);
      if (start && todo.length && shownDate() !== start) await goTo(start).catch(() => null);
      if (log.length) out.textContent = log.join("\n");
      status.textContent = `${hm()} ${todo.length ? `${todo.length}일 맞춤` : "바뀐 것 없음"}${$("#ongi-auto").checked ? ` · 다음 확인 ${EVERY_MIN}분 뒤` : ""}`;
      beat(true, todo.length ? `${todo.length}일 맞춤` : "바뀐 것 없음");
    } catch (e) {
      status.textContent = `${hm()} ⚠ ${e.message}`;
      beat(false, e.message);
      if (start && shownDate() !== start) await goTo(start).catch(() => null);
    }
    busy = false;
    rotateNext();
  }

  $("#ongi-prev").onclick = preview;
  $("#ongi-apply").onclick = apply;
  $("#ongi-all").onclick = () => tick(true);

  // 자동: 5분마다 바뀐 날짜만. 새벽 FULL_HOUR시 이후 그날 첫 확인은 전체 점검(직원이 손으로 바꾼 것까지)
  setInterval(() => {
    if (!$("#ongi-auto").checked) return;
    if (rotOn() && bizList().filter((b) => b === biz || GM_getValue(`auto:${b}`, false)).length > 1) return; // 지점 돌기 중엔 이동이 대신함
    tick(kstHour() >= FULL_HOUR && GM_getValue(K("fullDay"), "") !== kstToday());
  }, EVERY_MIN * 60e3);
  // 로그인 유지: 자동이 켜져 있으면 6시간마다 새로고침
  setTimeout(() => { if ($("#ongi-auto").checked && !busy) location.reload(); }, 6 * 3600e3);
  if ($("#ongi-auto").checked) remember();
  if ($("#ongi-auto").checked) { status.textContent = "자동 켜짐 · 곧 확인합니다"; setTimeout(() => tick(false), 4000); }
})();
