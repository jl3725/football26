import json,sys,csv,html,unicodedata,math,re
D=sys.argv[1]; qa=D+"/qa/ac"; a=json.load(open(qa+"/a.json",encoding="utf-8")); t=json.load(open(qa+"/t.json",encoding="utf-8")); P=[dict(zip(a["fields"],r)) for r in a["players"]]; byid={p["id"]:p for p in P}; G=t["games"]; art=json.load(open(D+"/card2/art.json"))
fold=lambda s:unicodedata.normalize("NFKD",s).encode("ascii","ignore").decode().lower(); goals={}
for r in csv.DictReader(open("../data/match_events_2026_2027.csv",encoding="utf-8")):
    if r["type"]=="goal": goals.setdefault((r["event_id"],fold(r["player"])),[]).append(r["minute"])
CC={"Norway":"NOR","Georgia":"GEO","Germany":"GER","England":"ENG","Wales":"WAL","Brazil":"BRA","Ireland":"IRL","Spain":"ESP","France":"FRA","Argentina":"ARG","Portugal":"POR","Italy":"ITA","Netherlands":"NED","Belgium":"BEL","Scotland":"SCO","Türkiye":"TUR","Turkey":"TUR","Morocco":"MAR","Senegal":"SEN","Colombia":"COL","Japan":"JPN","Croatia":"CRO","Denmark":"DEN","Sweden":"SWE","Ghana":"GHA","Nigeria":"NGA","Hungary":"HUN","Ukraine":"UKR","United States":"USA","DR Congo":"COD","Ecuador":"ECU","Uruguay":"URU"}
tier=lambda o:"world" if o>=90 else "elite" if o>=86 else "star" if o>=82 else "regular" if o>=77 else "squad"; KO={"world":("WORLD CLASS","90 이상 · 흑금"),"elite":("ELITE","86~89 · 금"),"star":("STAR","82~85 · 청강"),"regular":("REGULAR","77~81 · 은"),"squad":("SQUAD","76 이하 · 동")}
GR={"prime":"PRIME","hot":"HOT","phenom":"PHENOMENAL","historic":"HISTORIC"}; ART={"prime":"base","base":"base","hot":"hot","phenom":"phenom","sealed":"sealed"}; used=set(); cut={}
def img(p):
    c=cut.setdefault(p["lg"],json.load(open(f"public/cutouts/{p['lg']}.json",encoding="utf-8"))).get(p["club"],{}); v=next((x for k,x in c.items() if fold(k)==fold(p["name"])),"") or ""; f=v.split("/")[0]; return f"https://images.fotmob.com/image_resources/playerimages/{f}.png" if f else p["photo"]
find=lambda q,club=None:next(p for p in P if q in fold(p["name"]) and (not club or p["club"]==club)); crest=lambda c:(a["crests"].get(c) or ["","#456"]); ci=lambda c:f'<img src="{crest(c)[0]}" alt="">' if crest(c)[0] else f'<i>{fold(c)[:3].upper()}</i>'
def dial(ms):
    o=""
    for m in ms:
        x=int(str(m).split("+")[0]); th=math.radians(x*4-90); c,s=math.cos(th),math.sin(th); X=lambda r:50+c*r; Y=lambda r:60.5+s*r; n=(-s*.95,c*.95)
        o+=f'<path d="M{X(31.5)+n[0]:.2f} {Y(31.5)+n[1]:.2f}L{X(41):.2f} {Y(41):.2f}L{X(31.5)-n[0]:.2f} {Y(31.5)-n[1]:.2f}Z" fill="#fff1bd" stroke="#5b3a04" stroke-width=".3" filter="url(#glow)"/>'
    return f'<svg class="dial" viewBox="0 0 100 142" aria-hidden="true">{o}</svg>'
