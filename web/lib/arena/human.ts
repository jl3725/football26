// 경기장 위의 사람 — 모형 파일(public/arena/body.bin)과 그것을 움직이고 칠하는 셰이더. 모형은 scripts/arena_body.py 가 MakeHuman 의 기본 몸(CC0)에서 만든다: 가까이용 약 4,400점, 멀리용 약 1,200점.
// 그림자용은 윤곽만 남긴 셋째 모형이다.
// 관절은 그릴 때 돌린다. 어떤 각도로 돌리나는 motion.ts, 무엇을 입나는 kit.ts, 누구를 어디에 세우나는 components/arena/Pitch.tsx.
import { footballer } from "./figure";

/** 손에 든 것 — 부심의 깃발, 주심의 카드. */
export const HOLD = { none: 0, flag: 1, card: 2 } as const;
/** 재 둔 관절(m) — arena_body.py 가 찍는 값. */
const J = { hip: [0.1134, -0.0066, 0.9712], knee: 0.5286, ankle: 0.0689, shoulder: [0.1972, 0.019, 1.4586], elbow: 1.192, neck: [0.012, 1.569], waist: 1.0 } as const;
const f = (v: number) => (Number.isInteger(v) ? `${v}.` : String(v));

/** 선수마다 다른 값 — 한 번에 여러 명을 그린다(같은 모형, 다른 자세). [이름, 칸 수] */
export const EACH: [string, number][] = [["at", 4], ["dir", 4], ["leg", 4], ["arm", 4], ["open", 4], ["ext", 4], ["skin", 4], ["hair", 4], ["kit", 4]], STEP = EACH.reduce((n, x) => n + x[1], 0);
/** 모형의 점 — 자리(0.1mm) · [가장자리, 부위] · 법선 · [가림, 색 번호, 따라가는 정도] */
export const VERT = ["p", "ep", "n", "aw"] as const, SIZE = 16, KITS = 5;

