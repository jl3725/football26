import type { ScoutTake } from "@/lib/api";
import Info from "../Info";
import s from "./player.module.css";

// 결론 먼저 — SCOUT TAKE 한 문장이 이 화면에서 가장 큰 글. 문장이 없으면(검증 탈락·출전 부족) 규칙 문장으로 채우지 않고 강점·약점만.
export default function Verdict({ t }: { t?: ScoutTake | null }) {
  const good = (t?.strengths ?? []).filter((x) => !/리그 \d+위$/.test(x)), weak = t?.weaks ?? [];
  if (!t || (!t.l1 && !good.length && !weak.length)) return null;
  const row = (k: string, xs: string[], c: string) => xs.length > 0 && <div><dt>{k}</dt><dd className={c}>{xs.map((x) => <span key={x}>{x}</span>)}</dd></div>;
  return (
    <section className={s.verdict} data-solo={t.l1 ? undefined : "1"} aria-label="SCOUT TAKE 스카우트 한줄평">
      {t.l1 && <div><p className={s.l1}>{t.l1}</p>{t.l2 && <p className={s.l2}>{t.l2}</p>}</div>}
      <dl>
        {row("강점", good, s.good)}
        {row("약점", weak, s.weak)}
        <div className={s.by}><dt>SCOUT TAKE</dt><dd>AI 한줄평 <Info wide label="한줄평 기준">
          <p><b>한줄평</b> — 이 화면의 숫자만 보고 AI 가 쓴 문장. 숫자·이름이 화면 값과 맞는 것만 표시{t.at ? ` (${t.at.slice(0, 10)})` : ""}.</p>
          <p><b>강점·약점</b> — 같은 포지션 안 백분위 상·하위 30%. 출전이 적으면 비움.</p>
        </Info></dd></div>
      </dl>
    </section>
  );
}
