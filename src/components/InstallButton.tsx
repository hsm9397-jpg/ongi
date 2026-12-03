"use client";
import { useEffect, useState } from "react";

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** 바탕화면에 추가: 갤럭시(크롬·삼성인터넷)는 설치 창, 아이폰·카톡 안에서는 따라 하기 안내 (2026-12-03 대표) */
export default function InstallButton() {
  const [evt, setEvt] = useState<BIP | null>(null);
  const [guide, setGuide] = useState<"" | "ios" | "inapp" | "other">("");
  const [hide, setHide] = useState(false);
  useEffect(() => {
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone;
    if (standalone) setHide(true);
    const on = (e: Event) => { e.preventDefault(); setEvt(e as BIP); };
    const done = () => setHide(true);
    addEventListener("beforeinstallprompt", on);
    addEventListener("appinstalled", done);
    return () => { removeEventListener("beforeinstallprompt", on); removeEventListener("appinstalled", done); };
  }, []);
  if (hide) return null;
  const click = async () => {
    const ua = navigator.userAgent;
    if (/KAKAOTALK|Instagram|NAVER\(inapp|FBAN|FBAV|Line\//i.test(ua)) return setGuide("inapp");
    if (evt) {
      await evt.prompt();
      const r = await evt.userChoice.catch(() => ({ outcome: "" }));
      if (r.outcome === "accepted") setHide(true);
      setEvt(null);
      return;
    }
    setGuide(/iPhone|iPad|iPod/i.test(ua) ? "ios" : "other");
  };
  return (
    <>
      <button type="button" className="ghost mp-book mp-c-install" onClick={click}>📲 바탕화면에 온기 페이지 추가</button>
      {guide && (
        <div className="pop-bg" onClick={() => setGuide("")}>
          <div className="last1-pop inst-pop" role="dialog" aria-modal="true" aria-label="바탕화면에 추가하는 방법" onClick={(e) => e.stopPropagation()}>
            <h3>바탕화면에 추가하는 방법</h3>
            {guide === "inapp" && (
              <ol>
                <li>화면 오른쪽 아래(또는 위)의 <b>⋯</b> 버튼을 눌러 주세요.</li>
                <li><b>다른 브라우저로 열기</b>(아이폰은 Safari로 열기)를 눌러 주세요.</li>
                <li>열린 화면에서 이 버튼을 한 번 더 눌러 주세요.</li>
              </ol>
            )}
            {guide === "ios" && (
              <ol>
                <li>Safari 아래쪽의 <b>공유 버튼(□↑)</b>을 눌러 주세요.</li>
                <li>목록을 내려 <b>홈 화면에 추가</b>를 눌러 주세요.</li>
                <li>오른쪽 위 <b>추가</b>를 누르면 바탕화면에 온기 아이콘이 생겨요.</li>
              </ol>
            )}
            {guide === "other" && (
              <ol>
                <li>브라우저 메뉴(<b>⋮</b> 또는 <b>≡</b>)를 눌러 주세요.</li>
                <li><b>홈 화면에 추가</b> 또는 <b>앱 설치</b>를 눌러 주세요.</li>
              </ol>
            )}
            <p className="inst-note">아이콘을 누르면 회원 페이지가 바로 열려요.</p>
            <button className="primary" onClick={() => setGuide("")}>확인</button>
          </div>
        </div>
      )}
    </>
  );
}