export const BODY_V = `in vec3 p; in vec2 ep; in vec3 n; in vec3 aw; in vec4 at, dir, leg, arm, open, ext, skin, hair, kit; uniform mat4 VP; uniform vec3 lamp, kc[${KITS * 6}]; uniform int kp[${KITS}]; uniform float flatz; out vec3 vn; out vec3 vp; out vec3 rp; out vec3 mi; flat out vec4 cA; flat out vec4 cB; flat out vec3 cC; flat out vec3 cD; flat out ivec4 id; flat out float sd;
vec3 rx(vec3 v,float a){ float c=cos(a),s=sin(a); return vec3(v.x,v.y*c-v.z*s,v.y*s+v.z*c); } vec3 ry(vec3 v,float a){ float c=cos(a),s=sin(a); return vec3(v.x*c-v.z*s,v.y,v.x*s+v.z*c); } vec3 rz(vec3 v,float a){ float c=cos(a),s=sin(a); return vec3(v.x*c-v.y*s,v.x*s+v.y*c,v.z); }
void bend(inout vec3 a,inout vec3 m,vec3 o,float r){ a=rx(a-o,r)+o; m=rx(m,r); } void side(inout vec3 a,inout vec3 m,vec3 o,float r){ a=ry(a-o,r)+o; m=ry(m,r); } void spin(inout vec3 a,inout vec3 m,float y,float r){ a.y-=y; a=rz(a,r); a.y+=y; m=rz(m,r); }
void main(){ int k=int(ep.y+.5), i=int(aw.y+.5), t=int(kit.x+.5), o6=t*6; float w=aw.z/255., g=ext.w, e=ep.x/255.; vec3 a=p*1e-4, m=n; if(i>=7&&abs(kit.z-float(i-6))>.5){ gl_Position=vec4(2.,2.,2.,1.); return; }
 rp=a; mi=vec3(e,aw.x/255.,n.y); if(k!=1&&i<7) a.xy*=g; if(i==5){ float v=max(hair.w,0.)*smoothstep(0.,.75,e); a+=m*(v-.0045*(1.-smoothstep(.02,.22,e))); a.z+=v*.5*max(m.z,0.); }
 if(flatz<=0.){ id=ivec4(i,kp[t],int(kit.y+.5),t); sd=kit.w; bool keeper=t==1||t==3; vec3 sh=kc[o6]; cC=kc[o6+4]; cD=vec3(hair.w,skin.w,keeper?1.:0.); cB=vec4(i==1?kc[o6+1]:i==0?hair.rgb:kc[o6+4],1.); cA=vec4(i==0?skin.rgb:i==1?sh:i==2?kc[o6+2]:i==3?kc[o6+3]:i==4?kc[o6+5]:i==5?hair.rgb:vec3(.7),k==0?1.:k>=6&&k<=9?2.:k==1?3.:0.);
  if(i==0&&k>=6&&k<=9&&(keeper||(t<4&&kit.w>.86))) { cA.rgb=sh; cA.w=4.; } if(i==5) cB.rgb=skin.rgb; }
 if((k>=2&&k<=5)||k>=10){ bool l=k==2||k==4||k==10; float s=l?-1.:1., hip=l?leg.x:leg.y, kn=l?leg.z:leg.w, op=l?open.x:open.y; vec3 o=vec3(${f(J.hip[0])}*s*g,${f(J.hip[1])},${f(J.hip[2])});
  if(k>=10){ float ft=hip-kn; bend(a,m,vec3(0.,o.y,${f(J.ankle)}),mix(-clamp(ft,-.3,.45),-.5,smoothstep(.75,1.3,kn))*w); w=1.; } if(k>=4){ bend(a,m,vec3(0.,o.y,${f(J.knee)}),-kn*w); w=1.; } bend(a,m,o,hip*w); side(a,m,o,s*op*w); }
 else { if(k==0&&i==1){ float h=smoothstep(1.02,.84,p.z*1e-4), q=mix(leg.x,leg.y,smoothstep(-.07,.07,rp.x)); a.y+=h*(rp.y>0.?max(q,0.)*.115:min(q,0.)*.09); a.z+=h*abs(q)*.012; }
  if(k==1){ spin(a,m,${f(J.neck[0])},-ext.z*w); bend(a,m,vec3(0.,${f(J.neck[0])},${f(J.neck[1])}),(dir.z*.62+max(ext.x,0.)*.2)*w); w=1.; }
  if(k>=6){ bool l=k==6||k==8; float s=l?-1.:1., sh=l?arm.x:arm.y, el=l?arm.z:arm.w, op=l?open.z:open.w; vec3 o=vec3(${f(J.shoulder[0])}*s*g,${f(J.shoulder[1])}*g,${f(J.shoulder[2])}); if(k>=8){ bend(a,m,vec3(0.,o.y,${f(J.elbow)}),el*w); w=1.; } bend(a,m,o,sh*w); side(a,m,o,s*op*w); w=1.; }
  spin(a,m,0.,ext.y*w); bend(a,m,vec3(0.,0.,${f(J.waist)}),-dir.z*w); }
 side(a,m,vec3(0.,0.,.32),-dir.w); bend(a,m,vec3(0.,0.,.14),-ext.x); a*=at.w; vec3 fw=vec3(dir.xy,0.), r=vec3(-dir.y,dir.x,0.); vp=vec3(at.xyz)+r*a.x+fw*a.y+vec3(0.,0.,a.z); vn=r*m.x+fw*m.y+vec3(0.,0.,m.z);
 if(flatz>0.){ float z=max(vp.z,0.); vp=vec3(vp.xy-lamp.xy/lamp.z*z,flatz); } gl_Position=VP*vec4(vp,1.); }`;

