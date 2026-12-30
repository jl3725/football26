import cv2,numpy as np,sys
def load(n):
    h,l=[cv2.imread(f"out_{n}_{k}.png")[:,:,::-1].astype(np.float32) for k in ("hi","lo")]; return (2**((h*256+l)/65535*12)-1)/64
def glow(x,S):
    b=np.clip(x-1.2,0,None); b=np.minimum(b,18); out=np.zeros_like(x)
    for s,w in ((3,.10),(9,.07),(26,.05),(80,.035),(200,.022)): out+=cv2.GaussianBlur(b,(0,0),s*S)*w*(s**.55)
    return out
def aces(x): return np.clip((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0,1)
def tone(x,e=1.0): return np.where((y:=aces(x*e))<=.0031308,y*12.92,1.055*np.power(np.maximum(y,1e-6),1/2.4)-.055)
def film(y):
    # 어두운 쪽을 더 눌러 밤으로 — 0.5 아래는 깊게, 위는 그대로
    return np.clip(np.power(y,1.38)*1.12,0,1)
def lut(y):
    # 그늘은 푸르게, 밝은 곳은 살짝 따뜻하게 · 채도 조금 내림 · 가장자리 어둡게
    l=y@np.array([.2126,.7152,.0722],np.float32); l=l[...,None]; y=l+(y-l)*.86; sh=np.array([.92,.99,1.10],np.float32); hi=np.array([1.03,1.0,.965],np.float32); k=np.clip(l*1.5,0,1); y=y*(sh*(1-k)+hi*k)
    h,w=y.shape[:2]; v=np.hypot((np.arange(w)/w-.5)[None]*1.05,(np.arange(h)/h-.46)[:,None]*.85); return np.clip(y*(1-np.clip(v-.24,0,1)**1.35*1.35)[...,None],0,1)
if __name__=="__main__":
    n=sys.argv[1]; S=float(sys.argv[2]); e=float(sys.argv[3]) if len(sys.argv)>3 else 1.0; x=load(n+"0"); print(x.shape,np.percentile(x,[1,25,50,75,95,99.5]).round(3)); y=lut(film(tone(np.maximum(x+glow(x,S)-.013,0),e))); m=[]
    for k in "12":
        z=load(n+k)[...,0]; z=z+cv2.GaussianBlur(z,(0,0),6*S)*.35+cv2.GaussianBlur(z,(0,0),30*S)*.35; m.append(np.clip(tone(z*.8,1.0),0,1))
    np.savez_compressed(f"m_{n}.npz",base=(y*255+.5).astype(np.uint8),m1=(m[0]*255).astype(np.uint8),m2=(m[1]*255).astype(np.uint8)); hx=lambda c:np.array([int(c[i:i+2],16) for i in (1,3,5)],np.float32)/255
    out=[]
    for a,b in (("#c8102e","#f4c430"),("#1f5fd0","#e8ecf4"),("#0e8a4d","#111827")): out.append(np.clip(y+m[0][...,None]*hx(a)*.9+m[1][...,None]*hx(b)*.8,0,1))
    for i,o in enumerate(out): cv2.imwrite(f"g_{n}_{i}.png",(o[:,:,::-1]*255).astype(np.uint8))