def card(p,l="base",r=None,g=None,small=False,mat=None,ovr=None,plate=None,kick=None,ms=None):
    m=mat or tier(p["ovr"]); base="historic" if l=="historic" else m; key=f'{base}_{"base" if l=="historic" else ART[l]}{"_m" if small else "_g" if plate=="gold" else ""}'; b2=None if small or plate else f'{base}_{"phenom2" if l=="phenom" else "base2"}' if l in("base","prime","phenom","historic") else None
    used.update([key+"_b",key+"_f"]+([b2+"_f"] if b2 else [])); c,col=crest(p["club"])[:2]; nm="João Pedro" if p["name"]=="João Pedro" else p["name"].split(" ")[-1]; n=3 if len(nm)>11 else 2 if len(nm)>8 else 1
    dark=l=="historic" or (m=="world" and plate!="gold")
    if l=="historic": ft=f'<span><i>{g[1][:10].replace("-",".")}</i></span><span>{ci(g[3])}<b>{g[5]}–{g[6]}</b>{ci(g[4])}</span>'
    elif g: ft=f'<i>{g[1][5:7]}.{g[1][8:10]}</i>{ci(g[3])}<b>{g[5]}–{g[6]}</b>{ci(g[4])}<i class="na">{" ".join(x+"′" for x in ms or [])}</i>'
    elif kick: ft=f'<i>KICK-OFF</i><b>{kick}</b>'
    else: ft=f'<img src="{c}" alt=""><i>{html.escape(p["club"]).upper()}</i><i class="na">{CC.get(p["nat"],p["nat"][:3].upper())}</i>'
    rt=f'<span class="rt">{r:.1f}<small>{GR[l]}</small></span>' if r is not None else ""
    if l=="sealed": used.add("seal_f")
    gm='<span class="gm">'+"".join(f"<i>{x}′</i>" for x in ms)+"</span>" if l=="historic" and ms else ""
    return f'<span class="k a-{key}{" "+"n-"+b2 if b2 else ""}{" s" if small else ""}" data-t="{m}" data-l="{l}"{" data-p=dark" if dark else ""} style="--club:{col}"><span class="o"><i class="b"></i><span class="in"><img src="{c}" alt=""></span>{dial(ms) if l=="historic" and not small and ms else ""}<b class="ov">{ovr or p["ovr"]}</b><b class="ps">{p["pos"]}</b><img class="fa" src="{img(p)}" alt="">{gm}<i class="f"></i>{"<i class=f2></i>" if b2 else ""}{"<i class=seal></i>" if l=="sealed" else ""}<span class="nm" data-n="{n}"><b>{html.escape(nm)}</b></span><span class="ft">{ft}</span>{rt}<i class="gl"></i></span></span>'
