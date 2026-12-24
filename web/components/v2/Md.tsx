import { Fragment, type ReactNode } from "react";

// AI 답변의 간단한 표기(굵게·목록·제목)만 그린다 — 예전엔 ** 와 * 가 글자로 보였다. HTML 은 해석하지 않는다.
const bold = (t: string): ReactNode[] => t.split(/(\*\*[^*]+\*\*)/).map((x, i) => (x.startsWith("**") && x.endsWith("**") && x.length > 4 ? <b key={i}>{x.slice(2, -2)}</b> : <Fragment key={i}>{x.replace(/\*\*/g, "")}</Fragment>));

export default function Md({ text }: { text: string }) {
  const out: ReactNode[] = []; let list: ReactNode[] = [];
  const flush = () => { if (list.length) { out.push(<ul key={`u${out.length}`} className="md-ul">{list}</ul>); list = []; } };
  text.split("\n").forEach((raw, i) => {
    const l = raw.trim(), li = l.match(/^(?:[*•-]|\d+[.)])\s+(.*)$/);
    if (li) { list.push(<li key={i}>{bold(li[1])}</li>); return; }
    flush();
    if (l) out.push(<p key={i} className="md-p">{/^#{1,4}\s/.test(l) ? <b>{l.replace(/^#+\s*/, "").replace(/\*\*/g, "")}</b> : bold(l)}</p>);
  });
  flush();
  return <div className="md">{out}</div>;
}
