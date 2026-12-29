import pandas as pd,glob,json,sys,collections,numpy as np
D=sys.argv[1]; a=json.load(open(D+"/qa/ac/a.json",encoding="utf-8")); P=[dict(zip(a["fields"],r)) for r in a["players"]]; key={(p["club"],p["name"]):p for p in P}
R=pd.concat([pd.read_csv(f,low_memory=False) for f in glob.glob("data/match_ratings*_2026_2027.csv")]); R["date"]=R.date.astype(str).str[:10]; R=R[R.date>="2026-08-01"].drop_duplicates(["match_id","squad","player"])
H=pd.concat([pd.read_csv(f,low_memory=False) for f in glob.glob("data/rating_history*_2026_2027.csv")]); H["ovr"]=pd.to_numeric(H.ovr,errors="coerce"); H=H.dropna(subset=["ovr"]).sort_values("date")
L=H.groupby(["squad","player"]).tail(1); S=L.sort_values("ovr",ascending=False).groupby("squad").ovr.apply(lambda x:x.head(14).mean()).to_dict()   # 구단 수준 = 지금 OVR 위 14명 평균
hist={k:list(zip(g.date,g.ovr)) for k,g in H.groupby(["squad","player"])}
def at(p,day):
    v=[o for d,o in hist.get((p["club"],p["name"]),[]) if d<=day]; return int(v[-1]) if v else p["ovr"]
E_=pd.concat([pd.read_csv(f,low_memory=False) for f in glob.glob("data/player_match_stats*_2026_2027.csv")]); E_["date"]=E_.date.astype(str).str[:10]; con=E_.groupby(["squad","date"]).conceded.max().to_dict()
R["p"]=[key.get(k) for k in zip(R.squad,R.player)]; R=R[R.p.notna()&(pd.to_numeric(R.minutes,errors="coerce")>=20)].copy(); R["id"]=[p["id"] for p in R.p]; R["pos"]=[p["pos"] for p in R.p]
low=np.percentile(list(S.values()),25); R["opp"]=[S.get(o,low) for o in R.opponent]; R["w"]=np.minimum(pd.to_numeric(R.minutes)/75,1)
OB=.22   # 상대 수준 10 차이의 평점 값
R["adj"]=R.rating+OB*(R.opp-76)/10
base=R.groupby("pos").adj.mean().to_dict(); seas=R.groupby("id").apply(lambda g:(g.adj*g.w).sum()/g.w.sum(),include_groups=False).to_dict()
XI=[("GK",["GK"],1,1),("LB",["LB"],1,0),("CB",["CB"],2,0),("RB",["RB"],1,0),("MID",["DM","CM","AM"],3,0),("LW",["LW"],1,0),("ST",["ST"],1,0),("RW",["RW"],1,0)]; LN={"GK":"GK","CB":"DEF","LB":"DEF","RB":"DEF","DM":"MID","CM":"MID","AM":"MID","LW":"ATT","RW":"ATT","ST":"ATT"}; BENCH={"GK":1,"DEF":2,"MID":2,"ATT":2}
def score(a0,b0,k,ming,opp=True,rise=.15):
    w=R[(R.date>=a0)&(R.date<=b0)]; out=[]
    for i,g in w.groupby("id"):
        if len(g)<ming: continue
        p=g.p.iloc[0]; m=base[p["pos"]]; col=g.adj if opp else g.rating; v=((col-m)*g.w).sum()/(g.w.sum()+k)
        v+=rise*max(0,min(1.5,(col*g.w).sum()/g.w.sum()-seas[i]))*g.w.sum()/(g.w.sum()+k)
        out.append(dict(p=p,s=v,g=int(g.goals.sum()),a=int(g.assists.sum()),n=len(g),r=round((g.rating*g.w).sum()/g.w.sum(),2),mx=g.rating.max(),opp=list(g.opponent),ovr=at(p,b0),games=[(x.date,x.opponent,x.home_away,x.minutes,x.rating,int(x.goals),int(x.assists)) for x in g.itertuples()]))
    return sorted(out,key=lambda x:-x["s"])
def team(rows,cap=3,lcap=None):
    used=collections.Counter(); lg=collections.Counter(); xi=[]; ok=lambda x:used[x["p"]["club"]]<cap and (lcap is None or lg[x["p"]["lg"]]<lcap)
    def take(x,role,first): used[x["p"]["club"]]+=1; lg[x["p"]["lg"]]+=1; x=dict(x,role=role,first=first); xi.append(x)
    ids=lambda:{x["p"]["id"] for x in xi}
    for r,ps,n,_ in XI:
        for x in rows:
            if n and x["p"]["pos"] in ps and x["p"]["id"] not in ids() and ok(x): take(x,r,True); n-=1
    for ln,n in BENCH.items():
        for x in rows:
            if n and LN[x["p"]["pos"]]==ln and x["p"]["id"] not in ids() and ok(x): take(x,ln,False); n-=1
    return xi
W=[("DEC W1","2026-12-01","2026-12-07"),("DEC W2","2026-12-08","2026-12-14"),("DEC W3","2026-12-15","2026-12-21"),("DEC W4","2026-12-22","2026-12-28")]; M=[("NOVEMBER","2026-11-01","2026-11-30"),("DECEMBER","2026-12-01","2026-12-28")]
if __name__=="__main__":
    out={}
    for n,a0,b0 in W+M:
        mo=n in("NOVEMBER","DECEMBER"); rows=score(a0,b0,2.5 if mo else .6,3 if mo else 1); T=team(rows,2 if mo else 3); out[n]=T
        print(f"\n== {n} {a0[5:]}~{b0[5:]} 후보 {len(rows)} · 리그 {dict(collections.Counter(x['p']['lg'] for x in T))} · OVR 평균 {np.mean([x['ovr'] for x in T]):.1f}")
        for x in T: print(("XI " if x["first"] else "벤치"),f'{x["p"]["pos"]:3}{x["ovr"]:3} {x["p"]["name"][:22]:22} {x["p"]["club"][:18]:18} 평점 {x["r"]:.2f} {x["n"]}경기 {x["g"]}골 {x["a"]}도움 점수 {x["s"]:.2f}')
    json.dump(out,open(D+"/week/xi.json","w",encoding="utf-8"),ensure_ascii=False,default=float)
