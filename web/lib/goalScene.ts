// 골 장면 — ESPN 문자 중계의 골 기록(슛 위치·골문 지점·방식·도움·상황)을 '어떻게 들어갔나' 한 장면으로.
// 좌표(m): x = 공격하는 쪽에서 본 좌우(오른쪽 +), y = 골라인에서 떨어진 거리, z = 높이. 골문 가운데 = (0, 0).
// 기록에 있는 것 = 슛 위치·골문 좌우·높이 구간·발/머리·도움 선수·상황·코너킥이 나온 쪽·파울 자리. 없는 것(도움 준 자리 등)은 est 로 표시해 화면에서 점선.
export type XY = [number, number];
export type XYZ = [number, number, number];
export type GoalStart = "corner" | "setpiece" | "freekick" | "pen" | "break" | "own" | "rebound" | "open";
export type GoalRec = { id: string; minute: string; side: "home" | "away"; scorer: string; assist: string; how: "header" | "right" | "left" | "";
  start: GoalStart; via: "cross" | "through" | "headed" | ""; shot: XY; end: XY; place: string; from: XY | null;
  /** ARENA 경기에서만 — 골이 아닌 슛(막힘·골대·빗나감). 실제 경기 기록에는 없다. */ miss?: "save" | "post" | "wide" };

const T = 68, L = 105;
const xy = (fx: number, fy: number): XY => [((50 - fy) / 100) * T, ((100 - fx) / 100) * L];
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const secs = (x: any) => Number(x?.time?.value ?? x?.play?.clock?.value ?? 0);
const PLACE: [RegExp, number, string][] = [[/top left/, 2.05, "왼쪽 위"], [/top right/, 2.05, "오른쪽 위"], [/bottom left/, 0.32, "왼쪽 아래"], [/bottom right/, 0.32, "오른쪽 아래"], [/high centre/, 2.05, "가운데 위"], [/centre of the goal/, 1.05, "가운데"]];

/** ESPN summary → 골 장면 재료. 좌표가 없는 골(벨기에 등)은 빼고, 화면은 그 골만 예전 GOAL 자막으로 돌아간다. */
export function parseGoals(s: any): GoalRec[] {
  const comp = s?.header?.competitions?.[0], home = String((comp?.competitors ?? []).find((c: any) => c.homeAway === "home")?.team?.id ?? "");
  const key = new Map<string, any>((s?.keyEvents ?? []).map((e: any) => [String(e.id), e])), xs: any[] = s?.commentary ?? [], out: GoalRec[] = [];
  xs.forEach((c, i) => {
    const t = String(c?.text ?? ""), p = c?.play ?? {}, own = /^Own Goal/.test(t); if (!own && !/^Goal!/.test(t)) return;
    const e = key.get(String(p.id)), fx = num(p.fieldPositionX), fy = num(p.fieldPositionY), gy = num(p.goalPositionY); if (!e || !e.scoringPlay || e.shootout || fx === null || fy === null || gy === null) return;
    const who = (n: number) => String(e.participants?.[n]?.athlete?.displayName ?? ""), pl = PLACE.find(([r]) => r.test(t)), team = String(e.team?.displayName ?? "");
    const pen = /converts the penalty/.test(t), fk = /from a free kick/.test(t), start: GoalStart = own ? "own" : pen ? "pen" : fk ? "freekick" : /following a corner/.test(t) ? "corner" : /following a set piece/.test(t) ? "setpiece" : /following a fast break/.test(t) ? "break" : "open";
    let from: XY | null = null;
    if (start === "corner" || start === "setpiece") for (let k = i - 1; k >= 0 && secs(c) - secs(xs[k]) < 170; k--) {
      const q = xs[k], w = String(q?.text ?? ""), qx = num(q?.play?.fieldPositionX), qy = num(q?.play?.fieldPositionY); if (qx === null || qy === null) continue;
      const mine = String(q.play?.team?.displayName ?? "") === String(p.team?.displayName ?? team);
      if (start === "corner" && mine && /^Corner,/.test(w)) { from = [qy >= 50 ? -T / 2 : T / 2, 0]; break; }           // 공이 나간 쪽 깃발에서 찬다
      if (start === "setpiece" && !mine && /wins a free kick/.test(w)) { from = xy(100 - qx, 100 - qy); break; }          // 파울 좌표는 반칙한 팀 기준 → 뒤집는다
    }
    if (from && start === "setpiece" && from[1] > 62) from = null;                                                       // 자기 진영 파울 = 그 프리킥이 바로 골로 이어진 자리가 아님
    let st: GoalStart = start;                                                                                                      // 바로 앞 우리 슛이 막혀 나온 공 — 그 슛 자리도 기록에 있다
    if (!own && !pen && !fk) for (let k = i - 1; k >= 0 && secs(c) - secs(xs[k]) < 20; k--) {
      const q = xs[k], ty = String(q?.play?.type?.text ?? ""), qx = num(q?.play?.fieldPositionX), qy = num(q?.play?.fieldPositionY); if (qx === null || qy === null || String(q.play?.team?.displayName ?? "") !== String(p.team?.displayName ?? team)) continue;
      if (/Penalty - (Saved|Hit)/.test(ty) || (secs(c) - secs(q) < 7 && /Shot (On Target|Blocked|Hit Woodwork)/.test(ty))) { st = "rebound"; from = /Penalty/.test(ty) ? [0, 11] : xy(qx, qy); break; }
    }
    const g = Math.max(-3.4, Math.min(3.4, ((50 - gy) / 100) * T));
    out.push({ id: String(p.id), minute: String(e.clock?.displayValue ?? c.time?.displayValue ?? ""), side: String(e.team?.id ?? "") === home ? "home" : "away", scorer: who(0), assist: own || pen ? "" : who(1),
      how: /\bheader\b/.test(t) ? "header" : /right footed/.test(t) ? "right" : /left footed/.test(t) ? "left" : "", start: st, via: /with a cross/.test(t) ? "cross" : /through ball/.test(t) ? "through" : /headed pass/.test(t) ? "headed" : "",
      shot: pen ? [0, 11] : xy(fx, fy), end: [g, pl?.[1] ?? 0.9], place: pl?.[2] ?? "", from });
  });
  return out;
}

