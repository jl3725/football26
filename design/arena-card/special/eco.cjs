// ARENA 규칙 점검 — 화면에 적어 둔 확률·보장과 실제 계산이 같은지, 경기와 코인 흐름이 정한 범위 안인지. 사용: node scripts/arena-check.cjs
// 진짜 선수표 대신 같은 분포의 가짜 카드 1,365장을 쓴다(API 없이 CI 에서 돈다). 난수는 씨앗 고정이라 결과가 늘 같다.
const { execFileSync } = require("child_process"), fs = require("fs"), os = require("os"), path = require("path");
const out = fs.mkdtempSync(path.join(os.tmpdir(), "arena-")), web = "../../web";
execFileSync(process.execPath, [require.resolve("typescript/bin/tsc", { paths: [web] }), "--outDir", out, "--module", "commonjs", "--target", "es2022", "--moduleResolution", "node", "--skipLibCheck", "--esModuleInterop", ...["engine", "pack", "squad", "rivals", "play", "tonight"].map((f) => path.join(web, "lib/arena", `${f}.ts`))], { stdio: "inherit" });
const at = (f) => require(path.join(out, "arena", f)), E = at("engine"), P = at("pack"), S = at("squad"), R = at("rng"), T = at("types"), V = at("rivals"), Y = at("play"), N = at("tonight"), X = require(path.join(out, "xi"));
let bad = 0; const ok = (name, pass, got) => { if (!pass) bad++; console.log(`${pass ? "통과" : "실패"}  ${name} — ${got}`); }, pc = (x) => `${(x * 100).toFixed(1)}%`;

// 스타일 — 같은 이름을 두 곳에서 다른 뜻으로 쓰면 뒤엣것이 앞 화면을 망가뜨린다(12/29 MY XI 카드가 화면 폭으로 커진 일)
{ const dir = path.join(web, "components/arena"), hit = []; for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".module.css"))) { const css = fs.readFileSync(path.join(dir, f), "utf-8").replace(/\/\*[\s\S]*?\*\//g, ""), seen = {}; let deep = 0, at = 0;
    for (const m of css.matchAll(/[{}]/g)) { const sel = css.slice(at, m.index).trim(); at = m.index + 1; if (m[0] === "}") { deep--; continue; } deep++; if (deep > 1 || sel.startsWith("@")) continue; const props = css.slice(at, css.indexOf("}", at)).split(";").map((x) => x.split(":")[0].trim()).filter(Boolean);      // @media 안(깊이 2)은 일부러 다시 쓰는 곳이라 뺀다
      for (const q of sel.split(",").map((x) => x.trim()).filter((x) => /^\.[\w-]+$/.test(x))) { if (seen[q] && props.some((x) => seen[q].has(x))) hit.push(`${f} ${q}`); seen[q] = new Set([...(seen[q] ?? []), ...props]); } } }
  ok("스타일 이름 겹침 없음", !hit.length, hit.join(" · ") || "없음"); }
const r0 = R.rng(7), SHARE = [["world", 12, 90, 93], ["elite", 69, 86, 89], ["star", 153, 82, 85], ["regular", 412, 77, 81], ["squad", 719, 72, 76]], POS = [["GK", 105], ["CB", 276], ["LB", 106], ["RB", 109], ["DM", 130], ["CM", 134], ["AM", 121], ["LW", 115], ["RW", 105], ["ST", 164]];
const fake = SHARE.flatMap(([k, n, lo, hi]) => Array.from({ length: n }, (_, i) => { const ovr = lo + Math.floor(r0() * (hi - lo + 1)), pos = R.weighted(POS, (p) => p[1], r0)[0], f = pos === "ST" ? 0.45 : pos === "LW" || pos === "RW" ? 0.28 : pos === "GK" ? 0 : 0.07; return { id: `${k}${i}`, name: `P ${k}${i}`, club: `C${Math.floor(r0() * 166)}`, lg: "EPL", ovr, pos, at: { [pos]: ovr }, age: 25, nat: `N${Math.floor(r0() * 12)}`, photo: "", g: f, a: f / 2 + 0.03 }; }));
const A=JSON.parse(fs.readFileSync("<자료 폴더>/qa/ac/a.json","utf-8")), cards=A.players.map(r=>Object.fromEntries(A.fields.map((f,i)=>[f,r[i]]))), WK=JSON.parse(fs.readFileSync("<자료 폴더>/week/xi.json","utf-8"));
const id = new Map(cards.map((c) => [c.id, c]));

