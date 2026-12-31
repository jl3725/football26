// 경기 화면의 빠르기 — 1배속으로 몇 분이 걸리나, 한 번에 얼마나 이어 보여 주나, 시계가 얼마나 건너뛰나, 공을 잡고 서 있는 시간이 얼마나 되나. 브라우저 없이 화면이 읽는 표(reel · flow)만으로 잰다.
// 사용: node scripts/arena-pace.cjs [경기 수=40] [--data 저장해 둔 /api/arena 응답] [--each] — 응답이 없으면 전력이 다른 가상의 두 팀으로
const { execFileSync } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");
/** 경기 하나의 화면을 잰다 — L = 컴파일한 모듈들. arena-check 도 이것으로 목표를 지킨다. */
function measure(L, f) {
  const { reel: Q, flow: F, engine: E, sim: S, refs: Z } = L, r = { score: f.score, wall: 0, cuts: [], leap: 0, open: 0, still: 0, slow: 0, touch: [], top: 0, fast: 0, seen: 0, off: 0, hard: 0, worst: 0, far: 0, evs: 0, frames: 0, ends: {}, miss: 0 }, base = [0, 0], o = [0, 0], o2 = [0, 0];
  f.halves.forEach((h, k) => {
    const show = L.shown(h), x = Q.index(h.tape, h.chances), cuts = Q.reel(h.tape, h.chances, show, h.events, k ? 46 : 1, base); r.wall += Q.lengthOf(cuts); let at = h.tape.from; r.miss += show.size - new Set(cuts.map((c) => c.ch).filter(Boolean)).size;
    for (const c of cuts) {
      r.leap = Math.max(r.leap, c.a - at); at = c.b; r.ends[c.end] = (r.ends[c.end] ?? 0) + 1; r.cuts.push(c.len - c.rest); if (c.ch?.rec.start === "pen" || c.ch?.rec.start === "freekick") continue; const w = F.flowOf(h.tape, h.chances, c.a, c.b, c.lead), end = w.dur, prev = new Float64Array(44); r.frames += w.n;
      for (let i = 0; i < w.n; i++) for (let p = 0; p < 22; p++) { const X = w.pos[i * 44 + p * 2], Y = w.pos[i * 44 + p * 2 + 1]; if (i) { const v = Math.hypot(X - prev[p * 2], Y - prev[p * 2 + 1]) * F.HZ; r.seen++; if (v > 9.2) r.fast++; r.top = Math.max(r.top, v); } prev[p * 2] = X; prev[p * 2 + 1] = Y; }
      for (let tv = c.lead; tv < end; tv += 1 / 30) { const own = w.own.find(([, a, b]) => tv >= a && tv < b); r.open++; if (!own) continue; F.seatAt(w, tv - 0.05, own[0], o); F.seatAt(w, tv + 0.05, own[0], o2); const v = Math.hypot(o2[0] - o[0], o2[1] - o[1]) * 10; if (v < 1.2) r.still++; if (v < 0.5) r.slow++; }
      for (const [, a, b] of w.own) if (b < end - 0.01 && b - a > 0.01) r.touch.push(b - a);
      for (let j = w.j0; j <= w.j1; j++) { const e = x.beats[j], i = j - w.j0, n = Q.holder(e) >= 0 ? null : e; F.seatAt(w, w.sa[i], e.who, o); if (e.k !== S.KIND.offside && w.sa[i] >= c.lead - 1e-6 && w.sa[i] < end - 0.05) { const d = Math.hypot(o[0] - e.p[0], o[1] - e.p[1]); r.worst = Math.max(r.worst, d); r.evs++; if (d > 5) r.far++; if (e.chance || e.k === S.KIND.tackle || e.k === S.KIND.foul) { r.hard = Math.max(r.hard, d); r.off++; } } void n; }
    }
    r.leap = Math.max(r.leap, h.tape.to - at); h.chances.forEach((c) => { if (c.result === "goal") base[c.side]++; });
  }); return r;
}
const build = (web, out) => { execFileSync(process.execPath, [require.resolve("typescript/bin/tsc", { paths: [web] }), "--outDir", out, "--module", "commonjs", "--target", "es2022", "--moduleResolution", "node", "--skipLibCheck", "--esModuleInterop", "--lib", "es2022,dom", ...["bout", "flow", "reel", "refs", "v3"].map((f) => path.join(web, "lib/arena", `${f}.ts`))], { stdio: "inherit" }); };
/** 화면이 고르는 장면(components/arena/Play 와 같은 규칙). */
const load = (out) => { const at = (f) => require(path.join(out, "arena", f)), L = Object.fromEntries(["engine", "sim", "reel", "flow", "refs", "v3", "types", "rivals", "bout", "rng"].map((k) => [k, at(k)])); L.xi = require(path.join(out, "xi")); L.shown = (h) => L.reel.picks(h.chances, h.poss, true); return L; };
const q = (v, p) => [...v].sort((a, b) => a - b)[Math.floor(p * (v.length - 1))] ?? 0, avg = (v) => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length), clock = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
module.exports = { measure, load, q, avg, clock };
if (require.main === module) {
  const arg = process.argv.slice(2), N = +arg.find((x) => /^\d+$/.test(x)) || 40, i = arg.indexOf("--data"), web = path.join(__dirname, ".."), out = fs.mkdtempSync(path.join(os.tmpdir(), "arena-pace-")); build(web, out); const L = load(out), r = L.rng.rng(77); let pick;
  if (i >= 0) { const d = L.types.parse(JSON.parse(fs.readFileSync(arg[i + 1], "utf-8"))), clubs = [...new Set(d.cards.map((c) => `${c.lg}|${c.club}`))].filter((x) => d.cards.filter((c) => `${c.lg}|${c.club}` === x).length >= 14); pick = () => { for (;;) { const [league, name] = L.rng.pick(clubs, r).split("|"), f = L.rivals.foeOf(d, { kind: "club", name, league }); if (f) return L.bout.theirs(f, d); } }; }
  else { const X = L.xi.FORMATIONS["4-3-3"]; pick = () => { const ovr = 76 + Math.floor(r() * 12); return { name: "S", color: "", style: "balanced", tac: [0, 1, 2, 3].map(() => Math.floor(r() * 3)), bonus: 0, xy: X.map((s) => [s.x, s.y]), xi: X.map((s, j) => ({ name: `선수 ${j}`, role: s.role, ovr, g: 0.1, a: 0.1, photo: "", club: "", league: "" })) }; }; }
  const t0 = Date.now(), all = Array.from({ length: N }, (_, u) => { const f = L.v3.film(pick(), pick(), 1000 + u), m = measure(L, f); if (arg.includes("--each")) console.log(`  ${f.score.join("–").padEnd(5)} ${clock(m.wall)}  대목 ${m.cuts.length} · 가장 긴 건너뜀 ${(m.leap / 60).toFixed(1)}분 · 멈춤 ${((100 * m.still) / m.open).toFixed(1)}%`); return m; }), sum = (k) => all.reduce((n, m) => n + m[k], 0), wall = all.map((m) => m.wall), cuts = all.flatMap((m) => m.cuts), touch = all.flatMap((m) => m.touch), ends = {}; for (const m of all) for (const k in m.ends) ends[k] = (ends[k] ?? 0) + m.ends[k];
  const goals = (lo, hi) => { const v = all.filter((m) => m.score[0] + m.score[1] >= lo && m.score[0] + m.score[1] <= hi).map((m) => m.wall); return v.length ? `${clock(avg(v))}(${v.length})` : "–"; };
  console.log(`경기 ${N} · 1배속 평균 ${clock(avg(wall))} · 10% ${clock(q(wall, 0.1))} · 90% ${clock(q(wall, 0.9))} · 가장 짧음 ${clock(Math.min(...wall))} · 가장 긺 ${clock(Math.max(...wall))}`); console.log(`골 수별 0~1골 ${goals(0, 1)} · 2~3골 ${goals(2, 3)} · 4~5골 ${goals(4, 5)} · 6골 이상 ${goals(6, 99)}`);
  console.log(`대목 경기당 ${(cuts.length / N).toFixed(1)} · 길이(초) 10/50/90% ${[0.1, 0.5, 0.9].map((p) => q(cuts, p).toFixed(1)).join(" / ")} · 끝나는 곳 ${Object.entries(ends).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${(v / N).toFixed(1)}`).join(" · ")} · 빠진 장면 ${sum("miss")}`);
  console.log(`시계가 한 번에 건너뛴 시간 — 경기마다 가장 긴 것 평균 ${(avg(all.map((m) => m.leap)) / 60).toFixed(1)}분 · 최대 ${(Math.max(...all.map((m) => m.leap)) / 60).toFixed(1)}분`);
  console.log(`공을 잡고 서 있는 비율(초속 1.2m 아래) ${((100 * sum("still")) / sum("open")).toFixed(1)}% · 0.5m 아래 ${((100 * sum("slow")) / sum("open")).toFixed(1)}% · 한 번 잡는 시간(초) 10/25/50/75/90% ${[0.1, 0.25, 0.5, 0.75, 0.9].map((p) => q(touch, p).toFixed(2)).join(" / ")}`);
  console.log(`가장 빠른 선수 초속 ${Math.max(...all.map((m) => m.top)).toFixed(1)}m · 9.2m 넘는 순간 ${((100 * sum("fast")) / sum("seen")).toFixed(3)}% · 기록된 자리와의 거리 최대 ${Math.max(...all.map((m) => m.worst)).toFixed(1)}m(슛 · 태클 · 파울 ${Math.max(...all.map((m) => m.hard)).toFixed(2)}m) · 계산 경기당 ${((Date.now() - t0) / N).toFixed(0)}ms`);
  fs.rmSync(out, { recursive: true, force: true });
}