/** 공이 움직인 한 토막 — est = 기록에 없는 자리(점선). who = 그 토막을 시작한 선수. */
export type Leg = { a: XYZ; b: XYZ; dur: number; apex: number; bend: number; est: boolean; run?: boolean };
export type Scene = { legs: Leg[]; assist: { at: XY; est: boolean } | null; scorer: { from: XY; at: XY }; net: XYZ; spot: XY | null; contact: number; total: number };
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** 기록 → 공의 길. wing = 도움 준 선수가 포메이션에서 선 쪽(−1 왼쪽 … 1 오른쪽) — 자리 기록이 없을 때만 쓴다. */
export function sceneOf(g: GoalRec, wing = 0): Scene {
  const [sx, sy] = g.shot, z = g.how === "header" ? 1.95 : g.start === "own" ? 0.5 : 0.12, shot: XYZ = [sx, sy, z], net: XYZ = [g.end[0], 0, g.end[1]], legs: Leg[] = [], sd = wing || (sx >= 0 ? 1 : -1);
  let assist: Scene["assist"] = null, run: XY = [sx + (sx > 0 ? 1.5 : -1.5), sy + 5];
  const fly = (a: XYZ, b: XYZ, est: boolean, high = true, bend = 0) => legs.push({ a, b, dur: clamp(dist(a, b) / (high ? 21 : 17), 0.55, 1.5), apex: high ? clamp(dist(a, b) * 0.13, 1, 5) : 0, bend, est });
  const last: XYZ = [sx, sy, z], help = (at: XY, est: boolean) => { assist = { at, est }; };
  if (g.start === "rebound" && g.from) {
    const o = g.from, k: XYZ = [clamp(o[0] * 0.2 + sx * 0.25, -3, 3), 0.9, 0.7]; if (g.assist) help(o, false);
    legs.push({ a: [o[0], o[1], 0.12], b: k, dur: clamp(dist(o, k) / 25, 0.32, 0.9), apex: 0.3, bend: 0, est: false }); legs.push({ a: k, b: last, dur: clamp(dist(k, last) / 9, 0.4, 0.9), apex: 0.5, bend: 0, est: true });
  } else if (g.start === "corner" || g.start === "setpiece") {
    const o: XY = g.from ?? (g.start === "corner" ? [Math.sign(sd) * 34, 0] : [Math.sign(sd) * 18, 27]), far = !g.from, oz: XYZ = [o[0], o[1], 0.12];
    if (g.via === "cross") { help(o, far); fly(oz, last, far, true, o[0] > 0 ? 1.4 : -1.4); }
    else if (g.assist) { const m: XY = [clamp(-Math.sign(o[0]) * 7 + sx * 0.3, -14, 14), clamp(sy + 2, 4, 16)]; help(m, true); fly(oz, [m[0], m[1], 1.9], true); fly([m[0], m[1], 1.9], last, true, false); }
    else { const m: XY = [clamp(sx * 0.4 - Math.sign(o[0]) * 3, -10, 10), clamp(sy * 0.55, 3.5, 11)]; fly(oz, [m[0], m[1], 1.6], true); fly([m[0], m[1], 1.6], last, true, false); }
  } else if (g.start === "open" || g.start === "break") {
    const deep = g.start === "break" ? 24 : 0;
    if (!g.assist) { const o: XY = [clamp(sx * 1.5 + sd * 2, -30, 30), Math.min(60, sy + 10 + deep)]; run = o; legs.push({ a: [o[0], o[1], 0.12], b: last, dur: clamp(dist(o, last) / 9, 0.9, 2.2), apex: 0, bend: 0, est: true, run: true }); }
    else {
      const a: XY = g.via === "cross" ? [Math.sign(sd) * clamp(Math.abs(sx) + 17, 20, 30), clamp(sy + 3, 6, 18)] : g.via === "through" ? [clamp(sx * 0.35 + wing * 8, -24, 24), sy + 17] : g.via === "headed" ? [clamp(sx - (sx > 0 ? 7 : -7), -20, 20), sy + 3] : [clamp(sx * 0.4 + wing * 13, -28, 28), sy + 9];
      if (deep) { const o: XYZ = [clamp(a[0] * 1.15, -30, 30), a[1] + deep, 0.12]; legs.push({ a: o, b: [a[0], a[1], 0.12], dur: 1.15, apex: 0, bend: 0, est: true, run: true }); }
      help(a, true); fly([a[0], a[1], g.via === "headed" ? 2 : 0.12], last, true, g.via === "cross" || g.how === "header"); if (g.via === "through") run = [sx * 1.1, sy + 13];
    }
  } else if (g.start === "own") run = [sx, sy + 0.6];
  else run = [sx - 1.6, sy + 3.4];                                                                                                  // 페널티·프리킥 — 도움닫기
  const d = Math.hypot(sx - net[0], sy);
  legs.push({ a: shot, b: net, dur: clamp(d / 27, 0.3, 0.95), apex: g.start === "freekick" ? 1.6 : d > 18 && g.end[1] > 1.5 ? 0.9 : 0.12, bend: g.start === "freekick" ? (net[0] > sx ? 1.8 : -1.8) : 0, est: false });
  const contact = 0.55 + legs.slice(0, -1).reduce((n, l) => n + l.dur, 0) + (legs.length === 1 ? 0.7 : 0);
  return { legs, assist, scorer: { from: run, at: g.shot }, net, spot: g.from, contact, total: contact + legs[legs.length - 1].dur };
}
export const legAt = (l: Leg, u: number): XYZ => { const h = 4 * u * (1 - u); return [l.a[0] + (l.b[0] - l.a[0]) * u + l.bend * h, l.a[1] + (l.b[1] - l.a[1]) * u, Math.max(0.11, l.a[2] + (l.b[2] - l.a[2]) * u + l.apex * h)]; };

/** 한 줄 설명 — '코너킥 → 크로스 → 헤더'. */
export function chain(g: GoalRec): string[] {
  const a = { corner: "코너킥", setpiece: "세트피스", freekick: "직접 프리킥", pen: "페널티킥", break: "역습", own: "자책골", rebound: "리바운드", open: "" }[g.start], b = { cross: "크로스", through: "스루패스", headed: "헤딩 패스", "": "" }[g.via];
  return [a, b, g.start === "pen" || g.start === "own" ? "" : g.how === "header" ? "헤더" : g.how === "right" ? "오른발" : g.how === "left" ? "왼발" : "슛"].filter(Boolean);
}
export const metres = (g: GoalRec) => Math.max(1, Math.round(Math.hypot(g.shot[0], g.shot[1])));
export const getGoalScenes = (id: string): Promise<GoalRec[]> => fetch(`/goal-scenes?event=${encodeURIComponent(id)}`).then((r) => (r.ok ? r.json() : { goals: [] })).then((x) => x.goals ?? []).catch(() => []);