fig=lambda c,b,k:f'<figure>{c}<figcaption><b>{b}</b>{k}</figcaption></figure>'
def last(f): return sorted([(byid[str(r[0])],G[r[1]],r) for r in t["done"] if str(r[0]) in byid and f(byid[str(r[0])],r)],key=lambda x:(x[1][1],x[2][9]))[-1]
def gc(x,l,small=False): p,g,r=x; return card(p,l,r[9],g,small,ms=goals.get((g[0],fold(p["name"])),[]))
one=lambda q:next((byid[str(r[0])],G[r[1]],r) for r in t["done"] if str(r[0]) in byid and q(byid[str(r[0])],G[r[1]],r))
hist=one(lambda p,g,r:fold(p["name"])=="joao pedro" and r[10]>=3); hal=find("haaland")
hh=one(lambda p,g,r:p is hal and g[1][:10]=="2026-12-26"); hp=one(lambda p,g,r:p is hal and g[1][:10]=="2026-12-19"); az=one(lambda p,g,r:fold(p["name"])=="finn azaz" and r[9]>=9); rice=one(lambda p,g,r:fold(p["name"])=="declan rice" and 7<=r[9]<8)
bh=last(lambda p,r:p["ovr"]<=76 and 8<=r[9]<9 and r[10]>0)
print("표본",[(x[0]["name"],x[0]["ovr"],x[2][9],x[1][3],x[1][4],goals.get((x[1][0],fold(x[0]["name"])))) for x in (hist,hh,hp,az,rice,bh)])
five=[hal,find("kvaratskhelia"),find("musiala"),find("grealish","Everton"),find("cabango")]
v1=open(D+"/card/index.html",encoding="utf-8").read(); css1=re.search(r"<style>(.*?)</style>",v1,re.S).group(1); css1=css1[css1.index(".c{--m1"):css1.index("@media(max-width:700px)")]; anim=re.search(r"@property --a.*?\n",css1,re.S).group(0); css1=css1.replace(anim,"").replace("width:228px","width:100%"); old=re.findall(r"<figure>(<span class=\"c\".*?)<figcaption>",v1,re.S)
B=[]
B.append('<h1>ARENA CARD <small>2차 시안 · 운영에는 없음</small></h1><p class="n">OVR은 재질, 실제 경기 활약은 빛. 프레임은 금속의 높낮이를 만들고 조명을 비춰 계산한 그림. PC에서는 마우스를 올리면 얼굴·배경·반사광이 따로 움직임</p>')
B.append(f'<div class="hero">{fig(card(hal),"WORLD CLASS","흑금 이중 프레임 · 지폐 문양 각인")}{fig(gc(hist,"historic"),"HISTORIC","해트트릭 전용 · 실제 골 시간 각인")}</div>')
B.append('<h2>OVR <small>재질과 외곽선이 등급마다 다름</small></h2><div class="row five">'+"".join(fig(card(p),*KO[tier(p["ovr"])]) for p in five)+"</div>")
B.append('<h2>MATCH GRADE <small>실제 경기 기록</small></h2><p class="n">재질은 그대로 두고 빛만 바뀜. 78 아자즈의 은 카드도 평점 9.6이면 프리즘</p><div class="row five">'+fig(card(find("grealish","Everton"),"sealed",kick="12.30 05:15"),"SEALED","등급 발표 전 · 선발 출전 가능")+fig(gc(rice,"prime"),"PRIME","평점 7점대")+fig(gc(bh,"hot"),"HOT","평점 8점대")+fig(gc(az,"phenom"),"PHENOMENAL","평점 9 이상")+fig(gc(hist,"historic"),"HISTORIC","한 경기 3골")+fig(gc(hh,"hot"),"HOT","흑금 + 열기")+fig(gc(hp,"phenom"),"PHENOMENAL","흑금 + 프리즘")+"</div>")
mats=[("squad",73),("regular",80),("star",84),("elite",88),("world",93)]
B.append('<h2>SAME PHOTO <small>같은 사진으로 비교</small></h2><p class="n">재질 비교용이라 OVR·평점·경기는 예시. 실제 홀란드는 93 흑금</p>'+"".join('<div class="row five" style="margin-bottom:26px">'+"".join(fig(card(hal,l,rr,None,mat=m,ovr=o),KO[m][0],k) for m,o in mats)+"</div>" for l,rr,k in [("base",None,"기본"),("hot",8.4,"HOT"),("phenom",9.3,"PHENOMENAL")])+'<div class="row five">'+fig(card(hal,"historic",10.0,hist[1],mat="squad",ovr=73,ms=[7,56,62]),"SQUAD","HISTORIC")+fig(card(hal,"historic",10.0,hist[1],mat="regular",ovr=80,ms=[7,56,62]),"REGULAR","HISTORIC")+fig(card(hal,"historic",10.0,hist[1],mat="world",ovr=93,ms=[7,56,62]),"WORLD CLASS","HISTORIC")+"</div>")
B.append('<h2>NAMEPLATE <small>WORLD CLASS 명판 두 가지</small></h2><div class="row five">'+fig(card(hal),"검은 명판","금박 글씨 · 기본안")+fig(card(hal,plate="gold"),"금 명판","음각 글씨")+"</div>")
B.append('<h2>1차 → 2차</h2><div class="cmp">'+"".join(f'<div><span><span class="v1">{o}</span><em>1차</em></span><span>{n}<em>2차</em></span></div>' for o,n in [(old[0],card(hal)),(old[9],gc(hist,"historic")),(old[2],card(five[2])),(old[4],card(five[4]))])+"</div>")
def pick(pos,lo,hi,seen):
    p=next(p for p in P if p["pos"]==pos and lo<=p["ovr"]<=hi and p["id"] not in seen and len(p["name"].split(" ")[-1])<11 and "fotmob" in img(p)); seen.add(p["id"]); return p
