"""구운 PNG → 사이트가 쓰는 webp(web/public/arena/c). 사용: python web.py <webp 폴더> <png 폴더>… — 큰 카드 600px, 작은 카드(_m) 300px. 크롬 캔버스로 줄인다."""
import sys, base64, glob, os; from lib import *
out = sys.argv[1]; os.makedirs(out, exist_ok=True); d = chrome(800, 800); d.get("about:blank"); n = t = 0
for f in sorted(x for k in sys.argv[2:] for x in glob.glob(k + "/*.png")):
    s = os.path.basename(f)[:-4]; mini = "_m_" in s
    if "_g_" in s or (mini and ("base2" in s or "phenom2" in s)): continue
    s = s.replace("_m_", "_") + ("_m" if mini else ""); w = 300 if mini or s.startswith("seal") else 600; b = base64.b64encode(open(f, "rb").read()).decode()
    r = d.execute_async_script("const [b,w,q,cb]=arguments;const i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=w;c.height=Math.round(w*1.42);const x=c.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(i,0,0,c.width,c.height);cb(c.toDataURL('image/webp',q))};i.src='data:image/png;base64,'+b", b, w, .8 if s.endswith(("_f", "_f_m")) else .74)
    v = base64.b64decode(r.split(",")[1]); open(f"{out}/{s}.webp", "wb").write(v); n += 1; t += len(v)
d.quit(); print(n, "장", round(t / 1e6, 2), "MB")