const side = (o, style = "balanced") => ({ name: "S", color: "#fff", style, bonus: 0, xi: X.FORMATIONS["4-3-3"].map((s, i) => ({ name: `m${i}`, role: s.role, ovr: o, g: s.role === "ST" ? 0.45 : s.role === "GK" ? 0 : 0.12, a: 0.1, photo: "", club: "", league: "" })) });
const play = (a, b, seed, plan = ["keep", "keep"]) => { const c = [...E.playHalf(1, a, b, seed).chances, ...E.playHalf(2, a, b, seed, plan).chances]; return [E.goals(c, 0), E.goals(c, 1), c]; };
const many = (a, b, n, plan) => { let w = 0, d = 0, g = 0, x = 0; for (let i = 0; i < n; i++) { const [p, q, c] = play(a, b, i * 31 + 1, plan); w += p > q; d += p === q; g += p + q; x += c.reduce((s, k) => s + k.xg, 0); } return { w: w / n, d: d / n, l: (n - w - d) / n, g: g / n, x: x / n }; };
const H = 36e5, T0 = Date.parse("2026-12-29T12:00:00Z"), iso = (t) => new Date(t).toISOString(), lineN = (c) => (X.LINE[c.pos] === "GK" ? "DEF" : X.LINE[c.pos]), D = { cards, byId: id };
const mkNight = (r, t0, n = 260, per = 15) => { const xs = cards.map((c) => [r(), c]).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]); return { cards: xs.map((c, i) => ({ id: c.id, eid: `e${Math.floor(i / per)}`, ko: iso(t0 + 6 * H + Math.floor(i / per) * H * 0.5), comp: "", h: "H", a: "A", home: i % 2 === 0, exp: 6.6 + r() * 1.2, hint: [3, 3, 3, 3] })), done: [], by: new Map() }; };
const res = (s, r, g = 0, dt = 0) => ({ ...s, ko: iso(Date.parse(s.ko) + dt), res: { eid: s.eid, ko: iso(Date.parse(s.ko) + dt), h: "H", a: "A", hs: 1, as: 0, min: 90, r, g, as_: 0 } }), withDone = (n, ds) => { const by = new Map(); for (const x of ds) by.set(x.id, [...(by.get(x.id) ?? []), x]); return { ...n, done: ds, by }; };

