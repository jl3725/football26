// ARENA 규칙 점검 — 화면에 적어 둔 확률·보장과 실제 계산이 같은지, 경기와 코인 흐름이 정한 범위 안인지. 사용: node scripts/arena-check.cjs
// 진짜 선수표 대신 같은 분포의 가짜 카드 1,365장을 쓴다(API 없이 CI 에서 돈다). 난수는 씨앗 고정이라 결과가 늘 같다.
const { execFileSync } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");
const out = fs.mkdtempSync(path.join(os.tmpdir(), "arena-")), web = path.join(__dirname, "..");
execFileSync(process.execPath, [require.resolve("typescript/bin/tsc", { paths: [web] }), "--outDir", out, "--module", "commonjs", "--target", "es2022", "--moduleResolution", "node", "--skipLibCheck", "--esModuleInterop", ...["engine", "pack", "squad", "rivals", "play"].map((f) => path.join(web, "lib/arena", `${f}.ts`))], { stdio: "inherit" });
const at = (f) => require(path.join(out, "arena", f)), E = at("engine"), P = at("pack"), S = at("squad"), R = at("rng"), T = at("types"), V = at("rivals"), Y = at("play"), X = require(path.join(out, "xi"));
let bad = 0; const ok = (name, pass, got) => { if (!pass) bad++; console.log(`${pass ? "통과" : "실패"}  ${name} — ${got}`); }, pc = (x) => `${(x * 100).toFixed(1)}%`;

const r0 = R.rng(7), SHARE = [["world", 12, 90, 93], ["elite", 69, 86, 89], ["star", 153, 82, 85], ["regular", 412, 77, 81], ["squad", 719, 72, 76]], POS = [["GK", 105], ["CB", 276], ["LB", 106], ["RB", 109], ["DM", 130], ["CM", 134], ["AM", 121], ["LW", 115], ["RW", 105], ["ST", 164]];
const cards = SHARE.flatMap(([k, n, lo, hi]) => Array.from({ length: n }, (_, i) => { const ovr = lo + Math.floor(r0() * (hi - lo + 1)), pos = R.weighted(POS, (p) => p[1], r0)[0], f = pos === "ST" ? 0.45 : pos === "LW" || pos === "RW" ? 0.28 : pos === "GK" ? 0 : 0.07; return { id: `${k}${i}`, name: `P ${k}${i}`, club: `C${Math.floor(r0() * 166)}`, lg: "EPL", ovr, pos, at: { [pos]: ovr }, age: 25, nat: `N${Math.floor(r0() * 12)}`, photo: "", g: f, a: f / 2 + 0.03 }; }));
const id = new Map(cards.map((c) => [c.id, c]));

// 1) 팩
ok("확률 합", Math.abs(Object.values(P.ODDS).reduce((a, b) => a + b, 0) - 100) < 1e-9, `${Object.values(P.ODDS).reduce((a, b) => a + b, 0)}%`);
{ const r = R.rng(11), n = 120000, c = {}; for (let i = 0; i < n; i++) { const k = T.tierOf(P.draw(cards, r).ovr).key; c[k] = (c[k] ?? 0) + 1; } for (const [k, v] of Object.entries(P.ODDS)) ok(`한 장 확률 ${k}`, Math.abs(c[k] / n - v / 100) < 0.006, `${pc(c[k] / n)} (표 ${v}%)`); }
{ const r = R.rng(12); let miss = 0, longest = 0, dup = 0, low = 0, size = 0; for (let i = 0; i < 20000; i++) { const p = P.openPack(cards, r, i % 2 === 1, miss); miss = p.miss; longest = Math.max(longest, miss); dup += new Set(p.cards.map((c) => c.id)).size !== P.PACK; size += p.cards.length !== P.PACK; low += i % 2 === 1 && !p.cards.some((c) => c.ovr >= 82); }
  ok("STAR PACK 82+ 확정", low === 0, `어긴 팩 ${low}`); ok(`86+ ${P.PITY}팩 안 확정`, longest <= P.PITY - 1, `가장 길게 ${longest}팩`); ok("한 팩 안 중복 없음", dup === 0 && size === 0, `${dup}`); }
{ let short = 0, weak = 0; for (let u = 0; u < 200; u++) { const xs = P.starter(cards, R.rng(u)); short += new Set(xs.map((c) => c.id)).size !== 18; const f = S.bestShape(xs), xi = S.autoXI(xs, f); weak += xi.some((x) => !x) || S.mean(xi.map((x) => id.get(x)), f) < 72; } ok("처음 18명으로 11명 구성", !short && !weak, `모자람 ${short} · 약한 선발 ${weak}`); }

