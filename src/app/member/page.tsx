import MemberPortal from "@/components/MemberPortal";
import ReregPromo from "@/components/ReregPromo";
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
            {/* 2027-01-01 대표: 1주년 감사제·가격 공지 내리고 재등록 프로모션 */}
            <ReregPromo hideFor={BRANCHES.find((b) => b.id === "main")?.trainers.map((t) => t.name) ?? []} />
          </>
        }
      />
    </main>
  );
}
