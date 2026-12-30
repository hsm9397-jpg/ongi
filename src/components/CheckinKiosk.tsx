"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { TermsBody } from "./Terms";
import KioskRegister from "./KioskRegister";

// 매장 태블릿 출석 화면 (2026-12-29 대표): 첫 화면 "처음 왔어요 / 회원이에요" 두 버튼만.
// 회원: 뒷번호 4자리 → 이름 고르기 → (약관 미동의면 약관) → 출석 완료
// 처음: 개인정보 동의 → 기본정보 → 케어 및 이용 안내 → 사전 동의 → 이용 약관 → 서명 → 출석 완료
type B = { id: string; name: string };
type Item = { label: string; token: string; agreed: boolean | null };
type Screen =
  | { s: "home" } | { s: "pad" } | { s: "pick"; items: Item[] } | { s: "terms"; item: Item }
  | { s: "new"; step: number } | { s: "reg" } | { s: "done"; name: string; kind: "member" | "new"; info?: Info | null };
type Info = ({ kind: "sessions"; today: string; left: number; total: number; slots?: number } | { kind: "wallet"; balance: string; slots?: number }) & { review?: number };

const BKEY = "ongi-checkin-key"; // 값 = 지점id.서명 (처음 1번 직원 비밀번호로 받음)
const PATHS = ["SNS", "블로그", "인터넷 검색", "전단지", "간판", "지인 소개", "기타"];
const IDLE_MS = 120_000;

