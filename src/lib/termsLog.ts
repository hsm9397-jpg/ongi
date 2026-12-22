// 이용 약관 동의 기록 (2026-12-17 대표): 회원이 첫 팝업에서 "모두 읽고 확인했습니다" 체크 후 닫으면 남긴다.
// Redis 해시 terms:{버전}, 칸 = 노션 회원 id(공유자면 id~공유자), 값 = {name, sharer?, at, ua}. 처음 동의한 기록만 남김(HSETNX).
import { pipeline, visitsReady } from "./visits";

export const TERMS_VERSION = "20261217";
export type AgreeRow = { id: string; name: string; sharer?: string; at: string; ua?: string };

const key = (v = TERMS_VERSION) => `terms:${v}`;
const demo = new Map<string, AgreeRow>();

export async function recordAgree(row: AgreeRow) {
  const field = row.sharer ? `${row.id}~${row.sharer}` : row.id;
  if (process.env.DEMO_MODE === "1") { if (!demo.has(field)) demo.set(field, row); return true; }
  if (!visitsReady()) return false;
  await pipeline([["HSETNX", key(), field, JSON.stringify(row)]]);
  return true;
}

export async function readAgrees(): Promise<AgreeRow[]> {
  if (process.env.DEMO_MODE === "1") return [...demo.values()];
  if (!visitsReady()) return [];
  const [r] = (await pipeline([["HVALS", key()]])) as (string[] | null)[];
  return (r ?? []).flatMap((s) => { try { return [JSON.parse(s) as AgreeRow]; } catch { return []; } });
}

/** 이 회원(공유자면 공유자 본인)이 이번 약관 버전에 동의한 기록이 있는지. 저장소가 없으면 null */
export async function hasAgreed(id: string, sharer?: string): Promise<boolean | null> {
  const field = sharer ? `${id}~${sharer}` : id;
  if (process.env.DEMO_MODE === "1") return demo.has(field);
  if (!visitsReady()) return null;
  const [r] = (await pipeline([["HEXISTS", key(), field]])) as number[];
  return r === 1;
}
