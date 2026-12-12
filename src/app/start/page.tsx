/** 인스타 프로필 링크용 첫 방문 전용 페이지 (2026-12-12 전환율 개선). 한 화면에서 소개 → 혜택 → 지점 선택 → 네이버 예약 */
import type { Metadata } from "next";
import { BOOKING, publicBranches } from "@/config/branches";
import { BRANCH_CARDS, LINKS } from "@/config/site";
import Reviews from "@/components/Reviews";

export const metadata: Metadata = {
  title: "온기 첫 방문 예약 | 근막이완 컨디셔닝",
  description: "50분 1:1 근막이완 컨디셔닝. 첫 방문 30% 혜택.",
  robots: { index: false, follow: true },
  alternates: { canonical: "/start" },
};

const STEPS = [
  { t: "평가", d: "지금의 몸 상태와 움직임을 먼저 살펴봐요." },
  { t: "이완", d: "스테인리스 도구(IASTM)로 굳은 부위를 부드럽게 풀어요." },
  { t: "강화", d: "되찾은 움직임을 스스로 쓰도록 운동으로 이어가요." },
];

export default function Start() {
  const card = Object.fromEntries(BRANCH_CARDS.map((c) => [c.id, c]));
  const list = publicBranches().filter((b) => !b.hidden && b.bookable && !b.trialClosed && b.naverTrial);
  return (
    <main className="st">
      <header className="st-hero">
        <img src="/logo-solid.png" alt="온기" width={140} height={106} />
        <p className="st-eyebrow">Conditioning Studio 온기</p>
        <h1>처음이라면,<br />50분 1:1 근막이완 컨디셔닝</h1>
        <div className="st-offer">
          <b>첫 방문 30% 혜택</b>
          <span>{BOOKING.trialPriceText}</span>
        </div>
        <a className="st-cta" href="#st-branch">지점 고르고 예약하기 ↓</a>
        <p className="st-tv"><span aria-hidden>📺</span> VJ특공대 리턴즈 방영 · 100% 예약제</p>
      </header>

      <section className="st-sec">
        <h2>50분 동안 이렇게 진행해요</h2>
        <ol className="st-steps">
          {STEPS.map((s, i) => (
            <li key={s.t}><span>{i + 1}</span><div><b>{s.t}</b><p>{s.d}</p></div></li>
          ))}
        </ol>
        <figure className="why-video">
          <video src="/journey/interview.mp4" poster="/journey/interview-poster.webp" controls playsInline preload="none" width={1280} height={720} />
          <figcaption>현승민 온기 근막이완 대표 인터뷰</figcaption>
        </figure>
        <p className="st-note">관리 후 붉은 자국이 생길 수 있고, 보통 3~4일 안에 옅어져요.</p>
      </section>

      <section className="st-sec" id="st-branch">
        <h2>지점을 골라 주세요</h2>
        <div className="st-branches">
          {list.map((b) => {
            const c = card[b.id];
            return (
              <a key={b.id} className="st-b" href={b.naverTrial} target="_blank" rel="noopener noreferrer">
                {c?.photo && <img src={c.photo} alt="" loading="lazy" />}
                <div>
                  <b>{c?.title ?? b.name}</b>
                  <small>{(c?.tags ?? []).join(" · ")}</small>
                  <span className={b.waitlist ? "st-go wait" : "st-go"}>{b.waitlist ? "대기 예약하기 ›" : "첫 방문 예약하기 ›"}</span>
                </div>
              </a>
            );
          })}
        </div>
        <p className="st-naver">⚠️ 최초 1회만 네이버 예약을 이용합니다. 이후 예약은 현장에서 혹은 홈페이지를 통해 편리하게 예약 가능합니다.</p>
      </section>

      <section className="st-sec reviews">
        <h2>고객 후기</h2>
        <Reviews />
      </section>

      <section className="st-sec st-end">
        <a className="st-kakao" href={LINKS.kakao} target="_blank" rel="noopener noreferrer">카카오톡 문의</a>
        <a className="st-home" href="/">온기 홈페이지 전체 보기 ›</a>
      </section>
    </main>
  );
}