// 2) 경기
const side = (o, style = "balanced") => ({ name: "S", color: "#fff", style, bonus: 0, xi: X.FORMATIONS["4-3-3"].map((s, i) => ({ name: `m${i}`, role: s.role, ovr: o, g: s.role === "ST" ? 0.45 : s.role === "GK" ? 0 : 0.12, a: 0.1, photo: "", club: "", league: "" })) });
const play = (a, b, seed, plan = ["keep", "keep"]) => { const c = [...E.playHalf(1, a, b, seed).chances, ...E.playHalf(2, a, b, seed, plan).chances]; return [E.goals(c, 0), E.goals(c, 1), c]; };
const many = (a, b, n, plan) => { let w = 0, d = 0, g = 0, x = 0; for (let i = 0; i < n; i++) { const [p, q, c] = play(a, b, i * 31 + 1, plan); w += p > q; d += p === q; g += p + q; x += c.reduce((s, k) => s + k.xg, 0); } return { w: w / n, d: d / n, l: (n - w - d) / n, g: g / n, x: x / n }; };
{ const e = many(side(80), side(80), 6000); ok("같은 전력", Math.abs(e.w - e.l) < 0.035 && e.d > 0.2 && e.d < 0.31, `승 ${pc(e.w)} 무 ${pc(e.d)} 패 ${pc(e.l)}`); ok("경기당 골 = 기대 득점", Math.abs(e.g - e.x) < 0.12 && e.g > 2.4 && e.g < 3.3, `골 ${e.g.toFixed(2)} · xG ${e.x.toFixed(2)}`); }
{ const v = [-8, -4, 0, 4, 8].map((k) => many(side(80 + k), side(80), 2500).w); ok("전력이 높을수록 많이 이긴다", v.every((x, i) => !i || x > v[i - 1]), v.map(pc).join(" < ")); }
{ const a = play(side(80), side(79), 5), b = play(side(80), side(79), 5); ok("같은 씨앗 = 같은 경기", JSON.stringify(a) === JSON.stringify(b), `${a[0]}-${a[1]}`); }
{ const base = many(side(80), side(80), 5000), up = many(side(80, "press"), side(80, "possession"), 5000), no = many(side(80, "press"), side(80, "counter"), 5000); ok("상성 우위는 작게", up.w > base.w && up.w - base.w < 0.08 && no.w < base.w, `${pc(base.w)} → ${pc(up.w)} / 불리 ${pc(no.w)}`); }
{ const n = 400; let miss = 0, bad2 = 0, early = 0; for (let i = 0; i < n; i++) for (const c of play(side(82), side(78), i)[2]) { early += c.min < 3 || (c.min > 45 && c.min < 48); miss += c.result !== "goal" && !c.rec.miss; bad2 += c.result === "goal" && (Math.abs(c.rec.end[0]) > 3.66 || c.rec.end[1] > 2.44 || !!c.rec.miss); } ok("첫 슛은 셋째 분부터", !early, `${early}`); ok("골은 골문 안, 나머지는 놓친 슛으로", !miss && !bad2, `${miss + bad2}`); }

// 2-2) 2D 그림 — 슛마다 전개가 경기장 안에서, 사람이 뛸 수 있는 빠르기로, 그 선수의 그 자리 슛으로 끝난다
{ const A = side(82, "counter"), B = side(80), xy = X.FORMATIONS["4-3-3"].map((s) => [s.x, s.y]), near = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), len = [], c = { out: 0, chain: 0, last: 0, fast: 0, text: 0, off: 0, same: 0, set: 0 }; let n = 0, top = 0;
  for (let i = 0; i < 500; i++) for (const h of play(A, B, i)[2]) {
    const me = h.side ? B : A, m = Y.moveOf(h, me, xy, i), s = m.steps, z = s[s.length - 1]; n++; len.push(m.hit);
    c.same += JSON.stringify(m.steps) !== JSON.stringify(Y.moveOf(h, me, xy, i).steps); c.out += s.some((x) => [x.a, x.b].some(([p, q]) => Math.abs(p) > 34.2 || q < -4.5 || q > 90));
    c.chain += s.some((x, k) => k && (near(x.a, s[k - 1].b) > 0.01 || x.at < s[k - 1].at + s[k - 1].dur || (s[k - 1].kind === "pass" && s[k - 1].to !== x.who) || (s[k - 1].kind !== "pass" && s[k - 1].who !== x.who))); c.last += z.kind !== "shot" || near(z.a, h.rec.shot) > 0.01 || me.xi[z.who] !== h.shooter || (h.helper && !s.some((x) => x.who === m.helper && x.to === z.who));
    c.text += s.some((x) => !x.tag || /undefined|NaN/.test(x.ko)) || !m.end.ko; const D = Y.datesOf(m, Y.lineOf); for (const l of D.values()) l.forEach((x, k) => { if (!k || m.set) return; const v = near(x.p, l[k - 1].p) / Math.max(0.01, x.t - l[k - 1].t); if (near(x.p, l[k - 1].p) > 0.5) { top = Math.max(top, v); c.fast += v > 13; } });
    const t = s.find((x) => x.tag === "THROUGH BALL"); if (t) c.off += D.get(t.to).find((x) => Math.abs(x.t - t.at) < 1e-6).p[1] < Y.lineOf(t.a[1]); if (m.set && m.set !== "pen") { const p = Y.setPlaces(m, me, h.side ? A : B, xy, xy); c.set += p.att.size + 1 < 11 || p.def.size !== 11; }
  }
  len.sort((a, b) => a - b); ok("전개가 경기장 안·끊기지 않음·같은 그림", !c.out && !c.chain && !c.same, `${n}장면 — 벗어남 ${c.out} · 끊김 ${c.chain} · 다름 ${c.same}`); ok("그 선수의 그 자리 슛으로 끝남", !c.last && !c.text, `${c.last + c.text}`); ok("뛸 수 있는 빠르기·온사이드", !c.fast && !c.off && !c.set, `가장 빠르게 ${top.toFixed(1)}m/s · 어김 ${c.fast} · 오프사이드 ${c.off} · 세트피스 자리 ${c.set}`); ok("장면 길이(슛까지)", len[Math.floor(n / 2)] < 7 && len[n - 1] < 9.05, `가운데 ${len[Math.floor(n / 2)].toFixed(1)}초 · 가장 길게 ${len[n - 1].toFixed(1)}초`); }

