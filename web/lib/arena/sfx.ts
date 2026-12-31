// ARENA 효과음 — 소리 파일 없이 브라우저가 그 자리에서 만든다(WebAudio). 처음에는 꺼져 있고, 켠 브라우저에서만 난다.
export type Sfx = "tap" | "flip" | "tear" | "seal" | "coin" | "whistle" | "peep" | "full" | "goal" | "miss" | "prime" | "star" | "elite" | "hot" | "phenom" | "historic" | "world";
const KEY = "arena:sound";
let on: boolean | null = null, ctx: AudioContext | null = null, out: AudioNode | null = null, room: ConvolverNode | null = null;
export const soundOn = (): boolean => { if (on == null) { try { on = localStorage.getItem(KEY) === "1"; } catch { on = false; } } return on; };
export function setSound(v: boolean): void { on = v; try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* 저장이 막힌 브라우저 — 이번 방문만 */ } if (v) play("coin"); else void ctx?.suspend(); }

type C = BaseAudioContext;
const noise = new WeakMap<C, AudioBuffer>();
function hiss(c: C): AudioBuffer { let b = noise.get(c); if (!b) { b = c.createBuffer(1, c.sampleRate * 3, c.sampleRate); const d = b.getChannelData(0); let x = 22222, low = 0; for (let i = 0; i < d.length; i++) { x = (x * 16807) % 2147483647; const w = (x / 2147483647) * 2 - 1; low = low * .97 + w * .03; d[i] = w * .5 + low * 2.4; } noise.set(c, b); } return b; }
/** 넓은 공간의 울림 — 점점 작아지는 잡음 2초. */
export function hall(c: C): ConvolverNode { const n = c.createConvolver(), b = c.createBuffer(2, c.sampleRate * 2, c.sampleRate); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); let x = 1234 + k * 77; for (let i = 0; i < d.length; i++) { x = (x * 16807) % 2147483647; d[i] = ((x / 2147483647) * 2 - 1) * (1 - i / d.length) ** 3.2; } } n.buffer = b; return n; }

