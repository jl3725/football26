// 카드 공개의 빛 — 화면 전체에 얹는 WebGL 한 장. 카드 등급마다 다른 장면이고, 그림 파일은 쓰지 않는다.
//   prime·star·elite = 한 번 훑고 지나가는 빛(옥·청·금) · hot = 카드 둘레에서 타오르는 불과 잔불 · phenom = 모였다 터져 카드를 도는 보라 입자와 주사선 · historic·world = 암전 뒤 조명 하나와 금박
// 카드보다 앞에 놓이므로 카드 안쪽은 비워 두고(가장자리에만 빛), 뒤로 도는 입자는 카드에 가려진다. WebGL 이 없으면 아무것도 그리지 않는다.
export type FxKind = "prime" | "hot" | "phenom" | "historic" | "star" | "elite" | "world";
/** 카드 앞면이 나오는 때(ms) — 화면(CSS)의 뒤집기도 이 값을 쓴다. */
export const FX_IN: Record<FxKind, number> = { prime: 120, star: 80, elite: 160, hot: 320, phenom: 760, historic: 1750, world: 1250 };
type Look = { k: "SWEEP" | "FIRE" | "PLASMA" | "SPOT"; a: number[]; b: number[]; n: number; on?: number; prism?: number };
const LOOK: Record<FxKind, Look> = {
  prime: { k: "SWEEP", a: [.6, 1.06, .86], b: [.2, .66, .48], n: 420 }, star: { k: "SWEEP", a: [.46, .7, 1.2], b: [.16, .34, .9], n: 320 }, elite: { k: "SWEEP", a: [1.15, .78, .3], b: [.8, .4, .1], n: 700 },
  hot: { k: "FIRE", a: [1, .34, .08], b: [.8, .08, .06], n: 900 }, phenom: { k: "PLASMA", a: [.58, .24, 1.2], b: [.2, .72, 1.2], n: 1900 },
  historic: { k: "SPOT", a: [1.12, .8, .36], b: [.95, .55, .16], n: 1100 }, world: { k: "SPOT", a: [1.05, .95, .76], b: [.9, .68, .36], n: 1100, prism: 1 },
};
const HEAD = `precision highp float; uniform vec2 R, C; uniform float H, T, IN; uniform vec3 A, B; uniform float PR;
const vec2 K = vec2(.704, 1.);
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float a = .5, s = 0.; mat2 m = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 4; i++) { s += a * noise(p); p = m * p; a *= .5; } return s; }
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
// 카드 윤곽 — 모서리를 깎은 테두리. 빛이 깎인 귀퉁이까지 들어온다
float rim(vec2 p) { vec2 q = abs(p); return max(box(p, K * .972, .05), (q.x + q.y - (K.x + K.y - .135)) * .7071); }
float sq(float x) { return x * x; } float bell(float x) { return exp(-x * x); }
vec3 hue(float h) { return .55 + .45 * cos(6.2832 * (h + vec3(0., .33, .67))); }
`;
const BODY: Record<Look["k"], string> = {
  // 빛이 한 번 훑는다 — 카드 뒤로 새는 빛줄기, 지나가는 띠, 테두리 반사
  SWEEP: `vec4 scene(vec2 p) { float d = rim(p), r = length(p), up = smoothstep(IN, IN + .5, T), in_ = d < 0. ? exp(d * 16.) * .5 : 1.; vec2 e = p / max(r, .001);
  float ray = pow(fbm(e * 3.4 + vec2(T * .05, -T * .03)), 2.2) * 2.6 + pow(fbm(e * 11. - vec2(T * .04)), 3.) * 1.6; float fall = exp(-max(d, 0.) * 1.55);
  float cool = mix(1., .42, smoothstep(IN + .9, IN + 2.8, T)); vec3 c = (A * ray * fall * .58 + B * exp(-max(d, 0.) * 2.6) * .3) * up * cool * in_ * (d < 0. ? .3 : 1.);
  float u = dot(p, normalize(vec2(1., .46))), s = mix(-3.4, 3.8, smoothstep(IN - .1, IN + 1.15, T)), w = bell((u - s) * 1.5) * .34 + bell((u - s) * 5.) * .5 + bell((u - s) * 26.) * .9, haze = .4 + .9 * fbm(p * 1.3 + vec2(T * .1, 0.));
  c += A * w * haze * exp(-sq(p.y * .42)) * in_ * .8; c += (A + .3) * exp(-abs(d) * 34.) * (w * 2.2 + .32 * up);
  vec2 g = p - vec2(K.x * .93, K.y * .93); float gl = bell((T - IN - .62) * 3.6) + .2 * up * (.6 + .4 * sin(T * 2.1)); c += (A + .35) * gl * (exp(-abs(g.y) * 70.) * exp(-abs(g.x) * 2.6) + exp(-abs(g.x) * 90.) * exp(-abs(g.y) * 5.) + .5 * exp(-length(g) * 16.));
  c += A * bell((T - IN - .06) * 8.) * exp(-r * 1.7) * .8; return vec4(c, 0.); }`,
  // 불 — 카드 옆과 위로 갈수록 길게 타오르고, 3초 뒤 잔불로
  FIRE: `vec4 scene(vec2 p) { float ig = smoothstep(.02, .42, T), pw = ig * mix(1.08, .56, smoothstep(1.3, 3.8, T)) + .8 * bell((T - IN - .08) * 5.); float top = smoothstep(-1.15, 1.15, p.y);
  vec2 q = vec2(p.x * 1.9, p.y * .92 - T * 1.75); float w = fbm(q * 1.15 + 3.), n = fbm(vec2(q.x * 1.5 + (w - .5) * 2.4, q.y * 1.35 + w)), m = fbm(vec2(q.x * 4.2, q.y * 2.6 - T * 1.1) + w * 2.);
  float d0 = rim(p), d = box(p - vec2((w - .5) * .34 * top, .06), K * vec2(.97, .98), .1), reach = mix(.2, 1.28, top * top) * (.35 + .75 * pw);
  float f = (1. - max(d, 0.) / reach); f = clamp(f * 1.28 - (1. - n) * 1.12 - (1. - m) * .34 + .12, 0., 1.4) * smoothstep(-1.3, -.72, p.y) * min(1., pw * 1.6);
  float in_ = d0 < 0. ? exp(d0 * 20.) * .62 : 1.; f *= in_;
  vec3 c = vec3(min(1.5, f * 2.9), pow(f, 1.75) * 1.5, pow(f, 4.2) * 1.15); c = mix(c, c * vec3(1., .82, .8), .5);
  float smoke = fbm(vec2(p.x * 1.1, p.y * .8 - T * .5)); c += vec3(.62, .085, .045) * exp(-max(d0, 0.) * 2.1) * pw * (.3 + .9 * smoke) * (d0 < 0. ? .12 : 1.) * .8;
  c += vec3(1.1, .4, .12) * exp(-abs(d0) * 30.) * pw * (.35 + .5 * m); c += vec3(1.2, .5, .2) * bell((T - IN) * 8.) * exp(-length(p) * 1.5) * .8; return vec4(c, 0.); }`,
  // 보라 — 모이는 고리 → 터짐(색이 갈라진 충격파) → 카드를 감싼 실빛과 아래에서 위로 훑는 주사선
  PLASMA: `float hex(vec2 p) { p *= vec2(1.1547, 1.); p.y += mod(floor(p.x), 2.) * .5; p = abs(fract(p) - .5); return abs(max(p.x * 1.5 + p.y, p.y * 2.) - 1.); }
  vec4 scene(vec2 p) { float d = rim(p), r = length(p), t = T - IN, post = smoothstep(0., .22, t), in_ = d < 0. ? mix(1., exp(d * 15.) * .55, post) : 1.; vec2 e = p / max(r, .001);
  float ch = (1. - post) * smoothstep(0., .4, T), x = clamp(T / IN, 0., 1.), rr = mix(2.5, .1, x * x); vec3 c = A * (bell((r - rr) * 3.4) * .5 + bell((r - rr) * 16.) * .8) * ch * pow(fbm(vec2(e.x * 2.6 - e.y * r * 1.4, e.y * 2.6 + e.x * r * 1.4) + T * 1.4), 2.) * 2.6 + A * (exp(-r * 4.2) * 1.5 + exp(-r * 1.7) * .22) * ch * x * x;
  float n = fbm(e * 2.2 + vec2(max(d, 0.) * 1.7 - T * .42, T * .24)), n2 = fbm(e * 3.1 - vec2(T * .3, max(d, 0.) * 1.2 + 4.)), fil = pow(1. - abs(2. * n - 1.), 9.) + .7 * pow(1. - abs(2. * n2 - 1.), 12.), env = exp(-max(d, 0.) * 2.3);
  c += (mix(A, B, smoothstep(.35, .7, n2)) * fil * 1.35 + A * .34) * env * post * in_; c += (mix(A, B, .5 + .5 * sin(p.y * 3. - T * 2.)) + .1) * exp(-abs(d) * 32.) * post * .9;
  float s = mix(-1.35, 1.5, fract(max(t - .25, 0.) / 3.1)), bd = bell((p.y - s) * 3.4) * step(p.y, s + .02) + .0, hx = 1. - smoothstep(0., .16, hex(p * 7.)), sc = .55 + .45 * sin(p.y * H * .9);
  float side = smoothstep(1.5, .55, abs(p.x)); c += B * (hx * .55 + sc * .16) * bd * side * smoothstep(.3, .8, t) * (d < 0. ? .5 : .85); c += (B + .2) * exp(-abs(p.y - s) * 90.) * side * smoothstep(.3, .8, t) * .75;
  for (int i = 0; i < 3; i++) { float sr = max(t, 0.) * (3.3 + float(i) * .16); vec3 m = i == 0 ? vec3(1., .2, .5) : i == 1 ? vec3(.4, .4, 1.) : vec3(.1, .8, 1.); c += m * bell((r - sr) * 8.) * exp(-max(t, 0.) * 2.) * step(0., t) * .9; }
  c += (A + .4) * bell((t - .02) * 11.) * (exp(-r * 1.9) * 1.9 + exp(-r * .7) * .22) + (A + .5) * bell((t - .1) * 7.) * exp(-abs(p.y) * 22.) * exp(-abs(p.x) * .7) * 1.2; return vec4(c, .72 * ch); }`,
  // 암전 → 조명 하나 → 카드 등장 → 뒤에서 번지는 금빛
  SPOT: `vec4 scene(vec2 p) { float d = rim(p), r = length(p), on = smoothstep(IN * .5, IN * .5 + .12, T) * (1. - .55 * bell((T - IN * .5 - .2) * 14.)), t = T - IN, post = smoothstep(0., .35, t), in_ = d < 0. ? mix(1., exp(d * 18.) * .5 + .05, post) : 1.;
  float y = 4.6 - p.y, w = y * .235, x = p.x, cone = (1. - smoothstep(w * .35, w * 1.02, abs(x))) , core = bell(x / (w * .34)); float den = .42 + .95 * fbm(vec2(p.x * 1.2 + T * .05, p.y * .62 + T * .09)) * (.6 + .6 * fbm(vec2(p.x * 5. - T * .1, p.y * .9))); float fl = smoothstep(-1.42, -1.0, p.y);
  vec3 c = (A * cone * .3 + (A + .12) * core * .24) * den * on * mix(.72, 1.15, smoothstep(-1., 2., p.y)) * fl * in_;
  float gy = (p.y + 1.17) / .13, pool = bell(x / 1.02) * bell(gy) ; c += (A + .1) * pool * on * (.62 + .3 * post) * (.7 + .5 * noise(vec2(p.x * 9., p.y * 40.))); c += B * bell(x / 1.7) * exp(-abs(p.y + 1.17) * 5.) * on * .2;
  vec2 e = p / max(r, .001); float ray = pow(fbm(e * 3. + vec2(T * .06, T * .04)), 2.) * 2.2 + pow(fbm(e * 9. - T * .05), 3.) * 1.6; vec3 rc = mix(B, B * .72 + hue(e.x * .3 + e.y * .24 + r * .35 - T * .04) * .26, PR);
  c += rc * ray * exp(-max(d, 0.) * 1.5) * post * in_ * .72; c += (A + .25) * exp(-abs(d) * 30.) * post * (.5 + .3 * sin(T * 1.7 + p.x * 3. + p.y * 2.)); c += (A + .4) * bell((t - .03) * 8.) * (exp(-r * 1.7) * 1.7 + exp(-r * .7) * .16) + (A + .5) * bell((t - .12) * 6.) * exp(-abs(p.y) * 20.) * exp(-abs(p.x) * .6);
  float q = max(t - .05, 0.) * 2.7; c += A * bell((r - q) * 6.) * exp(-q * 1.1) * step(.05, t) * .5;
  float dark = smoothstep(0., .22, T) * mix(.97, .5, smoothstep(IN - .1, IN + 1.5, T)); return vec4(c, dark * (d < 0. && t > 0. ? 1. - post : 1.)); }`,
};
const FRAG = (k: Look["k"]) => `${HEAD}${BODY[k]}
void main() { vec4 s = scene((gl_FragCoord.xy - C) / H); vec3 c = 1. - exp(-max(s.rgb, 0.) * 1.25); c += (hash(gl_FragCoord.xy + fract(T) * 91.) - .5) / 160. * step(.004, max(c.r, max(c.g, c.b))); c = max(c, 0.); gl_FragColor = vec4(c, clamp(max(max(c.r, max(c.g, c.b)), s.a), 0., 1.)); }`;
// 입자 — s = 입자마다 난수 넷. 자리·크기·밝기를 시간의 함수로만 정한다(쌓이는 상태가 없어 어느 때든 같은 그림).
const MOVE: Record<Look["k"], string> = {
  SWEEP: `float t = max(T - IN, 0.), a = s.x * 6.2832, L = 1.4 + 2.2 * s.z, k = fract(t / L + s.w), first = step(t, L * (1. - s.w)); vec2 e = vec2(cos(a), sin(a)), o = e / max(abs(e.x) / K.x, abs(e.y) / K.y); float go = first > .5 && s.y > .45 ? (1. - exp(-t * 2.6)) * (.25 + 1.5 * s.y * s.z) : k * (.12 + .5 * s.y);
    pos = o + e * go + vec2(0., .05 * sin(T + s.w * 30.) - (first > .5 ? .09 * t * t * s.z : 0.)); z = 1.; size = mix(.007, .03, pow(s.z, 7.)); lum = sin(3.1416 * (first > .5 ? clamp(t / L + .12, 0., 1.) : k)) * (.35 + .65 * pow(abs(sin(T * (2. + 5. * s.y) + s.w * 60.)), 3.)) * step(.001, t); tint = mix(A + .25, B, s.y * .7);`,
  FIRE: `float sp = .32 + .5 * s.w, k = fract(s.z + T * sp), born = T - k / sp; float side = s.x * 2. - 1.; pos = vec2(side * mix(.62, .86, s.y), mix(-1.1, .75, s.y * s.y)); float turn = noise(vec2(s.z * 40., T * .8 + k * 2.)) - .5; pos += vec2(turn * 1.1 * k + side * .32 * k + sin(T * 3. + s.z * 50.) * .05 * k, k * (1.1 + 1.7 * s.w));
    float b = max(T - IN, 0.); if (s.y > .72) { vec2 v = normalize(vec2(side * 1.3, .35 + s.z)) * (1.2 + 3.4 * s.w); float q = (1. - exp(-b * 2.2)) / 2.2; vec2 bp = vec2(side * .6, -.2 + s.z * .9) + v * q + vec2(0., .22 * b); if (b < 1.7) { pos = bp; k = b / 1.7; born = b > 0. ? 1. : -1.; } }
    z = s.z > .3 ? 1. : -1.; size = mix(.006, .021, pow(s.w, 5.)) * (1.15 - k * .6); lum = step(0., born) * pow(1. - k, 1.35) * (.65 + .35 * sin(T * 19. + s.x * 90.)) * mix(1.25, .8, smoothstep(1.5, 4., T)); tint = mix(vec3(1.4, 1.05, .5), vec3(1.25, .26, .07), smoothstep(.04, .5, k));`,
  PLASMA: `float t = T - IN, a = s.x * 6.2832, x = clamp(T / IN, 0., 1.); if (t < 0.) { float r = mix(1.1 + 2.1 * s.y, .04, x * x * (1.4 - .4 * x)); a += T * 2.4 + (1. - r) * .9; pos = vec2(cos(a), sin(a) * .92) * r; z = 1.; lum = smoothstep(0., .3, T) * (.4 + .6 * x); size = mix(.007, .017, s.w); }
    else { float ex = 1. - exp(-t * 3.), R1 = mix(1.02, 1.62, pow(s.y, 1.6)); if (s.z < .62) { a += t * (.42 / R1) + ex * 1.4; float band = s.w < .5 ? .42 : -.3; vec3 q = vec3(cos(a) * R1, (s.w - .5) * .1 + (s.y - .5) * .16, sin(a) * R1) * ex; pos = vec2(q.x, q.y + q.z * band * .62 + q.x * band * .34); z = q.z; size = mix(.006, .02, pow(s.w, 4.)) * (1.15 + .35 * q.z); lum = mix(.3, 1., .5 + .5 * q.z) * (.45 + .55 * pow(abs(sin(T * 1.7 + s.y * 80.)), 2.)); }
    else { float L = 1.1 + 1.5 * s.w; pos = vec2(cos(a), sin(a)) * (.2 + ex * (.7 + 2.3 * s.y)) + vec2(0., .16 * t * s.w); z = 1.; size = mix(.007, .034, pow(s.w, 6.)); lum = max(0., 1. - t / L) * 1.3; if (t > L) { float k = fract((t - L) * .23 + s.y); pos = vec2((s.x * 2. - 1.) * 1.5, -1.4 + 3. * k); lum = sin(3.1416 * k) * .5; size *= .6; } } }
    tint = mix(A + .22, B + .1, smoothstep(.35, .75, s.y)); if (s.w > .9) tint = vec3(1.2, .5, 1.05);`,
  SPOT: `float t = max(T - IN, 0.), lit = smoothstep(IN * .5, IN * .5 + .3, T); float v = .1 + .2 * s.w; pos = vec2((s.x * 2. - 1.) * 1.35 + sin(T * (.5 + s.z) + s.y * 40.) * .09, 2.4 - mod(s.y * 3.7 + T * v, 3.7)); z = s.z > .42 ? 1. : -1.; float w = (4.6 - pos.y) * .235; lum = lit * (1. - smoothstep(w * .5, w * 1.05, abs(pos.x))) * (.12 + 1.1 * pow(abs(sin(T * (1.2 + 3.6 * s.z) + s.x * 70.)), 8.)) * smoothstep(-1.3, -1., pos.y) * (s.w > .45 ? 1. : smoothstep(0., .4, t)); size = mix(.006, .024, pow(s.z, 5.));
    if (s.w < .34 && T > IN && t < 2.6) { float h = s.x * 2. - 1.; vec2 v0 = vec2(h * (.7 + 1.5 * s.z), 1.1 + 2.5 * s.y); float q = (1. - exp(-t * 1.3)) / 1.3; pos = vec2(h * .66, -.98) + v0 * q + vec2(sin(T * 3. + s.y * 50.) * .04, -.42 * t * t); z = s.z > .5 ? 1. : -1.; lum = (1. - t / 2.6) * (.3 + 1.1 * pow(abs(sin(T * (4. + 6. * s.z) + s.y * 60.)), 3.)) * step(.01, t); size *= 1.25; }
    tint = mix(mix(A + .2, B, s.y * .6), hue(s.x + s.y) + .25, PR * step(.5, s.x) * .7);`,
};
const VERT = (k: Look["k"]) => `${HEAD}attribute vec4 s; uniform float PX; varying vec3 c; void main() { vec2 pos = vec2(9.); float z = 1., size = .01, lum = 0.; vec3 tint = A; ${MOVE[k]}
  float hide = z < 0. ? smoothstep(-.01, .03, box(pos, K, .07)) : 1.; c = tint * lum * hide; vec2 px = C + pos * H; gl_Position = vec4(px / R * 2. - 1., 0., 1.); gl_PointSize = lum * hide <= .003 ? 0. : clamp(size * H * 3.2, 2.2 * PX, 90.); }`;
