// 경기 화면 그리기(WebGL2) — 야간 경기장 바닥·관중석·전광판·골대와, 관절이 있는 선수 22명·공을 한 카메라로. 무엇을 그릴지는 components/arena/Pitch.tsx 가 매 장면 넘긴다.
// 좌표는 경기장 m: X 이쪽 골라인 0 → 상대 골라인 105, Y 먼 쪽 0 → 가까운 쪽 68, Z 위. WebGL2 가 없는 브라우저는 null — 그때는 옛 2D 그림(ground.ts)을 쓴다.
import type { Cam, V3 } from "../cam";
import { footballer, JOINT, sphere, type Mesh } from "./figure";
import type { Kit } from "./kit";
import type { Pose } from "./motion";
import { PL, PW, type XY } from "./play";

export type Fig = { x: number; y: number; z: number; h: number; pose: Pose; side: 0 | 1; gk: boolean; skin: V3; hair: V3; /** 발밑 고리 0~1 */ on: number; scale: number; /** 굵기 */ girth: number };
export type Ribbon = { a: XY; b: XY; u: number; lift: number; w: number; c: V3; k: number };
export type Scene = { figs: Fig[]; ball: { x: number; y: number; z: number; r: number; spin: number; dir: number }; ribbons: Ribbon[]; rings: { p: XY; r: number; k: number; c: V3 }[]; /** 수비 라인 */ line: { x: number; k: number; c: V3 } | null; t: number; /** 골 직후 관중석 1 → 0 */ party: number; side: 0 | 1 };
export type Eye3 = { eye: V3; look: V3; zoom: number };

const G = `#version 300 es
precision highp float;
`, NOISE = `float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
vec3 tone(vec3 c){ c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); return pow(clamp(c,0.,1.),vec3(1./2.2)); }
`;
// 조명탑 네 묶음 — 그림자도 네 갈래로 옅게
const LAMP: V3[] = [[-0.62, -0.5, 1], [0.62, -0.5, 1], [-0.55, 0.62, 1], [0.55, 0.62, 1]];

const FIG_V = `${G}in vec3 p; in vec3 n; in vec3 q; in vec4 at, dir, leg, arm, open, ext; in vec3 skin, hair; in float kit; uniform mat4 VP; uniform vec3 lamp, kc[24]; uniform int kp[4]; uniform float flatz; out vec3 vn; out vec3 vp; out vec3 rp; flat out vec3 cA; flat out vec3 cB; flat out ivec2 ink;
vec3 rx(vec3 v,float a){ float c=cos(a),s=sin(a); return vec3(v.x,v.y*c-v.z*s,v.y*s+v.z*c); } vec3 ry(vec3 v,float a){ float c=cos(a),s=sin(a); return vec3(v.x*c-v.z*s,v.y,v.x*s+v.z*c); } vec3 rz(vec3 v,float a){ float c=cos(a),s=sin(a); return vec3(v.x*c-v.y*s,v.x*s+v.y*c,v.z); }
void bend(inout vec3 a,inout vec3 m,vec3 o,float r){ a=rx(a-o,r)+o; m=rx(m,r); } void side(inout vec3 a,inout vec3 m,vec3 o,float r){ a=ry(a-o,r)+o; m=ry(m,r); } void spin(inout vec3 a,inout vec3 m,float r){ a=rz(a,r); m=rz(m,r); }
void main(){ int k=int(q.x+.5), i=int(q.y+.5), t=int(kit+.5), o6=t*6; float w=q.z, g=ext.w; vec3 a=vec3(p.xy*(k==1?1.:g),p.z), m=n; rp=p;
 if(flatz<=0.){ ink=ivec2(i,kp[t]); cA=i==0?skin:i==1?kc[o6]:i==2?kc[o6+2]:i==3?kc[o6+3]:i==4?kc[o6+5]:kc[o6+4]; cB=i==0?hair:i==1?kc[o6+1]:kc[o6+4]; }
 if(k>=2&&k<=5){ bool L=k==2||k==4; float s=L?-1.:1., hip=L?leg.x:leg.y, kn=L?leg.z:leg.w, op=L?open.x:open.y; vec3 o=vec3(${JOINT.hip[0]}*s*g,0.,${JOINT.hip[1]}); if(k>=4){ bend(a,m,vec3(0.,0.,${JOINT.knee}),-kn*w); w=1.; } bend(a,m,o,hip*w); side(a,m,o,s*op*w); }
 else { if(k==1) spin(a,m,-ext.z); if(k>=6){ bool L=k==6||k==8; float s=L?-1.:1., sh=L?arm.x:arm.y, el=L?arm.z:arm.w, op=L?open.z:open.w; vec3 o=vec3(${JOINT.shoulder[0]}*s*g,0.,${JOINT.shoulder[1]}); if(k>=8){ bend(a,m,vec3(0.,0.,${JOINT.elbow}),el*w); w=1.; } bend(a,m,o,sh*w); side(a,m,o,s*op*w); w=1.; } spin(a,m,ext.y*w); bend(a,m,vec3(0.,0.,${JOINT.waist}),-dir.z*w); }
 side(a,m,vec3(0.,0.,.32),-dir.w); bend(a,m,vec3(0.,0.,.14),-ext.x); a*=at.w; vec3 f=vec3(dir.xy,0.), r=vec3(-dir.y,dir.x,0.); vp=vec3(at.xyz)+r*a.x+f*a.y+vec3(0.,0.,a.z); vn=r*m.x+f*m.y+vec3(0.,0.,m.z);
 if(flatz>0.){ float z=max(vp.z,0.); vp=vec3(vp.xy-lamp.xy/lamp.z*z,flatz); } gl_Position=VP*vec4(vp,1.); }`;
