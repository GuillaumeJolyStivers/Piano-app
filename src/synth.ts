/** Petit synthé "piano" en Web Audio, pour l'accompagnement et l'écoute. */
export class Synth {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private held = new Map<number, { g: GainNode; stop: (t: number) => void }>();

  private ensure(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext();
      const comp = this.ctx.createDynamicsCompressor();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(comp).connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  /** À appeler suite à un geste utilisateur (exigence des navigateurs). */
  unlock() {
    this.ensure();
  }

  noteOn(midi: number, velocity = 90, duration?: number) {
    const ctx = this.ensure();
    this.noteOff(midi);
    const now = ctx.currentTime;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    const amp = 0.12 + (velocity / 127) * 0.2;

    const g = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(12000, freq * 8), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 2), now + 1.2);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(amp, now + 0.005);
    g.gain.exponentialRampToValueAtTime(amp * 0.35, now + 0.4);
    g.gain.exponentialRampToValueAtTime(0.0008, now + 3.5);
    filter.connect(g).connect(this.master!);

    const oscs = [
      { type: 'triangle' as OscillatorType, mult: 1, gain: 1 },
      { type: 'sine' as OscillatorType, mult: 2, gain: 0.35 },
      { type: 'sine' as OscillatorType, mult: 3, gain: 0.12 },
    ].map(({ type, mult, gain }) => {
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = type;
      o.frequency.value = freq * mult;
      og.gain.value = gain;
      o.connect(og).connect(filter);
      o.start(now);
      o.stop(now + 3.6);
      return o;
    });

    const stop = (t: number) => {
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(Math.max(0.0008, g.gain.value), t);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.25);
      oscs.forEach((o) => { try { o.stop(t + 0.3); } catch { /* déjà arrêté */ } });
    };
    this.held.set(midi, { g, stop });
    if (duration !== undefined) {
      const end = now + Math.max(0.1, duration);
      setTimeout(() => {
        const h = this.held.get(midi);
        if (h && h.g === g) { h.stop(ctx.currentTime); this.held.delete(midi); }
      }, (end - now) * 1000);
    }
  }

  noteOff(midi: number) {
    const h = this.held.get(midi);
    if (!h || !this.ctx) return;
    h.stop(this.ctx.currentTime);
    this.held.delete(midi);
  }

  allOff() {
    for (const m of [...this.held.keys()]) this.noteOff(m);
  }
}
