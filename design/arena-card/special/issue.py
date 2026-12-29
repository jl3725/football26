import sys,json; sys.path.insert(0,"src"); import arena_special as A, datetime as dt
pf,kind,out=sys.argv[1],sys.argv[2],sys.argv[3]; x=json.load(open(pf,encoding="utf-8")); pool=[dict(zip(x["fields"],r)) for r in x["players"]]; m=A.materials(); res=[]
for s in sys.argv[4:]:
    a,b=s.split(":"); g=A.ready(m[0],m[3],a,b); i=A.build(kind,a,b,pool,m[0],m[1],m[2],(dt.date.fromisoformat(b)+dt.timedelta(days=1)).isoformat()); res.append(i); print(i["tag"],i["of"],f"{g:.0%}",[f'{c["name"]} {c["ovr"]}+{c["up"]}' for c in i["cards"]][:11])
json.dump({"issues":res},open(out,"w",encoding="utf-8"),ensure_ascii=False)
