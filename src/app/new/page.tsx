/** 홈 시안 (2026-12-09 대표 요청): 처음 오는 사람의 질문 순서로 줄인 버전. 기존 홈(/)은 그대로 두고 비교용. 검색 노출 안 함 */
import type { Metadata } from "next";
import { BOOKING, BRANCHES, publicBranches } from "@/config/branches";
import TeamGrid from "@/components/TeamGrid";
import FaqAnswer from "@/components/FaqAnswer";
import { BRANCH_CARDS, FAQ, FOOTER, GUIDE, HERO, JOURNEY, LINKS, PRICES, STORY, TEAM, TEAM_PROMISE } from "@/config/site";
import BookingFlow from "@/components/BookingFlow";
import Reviews from "@/components/Reviews";
import HeroVideo from "@/components/HeroVideo";

export const metadata: Metadata = { title: "온기 | 홈 시안", robots: { index: false, follow: false } };

const NAV = [
  ["what", "온기란"],
  ["worry", "궁금한 점"],
  ["reviews", "후기"],
  ["where", "지점·금액"],
  ["faq", "FAQ"],
];

// 아래 질문 구간에서 따로 답하므로 FAQ 목록에서는 뺀다
const MOVED = ["근막이완 컨디셔닝은 어떤 서비스인가요?", "근막이완은 많이 아픈가요?", "근막이완 후 멍이 드나요?"];

function Logo({ width }: { width: number }) {
  return <img src="/logo-solid.png" alt="온기 (편안할 온 · 몸 기)" width={880} height={669} style={{ width: Math.round(width * 1.1), height: "auto", borderRadius: 12, marginTop: 28 }} />;
}