/** 소리 하나를 o 로 — t = 시작(초), r = 울림으로 보내는 길. */
export function build(c: C, o: AudioNode, r: AudioNode, k: Sfx, t: number): void {
  const env = (g: GainNode, at: number, peak: number, a: number, d: number) => { g.gain.setValueAtTime(.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + a); g.gain.exponentialRampToValueAtTime(.0001, at + a + d); };
  const tone = (f: number, at: number, len: number, peak: number, x: { type?: OscillatorType; to?: number; a?: number; wet?: number } = {}) => { const q = c.createOscillator(), g = c.createGain(); q.type = x.type ?? "sine"; q.frequency.setValueAtTime(f, t + at); if (x.to) q.frequency.exponentialRampToValueAtTime(x.to, t + at + len); env(g, t + at, peak, x.a ?? .006, len); q.connect(g); g.connect(o); if (x.wet) { const w = c.createGain(); w.gain.value = x.wet; g.connect(w); w.connect(r); } q.start(t + at); q.stop(t + at + len + (x.a ?? .006) + .05); };
  const air = (at: number, len: number, peak: number, f: number, to: number, x: { q?: number; a?: number; type?: BiquadFilterType; wet?: number } = {}) => { const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = hiss(c); s.loop = true; b.type = x.type ?? "bandpass"; b.Q.value = x.q ?? 1; b.frequency.setValueAtTime(f, t + at); b.frequency.exponentialRampToValueAtTime(to, t + at + len); env(g, t + at, peak, x.a ?? .01, len); s.connect(b); b.connect(g); g.connect(o); if (x.wet) { const w = c.createGain(); w.gain.value = x.wet; g.connect(w); w.connect(r); } s.start(t + at); s.stop(t + at + len + (x.a ?? .01) + .05); };
  const boom = (at: number, peak: number, f = 92) => { tone(f, at, .9, peak, { to: 34, a: .004, wet: .3 }); air(at, .16, peak * .5, 900, 180, { type: "lowpass" }); };
  const bells = (at: number, fs: number[], peak: number, gap = .055) => fs.forEach((f, i) => { tone(f, at + i * gap, 1.5, peak, { wet: .7 }); tone(f * 2.01, at + i * gap, .7, peak * .34, { wet: .7 }); });
  const pad = (at: number, fs: number[], len: number, peak: number) => fs.forEach((f) => [-1, 1].forEach((s) => tone(f * (1 + s * .0035), at, len, peak, { type: "triangle", a: .5, wet: .9 })));
  switch (k) {
    case "tap": tone(1500, 0, .045, .13, { to: 1050 }); break;
    case "flip": air(0, .2, .5, 1400, 4200, { q: .8 }); tone(420, .07, .09, .14, { to: 300, type: "triangle" }); break;
    case "tear": air(0, .5, .55, 2600, 6200, { q: .7, a: .03 }); air(.05, .34, .36, 700, 2600, { q: 1.4 }); tone(120, .46, .5, .26, { to: 46 }); break;
    case "seal": tone(210, 0, .2, .5, { to: 90, type: "triangle" }); air(0, .06, .22, 1800, 700); tone(880, .1, .7, .1, { wet: .6 }); break;
    case "coin": bells(0, [1318, 1976], .09, .07); break;
    case "whistle": case "full": (k === "full" ? [0, .34, .68] : [0]).forEach((at, i, xs) => { const len = i === xs.length - 1 ? .62 : .22; for (let j = 0; j * .026 < len; j++) tone(j % 2 ? 2860 : 2700, at + j * .026, .034, .3, { type: "triangle", wet: .5 }); air(at, len, .12, 3000, 3000, { q: 5, wet: .4 }); }); break;
    case "peep": for (let j = 0; j * .026 < .34; j++) tone(j % 2 ? 2860 : 2700, j * .026, .034, .24, { type: "triangle", wet: .5 }); air(0, .34, .1, 3000, 3000, { q: 5, wet: .4 }); break;
    case "goal": [0, .5, 1.1, 1.8].forEach((x, i) => { air(x, 2.6, .95 - i * .2, 520 + i * 60, 760, { q: .5, a: .4, wet: .5 }); air(x + .1, 2, .5 - i * .1, 1300, 1700, { q: .8, a: .4, wet: .4 }); }); boom(0, .5, 80); break;
    case "miss": air(0, 1.7, .62, 620, 360, { q: .7, a: .16, wet: .4 }); break;
    case "prime": case "star": air(0, .9, .13, 900, 7200, { q: 1.2, a: .3, wet: .5 }); bells(.14, k === "prime" ? [784, 1175, 1568] : [698, 1047, 1397], .1); break;
    case "elite": air(0, .9, .15, 700, 6800, { q: 1.1, a: .3, wet: .5 }); boom(.16, .3); bells(.18, [587, 880, 1175, 1760], .11); break;
    case "hot": air(0, .34, .34, 260, 1500, { q: .7, a: .22 }); boom(.32, .6, 100); air(.32, 2.6, .24, 760, 300, { type: "lowpass", a: .06 }); for (let i = 0; i < 16; i++) air(.45 + i * .13 + (i % 3) * .031, .02, .09 + (i % 4) * .03, 2600 + (i % 5) * 600, 1700, { q: 2 }); pad(.34, [110, 164.8, 220], 1.6, .045); break;
    case "phenom": tone(110, 0, .74, .13, { to: 880, type: "sawtooth", a: .4 }); air(0, .74, .24, 400, 6400, { q: 1.6, a: .5 }); boom(.76, .62, 110); bells(.78, [659, 988, 1319, 1976, 2637], .09, .07); pad(.78, [164.8, 247, 329.6], 2.2, .04); break;
    case "historic": case "world": { const e = k === "historic" ? 1.75 : 1.25; tone(70, 0, .7, .4, { to: 30, a: .02, wet: .4 }); air(e / 2, .05, .4, 2400, 900, { q: 1.2, wet: .7 }); tone(150, e / 2, .12, .2, { to: 70 }); air(e - .5, .5, .14, 500, 5200, { q: 1, a: .42 }); boom(e, .66, 88); pad(e - .1, [146.8, 220, 293.7, 440], 3, .055); bells(e + .06, [587, 740, 880, 1175, 1480], .1, .11); break; }
  }
}
/** 소리 하나 — 꺼져 있으면 아무 일도 없다. */
export function play(k: Sfx): void {
  if (!soundOn() || typeof window === "undefined") return;
  try {
    if (!ctx) { const A = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext; if (!A) return; ctx = new A(); const m = ctx.createGain(), z = ctx.createDynamicsCompressor(), w = ctx.createGain(); m.gain.value = .55; z.threshold.value = -14; z.ratio.value = 5; w.gain.value = .32; room = hall(ctx); m.connect(z); room.connect(w); w.connect(z); z.connect(ctx.destination); out = m; }
    if (ctx.state === "suspended") void ctx.resume(); build(ctx, out!, room!, k, ctx.currentTime + .01);
  } catch { /* 소리를 못 내는 브라우저 — 조용히 */ }
}