const FIG_F = `${G}in vec3 vn; in vec3 vp; in vec3 rp; flat in vec3 cA; flat in vec3 cB; flat in ivec2 ink; uniform vec3 eye, L[4]; uniform float dark; out vec4 o; ${NOISE}
void main(){ if(dark>0.){ o=vec4(0.,.012,.01,dark); return; } vec3 N=normalize(vn), V=normalize(eye-vp); float fab=0.; vec3 c=cA; int pat=ink.y;
 if(ink.x==1){ fab=1.; float x=rp.x,z=rp.z; bool body=abs(x)<.235; float s=0.; if(pat==1) s=step(0.,x); else if(pat==2) s=step(.5,fract(x/.105+.25)); else if(pat==3) s=step(.5,fract(z/.155)); else if(pat==4) s=body?step(abs(z-1.2-x*1.05),.075):0.; else if(pat==5) s=step(abs(z-1.27+abs(x)*.75),.06); else if(pat==6) s=step(0.,x*(z-1.2)); else if(pat==7) s=step(1.33,z); else if(pat==8) s=step(abs(x),.055); c=mix(c,cB,s); c*=.93+.07*smoothstep(-.4,.6,sin(z*52.+sin(x*17.)*2.2)); }
 else if(ink.x==2){ fab=1.; if(abs(abs(rp.x)-.2)<.012) c=mix(c,cB,.8); } else if(ink.x==3){ fab=1.; if(rp.z>.405&&rp.z<.428) c=cB; } else if(ink.x==6) fab=1.;
 else if(ink.x==0&&rp.z>1.58){ vec3 d=(rp-vec3(0.,.012,1.695))/vec3(.098,.116,.136); float m=dot(d,normalize(vec3(0.,-.62,.72))); if(m>.18+.06*sin(d.x*9.)) c=cB; else if(d.y>.55&&abs(d.x)>.18&&abs(d.x)<.56&&abs(d.z-.08)<.1) c=cA*.42; }
 vec3 e=vec3(0.); for(int i=0;i<4;i++){ float d=max(dot(N,L[i]),0.); vec3 H=normalize(L[i]+V); e+=c*(d*.62+.05)+vec3(pow(max(dot(N,H),0.),fab>0.?18.:34.)*(fab>0.?.05:.12)); }
 float up=.5+.5*N.z; e+=c*mix(vec3(.05,.13,.07),vec3(.30,.34,.42),up); float rim=pow(1.-max(dot(N,V),0.),3.2); e+=vec3(.55,.68,.85)*rim*(.16+.22*up); e*=mix(.62,1.,smoothstep(0.,.55,rp.z)); o=vec4(tone(e*.80),1.); }`;

const GROUND_V = `${G}in vec2 p; uniform mat4 VP; out vec2 w; void main(){ w=p; gl_Position=VP*vec4(p,0.,1.); }`;
const HX = "52.5", HY = "34.0";
const GROUND_F = `${G}in vec2 w; uniform vec3 eye, lineC; uniform vec4 lineX; uniform float t; out vec4 o; ${NOISE}
float ln(float d,float h){ float f=fwidth(d)*.75+.0001; return (1.-smoothstep(h-f*.5,h+f,abs(d)))*min(1.,h*2./f*.9+.35); }
void main(){ vec2 c=vec2(w.x-${HX},w.y-${HY}); float ax=abs(c.x), ay=abs(c.y), px=length(fwidth(w)); bool grass=ax<57.1&&ay<38.4; vec3 V=normalize(eye-vec3(w,0.));
 float band=smoothstep(-.035,.035,sin(w.x*3.14159/5.25)), cross_=smoothstep(-.05,.05,sin(w.y*3.14159/6.8)), big=n2(w*.09)*.6+n2(w*.23+7.)*.4, mid=n2(w*1.3)*.55+n2(w*3.1+3.)*.45, fine=n2(w*vec2(9.,21.))*.6+n2(w*vec2(27.,48.))*.4; float f1=clamp(1.2-px*2.2,0.,1.), f2=clamp(1.1-px*9.,0.,1.);
 vec3 g=mix(vec3(.030,.128,.040),vec3(.052,.178,.056),band); g=mix(g,g*vec3(1.09,1.05,.96),cross_*.5); g*=.80+.42*big; g*=1.+(mid-.5)*.42*f1+(fine-.5)*.62*f2; g+=vec3(.016,.011,-.003)*smoothstep(.58,.9,n2(w*.42+21.))*.5;
 float box=smoothstep(9.,0.,length(vec2(max(ax-47.,0.)-3.,c.y*.55))); g=mix(g,vec3(.082,.150,.052),box*.35*(.5+.5*mid));                                                        // 골문 앞은 조금 닳은 잔디
 if(!grass){ vec2 d=vec2(ax-57.1,ay-38.4); g=vec3(.020,.026,.036)*(.75+.5*mid*f1+.3*big); }
 float h=.062,l=0.; if(ax<${HX}+.1&&ay<${HY}+.1){ float X=${HX}-ax; l=max(l,ln(X,h)); l=max(l,ln(${HY}-ay,h)); l=max(l,ln(c.x,h)); l=max(l,ln(length(c)-9.15,h)); l=max(l,1.-smoothstep(.13,.13+px,length(c)));
  if(ay<20.22){ l=max(l,ln(X-16.5,h)); } if(X<16.56) l=max(l,ln(ay-20.16,h)); if(ay<9.22) l=max(l,ln(X-5.5,h)); if(X<5.56) l=max(l,ln(ay-9.16,h)); vec2 s=vec2(X-11.,c.y); if(X>16.5) l=max(l,ln(length(s)-9.15,h)); l=max(l,1.-smoothstep(.13,.13+px,length(s))); l=max(l,ln(length(vec2(X,${HY}-ay))-1.,h)); }
 g=mix(g,vec3(.74,.80,.76)*(.82+.25*mid*f1),l*.84);
 float lit=.86+.20*exp(-dot(c*vec2(.017,.030),c*vec2(.017,.030)))+.09*sin(w.x*.12+1.)*sin(w.y*.16); vec3 e=g*lit*.70; float fr=pow(1.-max(V.z,0.),3.); e+=vec3(.42,.60,.52)*fr*.035*(.6+.8*fine*f2+.4*band);
 if(lineX.y>0.&&grass){ float d=w.x-lineX.x; e+=lineC*(ln(d,.11)*1.5+exp(-max(d*lineX.z,0.)*.22)*step(0.,d*lineX.z)*.16)*lineX.y*step(ay,${HY}); }
 o=vec4(tone(e),1.); }`;

