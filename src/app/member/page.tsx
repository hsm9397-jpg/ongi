import MemberPortal from "@/components/MemberPortal";
import EventNotice from "@/components/EventNotice";
import AnnivNotice from "@/components/AnnivNotice";
import { TEAM, LINKS } from "@/config/site";
import BookingFlow from "@/components/BookingFlow";
import { BOOKING, BRANCHES, publicBranches } from "@/config/branches";

export const metadata = { title: "회원 페이지 | 온기", robots: { index: false } };

const ORDER = ["현승민", "황사라", "김나영", "송효재", "배태성", "이정민", "허재성"];

export default function MemberPage() {
  const groups = ORDER.map((n) => ({ name: n, photo: TEAM.find((t) => t.name === n)?.photo ?? "" }));
  return (
    <main className="mp">
      <header className="mp-head">
        <a href="/" aria-label="온기 홈">
          <picture>
            <img src="/logo-solid.png" alt="온기" width={880} height={669} style={{ width: 106, height: "auto", borderRadius: 10 }} />
          </picture>
        </a>
        <h1>회원 페이지</h1>
      </header>
      <MemberPortal
        groups={groups}
        kakao={LINKS.kakao}
        booking={
          <BookingFlow
            branches={publicBranches()}
            trialPrice={BOOKING.trialPriceText}
            sessionMinutes={BOOKING.sessionMinutes}
            comingSoon={BRANCHES.filter((b) => !b.open).map((b) => b.short)}
            memberOnly
          />
        }
        notices={
          <>
            <div id="promo" className="promo-anchor">
              <EventNotice img="/event/anniv-member-1231-v2.webp" alt="온기 1주년 감사제 회원 혜택: 근막이완 1회 추가 증정(네이버 리뷰 작성 시), 모든 프로그램 10% 할인(금액권 제외), 감사 사은품 증정. 기간 2026년 11월 1일부터 12월 31일까지" until="2026-12-31" />
            </div>
            <AnnivNotice />
          </>
        }
      />
    </main>
  );
}
