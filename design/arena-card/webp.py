import sys,base64,glob,os,json; from lib import *
d=chrome(800,800); d.get("about:blank"); out={}
for f in sorted(glob.glob("art/*.png")):
    n=os.path.basename(f)[:-4]; w=300 if "_m_" in n or n=="seal_f" else 600; b=base64.b64encode(open(f,"rb").read()).decode()
    r=d.execute_async_script("const [b,w,cb]=[arguments[0],arguments[1],arguments[2]];const i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=w;c.height=Math.round(w*1.42);const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(i,0,0,c.width,c.height);cb(c.toDataURL('image/webp',.82))};i.src='data:image/png;base64,'+b",b,w); out[n]=r
json.dump(out,open("art.json","w")); d.quit(); print(len(out),"장", round(sum(len(v) for v in out.values())/1e6,1),"MB(전부)", {k:round(len(v)/1.37/1000) for k,v in list(out.items())[:6]})