export async function post(body: object) {
  const r = await fetch("/api/checkin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (j.unregistered) { localStorage.removeItem(BKEY); location.reload(); }
  if (!r.ok) throw new Error(j.error || "잠시 후 다시 시도해 주세요.");
  return j;
}

export default function CheckinKiosk({ branches }: { branches: B[] }) {
  const [key, setKey] = useState<string | null>(null);
  const branch = key?.split(".")[0] ?? null;
  const setBranch = setKey;
  const [pick, setPick] = useState("");
  const [pw, setPw] = useState("");
  const [ready, setReady] = useState(false);
  const [sc, setSc] = useState<Screen>({ s: "home" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => { setKey(localStorage.getItem(BKEY)); setReady(true); }, []);

  const home = useCallback(() => { setSc({ s: "home" }); setErr(""); setBusy(false); }, []);
  // 아무도 안 누르면 첫 화면으로
  const idle = useRef<ReturnType<typeof setTimeout>>(undefined);
  const stayRef = useRef(false);
  useEffect(() => {
    // 결제 방식 화면(직원 등록 안내 마지막)은 이체 시간 때문에 자동으로 안 돌아감 (2026-12-29 대표)
    const reset = () => { clearTimeout(idle.current); idle.current = setTimeout(() => { if (!stayRef.current) home(); }, IDLE_MS); };
    reset();
    window.addEventListener("pointerdown", reset);
    window.addEventListener("keydown", reset);
    return () => { clearTimeout(idle.current); window.removeEventListener("pointerdown", reset); window.removeEventListener("keydown", reset); };
  }, [home]);
  useEffect(() => {
    if (sc.s !== "done") return;
    const t = setTimeout(home, 6000);
    return () => clearTimeout(t);
  }, [sc, home]);

  if (!ready) return <main className="ck" />;
  const bname = branches.find((b) => b.id === branch)?.name;
  if (!branch || !bname) {
    return (
      <main className="ck">
        <div className="ck-card ck-center">
          <img src="/logo.png" alt="온기" className="ck-logo" />
          <h1>태블릿 등록</h1>
          <p className="ck-sub">처음 한 번만 하면 이 기기에 저장돼요. 이후엔 로그인 없이 바로 쓰여요.</p>
          <div className="ck-grid">
            {branches.map((b) => (
              <button key={b.id} className={"ck-btn" + (pick === b.id ? "" : " ck-ghost")} onClick={() => setPick(b.id)}>{b.name}</button>
            ))}
          </div>
          <div className="ck-form" style={{ width: "100%", maxWidth: 420 }}>
            <label>직원 비밀번호<input type="password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          </div>
          {err && <p className="ck-err">{err}</p>}
          <button className="ck-btn" disabled={!pick || !pw || busy} onClick={async () => {
            setBusy(true); setErr("");
            try { const j = await post({ action: "register", branch: pick, password: pw }); localStorage.setItem(BKEY, j.key); setKey(j.key); setPw(""); }
            catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
          }}>등록</button>
        </div>
      </main>
    );
  }

  // 지점 변경: 첫 화면 로고를 3초 누르고 있기 (화면에는 표시 안 함)
  const holdT = { current: undefined as ReturnType<typeof setTimeout> | undefined };
  const hold = {
    onPointerDown: () => { holdT.current = setTimeout(() => { if (confirm("이 태블릿의 지점을 바꿀까요?")) { localStorage.removeItem(BKEY); setBranch(null); } }, 3000); },
    onPointerUp: () => clearTimeout(holdT.current),
    onPointerLeave: () => clearTimeout(holdT.current),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    draggable: false,
  };
  void bname;
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setErr("");
    try { await fn(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <main className="ck">
      {sc.s === "home" && (
        <div className="ck-main">
          <div className="ck-logozone"><img src="/logo.png" alt="온기" className="ck-biglogo" {...hold} /></div>
          <div className="ck-two">
            <button className="ck-big ck-new" onClick={() => setSc({ s: "new", step: 0 })}>
<b>처음 왔어요</b>
            </button>
            <button className="ck-big ck-mem" onClick={() => setSc({ s: "pad" })}>
<b>회원이에요</b>
            </button>
          </div>
          {/* 직원용: 등록(결제) 안내 → 금액 → 이용 약관 동의 → 계좌 안내 (2026-12-29 대표), 버튼 아래 공간 세로 가운데·오른쪽 */}
          <div className="ck-linkzone"><button className="ck-staff-link" onClick={() => setSc({ s: "reg" })}>이용 약관</button></div>
        </div>
      )}
      {sc.s === "pad" && <Pad busy={busy} err={err} onBack={home} onDone={(last4) => run(async () => {
        const j = await post({ action: "find", key, last4 });
        if (!j.items?.length) throw new Error("회원 정보를 찾지 못했어요. 선생님께 말씀해 주세요.");
        setSc({ s: "pick", items: j.items });
      })} />}
      {sc.s === "pick" && (
        <div className="ck-card ck-center">
          <h2>{sc.items.length > 1 ? "본인 이름을 눌러 주세요" : "본인이 맞으면 이름을 눌러 주세요"}</h2>
          <div className="ck-names">
            {sc.items.map((it) => (
              <button key={it.token} className="ck-btn ck-name" disabled={busy} onClick={() => run(async () => {
                if (it.agreed === false) { setSc({ s: "terms", item: it }); return; }
                const j = await post({ action: "member", key, token: it.token });
                if (j.needTerms) { setSc({ s: "terms", item: it }); return; }
                setSc({ s: "done", name: j.name, kind: "member", info: j.info });
              })}>{it.label}</button>
            ))}
          </div>
          {err && <p className="ck-err">{err}</p>}
          <button className="ck-link ck-link-big" onClick={() => setSc({ s: "pad" })}>제가 아니에요 · 번호 다시 누르기</button>
        </div>
      )}
      {sc.s === "terms" && <MemberTerms busy={busy} err={err} onBack={home} onAgree={() => run(async () => {
        const j = await post({ action: "member", key, token: sc.item.token, agree: true });
        setSc({ s: "done", name: j.name, kind: "member", info: j.info });
      })} />}
      {sc.s === "new" && <NewFlow busy={busy} err={err} onBack={home} onSubmit={(f) => run(async () => {
        const j = await post({ action: "new", key, ...f });
        setSc({ s: "done", name: j.name, kind: "new" });
      })} />}
      {sc.s === "reg" && <KioskRegister ckey={key} branch={branch} onHome={() => { stayRef.current = false; home(); }} onStay={(v) => { stayRef.current = v; }} />}
      {sc.s === "done" && (
        <div className="ck-card ck-center ck-done" onClick={home}>
          <div className="ck-check">✓</div>
          <h1>{sc.name}님, 출석됐어요</h1>
          {sc.info?.kind === "sessions" && (
            <div className="ck-pass">
              <div><small>오늘{(sc.info.slots ?? 1) + (sc.info.review ?? 0) > 1 ? ` (${(sc.info.slots ?? 1) + (sc.info.review ?? 0)}타임)` : ""}</small><b>{[sc.info.today ? `${sc.info.today}회차` : "", sc.info.review ? "리뷰 이벤트" : ""].filter(Boolean).join(" + ")}</b></div>
              <div><small>남은 횟수</small><b>{sc.info.left}회</b></div>
            </div>
          )}
          {!!sc.info?.review && <p className="ck-hint">리뷰 이벤트 회차는 차감되지 않아요.</p>}
          {sc.info?.kind === "wallet" && <div className="ck-pass"><div><small>오늘 차감 후 잔액{(sc.info.slots ?? 1) > 1 ? ` (${sc.info.slots}타임)` : ""}</small><b>{sc.info.balance}</b></div></div>}
          {sc.info?.kind === "sessions" && sc.info.left === 0 && <p className="ck-hint">이번이 마지막 회차예요. 재등록은 선생님께 문의해 주세요.</p>}
          <p className="ck-sub">{sc.kind === "new" ? <>작성해 주셔서 감사해요.<br />편하게 앉아 계시면 선생님이 안내해 드릴게요.</> : "오늘도 편안한 시간 되세요."}</p>
          <p className="ck-hint ck-tapback">다음 분은 화면을 눌러 주세요</p>
        </div>
      )}
    </main>
  );
}

function Pad({ busy, err, onBack, onDone }: { busy: boolean; err: string; onBack: () => void; onDone: (v: string) => void }) {
  const [v, setV] = useState("");
  useEffect(() => { if (v.length === 4) onDone(v); }, [v]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (err) setV(""); }, [err]);
  const press = (k: string) => setV((x) => (k === "⌫" ? x.slice(0, -1) : x.length < 4 ? x + k : x));
  return (
    <div className="ck-card ck-center">
      <h2>휴대폰 번호 뒷 4자리를 눌러 주세요</h2>
      <div className="ck-dots">{[0, 1, 2, 3].map((i) => <span key={i} className={i < v.length ? "on" : ""}>{v[i] ?? ""}</span>)}</div>
      {err && <p className="ck-err">{err}</p>}
      <div className="ck-pad">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((k, i) =>
          k ? <button key={i} disabled={busy} onClick={() => press(k)}>{k}</button> : <span key={i} />)}
      </div>
      <button className="ck-link" onClick={onBack}>처음으로</button>
    </div>
  );
}

// 약관은 끝까지 내려 읽어야 체크 가능 (2026-12-29 대표)
export function useReadEnd(dep: unknown) {
  const ref = useRef<HTMLDivElement>(null);
  const [end, setEnd] = useState(false);
  const check = useCallback(() => {
    const el = ref.current;
    if (el && el.scrollTop + el.clientHeight >= el.scrollHeight - 12) setEnd(true);
  }, []);
  useEffect(() => { setEnd(false); ref.current?.scrollTo({ top: 0 }); const t = setTimeout(check, 300); return () => clearTimeout(t); }, [dep, check]);
  return { ref, end, onScroll: check };
}

export function Agree({ checked, onChange, children, locked }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode; locked?: boolean }) {
  return <label className={"ck-agree" + (checked ? " on" : "") + (locked ? " locked" : "")}><input type="checkbox" checked={checked} disabled={locked} onChange={(e) => onChange(e.target.checked)} />{children}</label>;
}