s=set(); xi=[pick("LW",82,85,s),pick("ST",90,93,s),pick("RW",77,81,s),pick("CM",77,81,s),pick("DM",86,89,s),pick("CM",72,76,s),pick("LB",72,76,s),pick("CB",77,81,s),pick("CB",82,85,s),pick("RB",72,76,s),pick("GK",77,81,s)]; at=[(17,20),(50,14),(83,20),(26,43),(50,50),(74,43),(13,62),(36,69),(64,69),(87,62),(50,90)]
sm=[card(p,small=True) for p in xi]; sm[2]=gc(az,"phenom",True); sm[6]=gc(bh,"hot",True); alb=[gc(hist,"historic",True),card(hal,small=True),gc(hp,"phenom",True),card(five[1],small=True),card(five[2],small=True),gc(bh,"hot",True),card(five[3],"sealed",small=True),card(five[4],small=True),card(pick("ST",77,81,s),small=True)]
B.append('<h2>IN PLACE <small>휴대폰 폭 390에서 실제로 놓이는 크기</small></h2><div class="ctx">'+f'<div class="ph"><h3>MY XI <small>로비 · 카드 폭 52</small></h3><div class="xi">{"".join(sm)}</div></div><div class="ph"><h3>SQUAD <small>스쿼드 · 카드 폭 61</small></h3><div class="pt">'+"".join(f'<span style="left:{x}%;top:{y}%">{c}</span>' for c,(x,y) in zip(sm,at))+f'</div></div><div class="ph"><h3>CARDS <small>보관함 · 카드 폭 103</small></h3><div class="al">{"".join(alb)}</div></div></div>')
cls=""
for k in sorted({u[:-2] for u in used if u.endswith("_b")}): cls+=f'.a-{k}{{--bi:url({art[k+"_b"]})}}.a-{k} .b{{background-image:var(--bi)}}.a-{k} .f{{background-image:url({art[k+"_f"]})}}'
for k in sorted({u[:-2] for u in used if re.search(r"(base2|phenom2)_f$",u)}): cls+=f'.n-{k} .f2{{background-image:url({art[k+"_f"]})}}'
cls+=f'.k .seal{{background-image:url({art["seal_f"]})}}'
js='''const calm=matchMedia("(prefers-reduced-motion:reduce)").matches;document.querySelectorAll(".k:not(.s)").forEach(k=>{k.onpointermove=e=>{if(calm||e.pointerType!=="mouse")return;const r=k.getBoundingClientRect();k.style.setProperty("--px",((e.clientX-r.left)/r.width*2-1).toFixed(3));k.style.setProperty("--py",((e.clientY-r.top)/r.height*2-1).toFixed(3))};k.onpointerleave=()=>{k.style.setProperty("--px",0);k.style.setProperty("--py",0)}});
if(!calm){const cs=[...document.querySelectorAll('.hero .k[data-l=historic]')].map(k=>{const c=document.createElement("canvas");c.width=300;c.height=426;k.querySelector(".fa").before(c);return{c,x:c.getContext("2d"),on:true,p:Array.from({length:34},()=>[Math.random()*300,Math.random()*426,.4+Math.random()*1.3,Math.random()*6.3,.12+Math.random()*.3])}});const io=new IntersectionObserver(es=>es.forEach(e=>{cs.find(o=>o.c===e.target).on=e.isIntersecting}));cs.forEach(o=>io.observe(o.c));const f=t=>{for(const o of cs)if(o.on){o.x.clearRect(0,0,300,426);for(const q of o.p){q[1]-=q[4];if(q[1]<30){q[1]=330;q[0]=30+Math.random()*240}o.x.globalAlpha=.25+.6*Math.abs(Math.sin(t/900+q[3]));o.x.fillStyle="#ffdf8a";o.x.beginPath();o.x.arc(q[0]+Math.sin(t/1400+q[3])*5,q[1],q[2],0,7);o.x.fill()}}requestAnimationFrame(f)};requestAnimationFrame(f)}'''
css=open(D+"/card2/v2.css",encoding="utf-8").read()
out=f'<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ARENA 카드 2차 시안</title><meta name="claude:search" content="축구 선수 카드 디자인 시안. 능력치 등급마다 다른 금속 프레임과 경기 평점에 따른 빛을 한 화면에서 비교하고, 1차 시안과 나란히 보며, 휴대폰에서 놓이는 작은 크기까지 확인하는 페이지. 어두운 배경의 트레이딩 카드 갤러리."><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700;800;900&display=swap"><link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/pretendardvariable.css"><style>{css}\n{anim}\n.v1{{{css1}}}\n{cls}</style><body><svg width="0" height="0" style="position:absolute" aria-hidden="true"><filter id="glow" x="-200%" y="-200%" width="500%" height="500%"><feGaussianBlur stdDeviation="1.1" result="b"/><feFlood flood-color="#ffc64d"/><feComposite in2="b" operator="in" result="c"/><feMerge><feMergeNode in="c"/><feMergeNode in="c"/><feMergeNode in="SourceGraphic"/></feMerge></filter></svg>{"".join(B)}<script>{js}</script></body></html>'