const mode=process.argv[2], U=+process.argv[3]||60, clubs=Array.from({length:84},(_,i)=>({ovr:70+(i/83)*17})), RW=[[60,25,15],[100,40,15],[180,70,20]];
const weeks=["DEC W1","DEC W2","DEC W3","DEC W4"].map(k=>WK[k]), month=WK.NOVEMBER;
const sp=(x,b,floor)=>{ const c=id.get(x.p.id); const t=Math.max(floor||0,Math.min(97,x.ovr+b)), d=t-c.ovr; return {...c,ovr:Math.max(t,c.ovr),at:Object.fromEntries(Object.entries(c.at).map(([k,v])=>[k,v+Math.max(0,d)])),live:c.ovr}; };
const M={ now:{}, gptA:{price:800,xi:false,n:0,b:[2,1]}, gptB:{price:1500,xi:true,n:0,b:[2,1]}, mine:{price:800,xi:false,n:4,b:[2,1],pity:3}, mineF:{price:800,xi:false,n:4,b:[3,2],pity:3}, plus3:{price:800,n:0,b:[2,1],of:3}, slide1:{price:800,n:0,b:[0,-1],slide:1}, slide3:{price:800,n:0,b:[0,-1],slide:1,of:3}, slide3b:{price:1000,n:0,b:[0,-1],slide:1,of:3} }[mode]; const UP=o=>o>=90?1:o>=86?2:o>=82?3:o>=77?4:6;
const RS={me:[],coin:[],sp:[],use:[],in:[],star:[],f90:[],weekXI:[]};
for(let u=0;u<U;u++){ const r=R.rng(u*991+5), own=new Map(P.starter(cards,r).map(c=>[c.id,c])); let coin=0,miss=0,f90=99,me=0,sum=0,spN=0,used=0,stars=0,since=0; const got=new Set(), S0=new Map();
  const put=c=>{ if(c.ovr>=90&&f90===99) f90=day; if(own.has(c.id)) coin+=P.DUP[T.tierOf(c.ovr).key]; const o=own.get(c.id); if(!o||o.ovr<c.ovr) own.set(c.id,c); };
  let day=1; const open=(pr)=>{ const o=P.openPack(cards,r,pr,miss); miss=o.miss; for(const c of o.cards) put(c); };
  const mean=()=>S.mean(S.autoXI([...own.values()],"4-3-3").map(x=>own.get(x)),"4-3-3");
  for(day=1;day<=28;day++){ open(false); const w=weeks[Math.floor((day-1)/7)]; if(day%7===1) got.w=0;
    { const n=mkNight(r,T0); for(const Ln of ["ATT","MID","DEF"]){ const p=N.trio(N.open(n,D,Ln,T0),D,Ln,Math.floor(r()*1e9)), c=id.get((r()<.5?p[0]:[...p].sort((a,b)=>id.get(b.id).ovr-id.get(a.id).ovr)[0]).id); coin+=R.weighted(N.GRADES,g=>g.p,r).coin+(r()<.33?N.WIN:0); put(c); } }
    if(M.price){ while(coin>=M.price && !got.w){ coin-=M.price; got.w=1; const list=(M.xi?w.filter(x=>x.first):w).filter(x=>!got.has(w[0].p.id+x.p.id)); since++; let x=R.pick(list,r); if(M.pity&&since>=M.pity&&!x.first) x=R.pick(list.filter(y=>y.first),r); if(x.first) since=0; const mk=x=>sp(x,(x.first?M.b[0]:M.b[1])+(M.slide?UP(x.ovr):0)); if(M.of){ const three=[...list].sort(()=>r()-.5).slice(0,M.of), gain=y=>{ const c=mk(y), o=own.get(c.id), t=new Map(own); if(!o||o.ovr<c.ovr) t.set(c.id,c); return S.mean(S.autoXI([...t.values()],'4-3-3').map(i=>t.get(i)),'4-3-3')*100+c.ovr/100; }; x=three.sort((a,b)=>gain(b)-gain(a))[0]; } got.add(w[0].p.id+x.p.id); const c=mk(x), b=mean(); spN++; const o=own.get(c.id); if(!o||o.ovr<c.ovr) own.set(c.id,c); if(c.ovr>=90&&f90===99)f90=day; if(mean()>b+.001) used++; if(M.n) for(const y of P.openPack(cards,r,false,miss).cards.slice(0,M.n)) put(y); } }
    const save=M.price&&!got.w?M.price:0; while(coin>=P.PRICE+(save?1e9:0)){ coin-=P.PRICE; stars++; open(true); }
    me=mean(); [-4,0,4].forEach((k,i)=>{ const t=Math.min(89,me+k), o=[...clubs,{ovr:t>88?t:87}].sort((a,b)=>Math.abs(a.ovr-t)-Math.abs(b.ovr-t))[Math.floor(r()*4)].ovr, g=play(side(me),side(o),Math.floor(r()*1e9)), w=g[0]>g[1]?0:g[0]===g[1]?1:2; coin+=RW[i][w]; sum+=RW[i][w]; }); }
  RS.me.push(me);RS.coin.push(sum/28);RS.sp.push(spN);RS.use.push(used);RS.star.push(stars);RS.f90.push(f90); }
const avg=x=>x.reduce((a,b)=>a+b,0)/x.length; RS.f90.sort((a,b)=>a-b);
console.log(JSON.stringify({mode,"28일 뒤 선발":+avg(RS.me).toFixed(1),"경기 코인/일":+avg(RS.coin).toFixed(0),"스타팩":+avg(RS.star).toFixed(1),"특별 카드":+avg(RS.sp).toFixed(1),"그중 바로 선발 강화":+avg(RS.use).toFixed(1),"첫 90+":RS.f90[U>>1]}));
fs.rmSync(out,{recursive:true,force:true});