// 관중석·전광판·골대 — [자리 3, 칸 2, 종류]
const SET_V = `${G}in vec3 p; in vec2 u; in float k; uniform mat4 VP; out vec2 uv; out vec3 w; flat out int kind; void main(){ uv=u; w=p; kind=int(k+.5); gl_Position=VP*vec4(p,1.); }`;
const SET_F = `${G}in vec2 uv; in vec3 w; flat in int kind; uniform sampler2D led; uniform vec3 A,B; uniform float t,party; out vec4 o; ${NOISE}
void main(){ if(kind==0){ // 관중석 — 자리마다 한 사람. 멀어서 뭉개질 때는 평균색으로
  vec2 s=uv/vec2(.54,.84), i=floor(s), f=fract(s); float px=max(length(dFdx(s)),length(dFdy(s))), k=clamp(1.35-px*.55,0.,1.), r=h1(i), r2=h1(i+31.7), r3=h1(i+77.1), aisle=step(mod(i.x,27.),1.5);
  vec3 club=r2<.62?A:B, c=r<.40?club*.75:r<.66?vec3(.05,.055,.07):r<.84?vec3(.26,.27,.30):mix(vec3(.30,.18,.12),vec3(.10,.12,.22),r3); float jump=party*(.5+.5*sin(t*9.+r3*30.)); float body=smoothstep(.46,.34,abs(f.x-.5))*smoothstep(.02,.12,f.y)*smoothstep(.70+.2*jump,.60+.2*jump,f.y), head=smoothstep(.20,.13,length((f-vec2(.5,.74+.16*jump))*vec2(1.,1.25))); vec3 skin=mix(vec3(.42,.27,.19),vec3(.16,.09,.06),r3), seat=vec3(.018,.021,.030);
  float empty=step(.955,r2*.6+r3*.4); vec3 sharp=mix(seat,c,body*(1.-empty)); sharp=mix(sharp,skin,head*(1.-empty)); vec3 flat_=mix(mix(vec3(.10,.105,.125),A*.7,.26),B*.7,.13)*(.72+.5*n2(i*.31)); vec3 e=mix(flat_*.62,sharp,k); e=mix(e,vec3(.05,.052,.06),aisle); float fl=step(.9985-.012*party,h1(i+floor(t*5.+r*7.))); e*=.62+.38*smoothstep(0.,16.,uv.y); e+=vec3(.9,.95,1.)*fl*head*3.; o=vec4(tone(e*(1.05+.4*party)),1.); }
 else if(kind==1){ vec3 c=texture(led,vec2(uv.x-t*.012,uv.y)).rgb; float px=length(fwidth(uv*vec2(1400.,24.))); vec2 d=fract(uv*vec2(5600.,26.))-.5; c*=mix(1.,.72+.5*(1.-dot(d,d)*2.),clamp(1.-px*.6,0.,1.)); o=vec4(tone(c*c*1.45+vec3(.004)),1.); }
 else if(kind==2) o=vec4(tone(vec3(.030,.034,.046)*(.7+.6*uv.y)),1.);                                                    // 벽·난간
 else if(kind==3){ float m=.5+.5*sin(uv.x*1.3); o=vec4(tone(vec3(1.,.98,.92)*(1.4+.6*m)),1.); }                                 // 지붕 조명
 else if(kind==4){ float h=.55+.45*clamp(uv.x,0.,1.); o=vec4(tone(vec3(1.5)*h),1.); }                                             // 골대
 else { vec2 g=abs(fract(uv/.17)-.5), fw=fwidth(uv/.17); float a=max(smoothstep(.5-.07-fw.x,.5,g.x),smoothstep(.5-.07-fw.y,.5,g.y)); float far=clamp(max(fw.x,fw.y)*1.4-.35,0.,1.); a=mix(a*.62,.17,far); o=vec4(vec3(.86,.92,.95)*a,a); } }`;