import urllib.request,base64,os,hashlib
os.makedirs(D+"/card2/ext",exist_ok=True)
def ext(u):
    f=D+"/card2/ext/"+hashlib.md5(u.encode()).hexdigest()
    if not os.path.exists(f):
        q=urllib.request.Request(html.unescape(u),headers={"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0"}); b=urllib.request.urlopen(q,timeout=20).read(); open(f,"wb").write(b)
    b=open(f,"rb").read(); k="image/png" if b[:4]==b"\x89PNG" else "image/jpeg" if b[:2]==b"\xff\xd8" else "image/webp" if b[8:12]==b"WEBP" else "font/woff2" if b[:4]==b"wOF2" else "image/svg+xml" if b"<svg" in b[:400] else None; assert k,(u,b[:20])
    return f"data:{k};base64,"+base64.b64encode(b).decode()
g=re.search(r'<link rel="stylesheet" href="(https://fonts.googleapis[^"]+)">',out); gc_=D+"/card2/ext/barlow.css"
if not os.path.exists(gc_): open(gc_,"wb").write(urllib.request.urlopen(urllib.request.Request(g.group(1),headers={"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"}),timeout=20).read())
fc=open(gc_,encoding="utf-8").read(); fc="".join(re.findall(r"/\* latin(?:-ext)? \*/\s*(@font-face \{.*?\})",fc,re.S)); fc=re.sub(r"url\((https://[^)]+)\)",lambda m:f"url({ext(m.group(1))})",fc); out=out.replace(g.group(0),f"<style>{fc}</style>")
us=sorted(set(re.findall(r'src="(https?://[^"]+)"',out))); print("밖에서 받던 그림",len(us)); m_={u:ext(u) for u in us}; no={u:i for i,u in enumerate(us)}
out=re.sub(r'src="(https?://[^"]+)"',lambda m:f'data-x="{no[m.group(1)]}"',out).replace("<script>const calm","<script>const X="+json.dumps([m_[u] for u in us])+";document.querySelectorAll('img[data-x]').forEach(i=>i.src=X[i.dataset.x]);const calm")
open(D+"/card2/arena-card-v2.html","w",encoding="utf-8").write(out); print("파일",round(len(out)/1e6,2),"MB","그림",len(used))