/** fine = 가까이 그릴 때만: 옷 주름 · 얼굴 · 머릿결. 멀리서는 보이지도 않는데 값이 비싸다. 앞에 h1·n2·tone 이 있어야 한다(pitch3d 의 NOISE). */
export const BODY_F = `in vec3 vn; in vec3 vp; in vec3 rp; in vec3 mi; flat in vec4 cA; flat in vec4 cB; flat in vec3 cC; flat in vec3 cD; flat in ivec4 id; flat in float sd; uniform vec3 eye, L[4]; uniform float dark, fine; uniform sampler2D tag; out vec4 o;
void main(){ if(dark>0.){ o=vec4(0.,.012,.01,dark); return; } vec3 N=normalize(vn), V=normalize(eye-vp), c=cA.rgb; float e=mi.x, ao=mi.y, x=rp.x, z=rp.z, fab=0., h=0., shine=.05, gloss=26., wrap=0.; int i=id.x, pat=id.y; bool face=rp.y>.06&&z>1.585;
 if(i==1){ fab=1.; bool body=cA.w==1.; float s=0.; if(pat==1) s=step(0.,x); else if(pat==2) s=step(.5,fract(x/.105+.25)); else if(pat==3) s=step(.5,fract(z/.155)); else if(pat==4) s=body?step(abs(z-1.2-x*1.05),.075):0.; else if(pat==5) s=step(abs(z-1.27+abs(x)*.75),.06); else if(pat==6) s=step(0.,x*(z-1.2)); else if(pat==7) s=step(1.33,z); else if(pat==8) s=step(abs(x),.055); c=mix(c,cB.rgb,s);
  float ny=rp.y-.0555, nk=min(length(vec2(x/.076,ny/(ny>0.?.064:.070)))-1.,(1.568-.25*max(ny,0.)-z)/.07); if(cA.w==2.&&z<1.256||z>1.44&&nk<.17) c=cC;
  if(abs(x)<.158&&(body||z>1.3)){ float cell=float(id.z); vec2 q=vec2(-1.); if(mi.z<-.12) q=vec2(x/.35+.5,(z-1.055)/.4375); else if(mi.z>.25&&z>1.165&&z<1.285&&id.w<4) q=vec2(-1.,0.);
   if(q.x>=0.&&q.x<=1.&&q.y>0.&&q.y<1.&&cell<24.){ vec2 k=texture(tag,vec2((mod(cell,8.)+q.x)/8.,1.-(floor(cell/8.)+1.-q.y)/4.)).rg; c=mix(mix(c,cA.rgb*.92,k.g*step(1.,float(pat))),cC,k.r); }
   else if(q.x<0.&&q.y==0.){ vec2 k=texture(tag,vec2(clamp(.5-x/.285,0.,1.)*.5,(z-1.168)/.114*.25)).rg; c=mix(mix(c,cA.rgb*.92,k.g*step(1.,float(pat))),cC,k.r); }
   if(mi.z>.2){ vec2 b=(rp.xz-vec2(-.074,1.352))/vec2(.021,.025); float d=b.y>0.?max(abs(b.x),b.y):length(vec2(b.x,b.y*.86)); if(id.w<4&&d<1.) c=d>.76?cC:b.x*b.y>0.?cA.rgb*.45:cB.rgb; } }
  if(fine>0.){ float lo=smoothstep(1.34,1.0,z), sl=cA.w==2.?1.:0.; h=(n2(vec2(x*11.+z*7.+mi.z*2.,z*19.-x*8.))*.7+n2(vec2(x*27.-z*12.,z*34.+x*9.+mi.z*4.))*.3)*(.0045+.0085*max(lo,sl)); } }
 else if(i==2){ fab=1.; if(z<.627||abs(x)>.13&&abs(rp.y-.012-(z-.8)*.04)<.0085) c=mix(c,cC,.9); if(fine>0.) h=n2(vec2(x*17.+mi.z*3.,z*9.+x*6.))*.012; }
 else if(i==3){ fab=1.; if((z>.425&&z<.440)||(z>.398&&z<.413)) c=cC; if(fine>0.) h=sin(x*900.)*.00012+n2(vec2(x*20.,z*60.))*.0022*smoothstep(.22,.1,z); }
 else if(i==4){ shine=.22; gloss=48.; float u=fract(sd*7.31); c=u<.42?c:u<.6?vec3(.02,.022,.03):u<.74?vec3(.62,.86,.05):u<.88?vec3(.85,.09,.11):vec3(.05,.42,.78); if(z<.018) c*=.35; if(z>.03&&abs(mi.z)<.5&&abs(rp.y-.05-z*.5)<.012) c=mix(c,vec3(.9),.8); }
 else if(i==5){ vec3 q=vec3(atan(x,rp.y-.03)*17.,z*90.,x*60.); float st=n2(vec2(q.x,q.y*.16)), bald=step(cD.x,-.5); c*=.72+.55*st; float buzz=1.-smoothstep(.001,.007,cD.x); c=mix(c,cB.rgb,max(max((1.-smoothstep(.04,.30,e+(st-.5)*.26))*.92,buzz*.34),bald*.96)); shine=mix(.09,.05,buzz); gloss=16.; if(fine>0.) h=st*.0035*(1.-buzz); wrap=.1; }
 else if(i==6){ float d=length(vec2(abs(x)-.0309,z-1.7222)); c=mix(vec3(.62,.60,.57),mix(vec3(.10,.055,.03),vec3(.012),step(d,.0026)),smoothstep(.0068,.0058,d)); shine=.35; gloss=70.; ao=max(ao,.6); }
 else if(i==7){ bool pole=abs(rp.y-.031)<.0075&&z<.9; c=pole?vec3(.05):(fract((rp.y-.03)/.36*1.)<.5!=z>.515)?vec3(.95,.72,.02):vec3(.86,.10,.05); wrap=.5; } else if(i==8){ c=vec3(1.,.72,.02); wrap=.8; }
 else { wrap=.22; if(cA.w==4.) { fab=1.; wrap=0.; if(cD.z>.5&&z<.945){ c=cC; shine=.09; } if(fine>0.) h=n2(vec2(z*40.,x*30.+mi.z*3.))*.006; } else { shine=.085; gloss=22.; c*=mix(vec3(.90,.80,.76),vec3(1.),ao);
   if(face){ float ax=abs(x), fr=smoothstep(.02,.5,mi.z); vec2 b=vec2(ax-.031,z-1.7395-.003*sin(ax*70.-.6)); float brow=smoothstep(.0052,.0022,abs(b.y+max(0.,ax-.036)*.32))*smoothstep(.021,.015,abs(b.x))*fr, lid=smoothstep(.0052,.001,abs(z-1.7292+(ax-.031)*(ax-.031)*14.))*smoothstep(.0205,.014,abs(b.x))*fr, lip=smoothstep(.0085,.005,abs(z-1.6462))*smoothstep(.0262,.019,ax)*fr, beard=smoothstep(1.672,1.655,z+ax*-.28)*smoothstep(.058,.085,rp.y)*(1.-lip)*smoothstep(1.592,1.606,z);
    c=mix(c,c*vec3(1.10,.80,.78),lip*.75); c=mix(c,c*vec3(1.06,.93,.91),smoothstep(.022,.008,length(vec2(ax-.036,z-1.688)))*.6); c=mix(c,cB.rgb*.75,beard*cD.y*(.75+.5*n2(rp.xz*620.))); c=mix(c,cB.rgb*.55,max(brow*.82,lid*.62)); if(fine>0.) h=n2(rp.xz*210.)*.00035; }
   else if(fine>0.&&z>1.) h=n2(vec2(x*50.,z*24.))*.0012; h*=smoothstep(.004,.022,abs(z-1.585)); } }
 if(fine>0.&&h>0.){ vec3 dx=dFdx(vp), dy=dFdy(vp), r1=cross(dy,N), r2=cross(N,dx); float dt=dot(dx,r1), hx=dFdx(h), hy=dFdy(h); vec3 q=abs(dt)*N-sign(dt)*(hx*r1+hy*r2); if(dot(q,q)>1e-20) N=normalize(mix(N,normalize(q),.85)); }
 if(fab>0.){ shine=.016; gloss=10.; } c=mix(vec3(dot(c,vec3(.30,.59,.11))),c,.96); vec3 s=vec3(0.); const float K[4]=float[4](.50,.34,.62,1.02); for(int j=0;j<4;j++){ float d=(dot(N,L[j])+wrap)/(1.+wrap); s+=c*max(d,0.)*K[j]*mix(.42,1.,ao); vec3 H=normalize(L[j]+V); s+=vec3(pow(max(dot(N,H),0.),gloss)*shine*K[j]*1.5*ao); }
 float up=.5+.5*N.z; s+=c*mix(vec3(.060,.095,.062),vec3(.235,.265,.32),up)*mix(.25,1.,ao); float ri=pow(1.-max(dot(N,V),0.),4.); s+=(c*.7+.05)*vec3(.62,.70,.82)*ri*(.12+.16*up)*ao; s*=mix(.66,1.,smoothstep(0.,.5,rp.z)); o=vec4(tone(s*.72),1.); }`;