const FX_V = `${G}in vec3 p; in vec4 c; uniform mat4 VP; out vec4 k; void main(){ k=c; gl_Position=VP*vec4(p,1.); }`, FX_F = `${G}in vec4 k; out vec4 o; void main(){ o=vec4(k.rgb*k.a,k.a); }`;
const BALL_V = `${G}in vec3 p; in vec3 n; uniform mat4 VP; uniform vec4 at; uniform vec2 sp; uniform vec3 lamp; uniform float flatz; out vec3 vn; out vec3 q; out vec3 vp; void main(){ float c=cos(sp.x),s=sin(sp.x),d=cos(sp.y),e=sin(sp.y); q=vec3(p.x*d+p.y*e,-p.x*e+p.y*d,p.z); q=vec3(q.x*c-q.z*s,q.y,q.x*s+q.z*c); vn=p; vp=at.xyz+p*at.w; if(flatz>0.) vp=vec3(vp.xy-lamp.xy/lamp.z*max(vp.z,0.),flatz); gl_Position=VP*vec4(vp,1.); }`;
const BALL_F = `${G}in vec3 vn; in vec3 q; in vec3 vp; uniform vec3 eye,L[4]; uniform float dark; out vec4 o; ${NOISE} void main(){ if(dark>0.){ o=vec4(0.,.012,.01,dark); return; } vec3 N=normalize(vn), s=normalize(q); float m=-1.; const float g=.5257,h=.8507; vec3 P[6]=vec3[6](vec3(0.,g,h),vec3(0.,g,-h),vec3(g,h,0.),vec3(-g,h,0.),vec3(h,0.,g),vec3(h,0.,-g)); for(int i=0;i<6;i++) m=max(m,abs(dot(s,P[i]))); vec3 c=mix(vec3(.92),vec3(.045,.05,.07),smoothstep(.935,.95,m)); vec3 e=c*mix(vec3(.16,.24,.18),vec3(.5,.52,.58),.5+.5*N.z); for(int i=0;i<4;i++) e+=c*max(dot(N,L[i]),0.)*.42; o=vec4(tone(e),1.); }`;

/** 선수마다 다른 값 — 22명을 한 번에 그린다(같은 모형, 다른 자세). [이름, 칸 수] */
const EACH: [string, number][] = [["at", 4], ["dir", 4], ["leg", 4], ["arm", 4], ["open", 4], ["ext", 4], ["skin", 3], ["hair", 3], ["kit", 1]], STEP = EACH.reduce((n, x) => n + x[1], 0);
function program(g: WebGL2RenderingContext, v: string, f: string) {
  const p = g.createProgram()!; for (const [t, s] of [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]] as const) { const x = g.createShader(t)!; g.shaderSource(x, s); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS) && !g.isContextLost()) throw new Error(g.getShaderInfoLog(x) ?? "shader"); g.attachShader(p, x); }
  ["p", "n", "q", ...EACH.map((x) => x[0])].forEach((n, i) => g.bindAttribLocation(p, i, n)); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS) && !g.isContextLost()) throw new Error(g.getProgramInfoLog(p) ?? "link");
  const at = new Map<string, WebGLUniformLocation | null>(); return { p, u: (n: string) => { if (!at.has(n)) at.set(n, g.getUniformLocation(p, n)); return at.get(n)!; } };
}
/** lib/cam 과 같은 투영 — 이름표(DOM)와 그림이 한 자리에 온다. */
export function matrix(s: Eye3, W: number, H: number): Float32Array {
  const d = s.look.map((v, i) => v - s.eye[i]), n = Math.hypot(...d) || 1, f = d.map((v) => v / n), h = Math.hypot(f[0], f[1]) || 1e-6, r = [-f[1] / h, f[0] / h, 0], u = [(-f[2] * f[0]) / h, (-f[2] * f[1]) / h, h], a = 2 * s.zoom, b = (2 * s.zoom * W) / H, N = 0.4, F = 400, k = (F + N) / (F - N), z = (-2 * F * N) / (F - N), o = (v: number[]) => -(v[0] * s.eye[0] + v[1] * s.eye[1] + v[2] * s.eye[2]);
  return new Float32Array([a * r[0], b * u[0], k * f[0], f[0], a * r[1], b * u[1], k * f[1], f[1], 0, b * u[2], k * f[2], f[2], a * o(r), b * o(u), k * o(f) + z, o(f)]);
}

