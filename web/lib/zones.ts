// 리그 순위 → 진출권/강등 존. EPL 기준(잉글랜드 5 UCL 보유 시즌). UEFA 밖(MLS)은 강등·유럽대항전이 없어 1위(서포터즈 실드)만.
export type Zone = { cls: string; tag: string };
export function zoneOf(rank: number, total: number, euro = true): Zone {
  if (!euro) return rank === 1 ? { cls: "z-title", tag: "실드" } : { cls: "", tag: "" };
  if (total >= 6 && rank >= total - 2) return { cls: "z-rel", tag: "강등" };
  if (rank === 1) return { cls: "z-title", tag: "우승" };
  if (rank <= 5) return { cls: "z-ucl", tag: "UCL" };
  if (rank === 6) return { cls: "z-uel", tag: "UEL" };
  if (rank === 7) return { cls: "z-ecl", tag: "ECL" };
  return { cls: "", tag: "" };
}

type Row = { rank: number; team: string; points: number };

/** 순위표에서 이 팀의 처지 한 줄 — 가장 가까운 목표(선두·잔류)와의 승점 차. */
export function situation(rows: Row[], team: string, euro = true): string {
  const t = [...rows].sort((a, b) => a.rank - b.rank);
  const i = t.findIndex((r) => r.team === team);
  if (i < 0) return "";
  const me = t[i], n = t.length;
  const gap = (k: number) => Math.abs(me.points - (t[k]?.points ?? me.points));
  const say = (k: number, who: string) => (gap(k) === 0 ? `${who} 승점 같음` : `${who} ${gap(k)}점 차`);
  if (i === 0) return n > 1 ? `선두 · ${say(1, "2위와")}` : "선두";
  if (euro && n >= 6 && me.rank >= n - 2) return `강등권 · ${say(n - 4, `${n - 3}위와`)}`;
  const parts = [say(0, "선두와")];
  if (euro && n >= 6) parts.push(i > n / 2 ? say(n - 3, "강등권과") : i > 4 ? say(4, "5위와") : "");
  return parts.filter(Boolean).join(" · ");
}

/** 최근 결과 끝에서부터 이어진 연승·연패(2경기 이상). form 은 오래된 것부터. */
export function streak(form: string[]): string {
  const last = form[form.length - 1];
  if (!last || last === "D") return "";
  let k = 0;
  for (let i = form.length - 1; i >= 0 && form[i] === last; i--) k++;
  return k >= 2 ? `${k}연${last === "W" ? "승" : "패"}` : "";
}
