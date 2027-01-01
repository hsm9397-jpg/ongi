"use client";

import RefundDesk from "./RefundDesk";
import { useCallback, useEffect, useState } from "react";
import StaffPosts from "./StaffPosts";

type Ev = { title: string; allDay: boolean; start: string; end: string; startHour: number; kind: "trial" | "member" | "other"; fromWeb: boolean };
type T = { id: string; name: string; connected: boolean; events: Ev[] };
type CK = { days: number[]; total: number; todayByBranch: Record<string, number> };
type V = { ready: boolean; days?: { date: string; visitors: number; views: number }[]; total?: number; totalViews?: number; since?: string | null; clicks?: { trial: CK; pt: CK } | null; branchNames?: Record<string, string>; members?: { days: number[]; total: number } | null };
type B = { id: string; name: string; beds: number; firstHour: number; lastHour: number; trainers: T[] };

const DOW = ["일", "월", "화", "수", "목", "금", "토"];
const kstToday = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
const shift = (d: string, n: number) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const label = (d: string) => {
  const x = new Date(`${d}T00:00:00Z`);
  return `${x.getUTCMonth() + 1}월 ${x.getUTCDate()}일 (${DOW[x.getUTCDay()]})`;
};

export default function StaffBoard() {
  const [key, setKey] = useState("");
  const [authed, setAuthed] = useState(false);
  const [date, setDate] = useState(kstToday());
  const [filter, setFilter] = useState("all");
  const [tab, setTab] = useState<"main" | "insight" | "voc" | "board" | "sessions" | "terms" | "checkin" | "naver" | "refund">("main");
  const [data, setData] = useState<B[] | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [visits, setVisits] = useState<V | null>(null);

  useEffect(() => {
    try {
      const k = sessionStorage.getItem("ongi-staff");
      if (k) { setKey(k); setAuthed(true); }
    } catch {}
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const res = await fetch(`/api/staff/schedule?date=${date}`, { headers: { "x-staff-key": key } });
      const j = await res.json();
      if (res.status === 401) { setAuthed(false); throw new Error(j.error); }
      if (!res.ok) throw new Error(j.error);
      setData(j.branches);
      fetch("/api/staff/visits", { headers: { "x-staff-key": key } })
        .then((r) => (r.ok ? r.json() : null))
        .then((v) => v && setVisits(v))
        .catch(() => {});
      try { sessionStorage.setItem("ongi-staff", key); } catch {}
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [date, key]);

  useEffect(() => { if (authed) load(); }, [authed, load]);

  if (!authed) {
    return (
      <form className="login" onSubmit={(e) => { e.preventDefault(); setAuthed(true); }}>
        <div className="brand"><small>Conditioning Studio</small><h1>지점 스케줄</h1></div>
        <div className="field">
          <label htmlFor="pw">직원 비밀번호</label>
          <input id="pw" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoFocus />
        </div>
        {err && <div className="err">{err}</div>}
        <button className="primary" type="submit">들어가기</button>
      </form>
    );
  }

  const shown = (data ?? []).filter((b) => filter === "all" || b.id === filter);
  const timed = shown.flatMap((b) => b.trainers.flatMap((t) => t.events.filter((e) => !e.allDay && e.kind !== "other")));
  const cap = shown.reduce((s, b) => s + b.beds * (b.lastHour - b.firstHour + 1), 0);
  const trial = timed.filter((e) => e.kind === "trial").length;

  return (
    <>
      <div className="brand"><small>Conditioning Studio</small><h1 style={{ lineHeight: 1.25, marginTop: 4 }}>{tab === "insight" ? "방문자 인사이트" : tab === "voc" ? "고객의 소리" : tab === "board" ? "게시판" : tab === "sessions" ? "회차 점검" : tab === "terms" ? "약관 동의(홈페이지)" : tab === "checkin" ? "출석" : tab === "naver" ? "네이버 예약 자동 등록" : tab === "refund" ? "환불 처리" : "지점 스케줄"}</h1></div>
      <nav className="staff-tabs" aria-label="직원 화면 메뉴">
        <button aria-pressed={tab === "main"} onClick={() => setTab("main")}>예약 현황 · 알림톡</button>
        <button aria-pressed={tab === "insight"} onClick={() => setTab("insight")}>인사이트</button>
        <button aria-pressed={tab === "board"} onClick={() => setTab("board")}>게시판</button>
        <button aria-pressed={tab === "voc"} onClick={() => setTab("voc")}>고객의 소리</button>
        <button aria-pressed={tab === "sessions"} onClick={() => setTab("sessions")}>회차 점검</button>
        <button aria-pressed={tab === "checkin"} onClick={() => setTab("checkin")}>출석</button>
        <button aria-pressed={tab === "naver"} onClick={() => setTab("naver")}>네이버 연동</button>
        <button aria-pressed={tab === "terms"} onClick={() => setTab("terms")}>약관 동의(홈페이지)</button>
        <button aria-pressed={tab === "refund"} onClick={() => setTab("refund")}>환불 처리</button>
      </nav>
      {tab === "board" ? (
        <StaffPosts staffKey={key} />
      ) : tab === "terms" ? (
        <TermsAgree staffKey={key} />
      ) : tab === "refund" ? (
        <RefundDesk staffKey={key} />
      ) : tab === "naver" ? (
        <NaverSync staffKey={key} />
      ) : tab === "checkin" ? (
        <Attendance staffKey={key} />
      ) : tab === "sessions" ? (
        <><MemberProbe staffKey={key} /><SessionCheck staffKey={key} /></>
      ) : tab === "voc" ? (
        <VocBoard staffKey={key} />
      ) : tab === "insight" ? (
        <>
          <Visits v={visits} />
          <Insight staffKey={key} />
        </>
      ) : (
      <>
      <div className="toolbar">
        <div className="left">
          <button className="ghost" onClick={() => setDate(shift(date, -1))} aria-label="전날">‹</button>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="날짜" />
          <button className="ghost" onClick={() => setDate(shift(date, 1))} aria-label="다음날">›</button>
          <button className="ghost" onClick={() => setDate(kstToday())}>오늘</button>
          <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="지점">
            <option value="all">전 지점</option>
            {(data ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <button className="ghost" onClick={load} disabled={loading}>{loading ? "불러오는 중…" : "새로고침"}</button>
        </div>
        <div className="legend">
          <span><i style={{ background: "var(--terra)" }} />체험</span>
          <span><i style={{ background: "var(--brown)" }} />회원·일정</span>
          <span>★ 홈페이지 예약</span>
        </div>
      </div>
      {err && <div className="err">{err}</div>}
      <div className="stats">
        <div className="stat"><small>{label(date)} 전체</small><b>{timed.length}</b></div>
        <div className="stat"><small>체험</small><b>{trial}</b></div>
        <div className="stat"><small>회원·기타 일정</small><b>{timed.length - trial}</b></div>
        <div className="stat"><small>베드 가동률</small><b>{cap ? Math.round((timed.length / cap) * 100) : 0}%</b></div>
      </div>
      <Remind staffKey={key} trial={false} />
      <Remind staffKey={key} trial />
      <AfterTrial staffKey={key} />
      <AlimTest staffKey={key} />
      {shown.map((b) => {
        const hours = Array.from({ length: b.lastHour - b.firstHour + 1 }, (_, i) => b.firstHour + i);
        return (
          <div className="branch" key={b.id}>
            <h3>{b.name} <small>베드 {b.beds} · {b.trainers.map((t) => t.name).join(", ")}</small></h3>
            {b.trainers.map((t) =>
              t.events.filter((e) => e.allDay).map((e, i) => (
                <div className="dayoff" key={`${t.id}-${i}`}>{t.name}: {e.title} (종일)</div>
              ))
            )}
            {b.trainers.filter((t) => !t.connected).map((t) => (
              <div className="dayoff" key={`nc-${t.id}`}>{t.name} 선생님 캘린더가 아직 연결되지 않았어요.{(t as { why?: string }).why ? ` · ${(t as { why?: string }).why}` : ""}</div>
            ))}
            <div className="gridwrap">
              <table className="grid">
                <thead><tr><th />{b.trainers.map((t) => <th key={t.id}>{t.name}</th>)}</tr></thead>
                <tbody>
                  {hours.map((h) => (
                    <tr key={h}>
                      <td className="t">{h}:00</td>
                      {b.trainers.map((t) => {
                        const evs = t.events.filter((e) => !e.allDay && Math.floor(e.startHour) === h);
                        if (!evs.length) return <td key={t.id} className="cell" />;
                        return (
                          <td key={t.id} className={`cell ${evs[0].kind}`}>
                            {evs.map((e, i) => (
                              <span key={i}>
                                <span className="who">{e.fromWeb ? "★ " : ""}{e.title}</span>
                                <span className="meta">{e.start}–{e.end}</span>
                              </span>
                            ))}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
      </>
      )}
    </>
  );
}

function Visits({ v }: { v: V | null }) {
  if (!v) return null;
  if (!v.ready || !v.days) {
    return <div className="dayoff">방문자 수: 아직 저장소가 연결되지 않았어요. (Vercel → Storage → Upstash Redis 연결 필요)</div>;
  }
  const sum = (n: number) => v.days!.slice(0, n).reduce((s, d) => s + d.visitors, 0);
  const week = v.days.slice(0, 7);
  const max = Math.max(1, ...week.map((d) => d.visitors));
  return (
    <div className="branch visits">
      <h3>홈페이지 방문자 <small>{v.since ? `${v.since.slice(2).replace(/-/g, ".")}부터 집계 · ` : ""}같은 기기는 하루 1명으로 셈 · 12/12부터 회원 확인한 기기 제외</small></h3>
      <div className="stats">
        <div className="stat"><small>오늘</small><b>{v.days[0].visitors}</b></div>
        <div className="stat"><small>어제</small><b>{v.days[1]?.visitors ?? 0}</b></div>
        <div className="stat"><small>최근 7일</small><b>{sum(7)}</b></div>
        <div className="stat"><small>누적 방문자</small><b>{v.total ?? 0}</b></div>
      </div>
      <div className="vbars">
        {[...week].reverse().map((d) => (
          <div key={d.date} className="vbar">
            <span className="vn">{d.visitors}</span>
            <i style={{ height: `${Math.round((d.visitors / max) * 100)}%` }} />
            <small>{label(d.date).replace(/^\d+월 /, "")}</small>
          </div>
        ))}
      </div>
      <p className="vnote">최근 30일 {sum(30)}명 · 누적 페이지 조회 {v.totalViews ?? 0}회</p>
      {v.members && (
        <>
          <h3 style={{ marginTop: 18 }}>기존 회원 방문 <small>회원 확인한 기기 · 같은 기기는 하루 1명 · 12/12부터</small></h3>
          <div className="stats">
            <div className="stat"><small>오늘</small><b>{v.members.days[0] ?? 0}</b></div>
            <div className="stat"><small>어제</small><b>{v.members.days[1] ?? 0}</b></div>
            <div className="stat"><small>최근 7일</small><b>{v.members.days.slice(0, 7).reduce((a, b) => a + b, 0)}</b></div>
            <div className="stat"><small>누적</small><b>{v.members.total}</b></div>
          </div>
        </>
      )}
      {v.clicks && (
        <>
          <h3 style={{ marginTop: 18 }}>예약 버튼 누름 <small>네이버 예약으로 넘어간 횟수 (실제 예약 완료 수와는 다를 수 있어요)</small></h3>
          {([["trial", "체험 예약"], ["pt", "PT 상담"]] as const).map(([k, name]) => {
            const c = v.clicks![k];
            const s7 = c.days.slice(0, 7).reduce((a, b) => a + b, 0);
            const by = Object.entries(c.todayByBranch).map(([id, n]) => `${v.branchNames?.[id] ?? id} ${n}`).join(" · ");
            return (
              <div key={k}>
                <div className="stats">
                  <div className="stat"><small>{name} 오늘</small><b>{c.days[0] ?? 0}</b></div>
                  <div className="stat"><small>어제</small><b>{c.days[1] ?? 0}</b></div>
                  <div className="stat"><small>최근 7일</small><b>{s7}</b></div>
                  <div className="stat"><small>누적</small><b>{c.total}</b></div>
                </div>
                {k === "trial" && by && <p className="vnote">오늘 지점별: {by}</p>}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

type RItem = { name: string; when: string; branch: string; trainer: string; status: string; reason?: string };
function Remind({ staffKey, trial }: { staffKey: string; trial: boolean }) {
  const [d, setD] = useState<{ preview: { date: string; items: RItem[] }; last: { at: string; date: string; items: RItem[] } | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const load = async () => {
    setBusy(true); setErr("");
    try {
      const r = await fetch("/api/cron/remind", { method: "POST", headers: { "x-staff-key": staffKey } });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setD(j);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const isT = (i: RItem) => i.name.endsWith("(체험)");
  const groups = (items: RItem[]) => {
    const g = items.filter((i) => isT(i) === trial).map((i) => ({ ...i, name: i.name.replace(/\s*\(체험\)$/, "") }));
    const ok = g.filter((i) => i.status === "send" || i.status === "sent").length;
    return (
      <>
        <p className="vnote">{ok}명 · 못 보냄 {g.length - ok}건</p>
        {g.length ? list(g) : <p className="vnote">없음</p>}
      </>
    );
  };
  const list = (items: RItem[]) => (
    <ul className="rm-list">
      {items.map((i, k) => (
        <li key={k} className={i.status}>
          <b>{i.name}</b> {i.when} · {i.branch} {i.trainer}
          {i.status === "skip" || i.status === "fail" ? <em> — {i.reason}</em> : i.status === "sent" ? <em> — 보냄</em> : null}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="branch visits">
      <h3>{trial ? "체험자 1일전 안내" : "회원 1일전 리마인드"} <small>{trial ? "매일 12시 자동 발송 · 담당 선생님 지점 체험 템플릿" : "매일 12시 자동 발송 · 체험자 제외"}</small></h3>
      {!d && <button className="ghost" onClick={load} disabled={busy}>{busy ? "불러오는 중…" : "내일 발송 대상 미리보기"}</button>}
      {err && <div className="err">{err}</div>}
      {d && (
        <>
          <p className="vnote">다음 12시 발송 대상 ({d.preview.date} 일정)</p>
          {groups(d.preview.items)}
          {d.last && (
            <>
              <p className="vnote">마지막 발송: {new Date(d.last.at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" })} ({d.last.date} 예약분)</p>
              {groups(d.last.items)}
            </>
          )}
        </>
      )}
    </div>
  );
}

function AlimTest({ staffKey }: { staffKey: string }) {
  const [to, setTo] = useState("");
  const [type, setType] = useState("new");
  const [res, setRes] = useState("");
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true); setRes("");
    try {
      const r = await fetch("/api/staff/alimtest", { method: "POST", headers: { "x-staff-key": staffKey, "Content-Type": "application/json" }, body: JSON.stringify({ to, type }) });
      const j = await r.json();
      setRes(j.error ?? (j.ok ? "✓ " : "✕ ") + j.detail);
    } catch (e) { setRes((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="branch visits">
      <h3>알림톡 테스트 <small>입력한 번호로 예시 내용을 보내요</small></h3>
      <div className="left" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input inputMode="numeric" placeholder="01012345678" value={to} onChange={(e) => setTo(e.target.value)} />
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="new">예약 확정</option>
          <option value="change">예약 변경</option>
          <option value="cancel">예약 취소</option>
          <option value="remind">1일전 리마인드</option>
          <option value="staff-new">내부용 · 예약 확정</option>
          <option value="staff-change">내부용 · 예약 변경</option>
          <option value="staff-cancel">내부용 · 예약 취소</option>
        </select>
        <button className="ghost" onClick={send} disabled={busy || to.replace(/\D/g, "").length < 10}>{busy ? "보내는 중…" : "보내기"}</button>
      </div>
      {res && <p className="vnote" style={{ wordBreak: "break-all" }}>{res}</p>}
    </div>
  );
}

function AfterTrial({ staffKey }: { staffKey: string }) {
  const [items, setItems] = useState<(RItem & { from?: string })[] | null>(null);
  const [dbs, setDbs] = useState<{ name: string; status: string }[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [tmr, setTmr] = useState(true);
  const load = async (t = tmr) => {
    setBusy(true); setErr(""); setTmr(t);
    try {
      const r = await fetch("/api/cron/after-trial", { method: "POST", headers: { "x-staff-key": staffKey, "content-type": "application/json" }, body: JSON.stringify({ tomorrow: t }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error);
      setItems(j.items);
      setDbs(j.dbs ?? null);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const label: Record<string, string> = { wait: "대기", sent: "보냄", skip: "못 보냄", fail: "실패" };
  return (
    <div className="branch visits">
      <h3>체험 후 안내 <small>체험 일정 끝나는 시각에 자동 발송</small></h3>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button className={tmr && items ? "" : "ghost"} onClick={() => load(true)} disabled={busy}>내일 체험자 (번호 확인)</button>
        <button className={!tmr && items ? "" : "ghost"} onClick={() => load(false)} disabled={busy}>오늘 체험자 (발송 현황)</button>
      </div>
      {busy && <p className="vnote">불러오는 중…</p>}
      {err && <div className="err">{err}</div>}
      {dbs && <p className="vnote">노션 {dbs.map((d) => `${d.name}: ${d.status}`).join(" · ")}</p>}
      {items && (items.length ? (
        <ul className="rm-list">
          {items.map((i, k) => (
            <li key={k} className={i.status}>
              <b>{i.name}</b> {i.when} 종료 · {i.branch} {i.trainer} — <em>{label[i.status]}{i.reason ? ` · ${i.reason}` : ""}{i.from ? ` · 번호: ${i.from}` : ""}</em>
            </li>
          ))}
        </ul>
      ) : <p className="vnote">{tmr ? "내일" : "오늘"} 체험 일정이 없어요.</p>)}
    </div>
  );
}

type Ins = {
  ready: boolean; days?: number; sessions?: number; homeViews?: number;
  daily?: { date: string; sessions: number; avgSec: number; bookPct: number; clicks: number; naver: number; topRef: string }[];
  refs?: { name: string; n: number }[];
  pages?: { path: string; views: number; avgSec: number }[];
  clicks?: { path: string; label: string; n: number }[];
  videos?: { name: string; plays: number; ends: number }[];
  sections?: { id: string; label: string; reach: number; avgSec: number }[];
};
const mmss = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60}초` : `${s}초`);
const PAGE_NAME: Record<string, string> = { "/": "홈", "/member": "회원 페이지", "/회원": "회원 페이지", "/price": "서비스 금액", "/금액": "서비스 금액", "/privacy": "개인정보처리방침" };
// 많이 본(오래 머문)·많이 누른 순으로 정렬해서 보여줌 (2026-11-23 대표 요청)
function Bars({ rows: raw }: { rows: { label: string; n: number; sub?: string }[] }) {
  const rows = [...raw].sort((a, b) => b.n - a.n);
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <ul className="ins-bars">
      {rows.map((r, i) => (
        <li key={i}>
          <span className="ins-l">{r.label}</span>
          <span className="ins-b"><i style={{ width: `${Math.max(3, Math.round((r.n / max) * 100))}%` }} /></span>
          <b>{r.sub ?? r.n}</b>
        </li>
      ))}
    </ul>
  );
}
function Insight({ staffKey }: { staffKey: string }) {
  const [days, setDays] = useState(7);
  const [d, setD] = useState<Ins | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    setErr("");
    fetch(`/api/staff/insight?days=${days}`, { headers: { "x-staff-key": staffKey } })
      .then((r) => r.json())
      .then((j) => (j.error ? setErr(j.error) : setD(j)))
      .catch(() => setErr("인사이트를 불러오지 못했어요."));
  }, [days, staffKey]);
  if (d && !d.ready) return null;
  const home = d?.pages?.find((p) => p.path === "/");
  const byN = (a: { n: number }, b: { n: number }) => b.n - a.n;
  const homeClicks = (d?.clicks ?? []).filter((c) => c.path === "/").sort(byN);
  const otherClicks = (d?.clicks ?? []).filter((c) => c.path !== "/").sort(byN);
  const reachBase = Math.max(1, d?.sessions ?? 0);
  return (
    <div className="branch visits">
      <h3>방문자 인사이트 <small>어디서 왔고, 어디를 오래 봤고, 무엇을 눌렀는지 · 2026-11-10부터 집계</small></h3>
      <div className="ins-tabs">
        {[[1, "오늘"], [7, "최근 7일"], [30, "최근 30일"]].map(([n, l]) => (
          <button key={n} className={days === n ? "" : "ghost"} onClick={() => setDays(n as number)}>{l}</button>
        ))}
      </div>
      {err && <div className="err">{err}</div>}
      {!d && !err && <p className="vnote">불러오는 중…</p>}
      {d && (
        <>
          <div className="stats">
            <div className="stat"><small>홈 방문</small><b>{d.sessions ?? 0}</b></div>
            <div className="stat"><small>홈 평균 머문 시간</small><b>{mmss(home?.avgSec ?? 0)}</b></div>
            <div className="stat"><small>예약 구간까지 본 비율</small><b>{Math.round(((d.sections?.find((s) => s.id === "book")?.reach ?? 0) / reachBase) * 100)}%</b></div>
            <div className="stat"><small>클릭 수</small><b>{(d.clicks ?? []).reduce((a, c) => a + c.n, 0)}</b></div>
          </div>

          {days > 1 && d.daily && d.daily.length > 0 && (
            <>
              <h4 className="ins-h">날짜별 <small>홈 방문 · 평균 머문 시간 · 예약 구간까지 본 비율 · 네이버 예약 버튼 · 많이 온 곳</small></h4>
              <div className="ins-daily">
                <table>
                  <thead><tr><th>날짜</th><th>방문</th><th>머문 시간</th><th>예약 구간</th><th>네이버 예약</th><th>유입 1위</th></tr></thead>
                  <tbody>
                    {d.daily.map((x) => (
                      <tr key={x.date}>
                        <td>{x.date.slice(5).replace("-", "/")} ({"일월화수목금토"[new Date(`${x.date}T00:00:00Z`).getUTCDay()]})</td>
                        <td><b>{x.sessions}</b></td>
                        <td>{mmss(x.avgSec)}</td>
                        <td>{x.bookPct}%</td>
                        <td>{x.naver}</td>
                        <td>{x.topRef}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <h4 className="ins-h">홈에서 구간별로 머문 시간 <small>평균 · 본 사람 비율</small></h4>
          {d.sections?.length ? (
            <Bars rows={d.sections.map((s) => ({ label: s.label, n: s.avgSec, sub: `${mmss(s.avgSec)} · ${Math.round((s.reach / reachBase) * 100)}%` }))} />
          ) : <p className="vnote">아직 기록이 없어요.</p>}

          <h4 className="ins-h">영상 시청 <small>재생 · 끝까지 본 수 (2026-11-11부터)</small></h4>
          <Bars rows={(d.videos ?? []).map((v) => ({ label: vname(v.name), n: v.plays, sub: `재생 ${v.plays} · 끝까지 ${v.ends}` }))} />

          <h4 className="ins-h">홈에서 많이 누른 것</h4>
          {homeClicks.length ? <Bars rows={homeClicks.slice(0, 15).map((c) => ({ label: vname(c.label), n: c.n }))} /> : <p className="vnote">아직 기록이 없어요.</p>}

          {otherClicks.length > 0 && (
            <>
              <h4 className="ins-h">다른 페이지에서 누른 것</h4>
              <Bars rows={otherClicks.slice(0, 10).map((c) => ({ label: `${PAGE_NAME[c.path] ?? c.path} · ${c.label}`, n: c.n }))} />
            </>
          )}

          <h4 className="ins-h">어디서 왔는지</h4>
          {d.refs?.length ? <Bars rows={d.refs.filter((r) => r.name !== "사이트 안 이동").map((r) => ({ label: r.name, n: r.n }))} /> : <p className="vnote">아직 기록이 없어요.</p>}

          <h4 className="ins-h">페이지별 <small>열람 수 · 평균 머문 시간</small></h4>
          {d.pages?.length ? <Bars rows={d.pages.map((p) => ({ label: PAGE_NAME[p.path] ?? p.path, n: p.views, sub: `${p.views}회 · ${mmss(p.avgSec)}` }))} /> : <p className="vnote">아직 기록이 없어요.</p>}
        </>
      )}
    </div>
  );
}

type VocItem = { id: string; url: string; title: string; content: string; type: string; branch: string; priority: string; created: string };
const VOC_BRANCH: Record<string, string> = {
  "온기PT&근막이완": "온기PT&근막이완",
  "온기 근막이완 더프라이빗": "온기 근막이완",
  "신반포스퀘어점": "신반포스퀘어점",
  "선릉점": "선릉점",
};
const vocDate = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 9 * 3_600_000);
  return `${String(d.getUTCFullYear()).slice(2)}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${String(d.getUTCDate()).padStart(2, "0")} (${DOW[d.getUTCDay()]})`;
};
function VocBoard({ staffKey }: { staffKey: string }) {
  const [items, setItems] = useState<VocItem[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [br, setBr] = useState("all");
  const [ty, setTy] = useState("all");
  const load = useCallback((fresh = false) => {
    setBusy(true); setErr("");
    fetch(`/api/staff/voc${fresh ? "?fresh=1" : ""}`, { headers: { "x-staff-key": staffKey } })
      .then((r) => r.json())
      .then((j) => (j.error ? setErr(j.error) : setItems(j.items)))
      .catch(() => setErr("고객의 소리를 불러오지 못했어요."))
      .finally(() => setBusy(false));
  }, [staffKey]);
  useEffect(() => { load(); }, [load]);
  const all = items ?? [];
  const branches = Object.keys(VOC_BRANCH).filter((b) => all.some((x) => x.branch === b));
  const list = all.filter((x) => (br === "all" || x.branch === br) && (ty === "all" || x.type === ty));
  const good = all.filter((x) => x.type === "좋았어요").length;
  const bad = all.filter((x) => x.type === "아쉬웠어요").length;
  const month = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 7);
  const thisMonth = all.filter((x) => new Date(new Date(x.created).getTime() + 9 * 3_600_000).toISOString().startsWith(month)).length;
  return (
    <>
      {err && <div className="err">{err}</div>}
      {!items && !err && <p className="vnote">불러오는 중…</p>}
      {items && (
        <>
          <div className="stats">
            <div className="stat"><small>전체</small><b>{all.length}</b></div>
            <div className="stat"><small>좋았어요</small><b style={{ color: "var(--ok)" }}>{good}</b></div>
            <div className="stat"><small>아쉬웠어요</small><b style={{ color: "#9e0a0a" }}>{bad}</b></div>
            <div className="stat"><small>이번 달</small><b>{thisMonth}</b></div>
          </div>
          <div className="branch visits">
            <h3>지점별 <small>좋았어요 · 아쉬웠어요</small></h3>
            <ul className="voc-br">
              {branches.map((b) => {
                const g = all.filter((x) => x.branch === b && x.type === "좋았어요").length;
                const n = all.filter((x) => x.branch === b && x.type === "아쉬웠어요").length;
                const t = Math.max(1, g + n);
                return (
                  <li key={b}>
                    <span className="ins-l">{VOC_BRANCH[b] ?? b}</span>
                    <span className="voc-bar"><i className="g" style={{ width: `${(g / t) * 100}%` }} /><i className="n" style={{ width: `${(n / t) * 100}%` }} /></span>
                    <b><span style={{ color: "var(--ok)" }}>{g}</span> · <span style={{ color: "#9e0a0a" }}>{n}</span></b>
                  </li>
                );
              })}
            </ul>
          </div>
          <div className="voc-filter">
            <div className="chips">
              <button className="chip" aria-pressed={br === "all"} onClick={() => setBr("all")}>전 지점</button>
              {branches.map((b) => <button key={b} className="chip" aria-pressed={br === b} onClick={() => setBr(b)}>{VOC_BRANCH[b] ?? b}</button>)}
            </div>
            <div className="chips">
              {[["all", "전체"], ["좋았어요", "좋았어요"], ["아쉬웠어요", "아쉬웠어요"]].map(([v, l]) => (
                <button key={v} className="chip" aria-pressed={ty === v} onClick={() => setTy(v)}>{l}</button>
              ))}
              <button className="ghost" onClick={() => load(true)} disabled={busy}>{busy ? "불러오는 중…" : "새로고침"}</button>
            </div>
          </div>
          <ul className="voc-list">
            {list.map((x) => (
              <li key={x.id} className={x.type === "아쉬웠어요" ? "bad" : "good"}>
                <div className="voc-meta">
                  <span className={`voc-type ${x.type === "아쉬웠어요" ? "bad" : "good"}`}>{x.type || "미분류"}</span>
                  <span>{vocDate(x.created)}</span>
                  {x.priority && <span className={`voc-pri p-${x.priority}`}>{x.priority}</span>}
                </div>
                <b className="voc-title">{VOC_BRANCH[x.branch] ?? (x.branch || "지점 미선택")}</b>
                <p>{x.content || "(내용 없음)"}</p>
                <a href={x.url} target="_blank" rel="noopener noreferrer">노션에서 열기 ›</a>
              </li>
            ))}
            {!list.length && <p className="vnote">해당하는 의견이 없어요.</p>}
          </ul>
        </>
      )}
    </>
  );
}

// ---- 약관 동의 기록 (2026-12-17 대표) ----
type AgreeRes = { version: string; agreed: { name: string; trainer: string; at: string }[]; pending: { name: string; trainer: string }[]; total: number };
// ---- 출석 (2026-12-29 대표): 매장 태블릿 /출석 기록 ----
type AttRow = { at: string; branch: string; name: string; kind: "member" | "new"; sharer?: string; trainer?: string; terms?: "already" | "now"; care?: "ok" | "ask"; proc?: "ok" | "ask"; left?: number };
type NoShow = { branch: string; trainer: string; time: string; title: string; trial: boolean; came: boolean };
function Attendance({ staffKey }: { staffKey: string }) {
  const [mode, setMode] = useState<"day" | "member" | "noshow" | "new" | "terms">("day");
  const [ns, setNs] = useState<NoShow[] | null>(null);
  const [tm, setTm] = useState<TermItem[] | null>(null);
  const [nq, setNq] = useState(""); // 신규 동의서·약관 동의(태블릿) 이름 검색 (2026-12-30 대표)
  const hit = (x: { name: string; phone: string }) => { const k = nq.trim(); return !k || x.name.includes(k) || (/^\d+$/.test(k) && x.phone.includes(k)); };
  const [date, setDate] = useState(() => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10));
  const [rows, setRows] = useState<AttRow[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<Person[] | null>(null);
  const [cs, setCs] = useState<NewItem[] | null>(null);
  const [csShow, setCsShow] = useState<"all" | "member" | "once">("all");
  const get = useCallback((qs: string) => fetch(`/api/staff/checkin?${qs}`, { headers: { "x-staff-key": staffKey } }).then((r) => r.json()), [staffKey]);
  useEffect(() => {
    if (mode !== "day") return;
    setRows(null); setErr("");
    get(`date=${date}`).then((j) => (j.error ? setErr(j.error) : (setRows(j.rows), setNames(j.names ?? {})))).catch(() => setErr("출석 기록을 불러오지 못했어요."));
  }, [get, date, mode]);
  useEffect(() => {
    if (mode !== "noshow") return;
    setNs(null); setErr("");
    get(`noshow=${date}`).then((j) => (j.error ? setErr(j.error) : (setNs(j.items), setNames(j.names ?? {})))).catch(() => setErr("노쇼 확인을 불러오지 못했어요."));
  }, [get, date, mode]);
  useEffect(() => {
    if (mode !== "new" || cs) return;
    get("consents=1").then((j) => (j.error ? setErr(j.error) : (setCs(j.items), setNames(j.names ?? {})))).catch(() => setErr("동의서를 불러오지 못했어요."));
  }, [get, mode, cs]);
  useEffect(() => {
    if (mode !== "terms" || tm) return;
    get("terms=1").then((j) => (j.error ? setErr(j.error) : (setTm(j.items), setNames(j.names ?? {})))).catch(() => setErr("약관 동의 기록을 불러오지 못했어요."));
  }, [get, mode, tm]);
  const search = () => { if (!q.trim()) return; setPeople(null); setErr(""); get(`q=${encodeURIComponent(q.trim())}`).then((j) => (j.error ? setErr(j.error) : (setPeople(j.people), setNames(j.names ?? {})))).catch(() => setErr("검색하지 못했어요.")); };
  const csv = async () => {
    const month = date.slice(0, 7);
    const r = await fetch(`/api/staff/checkin?month=${month}`, { headers: { "x-staff-key": staffKey } });
    if (!r.ok) return setErr("내려받지 못했어요.");
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a"); a.href = url; a.download = `온기_출석_${month}.csv`; a.click(); URL.revokeObjectURL(url);
  };
  const hm = (iso: string) => iso.slice(11, 16);
  const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
  const memRows = (rows ?? []).filter((r) => r.kind === "member");
  const branches = [...new Set(memRows.map((r) => r.branch))];
  const fmtPhone = (p: string) => p.replace(/(\d{3})(\d{3,4})(\d{4})/, "$1-$2-$3");
  const csList = (cs ?? []).filter((c) => (csShow === "all" || (csShow === "member" ? c.member : !c.member)) && hit(c));
  const tmList = (tm ?? []).filter(hit);
  const nameSearch = <div className="toolbar att-tools"><input placeholder="이름 또는 번호 검색" value={nq} onChange={(e) => setNq(e.target.value)} /></div>;
  return (
    <>
      <p className="vnote">매장 태블릿(<b>www.온기.com/출석</b>)에서 찍은 출석이에요. 기록은 1년 보관돼요.</p>
      {/* 2026-12-29 대표: [기존 회원 출석: 날짜별·회원별] [동의서: 신규 동의서·약관 동의(태블릿)] 두 박스를 나란히 */}
      <div className="att-groups">
        <div className="att-box">
          <span>기존 회원 출석</span>
          <div>
            <button className="att-btn" aria-pressed={mode === "day"} onClick={() => setMode("day")}>날짜별</button>
            <button className="att-btn" aria-pressed={mode === "member"} onClick={() => setMode("member")}>회원별</button>
            <button className="att-btn" aria-pressed={mode === "noshow"} onClick={() => setMode("noshow")}>노쇼 확인</button>
          </div>
        </div>
        <div className="att-box">
          <span>동의서</span>
          <div>
            <button className="att-btn" aria-pressed={mode === "new"} onClick={() => setMode("new")}>신규 동의서</button>
            <button className="att-btn" aria-pressed={mode === "terms"} onClick={() => setMode("terms")}>약관 동의(태블릿)</button>
          </div>
        </div>
      </div>
      {err && <div className="err">{err}</div>}
      {mode === "day" && (
        <>
          <div className="toolbar att-tools">
            <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
            <button className="btn-ghost" onClick={csv}>{Number(date.slice(5, 7))}월 엑셀 내려받기</button>
          </div>
          {rows && !memRows.length && <p className="vnote">이 날 회원 출석 기록이 없어요.</p>}
          <AutoVisitLog get={get} />
          {branches.map((b) => {
            const list = memRows.filter((r) => r.branch === b);
            return (
              <div key={b} className="branch visits">
                <h3>{names[b] ?? b} <small>{list.length}명</small></h3>
                <ul className="sc-list">
                  {list.map((r, i) => (
                    <li key={r.at + i}>
                      <b>{hm(r.at)} {r.name}</b>
                      <small>
                        {r.kind === "new" ? "🆕 신규 · 동의서 작성" : `회원${r.trainer ? ` · ${r.trainer}` : ""}${r.sharer ? ` · ${r.sharer} 공유` : ""}`}
                        {r.left != null ? (r.left <= 1 ? ` · 🔔 남은 ${r.left}회 (재등록 상담)` : ` · 남은 ${r.left}회`) : ""}
                        {r.terms === "now" && r.kind === "member" ? " · 약관 오늘 동의" : ""}
                        {r.care === "ask" ? " · ⚠️ 사전 동의 설명 요청" : ""}
                        {r.proc === "ask" ? " · ⚠️ 진행 전 상담 요청" : ""}
                      </small>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </>
      )}
      {mode === "noshow" && (
        <>
          <p className="vnote">캘린더 예약 중 그날 태블릿 출석이 없는 분이에요. 태블릿을 쓴 지점만, 끝난 일정만 봐요. 출석을 깜빡한 경우도 여기에 나오니 담당 선생님이 확인해 주세요.</p>
          <div className="toolbar att-tools"><input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>
          {ns && !ns.length && <p className="vnote">이 날 확인할 예약이 없어요 (태블릿 출석이 없는 지점은 제외).</p>}
          {[...new Set((ns ?? []).map((x) => x.branch))].map((b) => {
            const list = (ns ?? []).filter((x) => x.branch === b);
            const miss = list.filter((x) => !x.came);
            return (
              <div key={b} className="branch visits">
                <h3>{names[b] ?? b} <small>예약 {list.length} · 출석 {list.length - miss.length} · 미확인 {miss.length}</small></h3>
                {miss.length ? (
                  <ul className="sc-list">{miss.map((x, i) => <li key={i}><b>❗ {x.time} {x.title}</b><small>{x.trainer}{x.trial ? " · 첫 방문(동의서 없음)" : " · 출석 기록 없음"}</small></li>)}</ul>
                ) : <p className="vnote">모두 출석했어요.</p>}
              </div>
            );
          })}
        </>
      )}
      {mode === "member" && (
        <>
          <div className="toolbar att-tools">
            <input placeholder="회원 이름" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && search()} />
            <button className="btn-ghost" onClick={search}>검색</button>
          </div>
          {people && !people.length && <p className="vnote">유효 회원 중에 그 이름이 없어요.</p>}
          {(people ?? []).map((p) => (
            <div key={p.id + p.name} className="branch visits">
              <h3>{p.name} <small>{p.trainer}{p.owner ? ` · ${p.owner} 공유` : ""} · 출석 {p.visits.length}회</small></h3>
              {p.visits.length ? (
                <ul className="sc-list">{p.visits.map((v) => <li key={v.at}><b>{md(v.at)} {hm(v.at)}</b><small>{names[v.branch] ?? v.branch}</small></li>)}</ul>
              ) : <p className="vnote">아직 출석 기록이 없어요.</p>}
            </div>
          ))}
        </>
      )}
      {mode === "new" && (
        <>
          <p className="vnote">태블릿 &ldquo;처음 왔어요&rdquo;로 동의서를 낸 분이에요. 노션 유효 회원 리스트에 같은 이름·번호가 있으면 <b>회원 등록</b>, 없으면 <b>첫 방문만</b>으로 보여요. 마지막 작성일로부터 1년 뒤 자동 삭제돼요.</p>
          {cs && <Conversion cs={cs} names={names} />}
          {cs && nameSearch}
          {cs && (
            <div className="toolbar att-tools">
              <button className="btn-ghost" aria-pressed={csShow === "all"} onClick={() => setCsShow("all")}>전체 {cs.length}</button>
              <button className="btn-ghost" aria-pressed={csShow === "member"} onClick={() => setCsShow("member")}>회원 등록 {cs.filter((c) => c.member).length}</button>
              <button className="btn-ghost" aria-pressed={csShow === "once"} onClick={() => setCsShow("once")}>첫 방문만 {cs.filter((c) => !c.member).length}</button>
              <button className="btn-ghost" onClick={() => setCs(null)}>새로고침</button>
            </div>
          )}
          {cs && !csList.length && <p className="vnote">해당하는 기록이 없어요.</p>}
          {!!csList.length && (
            <ul className="sc-list">
              {csList.map((c) => (
                <li key={c.phone + c.at}>
                  <b>{c.name} <small>{fmtPhone(c.phone)}</small></b>
                  <small>{md(c.at)} · {names[c.branch] ?? c.branch} · {c.member ? "✅ 회원 등록" : "첫 방문만"}{c.paths.length ? ` · ${c.paths.join(", ")}` : ""}{c.referrer ? ` (소개: ${c.referrer})` : ""}{c.care === "ask" ? " · ⚠️ 설명 요청" : ""}</small>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {mode === "terms" && (
        <>
          <p className="vnote">태블릿 첫 화면의 작은 <b>이용 약관</b>(직원용)에서 등록할 때 동의한 분이에요. 1년 보관돼요. 홈페이지 회원 페이지에서 동의한 기록은 위쪽 <b>약관 동의(홈페이지)</b> 탭에 있어요.</p>
          {tm && <div className="toolbar att-tools"><span className="vnote">총 {tm.length}명</span><button className="btn-ghost" onClick={() => setTm(null)}>새로고침</button></div>}
          {tm && nameSearch}
          {tm && !tmList.length && <p className="vnote">{tm.length ? "해당하는 기록이 없어요." : "아직 기록이 없어요."}</p>}
          {!!tmList.length && (
            <ul className="sc-list">
              {tmList.map((t) => (
                <li key={t.phone + t.at}>
                  <b>{t.name} <small>{fmtPhone(t.phone)}</small></b>
                  <small>{md(t.at)} {hm(t.at)} · {names[t.branch] ?? t.branch} · {t.member ? "✅ 노션 회원 확인" : "노션 회원 리스트에 아직 없음"}</small>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}
/** 노션 자동 입력 결과 (2026-12-30): 출석 → 방문 기록 / 금액권 이용 기록 */
function AutoVisitLog({ get }: { get: (qs: string) => Promise<{ items?: { at: string; name: string; reason: string; ok: boolean }[] }> }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<{ at: string; name: string; reason: string; ok: boolean }[] | null>(null);
  useEffect(() => { if (open && !items) get("avlog=1").then((j) => setItems(j.items ?? [])).catch(() => setItems([])); }, [open, items, get]);
  const t = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
  return (
    <div className="branch visits">
      <h3 style={{ cursor: "pointer" }} onClick={() => setOpen(!open)}>{open ? "▾" : "▸"} 노션 자동 입력 기록 <small>출석 → 방문 기록 · 금액권 이용 기록</small></h3>
      {open && items && !items.length && <p className="vnote">아직 기록이 없어요.</p>}
      {open && !!items?.length && (
        <ul className="sc-list">{items.map((x, i) => <li key={i}><b>{x.ok ? "✅" : "⚠️"} {t(x.at)} {x.name}</b><small>{x.reason}</small></li>)}</ul>
      )}
    </div>
  );
}
type Person = { id: string; name: string; trainer: string; owner?: string; visits: { at: string; branch: string }[] };
type TermItem = { name: string; phone: string; branch: string; at: string; member: boolean };
type NewItem = { name: string; phone: string; at: string; branch: string; paths: string[]; referrer: string; care: "ok" | "ask"; member: boolean; reg?: boolean };
/** 첫 방문 → 등록 전환율 (2026-12-30 대표). 등록 = 노션 회원 확인 또는 태블릿 등록 약관 동의(같은 번호) */
function Conversion({ cs, names }: { cs: NewItem[]; names: Record<string, string> }) {
  const months = [...new Set(cs.map((c) => c.at.slice(0, 7)))].sort().reverse();
  const [m, setM] = useState<string>("all");
  const list = m === "all" ? cs : cs.filter((c) => c.at.startsWith(m));
  const rows = [...new Set(list.map((c) => c.branch))].map((b) => {
    const xs = list.filter((c) => c.branch === b);
    const reg = xs.filter((c) => c.reg ?? c.member).length;
    return { b, n: xs.length, reg };
  });
  const tot = list.length, totReg = list.filter((c) => c.reg ?? c.member).length;
  const pct = (a: number, n: number) => (n ? `${Math.round((a / n) * 100)}%` : "-");
  return (
    <div className="branch visits">
      <h3>첫 방문 → 등록 <small>전체 {tot}명 중 {totReg}명 · {pct(totReg, tot)}</small></h3>
      <div className="toolbar att-tools">
        <button className="btn-ghost" aria-pressed={m === "all"} onClick={() => setM("all")}>전체</button>
        {months.slice(0, 4).map((x) => <button key={x} className="btn-ghost" aria-pressed={m === x} onClick={() => setM(x)}>{Number(x.slice(5))}월</button>)}
      </div>
      <ul className="sc-list">{rows.map((r) => <li key={r.b}><b>{names[r.b] ?? r.b}</b><small>첫 방문 {r.n} · 등록 {r.reg} · 전환율 {pct(r.reg, r.n)}</small></li>)}</ul>
    </div>
  );
}

function TermsAgree({ staffKey }: { staffKey: string }) {
  const [res, setRes] = useState<AgreeRes | null>(null);
  const [err, setErr] = useState("");
  const [show, setShow] = useState<"agreed" | "pending">("agreed");
  useEffect(() => {
    fetch("/api/staff/terms", { headers: { "x-staff-key": staffKey } })
      .then((r) => r.json())
      .then((j) => (j.error ? setErr(j.error) : setRes(j)))
      .catch(() => setErr("동의 기록을 불러오지 못했어요."));
  }, [staffKey]);
  const fmt = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", year: "2-digit", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" });
  const rows = res ? (show === "agreed" ? res.agreed : res.pending) : [];
  const trainers = [...new Set(rows.map((x) => x.trainer))];
  return (
    <>
      <p className="vnote">회원 페이지 첫 약관 팝업에서 <b>&ldquo;이용 약관을 모두 읽고 확인했습니다&rdquo;</b>에 체크하고 닫은 기록이에요 (2026-12-17부터, 처음 동의한 시각).</p>
      {err && <div className="err">{err}</div>}
      {res && (
        <div className="toolbar">
          <button className="btn-ghost" aria-pressed={show === "agreed"} onClick={() => setShow("agreed")}>동의 {res.agreed.length}명</button>
          <button className="btn-ghost" aria-pressed={show === "pending"} onClick={() => setShow("pending")}>아직 안 함 {res.pending.length}명</button>
        </div>
      )}
      {res && !rows.length && <p className="vnote">{show === "agreed" ? "아직 동의 기록이 없어요." : "모든 유효 회원이 동의했어요. 👍"}</p>}
      {trainers.map((t) => (
        <div key={t} className="branch visits">
          <h3>{t} <small>{rows.filter((x) => x.trainer === t).length}명</small></h3>
          <ul className="sc-list">
            {rows.filter((x) => x.trainer === t).map((x, i) => (
              <li key={x.name + i}><b>{x.name}</b>{"at" in x && <small>{fmt((x as { at: string }).at)}</small>}</li>
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

// ---- 회차 점검 (2026-12-10 대표): 회차 번호가 건너뛰었거나 겹친 회원 ----
type CheckItem = { names: string[]; trainer: string; nums: number[]; missing: number[]; dup: number[]; since: string; last: string };
type CheckRes = { rule?: { names: string[]; trainer: string; now: number | null; next: number | null; regs: string; ones: string; note?: string }[]; at: number; checked: number; failed: string[]; items: CheckItem[] };
function MemberProbe({ staffKey }: { staffKey: string }) {
  const [q, setQ] = useState("");
  const [out, setOut] = useState("");
  const run = () => {
    if (!q.trim()) return;
    setOut("확인 중…");
    fetch(`/api/staff/sessions?probe=${encodeURIComponent(q.trim())}`, { headers: { "x-staff-key": staffKey } })
      .then((r) => r.json()).then((j) => setOut(JSON.stringify(j, null, 1))).catch((e) => setOut(String(e)));
  };
  return (
    <div className="branch visits">
      <h3>회원 한 명 진단 <small>등록 이력이 안 보일 때</small></h3>
      <div className="rf-act">
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && run()} placeholder="회원 이름" />
        <button className="primary" style={{ minHeight: 38 }} onClick={run}>확인</button>
      </div>
      {out && <textarea readOnly rows={16} value={out} style={{ width: "100%", fontFamily: "monospace", fontSize: 12, marginTop: 8 }} onFocus={(e) => e.target.select()} />}
    </div>
  );
}

function SessionCheck({ staffKey }: { staffKey: string }) {
  const [res, setRes] = useState<CheckRes | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback((fresh = false) => {
    setBusy(true); setErr("");
    fetch(`/api/staff/sessions${fresh ? "?fresh=1" : ""}`, { headers: { "x-staff-key": staffKey } })
      .then((r) => r.json())
      .then((j) => (j.error ? setErr(j.error) : setRes(j)))
      .catch(() => setErr("회차 기록을 불러오지 못했어요."))
      .finally(() => setBusy(false));
  }, [staffKey]);
  const short = (d: string) => d.slice(2).replace(/-/g, ".");
  const trainers = res ? [...new Set(res.items.map((x) => x.trainer))] : [];
  return (
    <>
      <p className="vnote">회원 페이지 방문 기록에서 지금 회원권(마지막 1회차 이후)의 회차 번호가 <b>건너뛰었거나 겹친</b> 회원만 보여요. 잔여 회차는 가장 큰 번호로 계산되니, 여기 나온 회원은 노션에서 번호를 바로잡아 주세요.</p>
      <div className="toolbar">
        <button className="btn-ghost" disabled={busy} onClick={() => load(!!res)}>{busy ? "확인 중… (1~3분)" : res ? "다시 점검" : "점검 시작"}</button>
        {res && <small className="vnote">{new Date(res.at).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })} 기준 · 회원 {res.checked}명 확인</small>}
      </div>
      {err && <div className="err">{err}</div>}
      {res && !res.items.length && <p className="vnote">번호가 어긋난 회원이 없어요. 👍</p>}
      {trainers.map((t) => (
        <div key={t} className="branch visits">
          <h3>{t} <small>{res!.items.filter((x) => x.trainer === t).length}명</small></h3>
          <ul className="sc-list">
            {res!.items.filter((x) => x.trainer === t).map((x) => (
              <li key={x.names.join("/") + x.since}>
                <b>{x.names.join(" · ")}</b>
                <span className="sc-nums">{x.nums.join(", ")}</span>
                <span className="sc-why">
                  {x.missing.length > 0 && <em className="sc-miss">{x.missing.join(", ")}회 빠짐</em>}
                  {x.dup.length > 0 && <em className="sc-dup">{x.dup.join(", ")}회 겹침</em>}
                  <small>{short(x.since)} ~ {short(x.last)}</small>
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {res?.rule && (
        <div className="branch visits">
          <h3>잔여 회차 규칙 비교 <small>차이 {res.rule.length}명</small></h3>
          <p className="vnote">지금 규칙(마지막 1회차 날짜까지의 최근 등록)과 새 규칙(N번째 1회차 = N번째 등록)의 잔여 회차가 다른 회원이에요. 아직 적용 전, 점검용이에요.</p>
          <ul className="sc-list">
            {res.rule.map((x) => (
              <li key={x.names.join("/")}>
                <b>{x.names.join(" · ")} <small>{x.trainer}</small></b>
                <small>지금 {x.now ?? "-"}회 → 새 규칙 {x.next ?? "-"}회{x.note ? ` · ⚠️ ${x.note}` : ""}</small>
                <small>등록: {x.regs || "없음"} / 1회차: {x.ones || "없음"}</small>
              </li>
            ))}
          </ul>
        </div>
      )}
      {res && res.failed.length > 0 && <p className="vnote">불러오지 못한 회원: {res.failed.join(", ")}</p>}
    </>
  );
}

// 이미 파일 이름으로 쌓인 영상 기록도 한글로 보이게 (2026-12-11 대표)
const VIDEO_KO: Record<string, string> = {
  "recheck-tv.mp4": "방송: 재확인 과정 (진행 과정 05)",
  "tools.mp4": "방송: 사용하는 도구 (FAQ)",
  "interview.mp4": "방송: 대표 인터뷰 (근막이완 왜 하나요)",
  "recheck.mp4": "전체 과정(재확인, 예전 세로 영상)",
  "ongi-method.mp4": "근막이완 소개",
};
function vname(label: string) {
  return label.replace(/[\w.-]+\.mp4/g, (f) => VIDEO_KO[f] ?? f);
}

type NaverItem = { at: string; branch: string; name: string; product: string; when: string; action: string; result: string; trainer?: string; raw: string };
/** 네이버 예약 자동 등록 (2026-12-30): MacroDroid 설정값 + 최근 처리 기록 */
function NaverSync({ staffKey }: { staffKey: string }) {
  const [d, setD] = useState<{ key: string; items: NaverItem[]; names: Record<string, string>; stores: { branch: string; stores: string[] }[]; beats?: { biz: string; branch: string; at: string; ok: boolean; msg: string }[] } | null>(null);
  const [err, setErr] = useState("");
  const load = useCallback(() => {
    setErr("");
    fetch("/api/staff/naver", { headers: { "x-staff-key": staffKey } }).then((r) => r.json()).then((j) => (j.error ? setErr(j.error) : setD(j))).catch(() => setErr("불러오지 못했어요."));
  }, [staffKey]);
  useEffect(load, [load]);
  const url = typeof location !== "undefined" ? `${location.origin}/api/naver-hook` : "/api/naver-hook";
  const ok = (r: string) => /등록|삭제|연결 성공|무시|기록만|캘린더에 있음|건너뜀/.test(r);
  return (
    <>
      <p className="vnote">매장 폰의 스마트플레이스 알림을 받아 첫 방문 예약을 담당 캘린더에 &ldquo;이름 체험&rdquo;으로 자동 등록해요. 취소 알림이 오면 그 일정을 지워요. 못 넣은 건은 관리자에게 문자가 가요.</p>
      {err && <div className="err">{err}</div>}
      {d && (
        <>
          <div className="att-box" style={{ marginBottom: 16 }}>
            <span>MacroDroid 설정값 (외부에 공유하지 마세요)</span>
            <div style={{ flexDirection: "column", gap: 4 }}>
              <small>주소: <b>{url}</b></small>
              <small>key: <b>{d.key || "STAFF_PASSWORD 없음"}</b></small>
              {/* MacroDroid URL 칸에 그대로 붙여 넣는 완성 주소 (2026-12-30) */}
              <small style={{ wordBreak: "break-all" }}>MacroDroid URL 칸에 넣을 주소: <b>{`${url}?key=${d.key}&title=[not_title]&text=[notification]`}</b></small>
              <button className="att-btn" style={{ alignSelf: "flex-start", marginTop: 6 }} onClick={() => navigator.clipboard?.writeText(`${url}?key=${d.key}&title=[not_title]&text=[notification]`).then(() => alert("복사했어요. MacroDroid URL 칸에 붙여 넣으세요."), () => alert("복사가 안 돼요. 주소를 길게 눌러 복사해 주세요."))}>주소 복사</button>
              <small>연결된 업체명: {d.stores.length ? d.stores.map((s) => `${s.branch}=${s.stores.join("/")}`).join(" · ") : "아직 없음"}</small>
            </div>
          </div>
          {/* 2027-01-01: 네이버 간편예약관리 자동 맞추기(노트북 스크립트) 지점별 마지막 확인 */}
          <div className="att-box" style={{ marginBottom: 16 }}>
            <span>네이버 첫 방문 자동 맞추기 (5분마다)</span>
            <div style={{ flexDirection: "column", gap: 4 }}>
              {!d.beats?.length && <small>아직 신호가 없어요. 노트북의 간편예약관리 탭에서 &ldquo;자동&rdquo;을 켜 주세요.</small>}
              {d.beats?.map((b) => {
                const min = Math.round((Date.now() - Date.parse(b.at)) / 60000);
                const good = b.ok && min <= 15;
                return <small key={b.biz}>{good ? "✅" : "⚠️"} <b>{b.branch}</b> · 마지막 확인 {min < 1 ? "방금" : min < 120 ? `${min}분 전` : new Date(b.at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}{b.msg ? ` · ${b.msg}` : ""}</small>;
              })}
              <small>1시간 넘게 신호가 없으면 관리자에게 문자가 가요.</small>
            </div>
          </div>
          <div className="toolbar att-tools"><span className="vnote">최근 {d.items.length}건</span><button className="btn-ghost" onClick={load}>새로고침</button></div>
          {!d.items.length && <p className="vnote">아직 받은 알림이 없어요.</p>}
          <ul className="sc-list">
            {d.items.map((it, i) => (
              <li key={it.at + i}>
                <b>{it.name ? `${it.name} · ${it.when}` : it.raw ? `받은 알림: ${it.raw.slice(0, 40)}` : "연결 기록"} <small>{d.names[it.branch] ?? it.branch}{it.trainer ? ` · ${it.trainer}` : ""}</small></b>
                <small>{ok(it.result) ? "✅" : "⚠️"} {it.action === "cancel" ? "취소" : it.action === "new" ? "새 예약" : it.action} · {it.result} · 받은 시각 {new Date(it.at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}{it.product ? ` · ${it.product}` : ""}</small>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