function MemberTerms({ busy, err, onBack, onAgree }: { busy: boolean; err: string; onBack: () => void; onAgree: () => void }) {
  const [ok, setOk] = useState(false);
  const rd = useReadEnd(0);
  return (
    <div className="ck-card">
      <h2>이용 약관을 확인해 주세요</h2>
      <p className="ck-sub">처음 한 번만 확인하시면 다음부터는 바로 출석돼요.</p>
      <div className="ck-scroll ck-big-text" ref={rd.ref} onScroll={rd.onScroll}><TermsBody /></div>
      {!rd.end && <p className="ck-hint">↓ 약관을 끝까지 내려서 읽어 주세요</p>}
      <Agree checked={ok} onChange={setOk} locked={!rd.end}>이용 약관을 모두 읽고 확인했습니다</Agree>
      {err && <p className="ck-err">{err}</p>}
      <div className="ck-row">
        <button className="ck-btn ck-ghost" onClick={onBack}>취소</button>
        <button className="ck-btn" disabled={!ok || busy} onClick={onAgree}>동의하고 출석</button>
      </div>
    </div>
  );
}

export function CheckItem({ on, toggle, children, locked }: { on: boolean; toggle: () => void; children: React.ReactNode; locked?: boolean }) {
  return (
    <li className={"ck-ci" + (on ? " on" : "") + (locked ? " locked" : "")} onClick={locked ? undefined : toggle}>
      <span className="ck-box" aria-hidden>{on ? "✓" : ""}</span><span>{children}</span>
    </li>
  );
}

