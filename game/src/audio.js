/**
 * audio.js — all sounds are WebAudio oscillators/noise, no audio files.
 * Everything is guarded: if the browser has no AudioContext, calls no-op.
 */
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      // Engine: two detuned saws through a lowpass, pitch follows speed.
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      const filt = this.ctx.createBiquadFilter();
      filt.type = "lowpass";
      filt.frequency.value = 900;
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = "sawtooth";
      this.engineOsc.frequency.value = 60;
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = "square";
      this.engineOsc2.frequency.value = 30;
      const g2 = this.ctx.createGain();
      g2.gain.value = 0.4;
      this.engineOsc.connect(filt);
      this.engineOsc2.connect(g2);
      g2.connect(filt);
      filt.connect(this.engineGain);
      this.engineGain.connect(this.ctx.destination);
      this.engineOsc.start();
      this.engineOsc2.start();
    } catch {
      this.ctx = null;
    }
  }

  setEngine(ratio, on) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(on ? 0.045 : 0, t, 0.1);
    const f = 55 + ratio * 175;
    this.engineOsc.frequency.setTargetAtTime(f, t, 0.08);
    this.engineOsc2.frequency.setTargetAtTime(f * 0.5, t, 0.08);
  }

  blip(freq, dur, type = "sine", vol = 0.16) {
    if (!this.ctx || this.muted) return;
    try {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(vol, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start();
      o.stop(this.ctx.currentTime + dur);
    } catch {
      /* ignore */
    }
  }

  count(final) {
    this.blip(final ? 880 : 440, final ? 0.35 : 0.16, "square", 0.12);
  }

  chime() {
    this.blip(660, 0.1);
    setTimeout(() => this.blip(990, 0.16), 70);
  }

  nitro() {
    if (!this.ctx || this.muted) return;
    try {
      const len = this.ctx.sampleRate * 0.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filt = this.ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.setValueAtTime(500, this.ctx.currentTime);
      filt.frequency.exponentialRampToValueAtTime(3200, this.ctx.currentTime + 0.4);
      const g = this.ctx.createGain();
      g.gain.value = 0.25;
      src.connect(filt);
      filt.connect(g);
      g.connect(this.ctx.destination);
      src.start();
    } catch {
      /* ignore */
    }
  }

  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) =>
      setTimeout(() => this.blip(f, 0.22, "triangle", 0.18), i * 130),
    );
  }

  /** Dull thud for car-to-car contact. */
  thud() {
    if (!this.ctx || this.muted) return;
    try {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(140, this.ctx.currentTime);
      o.frequency.exponentialRampToValueAtTime(55, this.ctx.currentTime + 0.12);
      g.gain.setValueAtTime(0.3, this.ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.14);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.start();
      o.stop(this.ctx.currentTime + 0.15);
    } catch {
      /* ignore */
    }
  }

  /** Bright two-note pickup for a coin. */
  coin() {
    this.blip(988, 0.08, "sine", 0.14);
    setTimeout(() => this.blip(1319, 0.12, "sine", 0.14), 60);
  }

  /** Slippery slide sting for oil. */
  slip() {
    this.blip(220, 0.25, "sawtooth", 0.08);
  }
}
