import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { BRANCHES, Branch, Trainer } from "@/config/branches";
import { getAvailability } from "@/lib/availability";
import { naverHookKey } from "@/lib/naver";
import { saveBeat } from "@/lib/naverBeat";
import { addDays, todayKst } from "@/lib/time";

export const dynamic = "force-dynamic";

/** 2027-01-01 대표: 네이버 간편예약관리 맞추기용. 대표 PC 브라우저 확장(온기_네이버_간편예약관리.user.js)이 읽어서
 *  첫 방문 상품 스위치를 캘린더에 맞춰 켜고 끈다. GET ?key=(네이버 연동 key)&biz=1538431&date=2027-01-04[&days=7]
 *  open = 그 시간에 빈 선생님이 있음(근무시간·오픈·휴무 반영, 회원 예약 마감 규칙은 무시). */
const CORS = { "Access-Control-Allow-Origin": "https://partner.booking.naver.com", "Cache-Control": "no-store" };

const keyOk = (got: string) => { const want = naverHookKey(); return !!want && want.length === got.length && timingSafeEqual(Buffer.from(want), Buffer.from(got)); };

/** 스크립트 "살아 있음" 신호: POST { key, biz, ok, msg } */
export async function POST(req: Request) {
  const b = await req.json().catch(() => ({}));
  if (!keyOk(String(b.key ?? ""))) return NextResponse.json({ error: "key" }, { status: 401, headers: CORS });
  const biz = String(b.biz ?? "");
  const branch = BRANCHES.find((x) => (bizOf(x.naverTrial) === biz || EXTRA_BIZ[biz] === x.id) && x.only !== "pt");
  if (!branch) return NextResponse.json({ error: "biz" }, { status: 404, headers: CORS });
  await saveBeat({ biz, branch: branch.short, at: new Date().toISOString(), ok: !!b.ok, msg: String(b.msg ?? "").slice(0, 120) });
  return NextResponse.json({ ok: true }, { headers: CORS });
}

const bizOf = (url?: string) => url?.match(/bizes\/(\d+)/)?.[1];
// 간편예약관리 업체 번호가 홈페이지 첫 방문 링크와 다른 지점 (선릉: 예전 업체 1759220에서 관리, 2027-01-01 대표 캡처)
const EXTRA_BIZ: Record<string, string> = { "1759220": "sl" };

/** 상품별로 볼 선생님 (네이버 자동 등록 poolFor와 같은 규칙) */
function poolOf(branch: Branch, product: string): Trainer[] {
  const by = (ids: string[]) => ids.map((id) => branch.trainers.find((t) => t.id === id)).filter((t): t is Trainer => !!t);
  if (branch.id === "sl") return /여자|여성/.test(product) ? by(["ljm"]) : by(["hjs", "shj"]);
  if (/남성|남자/.test(product)) return branch.trainers.filter((t) => !t.femaleOnly);
  return branch.trainers;
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const want = naverHookKey();
  const got = q.get("key") ?? "";
  if (!want || want.length !== got.length || !timingSafeEqual(Buffer.from(want), Buffer.from(got)))
    return NextResponse.json({ error: "key" }, { status: 401, headers: CORS });
  const biz = q.get("biz") ?? "";
  const branch = BRANCHES.find((b) => (bizOf(b.naverTrial) === biz || EXTRA_BIZ[biz] === b.id) && b.only !== "pt");
  if (!branch) return NextResponse.json({ error: "이 업체 번호의 지점을 찾지 못했어요", biz }, { status: 404, headers: CORS });
  const today = todayKst();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(q.get("date") ?? "") ? q.get("date")! : today;
  const days = Math.min(Math.max(Number(q.get("days") ?? 1) || 1, 1), 31);
  const span = Math.round((Date.parse(addDays(date, days)) - Date.parse(today)) / 86_400_000);
  if (date < today || span > 45) return NextResponse.json({ error: "오늘부터 45일 안의 날짜만 볼 수 있어요" }, { status: 400, headers: CORS });
  const product = (q.get("product") ?? "").slice(0, 60);
  const pool = poolOf(branch, product);
  const now = new Date();
  // 선생님별 빈자리 → 한 명이라도 비면 open, free = 빈 선생님 수 (네이버 정원과 비교용)
  const per = await Promise.all(pool.map((t) => getAvailability(branch, t.id, now, span, -1)));
  const out: Record<string, { hour: number; time: string; open: boolean; free: number }[]> = {};
  for (let i = 0; i < days; i++) {
    const d = addDays(date, i);
    const hours = new Map<number, number>();
    for (const a of per) for (const s of a[d] ?? []) hours.set(s.hour, (hours.get(s.hour) ?? 0) + (s.available ? 1 : 0));
    out[d] = [...hours.entries()].sort((a, b) => a[0] - b[0]).map(([h, free]) => ({ hour: h, time: `${String(Math.floor(h)).padStart(2, "0")}:${h % 1 ? "30" : "00"}`, open: free > 0, free }));
  }
  return NextResponse.json({ branch: branch.short, biz, product, trainers: pool.map((t) => t.name), dates: out }, { headers: CORS });
}