type Form = { privacy: boolean; name: string; phone: string; birth: string; gender: string; region: string; paths: string[]; referrer: string; care: "" | "ok" | "ask"; proc: "" | "ok" | "ask"; terms: boolean; sign: string };
// 이용 약관은 등록(결제)할 때 직원이 따로 띄움 (2026-12-29 대표) → KioskRegister
const STEPS = ["개인정보 동의", "기본 정보", "근막이완 관리 사전 동의"];

function NewFlow({ busy, err, onBack, onSubmit }: { busy: boolean; err: string; onBack: () => void; onSubmit: (f: object) => void }) {
  const [step, setStep] = useState(0);
  const [f, setF] = useState<Form>({ privacy: false, name: "", phone: "", birth: "", gender: "", region: "", paths: [], referrer: "", care: "", proc: "", terms: false, sign: "" });
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((x) => ({ ...x, [k]: v }));
  // 항목별 체크박스 (2026-12-29 대표: 사전 동의 3~6번, 이용 약관 1~4번)
  const [chk, setChk] = useState<Record<string, boolean>>({});
  const all = (keys: string[]) => keys.every((k) => chk[k]);
  const tog = (k: string) => setChk((x) => ({ ...x, [k]: !x[k] }));
  const phoneOk = /^01\d{8,9}$/.test(f.phone.replace(/\D/g, ""));
  const can = [f.privacy, f.name.trim().length >= 2 && phoneOk, all(["p4", "p5", "p6", "p7"])][step];
  const next = () => (step < STEPS.length - 1 ? setStep(step + 1) : onSubmit({ ...f, care: "ok", sign: f.name, proc: "ok", phone: f.phone.replace(/\D/g, "") }));
  return (
    <div className="ck-card">
      <div className="ck-steps">{STEPS.map((s, i) => <span key={s} className={i <= step ? "on" : ""} />)}</div>
      <p className="ck-stepname">{step + 1} / {STEPS.length} · {STEPS[step]}</p>
      <div className={"ck-scroll" + (step >= 2 ? " ck-big-text" : "")}>
        {step === 0 && (
          <>
            <h2>온기 근막이완 고객 상담 및 사전 동의서</h2>
            <p className="ck-note">관리 전 건강 상태와 주의사항은 담당 선생님이 다시 확인해요.</p>
            <dl className="ck-dl">
              <dt>수집·이용 주체</dt><dd>온기 근막이완</dd>
              <dt>목적</dt><dd>예약 고객 확인, 사전 상담 준비 및 고객 이력 관리</dd>
              <dt>필수 항목</dt><dd>성명, 연락처</dd>
              <dt>선택 항목</dt><dd>생년월일, 성별, 거주 지역, 방문 경로 및 소개자</dd>
              <dt>보유 기간</dt><dd>마지막 방문일로부터 1년</dd>
            </dl>
            <p className="ck-note">동의를 거부할 수 있어요. 동의하지 않으시면 선생님께 말씀해 주세요. 선택 항목은 적지 않아도 돼요. 프로모션 수신 동의는 받지 않아요.</p>
            <Agree checked={f.privacy} onChange={(v) => set("privacy", v)}>개인정보 수집·이용에 동의합니다 (필수)</Agree>
          </>
        )}
        {step === 1 && (
          <div className="ck-form">
            <label>성명 *<input value={f.name} onChange={(e) => set("name", e.target.value)} autoComplete="off" /></label>
            <label>연락처 * <small>예약할 때 쓴 휴대폰 번호</small><input value={f.phone} inputMode="numeric" placeholder="010-0000-0000" onChange={(e) => set("phone", e.target.value)} autoComplete="off" /></label>
            <label>생년월일 <small>선택, 예: 1990.01.01</small><input value={f.birth} onChange={(e) => set("birth", e.target.value)} autoComplete="off" /></label>
            <div className="ck-lab">성별 <small>선택</small>
              <div className="ck-chips">{["남", "여"].map((g) => <button key={g} type="button" aria-pressed={f.gender === g} onClick={() => set("gender", f.gender === g ? "" : g)}>{g}</button>)}</div>
            </div>
            <label>거주 지역 <small>선택, 시·구까지만</small><input value={f.region} onChange={(e) => set("region", e.target.value)} autoComplete="off" /></label>
            <div className="ck-lab">방문 경로 <small>선택, 여러 개 가능</small>
              <div className="ck-chips">{PATHS.map((p) => <button key={p} type="button" aria-pressed={f.paths.includes(p)} onClick={() => set("paths", f.paths.includes(p) ? f.paths.filter((x) => x !== p) : [...f.paths, p])}>{p}</button>)}</div>
            </div>
            {f.paths.includes("지인 소개") && <label>소개자 <small>선택</small><input value={f.referrer} onChange={(e) => set("referrer", e.target.value)} autoComplete="off" /></label>}
          </div>
        )}
        {step === 2 && (
          <>
            {/* 출처: 구글폼 '온기 근막이완 고객 상담 및 사전 동의서' 3섹션 (2026-12-29 대표 수정본) */}
            <ol className="ck-ol ck-checks">
              <li className="ck-ci ck-plain"><span className="ck-box ck-nobox" aria-hidden /><span>온기 근막이완 컨디셔닝 센터는 예약제 1:1로 운영됩니다.</span></li>
              <li className="ck-ci ck-plain"><span className="ck-box ck-nobox" aria-hidden /><span>임신, 알레르기 등 평소와 다른 몸 상태가 있다면 케어 전에 담당자에게 꼭 알려주세요.</span></li>
              <CheckItem on={!!chk["p4"]} toggle={() => tog("p4")}>개인의 체질·컨디션에 따라 일시적인 반응이 발생할 수 있습니다. 예상 가능한 반응에는 일시적인 붉음증(발적), 멍, 따가움, 일시적 건조함 등이 있습니다.</CheckItem>
              <CheckItem on={!!chk["p5"]} toggle={() => tog("p5")}>건강 상태와 특이사항은 관리 전에 담당자에게 알리고, 관리 중 불편감이 있으면 즉시 알려주세요.</CheckItem>
              <CheckItem on={!!chk["p6"]} toggle={() => tog("p6")}>IASTM 근막이완 테크닉은 도구가 피부에 마찰을 일으키는 테크닉으로 신체 접촉이 불가피합니다. 사전에 접촉 목적과 이유를 설명해드립니다.</CheckItem>
              <CheckItem on={!!chk["p7"]} toggle={() => tog("p7")}>시설 안전과 도난 방지를 위해 출입구에 CCTV가 설치되어 있습니다. 케어룸 안에는 설치되어 있지 않으며, 녹음은 하지 않습니다.</CheckItem>
            </ol>
          </>
        )}
      </div>
      {err && <p className="ck-err">{err}</p>}
      <div className="ck-row">
        <button className="ck-btn ck-ghost" onClick={() => (step ? setStep(step - 1) : onBack())}>{step ? "이전" : "처음으로"}</button>
        <button className="ck-btn" disabled={!can || busy} onClick={next}>{step === 2 ? "확인했습니다" : "다음"}</button>
      </div>
    </div>
  );
}