const DOT = `precision mediump float; varying vec3 c; void main() { float r = length(gl_PointCoord - .5) * 2.; float g = exp(-r * r * 16.) + .26 * exp(-r * r * 3.6) * (1. - smoothstep(.7, 1., r)); vec3 o = c * g; gl_FragColor = vec4(min(o, 1.), clamp(max(o.r, max(o.g, o.b)), 0., 1.)); }`;

/** 캔버스에 장면 하나를 튼다. rect = 카드의 자리(캔버스 왼쪽 위 기준 CSS px). 돌려주는 함수로 멈춘다. clock 을 주면 그 시각의 그림을 한 번 그린다(점검용). */
export function mountFx(canvas: HTMLCanvasElement, kind: FxKind, rect: () => { x: number; y: number; w: number; h: number }, clock?: number): () => void {
  const L = LOOK[kind], gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: clock != null, powerPreference: "high-performance" });
  if (!gl) return () => {};
  const make = (v: string, f: string) => { const p = gl.createProgram()!; for (const [t, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) { const s = gl.createShader(t)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.warn("fx", kind, gl.getShaderInfoLog(s)); gl.attachShader(p, s); } gl.linkProgram(p); return p; };
  const full = make("attribute vec2 q; void main() { gl_Position = vec4(q, 0., 1.); }", FRAG(L.k)), dots = make(VERT(L.k), DOT);
  if (!gl.getProgramParameter(full, gl.LINK_STATUS) || !gl.getProgramParameter(dots, gl.LINK_STATUS)) return () => {};
  const quad = gl.createBuffer(), seed = gl.createBuffer(); let x = 7919; const rnd = () => ((x = (x * 48271) % 2147483647) / 2147483647), n = Math.round(L.n * (canvas.clientWidth < 700 ? .62 : 1));
  gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.bindBuffer(gl.ARRAY_BUFFER, seed); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from({ length: n * 4 }, rnd), gl.STATIC_DRAW);
  gl.enable(gl.BLEND); gl.clearColor(0, 0, 0, 0);
  // 느린 기기면 해상도를 낮춘다 — 처음 몇 장면의 걸린 시간으로
  let k = Math.min(window.devicePixelRatio || 1, canvas.clientWidth < 700 ? 1.6 : 1.25), raf = 0, slow = 0, count = 0, was = 0, box = rect(); const t0 = performance.now();
  const draw = (T: number) => {
    const w = Math.round(canvas.clientWidth * k), h = Math.round(canvas.clientHeight * k); if (!w || !h) return; if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    if (count % 12 === 0) box = rect(); gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT);
    for (const p of [full, dots]) {
      gl.useProgram(p); const u = (s: string) => gl.getUniformLocation(p, s); gl.uniform2f(u("R"), w, h); gl.uniform2f(u("C"), (box.x + box.w / 2) * k, h - (box.y + box.h / 2) * k); gl.uniform1f(u("H"), (box.h / 2) * k); gl.uniform1f(u("T"), T); gl.uniform1f(u("IN"), FX_IN[kind] / 1000); gl.uniform3fv(u("A"), L.a); gl.uniform3fv(u("B"), L.b); gl.uniform1f(u("PR"), L.prism ?? 0);
      const at = gl.getAttribLocation(p, p === full ? "q" : "s"); gl.bindBuffer(gl.ARRAY_BUFFER, p === full ? quad : seed); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, p === full ? 2 : 4, gl.FLOAT, false, 0, 0);
      if (p === full) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.TRIANGLES, 0, 3); } else { gl.uniform1f(u("PX"), k); gl.blendFunc(gl.ONE, gl.ONE); gl.drawArrays(gl.POINTS, 0, n); }
    }
  };
  const done = () => { cancelAnimationFrame(raf); gl.getExtension("WEBGL_lose_context")?.loseContext(); };
  if (clock != null) { draw(clock); return done; }
  const loop = (now: number) => { if (was && count < 90) { const d = now - was; if (d > 26 && d < 400) slow++; if (count % 15 === 14) { if (slow > 6 && k > .5) k *= .7; slow = 0; } } was = now; draw((now - t0) / 1000); count++; raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop); return done;
}