/** 관중석·전광판·골대의 모양. */
function scenery(): { solid: Float32Array; net: Float32Array; cut: number[] } {
  const s: number[] = [], n: number[] = [], cut: number[] = [0], quad = (o: number[], a: V3, b: V3, c: V3, d: V3, u0: number, v0: number, u1: number, v1: number, k: number) => { const P: [V3, number, number][] = [[a, u0, v0], [b, u1, v0], [c, u1, v1], [a, u0, v0], [c, u1, v1], [d, u0, v1]]; for (const [p, x, y] of P) o.push(...p, x, y, k); };
  const X0 = -11.5, X1 = PL + 11.5, Y0 = -10.5, Y1 = PW + 10.5, W = X1 - X0, D = Y1 - Y0;
  // 네 면의 관중석 — 아래층, 사이 벽(띠 전광판), 위층, 지붕 조명
  const face = (a: [number, number], b: [number, number], o: [number, number], len: number, off: number) => { const at = (p: [number, number], d: number, z: number): V3 => [p[0] + o[0] * d, p[1] + o[1] * d, z], G_ = 22;      // 모서리까지 이어지게 양끝을 바깥으로 넓힌다
    const w = (p: [number, number], q: [number, number], d: number): [number, number] => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] - ((q[0] - p[0]) / l) * d, p[1] - ((q[1] - p[1]) / l) * d]; };
    const st = (d0: number, z0: number, d1: number, z1: number, k: number) => { const L = Math.hypot(d1 - d0, z1 - z0); quad(s, at(w(a, b, d0), d0, z0), at(w(b, a, d0), d0, z0), at(w(b, a, d1), d1, z1), at(w(a, b, d1), d1, z1), off - d0, 0, off + len + d0, k === 0 ? L : 1, k); }; void G_;
    st(0, 0, 0, 1.3, 2); st(0, 1.3, 19, 12.4, 0); st(19, 12.4, 19, 14.6, 2); quad(s, at(a, 18.6, 14.6), at(b, 18.6, 14.6), at(b, 18.6, 15.7), at(a, 18.6, 15.7), 0, 0, len / 90, 1, 1); st(18, 15.7, 41, 33, 0); st(41, 33, 41, 38, 2); st(20, 38.4, 20, 39.4, 3); st(20, 39.4, 42, 38, 2); };
  // 둘레 전광판 — 옆줄 바깥 4.6m, 골라인 뒤 5m
  const e = 4.8, bw = 1.05, led = (a: [number, number], b: [number, number], u: number) => quad(s, [...a, 0.06], [...b, 0.06], [...b, bw], [...a, bw], u, 0, u + Math.hypot(b[0] - a[0], b[1] - a[1]) / 62, 1, 1);
  const end = () => cut.push(s.length / 6);
  face([X0, Y0], [X1, Y0], [0, -1], W, 0); led([-e, -e], [PL + e, -e], 0); end(); face([X1, Y1], [X0, Y1], [0, 1], W, 300); led([PL + e, PW + e], [-e, PW + e], 0.6); end(); face([X1, Y0], [X1, Y1], [1, 0], D, 600); led([PL + e, -e], [PL + e, PW + e], 0.3); end(); face([X0, Y1], [X0, Y0], [-1, 0], D, 900); led([-e, PW + e], [-e, -e], 0.1); end();
  // 골대(원기둥)와 그물
  const pipe = (a: V3, b: V3, r: number) => { const d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), t = d.map((v) => v / l), q = Math.abs(t[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], x = [t[1] * q[2] - t[2] * q[1], t[2] * q[0] - t[0] * q[2], t[0] * q[1] - t[1] * q[0]], y = [t[1] * x[2] - t[2] * x[1], t[2] * x[0] - t[0] * x[2], t[0] * x[1] - t[1] * x[0]], p = (o: V3, k: number): V3 => { const c = Math.cos((k / 8) * 2 * Math.PI) * r, z = Math.sin((k / 8) * 2 * Math.PI) * r; return [o[0] + x[0] * c + y[0] * z, o[1] + x[1] * c + y[1] * z, o[2] + x[2] * c + y[2] * z]; }; for (let k = 0; k < 8; k++) { const h = 0.5 + 0.5 * Math.cos((k / 8) * 2 * Math.PI); quad(s, p(a, k), p(a, k + 1), p(b, k + 1), p(b, k), h, 0, h, 1, 4); } };
  for (const g of [0, 1]) { const x = g ? PL : 0, z = g ? 1 : -1, a = PW / 2 - 3.72, b = PW / 2 + 3.72, H = 2.5, k = x + z * 2, m = x + z * 0.9; pipe([x, a, 0], [x, a, H], 0.075); pipe([x, b, 0], [x, b, H], 0.075); pipe([x, a - 0.07, H], [x, b + 0.07, H], 0.075); pipe([m, a, H], [k, a, 0], 0.03); pipe([m, b, H], [k, b, 0], 0.03);
    quad(n, [k, a, 0], [k, b, 0], [m, b, H], [m, a, H], 0, 0, 7.44, 2.73, 5); quad(n, [x, a, H], [x, b, H], [m, b, H], [m, a, H], 0, 0, 7.44, 0.9, 5); for (const y of [a, b]) { n.push(x, y, 0, 0, 0, 5, k, y, 0, 2, 0, 5, m, y, H, 0.9, 2.5, 5, x, y, 0, 0, 0, 5, m, y, H, 0.9, 2.5, 5, x, y, H, 0, 2.5, 5); } }
  for (const [x, y] of [[0, 0], [PL, 0], [PL, PW], [0, PW]]) { pipe([x, y, 0], [x, y, 1.5], 0.025); }
  end(); return { solid: new Float32Array(s), net: new Float32Array(n), cut };
}