export type Lod = { at: number; n: number };
export type Man = { v: ArrayBuffer; i: Uint16Array; near: Lod; far: Lod; /** 그림자용 — 윤곽만 */ cast: Lod };
/** 파일을 못 받았을 때 — 예전 모형(단면을 이어 만든 몸)을 같은 점 모양으로 바꿔 쓴다. */
function spare(): Man {
  const m = footballer(), n = m.v.length / 9, v = new ArrayBuffer(n * SIZE), d = new DataView(v);
  for (let k = 0; k < n; k++) { const o = k * SIZE, q = m.v.subarray(k * 9, k * 9 + 9), trim = q[7] === 6; for (let j = 0; j < 3; j++) { d.setInt16(o + j * 2, Math.round(q[j] * 1e4), true); d.setInt8(o + 8 + j, Math.round(q[3 + j] * 127)); } d.setUint8(o + 6, trim ? 0 : 255); d.setUint8(o + 7, q[6]); d.setUint8(o + 11, 255); d.setUint8(o + 12, trim ? 1 : q[7]); d.setUint8(o + 13, Math.round(q[8] * 255)); }
  return { v, i: m.i, near: { at: 0, n: m.i.length }, far: { at: 0, n: m.i.length }, cast: { at: 0, n: m.i.length } };
}
let got: Promise<Man> | null = null;
/** 모형을 받는다(한 번만). 가까이용 · 멀리용 · 그림자용을 한 버퍼에 잇대고 점 번호를 그만큼 민다. */
export function human(): Promise<Man> {
  got ??= (async () => {
    const stop = new AbortController(), id = setTimeout(() => stop.abort(), 6000);
    try {
      const r = await fetch("/arena/body.bin", { signal: stop.signal }); if (!r.ok) throw new Error(String(r.status)); const b = await r.arrayBuffer(), [mark, nv, ni, fv, fi, cv, ci] = new Uint32Array(b, 0, 7), at = 28 + (nv + fv + cv) * SIZE; if (mark !== 0x59444f42 || b.byteLength !== at + (ni + fi + ci) * 2) throw new Error("body.bin");
      const i = new Uint16Array(b.slice(at)); for (let k = ni; k < i.length; k++) i[k] += k < ni + fi ? nv : nv + fv; return { v: b.slice(28, at), i, near: { at: 0, n: ni }, far: { at: ni * 2, n: fi }, cast: { at: (ni + fi) * 2, n: ci } };
    } catch (e) { console.warn("[arena] 선수 모형을 받지 못해 간단한 모형으로 그림", e); got = null; return spare(); } finally { clearTimeout(id); }
  })(); return got;
}

