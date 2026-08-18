// Procedural audio — everything synthesized with Web Audio (no asset files).
export class Audio {
  constructor() {
    this.ready = false;
    this.muted = false;
    this._bumpAt = 0;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.42;
      this.comp = this.ctx.createDynamicsCompressor();
      this.master.connect(this.comp).connect(this.ctx.destination);
      this._makeNoise();
      // resume on first user gesture (autoplay policy)
      const kick = () => { this.resume(); };
      window.addEventListener('pointerdown', kick);
      window.addEventListener('keydown', kick);
      // stop all sound when the tab is hidden, and tear down on unload
      document.addEventListener('visibilitychange', () => {
        if (!this.ctx) return;
        if (document.hidden) this.ctx.suspend();
        else if (!this.muted && this.ready) this.ctx.resume();
      });
      const shutdown = () => this.dispose();
      window.addEventListener('pagehide', shutdown);
      window.addEventListener('beforeunload', shutdown);
      window.addEventListener('unload', shutdown);
    } catch (e) {
      this.ctx = null;
    }
  }

  dispose() {
    if (!this.ctx) return;
    try { this.ctx.close(); } catch (e) { /* already closed */ }
    this.ctx = null;
    this.ready = false;
  }

  _makeNoise() {
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
  }

  resume() {
    if (!this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.ready = true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.42, this.ctx.currentTime, 0.05);
    return this.muted;
  }

  // ---- primitives -----------------------------------------------------
  _now() { return this.ctx.currentTime; }

  blip(freq, dur, type = 'sine', gain = 0.2, sweepTo = null, delay = 0) {
    if (!this.ctx) return;
    const t = this._now() + delay;
    const o = this.ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (sweepTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, sweepTo), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.03);
  }

  noise(dur, filterType, filterFreq, gain = 0.25, delay = 0, sweepTo = null) {
    if (!this.ctx) return;
    const t = this._now() + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType; f.frequency.setValueAtTime(filterFreq, t);
    if (sweepTo) f.frequency.exponentialRampToValueAtTime(Math.max(20, sweepTo), t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t); src.stop(t + dur + 0.02);
  }

  // ---- engine (continuous, tracks speed) — clean, restrained ----------
  startEngine() {
    if (!this.ctx || this.engine) return;
    const t = this._now();
    // low warm hum: a filtered saw + a smooth sine sub for body (no harsh/buzzy tops)
    const o1 = this.ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 42;
    const o2 = this.ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 21;
    const filt = this.ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 380; filt.Q.value = 0.5;
    const g = this.ctx.createGain(); g.gain.value = 0.0;
    o1.connect(filt); o2.connect(filt); filt.connect(g).connect(this.master);
    o1.start(t); o2.start(t);

    // very subtle tyre/wind rush
    const wsrc = this.ctx.createBufferSource(); wsrc.buffer = this.noiseBuf; wsrc.loop = true;
    const wf = this.ctx.createBiquadFilter(); wf.type = 'lowpass'; wf.frequency.value = 800; wf.Q.value = 0.4;
    const wg = this.ctx.createGain(); wg.gain.value = 0;
    wsrc.connect(wf).connect(wg).connect(this.master); wsrc.start(t);

    this.engine = { o1, o2, filt, g, wf, wg };
  }

  setEngine(speed01, boosting, throttle) {
    if (!this.engine) return;
    const t = this._now();
    const s = Math.min(1, Math.max(0, speed01));
    const freq = 42 + s * 150;                       // gentle rev, still maps to speed
    this.engine.o1.frequency.setTargetAtTime(freq, t, 0.06);
    this.engine.o2.frequency.setTargetAtTime(freq * 0.5, t, 0.06);
    this.engine.filt.frequency.setTargetAtTime(360 + s * 1600 + (boosting ? 700 : 0), t, 0.08);
    const vol = 0.045 + throttle * 0.04 + s * 0.045 + (boosting ? 0.03 : 0);   // soft, ~0.16 max
    this.engine.g.gain.setTargetAtTime(vol, t, 0.06);
    this.engine.wf.frequency.setTargetAtTime(500 + s * 1400, t, 0.12);
    this.engine.wg.gain.setTargetAtTime(s * s * 0.025, t, 0.12);
  }

  stopEngine() {
    if (!this.engine) return;
    const t = this._now();
    this.engine.g.gain.setTargetAtTime(0.0001, t, 0.2);
    this.engine.wg.gain.setTargetAtTime(0.0001, t, 0.2);
  }

  // Rain ambience intentionally disabled (was distracting). Kept as a no-op
  // so callers don't need to change; visual rain is unaffected.
  setRain() { /* no rain audio */ }

  thunder() {
    this.noise(1.4, 'lowpass', 500, 0.32, 0, 120);
    this.blip(64, 1.0, 'sine', 0.22, 34);
  }

  // ---- one-shot events ------------------------------------------------
  fire(key) {
    switch (key) {
      case 'SURGE': this.noise(0.5, 'highpass', 500, 0.14, 0, 1800); this.blip(200, 0.45, 'sawtooth', 0.12, 900); break;
      case 'SEEKER': this.blip(880, 0.16, 'triangle', 0.13, 1500); this.blip(1300, 0.08, 'triangle', 0.09, null, 0.16); break;
      case 'BOLT': this.noise(0.55, 'lowpass', 420, 0.22); this.blip(72, 0.5, 'sine', 0.18, 40); break;
      case 'PULSE': this.blip(130, 0.5, 'sine', 0.22, 38); this.noise(0.4, 'bandpass', 300, 0.16); break;
      case 'TRAP': this.blip(420, 0.09, 'triangle', 0.12, 260); break;
      case 'GUARD': [440, 660, 880].forEach((f, i) => this.blip(f, 0.18, 'triangle', 0.12, null, i * 0.06)); break;
      case 'MEND': [523, 659, 784, 1047].forEach((f, i) => this.blip(f, 0.2, 'sine', 0.12, null, i * 0.07)); break;
    }
  }

  explode() { this.noise(0.4, 'lowpass', 800, 0.3); this.blip(90, 0.35, 'sine', 0.2, 40); }
  hit() { this.noise(0.26, 'lowpass', 520, 0.3); this.blip(150, 0.2, 'sawtooth', 0.16, 60); }
  pickup() { this.blip(660, 0.08, 'triangle', 0.1, null); this.blip(990, 0.1, 'triangle', 0.1, null, 0.07); }

  bump() {
    const now = performance.now();
    if (now - this._bumpAt < 120) return;
    this._bumpAt = now;
    this.noise(0.12, 'lowpass', 320, 0.16);
  }

  countdown(word) {
    if (word === 'GO!') { this.blip(880, 0.5, 'triangle', 0.16, 1200); this.blip(440, 0.5, 'sine', 0.12); }
    else this.blip(560, 0.16, 'triangle', 0.14);
  }

  finish(win) {
    const seq = win ? [523, 659, 784, 1047, 1319] : [523, 494, 440, 392];
    seq.forEach((f, i) => this.blip(f, 0.3, win ? 'square' : 'triangle', 0.16, null, i * 0.12));
  }
}