export type Stage3 = { size: (W: number, H: number, r: number) => void; board: (c: HTMLCanvasElement) => void; draw: (s: Scene, e: Eye3) => void; free: () => void; lost: () => boolean };
/** 캔버스 하나에 경기장을 세운다. */
export function stage3(cv: HTMLCanvasElement, kits: [Kit, Kit], fans: [V3, V3]): Stage3 | null {
  const g = cv.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "high-performance", stencil: true }); if (!g) return null;
  let P: Record<"fig" | "ground" | "set" | "fx" | "ball", ReturnType<typeof program>>; try { P = { fig: program(g, FIG_V, FIG_F), ground: program(g, GROUND_V, GROUND_F), set: program(g, SET_V, SET_F), fx: program(g, FX_V, FX_F), ball: program(g, BALL_V, BALL_F) }; } catch (e) { console.warn("[arena] 경기 화면 준비 실패", e); return null; }
  const buf = (d: BufferSource, t: number = g.ARRAY_BUFFER) => { const b = g.createBuffer(); g.bindBuffer(t, b); g.bufferData(t, d, g.STATIC_DRAW); return b; };
  const mesh = (m: Mesh) => { const a = g.createVertexArray(); g.bindVertexArray(a); buf(m.v); [0, 1, 2].forEach((i) => { g.enableVertexAttribArray(i); g.vertexAttribPointer(i, 3, g.FLOAT, false, 36, i * 12); }); buf(m.i, g.ELEMENT_ARRAY_BUFFER); g.bindVertexArray(null); return { a, n: m.i.length }; };
  const plain = (d: Float32Array, p: WebGLProgram, xs: [string, number][]) => { const a = g.createVertexArray(), k = xs.reduce((s, x) => s + x[1], 0); g.bindVertexArray(a); buf(d); let o = 0; for (const [n, c] of xs) { const l = g.getAttribLocation(p, n); if (l >= 0) { g.enableVertexAttribArray(l); g.vertexAttribPointer(l, c, g.FLOAT, false, k * 4, o * 4); } o += c; } g.bindVertexArray(null); return { a, n: d.length / k }; };
  const man = mesh(footballer()), orb = mesh(sphere()), sc = scenery(), KEYS: [string, number][] = [["p", 3], ["u", 2], ["k", 1]], solid = plain(sc.solid, P.set.p, KEYS), net = plain(sc.net, P.set.p, KEYS), floor = plain(new Float32Array([-14, -12, PL + 14, -12, PL + 14, PW + 12, -14, -12, PL + 14, PW + 12, -14, PW + 12]), P.ground.p, [["p", 2]]);
  const fxA = g.createVertexArray(), fxB = g.createBuffer(); g.bindVertexArray(fxA); g.bindBuffer(g.ARRAY_BUFFER, fxB); for (const [n, c, o] of [["p", 3, 0], ["c", 4, 12]] as const) { const l = g.getAttribLocation(P.fx.p, n); g.enableVertexAttribArray(l); g.vertexAttribPointer(l, c, g.FLOAT, false, 28, o); } g.bindVertexArray(null);
  const tex = g.createTexture(), L = LAMP.map((v) => { const n = Math.hypot(...v); return v.map((x) => x / n); }).flat(); let W = 1, H = 1;
  g.bindTexture(g.TEXTURE_2D, tex); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, new Uint8Array([20, 24, 34, 255]));
  // 선수 값 묶음 — 한 장면에 한 번 올리고, 그림자 네 갈래와 몸이 같이 쓴다
  const each = g.createBuffer(); let crowd = new Float32Array(STEP * 22), heads = 0; g.bindVertexArray(man.a); g.bindBuffer(g.ARRAY_BUFFER, each); { let o = 0; EACH.forEach(([, n], i) => { g.enableVertexAttribArray(3 + i); g.vertexAttribPointer(3 + i, n, g.FLOAT, false, STEP * 4, o); g.vertexAttribDivisor(3 + i, 1); o += n * 4; }); } g.bindVertexArray(null);
  const worn = kits.flatMap((k) => [k, k.gk]), colors = new Float32Array(worn.flatMap((k) => [k.shirt, k.second, k.shorts, k.sock, k.trim, k.boot].flat())), pats = new Int32Array(worn.map((k) => k.pat));
  const load = (figs: Fig[]) => {
    if (figs.length * STEP > crowd.length) crowd = new Float32Array(figs.length * STEP); heads = figs.length; let o = 0; const d = crowd;
    for (const f of figs) { const q = f.pose; d[o] = f.x; d[o + 1] = f.y; d[o + 2] = f.z + q.lift * f.scale; d[o + 3] = f.scale; d[o + 4] = Math.cos(f.h); d[o + 5] = Math.sin(f.h); d[o + 6] = q.lean; d[o + 7] = q.roll; for (let i = 0; i < 4; i++) { d[o + 8 + i] = q.leg[i]; d[o + 12 + i] = q.arm[i]; d[o + 16 + i] = q.open[i]; } d[o + 20] = q.tip; d[o + 21] = q.twist; d[o + 22] = q.head; d[o + 23] = f.girth; for (let i = 0; i < 3; i++) { d[o + 24 + i] = f.skin[i]; d[o + 27 + i] = f.hair[i]; } d[o + 30] = f.side * 2 + (f.gk ? 1 : 0); o += STEP; }
    g.bindBuffer(g.ARRAY_BUFFER, each); g.bufferData(g.ARRAY_BUFFER, d, g.DYNAMIC_DRAW);
  };
  /** 바닥에 얹는 것들 — 발밑 그늘, 공을 가진 선수의 고리, 패스 길, 퍼지는 고리. */
  const decals = (s: Scene, e: Eye3, over: boolean): Float32Array => {
    const o: number[] = [], v = (x: number, y: number, z: number, c: V3, a: number) => o.push(x, y, z, ...c, a), ring = (x: number, y: number, r0: number, r1: number, z: number, c: V3, a0: number, a1: number, n = 28) => { for (let i = 0; i < n; i++) { const p = (i / n) * 6.2832, q = ((i + 1) / n) * 6.2832, A = [Math.cos(p), Math.sin(p)], B = [Math.cos(q), Math.sin(q)]; v(x + A[0] * r0, y + A[1] * r0, z, c, a0); v(x + A[0] * r1, y + A[1] * r1, z, c, a1); v(x + B[0] * r1, y + B[1] * r1, z, c, a1); v(x + A[0] * r0, y + A[1] * r0, z, c, a0); v(x + B[0] * r1, y + B[1] * r1, z, c, a1); v(x + B[0] * r0, y + B[1] * r0, z, c, a0); } };
    if (!over) { for (const f of s.figs) ring(f.x, f.y, 0, 0.62 * f.scale, 0.012, [0, 0.01, 0.005], 0.5, 0, 14); ring(s.ball.x, s.ball.y, 0, s.ball.r * 2.1, 0.013, [0, 0.01, 0.005], 0.5 / (1 + s.ball.z), 0, 12);
      for (const f of s.figs) if (f.on > 0.02) { const c = (f.gk ? kits[f.side].gk : kits[f.side]).glow, r = 0.78 * f.scale; ring(f.x, f.y, r * 0.93, r, 0.03, c, 0.95 * f.on, 0.95 * f.on); ring(f.x, f.y, r * 0.2, r * 0.93, 0.03, c, 0, 0.3 * f.on); }
      for (const r of s.rings) { ring(r.p[0], r.p[1], Math.max(0, r.r - 0.5), r.r, 0.03, r.c, 0, r.k); ring(r.p[0], r.p[1], r.r, r.r + 0.12, 0.03, r.c, r.k, 0); } }
    for (const t of s.ribbons) { const n = 26, air = t.lift > 0.05; if (over !== air) continue; const at = (i: number): V3 => { const u = (t.u * i) / n; return [t.a[0] + (t.b[0] - t.a[0]) * u, t.a[1] + (t.b[1] - t.a[1]) * u, 0.035 + t.lift * 4 * u * (1 - u)]; }, d = [t.b[0] - t.a[0], t.b[1] - t.a[1]], l = Math.hypot(d[0], d[1]) || 1; for (let i = 0; i < n; i++) { const p = at(i), q = at(i + 1), a0 = t.k * (i / n) ** 1.5, a1 = t.k * ((i + 1) / n) ** 1.5, m = [p[0] - e.eye[0], p[1] - e.eye[1], p[2] - e.eye[2]], y = air ? [d[1] * m[2] - (q[2] - p[2]) * n * m[1], (q[2] - p[2]) * n * m[0] - d[0] * m[2], d[0] * m[1] - d[1] * m[0]] : [-d[1], d[0], 0], yl = Math.hypot(...y) || l, s1 = (z: number): V3 => [(y[0] / yl) * z, (y[1] / yl) * z, (y[2] / yl) * z], w0 = s1(t.w * (0.25 + 0.75 * (i / n))), w1 = s1(t.w * (0.25 + (0.75 * (i + 1)) / n)), e0 = (b: V3, z: V3, k: number): V3 => [b[0] + z[0] * k, b[1] + z[1] * k, b[2] + z[2] * k]; for (const k of [-1, 1]) { const c0 = e0(p, w0, k), c1 = e0(q, w1, k); v(...p, t.c, a0); v(...c0, t.c, 0); v(...c1, t.c, 0); v(...p, t.c, a0); v(...c1, t.c, 0); v(...q, t.c, a1); } } }
    return new Float32Array(o);
  };
  const fx = (d: Float32Array) => { if (!d.length) return; g.useProgram(P.fx.p); g.uniformMatrix4fv(P.fx.u("VP"), false, M); g.bindVertexArray(fxA); g.bindBuffer(g.ARRAY_BUFFER, fxB); g.bufferData(g.ARRAY_BUFFER, d, g.DYNAMIC_DRAW); g.drawArrays(g.TRIANGLES, 0, d.length / 7); };
  let M = new Float32Array(16);
  return {
    lost: () => g.isContextLost(),
    size: (w, h, r) => { cv.width = Math.round(w * r); cv.height = Math.round(h * r); W = w; H = h; },
    board: (c) => { g.bindTexture(g.TEXTURE_2D, tex); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.generateMipmap(g.TEXTURE_2D); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.REPEAT); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE); },
    free: () => { g.getExtension("WEBGL_lose_context")?.loseContext(); },
    draw: (s, e) => {
      if (g.isContextLost()) return; load(s.figs); M = matrix(e, W, H); g.viewport(0, 0, cv.width, cv.height); g.clearColor(0.012, 0.016, 0.026, 1); g.depthMask(true); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT | g.STENCIL_BUFFER_BIT); g.enable(g.DEPTH_TEST); g.disable(g.BLEND); g.depthFunc(g.LEQUAL);
      g.useProgram(P.ground.p); g.uniformMatrix4fv(P.ground.u("VP"), false, M); g.uniform3fv(P.ground.u("eye"), e.eye); g.uniform1f(P.ground.u("t"), s.t); g.uniform4f(P.ground.u("lineX"), s.line?.x ?? 0, s.line?.k ?? 0, s.side ? 1 : -1, 0); g.uniform3fv(P.ground.u("lineC"), s.line?.c ?? [0, 0, 0]); g.bindVertexArray(floor.a); g.drawArrays(g.TRIANGLES, 0, floor.n);
      g.useProgram(P.set.p); g.uniformMatrix4fv(P.set.u("VP"), false, M); g.uniform3fv(P.set.u("A"), fans[0]); g.uniform3fv(P.set.u("B"), fans[1]); g.uniform1f(P.set.u("t"), s.t); g.uniform1f(P.set.u("party"), s.party); g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, tex); g.uniform1i(P.set.u("led"), 0); g.bindVertexArray(solid.a); [e.eye[1] > -4, e.eye[1] < PW + 4, e.eye[0] < PL + 4, e.eye[0] > -4, true].forEach((on, i) => { if (on) g.drawArrays(g.TRIANGLES, sc.cut[i], sc.cut[i + 1] - sc.cut[i]); });      // 카메라가 서 있는 쪽은 비운다
      g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.depthMask(false); fx(decals(s, e, false));
      // 그림자 — 바닥에 눕혀 그린다. 조명마다 번호를 하나씩 찍어(스텐실) 같은 조명 안에서는 몸이 겹쳐도 한 번만 칠한다
      g.enable(g.STENCIL_TEST); g.stencilOp(g.KEEP, g.KEEP, g.REPLACE); g.blendFunc(g.SRC_ALPHA, g.ONE_MINUS_SRC_ALPHA);
      for (const [p, m] of [[P.fig, man], [P.ball, orb]] as const) { g.useProgram(p.p); g.uniformMatrix4fv(p.u("VP"), false, M); g.bindVertexArray(m.a); g.uniform1f(p.u("dark"), 0.17); LAMP.forEach((l, i) => { g.stencilFunc(g.NOTEQUAL, i + 1, 255); g.uniform3fv(p.u("lamp"), l); g.uniform1f(p.u("flatz"), 0.02); if (p === P.fig) g.drawElementsInstanced(g.TRIANGLES, m.n, g.UNSIGNED_SHORT, 0, heads); else { g.uniform4f(p.u("at"), s.ball.x, s.ball.y, s.ball.z + s.ball.r, s.ball.r); g.drawElements(g.TRIANGLES, m.n, g.UNSIGNED_SHORT, 0); } }); }
      g.disable(g.STENCIL_TEST); g.disable(g.BLEND); g.depthMask(true);
      g.useProgram(P.fig.p); g.uniform1f(P.fig.u("dark"), 0); g.uniform1f(P.fig.u("flatz"), 0); g.uniform3fv(P.fig.u("eye"), e.eye); g.uniform3fv(P.fig.u("L"), L); g.uniform3fv(P.fig.u("kc"), colors); g.uniform1iv(P.fig.u("kp"), pats); g.bindVertexArray(man.a); g.drawElementsInstanced(g.TRIANGLES, man.n, g.UNSIGNED_SHORT, 0, heads);
      g.useProgram(P.ball.p); g.uniform1f(P.ball.u("dark"), 0); g.uniform1f(P.ball.u("flatz"), 0); g.uniform3fv(P.ball.u("eye"), e.eye); g.uniform3fv(P.ball.u("L"), L); g.uniform4f(P.ball.u("at"), s.ball.x, s.ball.y, s.ball.z + s.ball.r, s.ball.r); g.uniform2f(P.ball.u("sp"), s.ball.spin, s.ball.dir); g.bindVertexArray(orb.a); g.drawElements(g.TRIANGLES, orb.n, g.UNSIGNED_SHORT, 0);
      g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA); g.depthMask(false); g.useProgram(P.set.p); g.bindVertexArray(net.a); g.drawArrays(g.TRIANGLES, 0, net.n); fx(decals(s, e, true)); g.depthMask(true); g.disable(g.BLEND); g.bindVertexArray(null);
    } };
}
/** 전광판 글 — 구단 이름과 ARENA. goal 이면 전체가 GOAL. */
export function ledText(names: [string, string], colors: [string, string], inks: [string, string], font: string, goal?: 0 | 1): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = 2048; c.height = 64; const x = c.getContext("2d")!; x.textAlign = "center"; x.textBaseline = "middle"; const n = goal == null ? 4 : 6, w = c.width / n;
  for (let i = 0; i < n; i++) { const k = goal ?? (i % 4 === 0 ? 0 : i % 4 === 2 ? 1 : -1), t = goal != null ? "GOAL" : k < 0 ? "SCOUT.AI ARENA" : names[k as 0 | 1].toUpperCase(); x.fillStyle = k < 0 ? "#0b111c" : colors[k as 0 | 1]; x.fillRect(i * w, 0, w, 64); x.fillStyle = k < 0 ? "#eef3fa" : inks[k as 0 | 1]; x.font = `800 ${goal != null ? 52 : 40}px ${font}`; x.fillText(t, (i + 0.5) * w, 35, w - 24); } return c;
}
