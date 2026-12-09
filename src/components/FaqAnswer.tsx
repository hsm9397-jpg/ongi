// 자주 묻는 질문 답변: 문단, "- " 목록, "제목 | 설명" 굵은 제목
function Line({ t }: { t: string }) {
  const k = t.indexOf(" | ");
  return k < 0 ? <>{t}</> : <><b>{t.slice(0, k)}</b> {t.slice(k + 3)}</>;
}

export default function FaqAnswer({ a }: { a: string | string[] }) {
  const lines = Array.isArray(a) ? a : [a];
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) out.push(<ul key={`u${out.length}`}>{list.map((l) => <li key={l}><Line t={l} /></li>)}</ul>);
    list = [];
  };
  for (const l of lines) {
    if (l.startsWith("video:")) {
      // "video:영상|포스터|설명" → 답변 안 영상 (2026-12-09)
      flush();
      const [src, poster, cap] = l.slice(6).split("|");
      out.push(
        <figure key={`v${out.length}`} className="faq-video">
          <video src={src} poster={poster} controls playsInline preload="none" width={1280} height={720} />
          {cap && <figcaption>{cap}</figcaption>}
        </figure>
      );
    } else if (l.startsWith("- ")) list.push(l.slice(2));
    else {
      flush();
      out.push(<p key={`p${out.length}`}><Line t={l} /></p>);
    }
  }
  flush();
  return <div className="faq-a">{out}</div>;
}
