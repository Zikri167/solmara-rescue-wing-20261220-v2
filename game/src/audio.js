// SOLMARA RESCUE WING — procedural audio. Every sound is synthesised with
// WebAudio in the browser: the radial engine, slipstream wind, ring chimes,
// the supply-drop thump, camera shutter, stall horn and a soft morning pad.
// No audio files, no network. Starts on the first user gesture.

export class RescueAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.windFilter = null;
  }

  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.8;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a low-pass, pitch follows RPM.
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;
    const sub = ctx.createOscillator();
    sub.type = 'square';
    sub.frequency.value = 28;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.5;
    this.engineOsc.connect(this.engineFilter);
    sub.connect(subGain).connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
    sub.start();
    this.engineSub = sub;

    // Wind: filtered noise, louder and brighter with airspeed.
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const windSrc = ctx.createBufferSource();
    windSrc.buffer = noise;
    windSrc.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter).connect(this.windGain).connect(this.master);
    windSrc.start();
    this.noiseBuffer = noise;
  }

  update(rpm, speed, stalled) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const freq = 48 + rpm * 92;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.08);
    this.engineSub.frequency.setTargetAtTime(freq / 2, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(320 + rpm * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(0.015 + rpm * 0.075, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.16, speed * 0.0016), t, 0.15);
    this.windFilter.frequency.setTargetAtTime(480 + speed * 11, t, 0.15);
    if (stalled && (!this.lastHorn || t - this.lastHorn > 0.55)) {
      this.lastHorn = t;
      this.tone(880, 0.16, 0.05, 'square');
    }
  }

  tone(freq, dur, vol, type = 'sine', when = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const start = ctx.currentTime + when;
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(vol, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    osc.connect(gain).connect(this.master);
    osc.start(start);
    osc.stop(start + dur + 0.05);
  }

  ringChime(step = 0) {
    const base = 660 * Math.pow(1.122, step);
    this.tone(base, 0.5, 0.12, 'sine');
    this.tone(base * 1.5, 0.65, 0.09, 'sine', 0.09);
    this.tone(base * 2, 0.8, 0.06, 'triangle', 0.18);
  }

  missionFanfare() {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.55, 0.1, 'triangle', i * 0.13));
  }

  dropWhoosh() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 2;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    filter.frequency.setValueAtTime(1600, t);
    filter.frequency.exponentialRampToValueAtTime(320, t + 0.7);
    gain.gain.setValueAtTime(0.14, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);
    src.connect(filter).connect(gain).connect(this.master);
    src.start();
    src.stop(t + 0.8);
  }

  thump(soft = true) {
    this.tone(soft ? 82 : 58, 0.32, soft ? 0.16 : 0.3, 'sine');
    this.tone(soft ? 140 : 96, 0.18, 0.08, 'triangle', 0.02);
  }

  shutter() {
    this.tone(2100, 0.05, 0.08, 'square');
    this.tone(1500, 0.07, 0.07, 'square', 0.09);
    this.ringChime(2);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.8;
    return this.muted;
  }
}
