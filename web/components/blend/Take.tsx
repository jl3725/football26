// STRENGTHS / WEAKNESSES — 강점·약점 백분위를 막대로 먼저, AI 한줄평은 그 아래 작은 줄로(12/24 사용자: 문장이 앞에 크게 나오면 'AI 멘트' 같음).
// 내용은 1.0 ScoutTake 와 같음(강점·약점·한줄평 두 줄·기준·표본 부족 안내) — 순서와 크기만 다름.
import Info from "../Info";
import type { ScoutTake } from "@/lib/api";

// "공격 상위 4%" → 백분위 96, "피지컬·듀얼 하위 16%" → 16. 다른 꼴이면 글자 그대로
const split = (s: string) => { const m = /^(.+?) (상위|하위) (\d+)%$/.exec(s); return m ? { name: m[1], tag: `${m[2]} ${m[3]}%`, pct: m[2] === "상위" ? 100 - +m[3] : +m[3] } : { name: s, tag: "", pct: null }; };

export default function Take({ t }: { t?: ScoutTake | null }) {
  if (!t) return null;
  const good = (t.strengths ?? []).filter((s) => !/리그 \d+위$/.test(s)), weak = t.weaks ?? [];
  if (!t.l1 && !good.length && !weak.length) return null;
  const side = (en: string, ko: string, xs: string[], k: string) => xs.length > 0 && (
    <div className="tk-g" data-k={k}><h4>{en}<span>{ko}</span></h4>
      <ul>{xs.map(split).map((x) => <li key={x.name}><span>{x.name}</span><b>{x.tag}</b>{x.pct != null && <i aria-hidden><i style={{ width: `${Math.max(2, x.pct)}%` }} /></i>}</li>)}</ul></div>);
  return (
    <section className="tk" aria-label="강점·약점">
      {(good.length > 0 || weak.length > 0) && <div className="tk-gs">{side("STRENGTHS", "강점", good, "good")}{side("WEAKNESSES", "약점", weak, "weak")}</div>}
      {t.thin && <p className="tk-note">출전이 적어 강점·약점은 아직</p>}
      <div className="tk-l"><h4>SCOUT TAKE<span>AI 한줄평</span><Info wide label="한줄평 기준">
        <p><b>강점·약점</b> — 같은 라인(공격·중원·수비) 안, 이번 시즌 기록의 백분위 상·하위 30%. 막대 = 백분위(오른쪽 끝 = 1위). 출전이 적으면 비움.</p>
        <p><b>한줄평</b> — 이 화면의 숫자만 보고 AI 가 쓴 문장. 숫자·이름이 화면 값과 맞는 것만 싣고, 매일 바뀐 선수만 다시 씀{t.at ? ` (쓴 날 ${t.at.slice(0, 10)})` : ""}.</p>
      </Info></h4>{t.l1 && <p>{t.l1}{t.l2 && <span>{t.l2}</span>}</p>}</div>
    </section>
  );
}
