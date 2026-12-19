// All sound is synthesised with WebAudio — squelches, pops, squirts, gulps and
// a couple of very unhappy vocal noises.
export class Audio {
  constructor() {
    this.ctx = null; this.volume = 0.8;
    this.squeezeNode = null;
  }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    // shared noise buffers
    const len = ctx.sampleRate * 2;
    this.white = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0); for (let i = 0; i < len; i++) w[i] = Math.random() * 2 - 1;
    this.brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const b = this.brown.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; b[i] = last * 3.5; }
    this.startAmbience();
  }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); }
  get t() { return this.ctx ? this.ctx.currentTime : 0; }

  noise(buf = this.white, loop = true) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = loop; s.playbackRate.value = 1; return s; }
  env(g, t0, a, peak, d, end = 0.0001) {
    g.gain.cancelScheduledValues(t0); g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + a); g.gain.exponentialRampToValueAtTime(end, t0 + a + d);
  }

  startAmbience() {
    const ctx = this.ctx;
    const n = this.noise(this.brown); const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = ctx.createGain(); g.gain.value = 0.035;
    n.connect(f).connect(g).connect(this.master); n.start();
    // faint fluorescent hum
    const o = ctx.createOscillator(); o.frequency.value = 120; const og = ctx.createGain(); og.gain.value = 0.004;
    o.connect(og).connect(this.master); o.start();
    this.amb = { g, og };
  }

  // continuous squelch while squeezing; call squeezeUpdate(pressure) each frame
  squeezeStart(size = 1) {
    if (!this.ctx) return; this.squeezeStop();
    const ctx = this.ctx;
    const n = this.noise(); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 9; bp.frequency.value = 380;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2200;
    const g = ctx.createGain(); g.gain.value = 0.0001;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 13; const lg = ctx.createGain(); lg.gain.value = 60;
    lfo.connect(lg).connect(bp.frequency);
    // skin creak: low resonant saw
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 55; const of = ctx.createBiquadFilter(); of.type = 'bandpass'; of.frequency.value = 240; of.Q.value = 4;
    const og = ctx.createGain(); og.gain.value = 0.0001;
    n.connect(bp).connect(lp).connect(g).connect(this.master);
    o.connect(of).connect(og).connect(this.master);
    n.start(); lfo.start(); o.start();
    this.squeezeNode = { n, bp, g, lfo, o, og, size };
  }
  squeezeUpdate(p) {
    const s = this.squeezeNode; if (!s) return;
    const t = this.t;
    s.bp.frequency.setTargetAtTime(300 + p * 900 / s.size, t, 0.05);
    s.g.gain.setTargetAtTime(0.02 + p * 0.22, t, 0.05);
    s.lfo.frequency.setTargetAtTime(9 + p * 14, t, 0.1);
    s.o.frequency.setTargetAtTime(48 + p * 40 + Math.random() * 8, t, 0.03);
    s.og.gain.setTargetAtTime(0.01 + p * p * 0.05, t, 0.05);
  }
  squeezeStop() {
    const s = this.squeezeNode; if (!s) return; this.squeezeNode = null;
    const t = this.t;
    s.g.gain.setTargetAtTime(0.0001, t, 0.03); s.og.gain.setTargetAtTime(0.0001, t, 0.03);
    s.n.stop(t + 0.2); s.lfo.stop(t + 0.2); s.o.stop(t + 0.2);
  }

  pop(size = 1) {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t;
    // wet click
    const n = this.noise(this.white, false); const hp = ctx.createBiquadFilter(); hp.type = 'bandpass'; hp.frequency.value = 1800 / Math.sqrt(size); hp.Q.value = 1.2;
    const g = ctx.createGain(); this.env(g, t, 0.002, 0.7, 0.06);
    n.connect(hp).connect(g).connect(this.master); n.start(t); n.stop(t + 0.15);
    // thump
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(190 / Math.sqrt(size), t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    const og = ctx.createGain(); this.env(og, t, 0.003, 0.55 * Math.min(1.4, 0.6 + size * 0.3), 0.16);
    o.connect(og).connect(this.master); o.start(t); o.stop(t + 0.25);
    this.squelch(0.6 * size, t + 0.03);
  }
  squelch(amount = 1, t = this.t) {
    if (!this.ctx) return; const ctx = this.ctx;
    const n = this.noise(); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 6;
    bp.frequency.setValueAtTime(1400, t); bp.frequency.exponentialRampToValueAtTime(260, t + 0.22);
    const g = ctx.createGain(); this.env(g, t, 0.01, 0.35 * Math.min(1.5, amount), 0.25);
    n.connect(bp).connect(g).connect(this.master); n.start(t); n.stop(t + 0.35);
  }
  squirt(len = 0.25) {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t;
    const n = this.noise(); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 3;
    bp.frequency.setValueAtTime(2600, t); bp.frequency.exponentialRampToValueAtTime(700, t + len);
    const g = ctx.createGain(); this.env(g, t, 0.01, 0.4, len);
    n.connect(bp).connect(g).connect(this.master); n.start(t); n.stop(t + len + 0.1);
  }
  ooze(len = 1) {
    if (!this.ctx) return; const t = this.t;
    for (let i = 0; i < Math.round(len * 7); i++) this.bubble(t + i * 0.13 + Math.random() * 0.07, 160 + Math.random() * 260, 0.12);
    this.squelch(0.5, t);
  }
  bubble(t, f, vol = 0.15) {
    const ctx = this.ctx; const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 2.2, t + 0.06);
    const g = ctx.createGain(); this.env(g, t, 0.005, vol, 0.07);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.1);
  }
  plip(vol = 0.3) { if (!this.ctx) return; this.bubble(this.t, 500 + Math.random() * 300, vol * 0.5); }
  splat(vol = 0.5) {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t;
    const n = this.noise(this.white, false); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900 + Math.random() * 600;
    const g = ctx.createGain(); this.env(g, t, 0.002, 0.18 * vol, 0.05);
    n.connect(lp).connect(g).connect(this.master); n.start(t); n.stop(t + 0.1);
  }
  collect() {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(780, t); o.frequency.exponentialRampToValueAtTime(1320, t + 0.08);
    const g = ctx.createGain(); this.env(g, t, 0.005, 0.08, 0.12);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.2);
    this.bubble(t + 0.02, 300, 0.08);
  }
  ui() {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(660, t); o.frequency.exponentialRampToValueAtTime(990, t + 0.05);
    const g = ctx.createGain(); this.env(g, t, 0.004, 0.09, 0.08);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.12);
  }
  fanfare() {
    if (!this.ctx) return; const t = this.t;
    [523, 659, 784, 1046].forEach((f, i) => {
      const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = f;
      const g = this.ctx.createGain(); this.env(g, t + i * 0.11, 0.01, 0.12, 0.45);
      o.connect(g).connect(this.master); o.start(t + i * 0.11); o.stop(t + i * 0.11 + 0.6);
    });
  }
  // pouring: returns a handle with setFlow(0..1)
  pourLoop() {
    if (!this.ctx) return { setFlow() {}, stop() {} };
    const ctx = this.ctx;
    const n = this.noise(this.brown); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 1.4;
    const g = ctx.createGain(); g.gain.value = 0.0001;
    n.connect(bp).connect(g).connect(this.master); n.start();
    let flow = 0; let timer = setInterval(() => { if (flow > 0.05 && Math.random() < flow) this.bubble(this.t, 120 + Math.random() * 220, 0.1 * flow); }, 70);
    return {
      setFlow: (f) => { flow = f; g.gain.setTargetAtTime(0.0001 + f * 0.5, this.t, 0.08); bp.frequency.setTargetAtTime(300 + f * 300, this.t, 0.1); },
      stop: () => { clearInterval(timer); g.gain.setTargetAtTime(0.0001, this.t, 0.05); n.stop(this.t + 0.3); },
    };
  }
  gulp() {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(210, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.18);
    const g = ctx.createGain(); this.env(g, t, 0.01, 0.5, 0.2);
    const n = this.noise(); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
    const ng = ctx.createGain(); this.env(ng, t, 0.01, 0.25, 0.15);
    o.connect(g).connect(this.master); n.connect(lp).connect(ng).connect(this.master);
    o.start(t); o.stop(t + 0.3); n.start(t); n.stop(t + 0.3);
  }
  // crude formant voice for "Mmm", "Bleh" etc.
  voice(kind = 'mmm', dur = 0.7, pitch = 120) {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    const formants = { mmm: [[250, 6, 1], [1000, 8, 0.05]], bleh: [[620, 5, 1], [1700, 7, 0.5], [2500, 9, 0.25]], ugh: [[500, 6, 1], [1000, 7, 0.4]], ooh: [[320, 7, 1], [800, 8, 0.3]], ahh: [[800, 5, 1], [1200, 6, 0.6], [2600, 8, 0.2]] }[kind];
    const g = ctx.createGain(); this.env(g, t, 0.05, 0.28, dur);
    o.frequency.setValueAtTime(pitch, t);
    if (kind === 'bleh') { o.frequency.linearRampToValueAtTime(pitch * 1.4, t + 0.1); o.frequency.exponentialRampToValueAtTime(pitch * 0.7, t + dur); }
    else if (kind === 'mmm') { o.frequency.linearRampToValueAtTime(pitch * 1.25, t + dur * 0.5); o.frequency.linearRampToValueAtTime(pitch * 1.1, t + dur); }
    else o.frequency.exponentialRampToValueAtTime(pitch * 0.8, t + dur);
    const vib = ctx.createOscillator(); vib.frequency.value = 5.5; const vg = ctx.createGain(); vg.gain.value = pitch * 0.03; vib.connect(vg).connect(o.frequency);
    for (const [f, q, a] of formants) {
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const fg = ctx.createGain(); fg.gain.value = a * 2.2; o.connect(bp).connect(fg).connect(g);
    }
    g.connect(this.master);
    o.start(t); vib.start(t); o.stop(t + dur + 0.2); vib.stop(t + dur + 0.2);
  }
  gag() {
    if (!this.ctx) return; const t = this.t;
    this.voice('ugh', 0.35, 150);
    setTimeout(() => this.voice('bleh', 0.6, 170), 380);
    const ctx = this.ctx; const n = this.noise(); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 2;
    const g = ctx.createGain(); this.env(g, t + 0.35, 0.02, 0.2, 0.4);
    n.connect(bp).connect(g).connect(this.master); n.start(t); n.stop(t + 1);
  }
  burp() {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(95, t); o.frequency.linearRampToValueAtTime(70, t + 0.5);
    const am = ctx.createOscillator(); am.frequency.value = 32; const amg = ctx.createGain(); amg.gain.value = 0.5; am.connect(amg);
    const g = ctx.createGain(); this.env(g, t, 0.03, 0.4, 0.55); amg.connect(g.gain);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600;
    o.connect(lp).connect(g).connect(this.master); o.start(t); am.start(t); o.stop(t + 0.7); am.stop(t + 0.7);
  }
  clink() {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t;
    [2400, 3710, 5230].forEach((f, i) => {
      const o = ctx.createOscillator(); o.frequency.value = f; const g = ctx.createGain(); this.env(g, t, 0.002, 0.06 / (i + 1), 0.6);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.7);
    });
  }
  thud() {
    if (!this.ctx) return; const ctx = this.ctx, t = this.t;
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(50, t + 0.1);
    const g = ctx.createGain(); this.env(g, t, 0.003, 0.3, 0.12); o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.2);
  }
}
