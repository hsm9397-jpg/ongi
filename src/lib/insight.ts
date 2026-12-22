// 방문자 인사이트: 무엇을 눌렀는지, 어느 구간에 얼마나 머물렀는지, 어디서 왔는지 (개인정보 없이 하루 단위 합계만)
import { hincrMany, pipeline } from "./visits";

export const SECTION_LABEL: Record<string, string> = {
  top: "첫 화면", about: "소개", method: "근막이완", why: "왜 하나요", process: "진행 과정", reviews: "후기", branches: "지점",
  team: "팀", info: "이용·금액", price: "서비스 금액", book: "예약", faq: "FAQ",
};
const TTL = 100 * 86_400;
const clean = (s: unknown, n = 40) => String(s ?? "").replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);

export type InsightEvent =
  | { t: "view"; path: string; ref: string }
  | { t: "click"; path: string; label: string }
  | { t: "dwell"; path: string; total: number; sections: Record<string, number>; first?: boolean; fresh?: string[] };

/** 이벤트들을 해시 더하기 목록으로 바꾼다 (요청 하나 = Redis 명령 1개로 보냄) */
export function insightOps(date: string, e: InsightEvent): [string, string, number][] {
  const k = (x: string) => `ins:${date}:${x}`;
  const ops: [string, string, number][] = [];
  const path = clean(e.path, 60) || "/";
  if (e.t === "view") {
    ops.push([k("ref"), clean(e.ref, 20) || "직접", 1], [k("path"), path, 1]);
  } else if (e.t === "click") {
    const label = clean(e.label);
    if (label) ops.push([k("click"), `${path}|${label}`, 1]);
  } else {
    const total = Math.min(1800, Math.max(0, Math.round(Number(e.total) || 0)));
    const fresh = new Set((Array.isArray(e.fresh) ? e.fresh : Object.keys(e.sections ?? {})).map((x) => clean(x, 30)));
    if (total > 0) ops.push([k("dwell"), path, total]);
    if (e.first !== false) ops.push([k("dwelln"), path, 1]);
    for (const [id, sec] of Object.entries(e.sections ?? {}).slice(0, 30)) {
      const s = Math.min(1800, Math.max(0, Math.round(Number(sec) || 0)));
      const sid = clean(id, 30);
      if (s < 1 || !sid) continue;
      ops.push([k("sec"), `${path}|${sid}`, s]);
      if (fresh.has(sid)) ops.push([k("secn"), `${path}|${sid}`, 1]);
    }
  }
  return ops;
}

export async function recordInsights(date: string, events: InsightEvent[]) {
  await hincrMany(events.flatMap((e) => insightOps(date, e)), TTL);
}

type H = Record<string, number>;
const sumInto = (acc: H, flat: unknown) => {
  const a = (flat as string[] | null) ?? [];
  for (let i = 0; i + 1 < a.length; i += 2) acc[a[i]] = (acc[a[i]] ?? 0) + (Number(a[i + 1]) || 0);
};

export async function readInsight(dates: string[]) {
  const kinds = ["ref", "path", "click", "dwell", "dwelln", "sec", "secn"] as const;
  const res = await pipeline(dates.flatMap((d) => kinds.map((x) => ["HGETALL", `ins:${d}:${x}`])));
  const agg = Object.fromEntries(kinds.map((x) => [x, {} as H])) as Record<(typeof kinds)[number], H>;
  dates.forEach((_, di) => kinds.forEach((x, ki) => sumInto(agg[x], res[di * kinds.length + ki])));
  const top = (h: H, n = 30) => Object.entries(h).sort((a, b) => b[1] - a[1]).slice(0, n);
  const homeViews = agg.path["/"] ?? 0;
  const sections = Object.keys(agg.sec)
    .filter((k) => k.startsWith("/|"))
    .map((k) => {
      const id = k.slice(2);
      const n = agg.secn[k] ?? 0;
      return { id, label: SECTION_LABEL[id] ?? id, reach: n, avgSec: n ? Math.round(agg.sec[k] / n) : 0, totalSec: agg.sec[k] };
    })
    .sort((a, b) => (Object.keys(SECTION_LABEL).indexOf(a.id) + 99) % 99 - (Object.keys(SECTION_LABEL).indexOf(b.id) + 99) % 99);
  const pages = top(agg.path, 15).map(([path, views]) => ({ path, views, avgSec: agg.dwelln[path] ? Math.round(agg.dwell[path] / agg.dwelln[path]) : 0 }));
  // 2026-12-22 대표: 기간을 고르면 날짜별로도 (같은 데이터에서 계산, Redis 추가 호출 없음)
  const daily = dates.map((date, di) => {
    const one = Object.fromEntries(kinds.map((x, ki) => { const h: H = {}; sumInto(h, res[di * kinds.length + ki]); return [x, h]; })) as Record<(typeof kinds)[number], H>;
    const sessions = one.dwelln["/"] ?? 0;
    const refTop = Object.entries(one.ref).filter(([k]) => k !== "사이트 안 이동").sort((a, b) => b[1] - a[1])[0];
    const clicks = Object.values(one.click).reduce((a, n) => a + n, 0);
    const naver = Object.entries(one.click).filter(([k]) => k.includes("네이버 예약")).reduce((a, [, n]) => a + n, 0);
    return {
      date,
      sessions,
      avgSec: sessions ? Math.round((one.dwell["/"] ?? 0) / sessions) : 0,
      bookPct: sessions ? Math.round(((one.secn["/|book"] ?? 0) / sessions) * 100) : 0,
      clicks,
      naver,
      topRef: refTop ? `${refTop[0]} ${refTop[1]}` : "",
    };
  });
  return {
    daily,
    sessions: agg.dwelln["/"] ?? 0,
    homeViews,
    refs: top(agg.ref, 10).map(([name, n]) => ({ name, n })),
    pages,
    clicks: top(agg.click, 30).map(([k, n]) => {
      const i = k.indexOf("|");
      return { path: k.slice(0, i), label: k.slice(i + 1), n };
    }),
    sections,
    videos: (() => {
      // 영상별 재생·끝까지 시청 (클릭 상위 30개와 따로, 전부 센다)
      const v: Record<string, { plays: number; ends: number }> = { "전체 과정(재확인)": { plays: 0, ends: 0 }, "근막이완 소개": { plays: 0, ends: 0 } };
      for (const [k, n] of Object.entries(agg.click)) {
        const label = k.slice(k.indexOf("|") + 1);
        const m = label.match(/^영상 (재생|끝까지 시청) · (.+)$/);
        if (!m) continue;
        v[m[2]] ??= { plays: 0, ends: 0 };
        if (m[1] === "재생") v[m[2]].plays += n; else v[m[2]].ends += n;
      }
      return Object.entries(v).map(([name, x]) => ({ name, ...x }));
    })(),
  };
}