export default function NewHome() {
  const branches = publicBranches();
  const byId = Object.fromEntries(BRANCHES.map((b) => [b.id, b]));
  const first = PRICES.packages[0].items[0];
  return (
    <>
      <div className="nh-flag">홈 시안 · 기존 홈은 <a href="/">여기</a></div>
      <nav className="topnav" aria-label="바로가기">
        <a href="#top" className="topnav-logo" aria-label="맨 위로"><Logo width={52} /></a>
        <div className="topnav-links">
          <a href="/member" className="nav-member">회원 페이지</a>
          {NAV.map(([id, label]) => <a key={id} href={`#${id}`}>{label}</a>)}
        </div>
      </nav>

      <main id="top" className="nh">
        <header className="hero">
          <HeroVideo />
          <h1 id="hero-logo"><Logo width={200} /></h1>
          <p className="slogan">{HERO.slogan}</p>
          <p className="nh-one">IASTM 도구 근막이완과 운동을 <b>50분 1:1</b>로 함께 하는 컨디셔닝 스튜디오</p>
          <div className="hero-cta">
            <a className="btn-primary" href="#trial">신규(30%혜택) 예약하기</a>
            <a className="btn-primary btn-member" href="/member">온기 회원 전용 페이지</a>
          </div>
        </header>

        {/* Q1 */}
        <section id="what" className="sec nh-q">
          <p className="nh-qn">Q1</p>
          <h2>온기는 어떤 곳인가요?</h2>
          <p className="nh-lead">한 번의 시간 안에 세 가지를 이어서 진행해요.</p>
          <ol className="nh-3">
            <li><b>평가</b><span>지금의 몸 상태와 움직임을 먼저 살펴봐요.</span></li>
            <li><b>이완</b><span>스테인리스 도구(IASTM)로 굳은 곳을 풀어요.</span></li>
            <li><b>강화</b><span>잘 쓰지 못하던 움직임을 운동으로 다시 살려요.</span></li>
          </ol>
          <details className="nh-more">
            <summary>온기 이야기 더 보기</summary>
            {STORY.paragraphs.map((p) => <p key={p}>{p}</p>)}
            <p className="disclaimer">{STORY.disclaimer}</p>
          </details>
        </section>

        {/* Q2 */}
        <section className="sec nh-q">
          <p className="nh-qn">Q2</p>
          <h2>마사지와 무엇이 다른가요?</h2>
          <div className="j-why">
            {JOURNEY.why.lines.map((l) => <p key={l}>{l}</p>)}
            <p className="j-why-a">{JOURNEY.why.answer}</p>
          </div>
          <p className="nh-lead">풀고 끝나는 게 아니라, 이완 → 활성화 → 강화를 한 흐름으로 이어요.</p>
          <img className="j-steps4" src="/journey/steps4.webp" width={1076} height={1461} alt="온기 근육 케어 4단계. 1. 몸 상태를 평가합니다. 2. 부드럽게 이완합니다. 3. 약화된 근육을 강화합니다. 4. 현재 상태 피드백 및 사후 관리를 진행합니다." loading="lazy" />
          <details className="nh-more">
            <summary>50분 진행 과정 자세히 보기</summary>
            <ol className="j-steps">
              {JOURNEY.steps.map((s) => (
                <li key={s.t}><span className="j-n">{s.n}</span><div>{s.tag && <small className="j-tag">{s.tag}</small>}<b>{s.t}</b><p>{s.d}</p></div></li>
              ))}
            </ol>
          </details>
        </section>

        {/* Q3 */}
        <section id="worry" className="sec nh-q">
          <p className="nh-qn">Q3</p>
          <h2>아프진 않나요? 자국이 남나요?</h2>
          <div className="nh-2">
            <div><b>강도는 조절해요</b><span>굳은 부위는 뻐근할 수 있지만, 진행하며 강도를 조절해요. 도구 때문에 아파 보여도 대부분 크게 아프지 않다고 하세요.</span></div>
            <div><b>붉은 자국은 3~4일 안에 옅어져요</b><span>굳은 부위는 붉게 올라올 수 있어요. 체질에 따라 멍이 들 수도 있고, 관리 후 주의사항은 메시지로 보내드려요.</span></div>
          </div>
        </section>

        {/* 후기 */}
        <section id="reviews" className="sec reviews">
          <h2>받아보신 분들의 이야기</h2>
          <Reviews />
          <a className="btn-ghost rv-more" href={LINKS.naverReview} target="_blank" rel="noopener noreferrer">네이버 리뷰 더 보기</a>
        </section>

        {/* Q4 */}
        <section id="where" className="sec nh-q">
          <p className="nh-qn">Q4</p>
          <h2>어디서, 얼마인가요?</h2>
          <div className="nh-price">
            <span>근막이완 첫 방문 · 50분 1:1</span>
            <b>{first.price}</b>
            <small>30% 할인 · 부가세 포함 · 운동복·주차 무료</small>
            <a href="/price">전체 금액 보기 ›</a>
          </div>
          <ul className="nh-branches">
            {BRANCH_CARDS.map((c) => {
              const b = byId[c.id];
              return (
                <li key={c.id}>
                  <b>{c.title}</b>
                  <span>{c.tags.join(" · ")}</span>
                  {b?.address && <a href={`https://map.naver.com/p/search/${encodeURIComponent(b.mapQuery || b.address)}`} target="_blank" rel="noopener noreferrer">위치 보기</a>}
                </li>
              );
            })}
          </ul>
          <p className="nh-small">온기의 모든 지점은 직영으로 운영됩니다. {GUIDE.map((g) => `${g.q} → ${g.a}`).join(" / ")}</p>
        </section>

        {/* Q5 예약 */}
        <section id="book" className="sec nh-q">
          <p className="nh-qn">Q5</p>
          <h2>어떻게 예약하나요?</h2>
          <ol className="nh-flow">
            <li><b>1</b>첫 방문은 네이버 예약</li>
            <li><b>2</b>방문해서 평가 + 50분 컨디셔닝</li>
            <li><b>3</b>이후 예약·변경은 온기 회원 페이지</li>
          </ol>
          <BookingFlow branches={branches} trialPrice={BOOKING.trialPriceText} sessionMinutes={BOOKING.sessionMinutes} comingSoon={BRANCHES.filter((b) => !b.open).map((b) => b.short)} />
        </section>

        {/* 팀 (접기) */}
        <section id="team" className="sec">
          <details className="nh-more nh-team">
            <summary>온기 컨디셔닝 팀 보기</summary>
            <TeamGrid team={TEAM} />
            <div className="promise"><p>{TEAM_PROMISE.lead}</p><ul>{TEAM_PROMISE.items.map((i) => <li key={i}>{i}</li>)}</ul></div>
          </details>
        </section>

        <section id="faq" className="sec">
          <h2>자주 묻는 질문</h2>
          <div className="faq">
            {FAQ.filter((f) => !MOVED.includes(f.q)).map((f) => (
              <details key={f.q}><summary>{f.q}</summary><FaqAnswer a={f.a} /></details>
            ))}
          </div>
          <div className="contact">
            <a href={LINKS.kakao} target="_blank" rel="noopener noreferrer">카카오톡 문의</a>
            <a className="c-naver" href={LINKS.naverTalk} target="_blank" rel="noopener noreferrer">네이버 톡톡 문의</a>
            <a className="c-insta" href={LINKS.instagram} target="_blank" rel="noopener noreferrer">인스타그램</a>
          </div>
        </section>
      </main>

      <footer className="site-foot">
        <b>{FOOTER.name}</b>
        <span>{FOOTER.ceo}</span>
        {FOOTER.bizLines.map((l) => <span key={l}>{l}</span>)}
        <span>{PRICES.packageNote[0]}</span>
        <a href="/privacy">개인정보처리방침</a>
      </footer>

      <div className="dock">
        <a className="dock-book" href="#trial">신규(30%혜택) 예약하기</a>
        <a className="dock-kakao" href={LINKS.kakao} target="_blank" rel="noopener noreferrer">카카오톡 문의</a>
      </div>
    </>
  );
}