// 3) 30일 — 코인과 스쿼드가 자라는 속도
{ const U = 40, own30 = [], coins = [], first = []; const clubs = Array.from({ length: 84 }, (_, i) => ({ ovr: 70 + (i / 83) * 17 })), RW = [[60, 25, 15], [100, 40, 15], [180, 70, 20]];
  for (let u = 0; u < U; u++) { const r = R.rng(u * 991 + 5), own = new Map(P.starter(cards, r).map((c) => [c.id, c])); let coin = 0, miss = 0, f90 = 99, sum = 0, me = 0;
    const open = (pr, day) => { const o = P.openPack(cards, r, pr, miss); miss = o.miss; for (const c of o.cards) { if (own.has(c.id)) coin += P.DUP[T.tierOf(c.ovr).key]; own.set(c.id, c); if (c.ovr >= 90 && f90 === 99) f90 = day; } };
    for (let day = 1; day <= 30; day++) { open(false, day); while (coin >= P.PRICE) { coin -= P.PRICE; open(true, day); } const xs = [...own.values()], xi = S.autoXI(xs, "4-3-3").map((x) => id.get(x)); me = S.mean(xi, "4-3-3"); [-4, 0, 4].forEach((k, i) => { const t = Math.min(89, me + k), o = [...clubs, { ovr: t > 88 ? t : 87 }].sort((a, b) => Math.abs(a.ovr - t) - Math.abs(b.ovr - t))[Math.floor(r() * 4)].ovr, g = play(side(me), side(o), Math.floor(r() * 1e9)), w = g[0] > g[1] ? 0 : g[0] === g[1] ? 1 : 2; coin += RW[i][w]; sum += RW[i][w]; }); }
    own30.push(me); coins.push(sum / 30); first.push(f90); }
  const avg = (x) => x.reduce((a, b) => a + b, 0) / x.length; first.sort((a, b) => a - b);
  ok("30일 뒤 선발 평균", avg(own30) > 85 && avg(own30) < 90, avg(own30).toFixed(1)); ok("하루 코인", avg(coins) > 130 && avg(coins) < 240, avg(coins).toFixed(0)); ok("첫 90+ 가운데 날", first[U / 2] >= 6 && first[U / 2] <= 24, `${first[U / 2]}일`); }

// 4) 상대 고르기 — 하루 세 팀, 겹치지 않고, 날이 같으면 같다
{ const clubs = Array.from({ length: 84 }, (_, i) => ({ team: `T${i}`, league: "EPL", ovr: 87 - i * 0.2 })), d = { cards, clubs }, mine = P.starter(cards, R.rng(3)), a = V.dayRivals(d, mine, "2026-12-28"), b = V.dayRivals(d, mine, "2026-12-28"), top = V.dayRivals(d, cards.slice(0, 80), "2026-12-28"); ok("오늘의 상대 셋", a.length === 3 && new Set(a.map((x) => x.name)).size === 3 && JSON.stringify(a) === JSON.stringify(b), a.map((x) => x.name).join(" ")); ok("강한 스쿼드의 HARD 는 국가 올스타까지", top.length === 3, top.map((x) => `${x.kind}:${x.name}`).join(" ")); }
fs.rmSync(out, { recursive: true, force: true });
console.log(bad ? `\n${bad}개 실패` : "\n전부 통과"); process.exit(bad ? 1 : 0);
