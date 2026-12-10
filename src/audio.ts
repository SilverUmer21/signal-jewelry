// All sounds are made in code with Web Audio: a soft metal click on a
// handoff, a ceramic tink when enamel sets, one pentatonic note per handoff,
// and a low warm tone when the stone seats.

const NOTES = [587.33, 659.26, 739.99, 880.0, 987.77, 1174.66]; // D major pentatonic

export class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  muted = false;

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AC();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 3;
      this.out = this.ctx.createGain();
      this.out.gain.value = 0.8;
      this.out.connect(comp).connect(this.ctx.destination);
      const len = Math.floor(this.ctx.sampleRate * 0.25);
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch { this.ctx = null; }
  }

  private get ok() { return !!this.ctx && !!this.out && !this.muted; }

  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private partial(freq: number, t: number, peak: number, decay: number, type: OscillatorType = 'sine') {
    const c = this.ctx!, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    this.env(g, t, peak, 0.002, decay);
    o.connect(g).connect(this.out!);
    o.start(t); o.stop(t + decay + 0.05);
  }

  /** Brass meeting brass: a short filtered tick with two inharmonic rings. */
  click(at = 0, strength = 1) {
    if (!this.ok) return;
    const c = this.ctx!, t = c.currentTime + at;
    const src = c.createBufferSource(); src.buffer = this.noise;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 3800; bp.Q.value = 1.6;
    const g = c.createGain(); this.env(g, t, 0.45 * strength, 0.001, 0.035);
    src.connect(bp).connect(g).connect(this.out!);
    src.start(t); src.stop(t + 0.06);
    this.partial(2870, t, 0.06 * strength, 0.07);
    this.partial(4410, t, 0.035 * strength, 0.05);
  }

  /** A soft bell for handoff i of the route. */
  note(i: number, at = 0, gain = 0.16, sparkle = false) {
    if (!this.ok) return;
    const c = this.ctx!, t = c.currentTime + at, f = NOTES[i % NOTES.length];
    const car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), g = c.createGain();
    car.frequency.value = f; mod.frequency.value = f * 3.5;
    mg.gain.setValueAtTime(f * 1.4, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.6);
    mod.connect(mg).connect(car.frequency);
    this.env(g, t, gain, 0.004, 1.5);
    car.connect(g).connect(this.out!);
    car.start(t); mod.start(t); car.stop(t + 1.6); mod.stop(t + 1.6);
    this.partial(f * 2, t, gain * 0.18, 0.5);
    if (sparkle) { this.partial(f * 4, t + 0.03, gain * 0.12, 0.35); this.partial(f * 5.04, t + 0.05, gain * 0.06, 0.3); }
  }

  /** Enamel settling: a small ceramic tink. */
  tink(at = 0) {
    if (!this.ok) return;
    const t = this.ctx!.currentTime + at;
    this.partial(1900, t, 0.05, 0.16);
    this.partial(1900 * 2.76, t, 0.025, 0.09);
    this.partial(1900 * 5.4, t, 0.012, 0.05);
  }

  /** Early or late tap: barely there, so it never feels like a punishment. */
  miss() {
    if (!this.ok) return;
    const c = this.ctx!, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(340, t); o.frequency.exponentialRampToValueAtTime(210, t + 0.05);
    this.env(g, t, 0.05, 0.002, 0.06);
    o.connect(g).connect(this.out!); o.start(t); o.stop(t + 0.1);
  }

  /** The spark fading at a dead end. */
  fade() {
    if (!this.ok) return;
    const c = this.ctx!, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(260, t + 0.45);
    this.env(g, t, 0.05, 0.01, 0.45);
    o.connect(g).connect(this.out!); o.start(t); o.stop(t + 0.5);
  }

  /** The stone seats: click, then a low warm tone. */
  seat(at = 0) {
    if (!this.ok) return;
    this.click(at, 1.2);
    const t = this.ctx!.currentTime + at;
    this.partial(146.83, t, 0.16, 2.2);
    this.partial(293.66, t, 0.08, 1.6);
    this.partial(440.0, t + 0.01, 0.03, 1.2);
  }

  /** Play the route back as its melody. */
  melody(flushes: boolean[], at = 0) {
    flushes.forEach((fl, i) => this.note(i, at + i * 0.23, 0.13, fl));
  }
}

export function haptic(pattern: number | number[]) {
  try { navigator.vibrate?.(pattern); } catch { /* not supported */ }
}