/** 등번호와 이름 — 한 장(가로 8 × 세로 4칸). 빨강 = 글자, 초록 = 글자 둘레. 마지막 줄 = 가슴 글. */
export function tags(list: { no: number; name: string }[], font: string): HTMLCanvasElement {
  const c = document.createElement("canvas"), w = 160, h = 200; c.width = w * 8; c.height = h * 4; const x = c.getContext("2d")!; x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height); x.textAlign = "center"; x.textBaseline = "middle"; x.lineJoin = "round"; x.globalCompositeOperation = "lighter";
  const put = (t: string, px: number, py: number, size: number, max: number, wt = 800) => { x.font = `${wt} ${size}px ${font}`; x.strokeStyle = "#0f0"; x.lineWidth = size * 0.16; x.strokeText(t, px, py, max); x.fillStyle = "#ff0"; x.fillText(t, px, py, max); };
  list.slice(0, 24).forEach((p, i) => { const X = (i % 8) * w + w / 2, Y = Math.floor(i / 8) * h; put(p.name.toUpperCase(), X, Y + 33, p.name.length > 9 ? 24 : 29, w - 14, 700); put(String(p.no), X, Y + 124, 142, w - 18); });
  put("SCOUT.AI", w * 2, h * 3 + h / 2, 118, w * 4 - 40); return c;
}
/** 자리 번호 — 카드에 실제 등번호가 없어, 구단 유니폼답게 자리의 전통 번호를 준다. 겹치면 12번부터. */
export function numbers(roles: string[]): number[] {
  const want: Record<string, number[]> = { GK: [1], RB: [2], RWB: [2], LB: [3], LWB: [3], CB: [5, 4, 6], DM: [6, 8, 4], CM: [8, 6, 10], AM: [10, 8], RW: [7, 11], RM: [7], LW: [11, 7], LM: [11], ST: [9, 10, 11], CF: [9, 10] }, used = new Set<number>(); let n = 12;
  return roles.map((r) => { const v = (want[r] ?? []).find((q) => !used.has(q)) ?? (() => { while (used.has(n)) n++; return n; })(); used.add(v); return v; });
}
