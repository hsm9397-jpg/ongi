import { redirect } from "next/navigation";
/** 2026-12-12: /new 시안이 홈이 됨 → / 로 이동 (스타일은 city.css, 홈에서 import) */
export default function New() {
  redirect("/");
}
