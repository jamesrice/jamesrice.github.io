/**
 * Warm, clearly audible Web Audio ambient synthesizer + delicate tactile UI & fluid acoustics.
 * Unlocks cleanly on first user gesture (or explicit sound toggle) with two dedicated buses:
 *   1) ambientBus — warm mid-range harmonic pad with slow breathing LFO filter
 *   2) sfxBus     — light glass-ceramic clicks, chapter transition chimes, and underwater ripples
 */
export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private ambientGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private enabled = false;
  private unlocked = false;

  isEnabled(): boolean {
    return this.enabled;
  }

  /** Unlock Web Audio inside a user gesture when audio is enabled. */
  unlock(): boolean {
    if (!this.enabled) return false;
    this.ensureContext();
    if (!this.ctx || !this.ambientGain || !this.sfxGain) return false;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (!this.unlocked) {
      this.unlocked = true;
      const now = this.ctx.currentTime;
      this.ambientGain.gain.cancelScheduledValues(now);
      this.ambientGain.gain.setTargetAtTime(0.24, now, 0.55);
      this.sfxGain.gain.cancelScheduledValues(now);
      this.sfxGain.gain.setTargetAtTime(0.65, now, 0.05);
    }
    return true;
  }

  toggle(): boolean {
    if (this.enabled) {
      this.mute();
      return false;
    }
    this.unmute();
    return true;
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();

    // Master compressor keeps ambient + chimes silky, warm, and clipping-free on laptop speakers
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.connect(ctx.destination);

    // 1. Ambient harmonic pad bus (audible mid-range warmth + gentle LFO breathing filter)
    const ambientGain = ctx.createGain();
    ambientGain.gain.value = 0.0001;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 820;
    filter.Q.value = 0.9;

    // Slow organic filter breath LFO (0.09 Hz)
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.09;
    lfoGain.gain.value = 340;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    // Lush Dmaj9 ambient chord voiced in laptop-audible warm register (D3, A3, D4, F#4, A4 + detuned shimmer)
    const voices: Array<{ f: number; detune: number; type: OscillatorType; g: number }> = [
      { f: 146.83, detune: -4, type: 'sine', g: 0.28 },
      { f: 146.83, detune: 5, type: 'triangle', g: 0.14 },
      { f: 220.0, detune: -3, type: 'triangle', g: 0.16 },
      { f: 293.66, detune: 4, type: 'sine', g: 0.13 },
      { f: 369.99, detune: -6, type: 'sine', g: 0.085 },
      { f: 440.0, detune: 6, type: 'sine', g: 0.06 },
    ];

    voices.forEach((v) => {
      const osc = ctx.createOscillator();
      osc.type = v.type;
      osc.frequency.value = v.f;
      osc.detune.value = v.detune;
      const g = ctx.createGain();
      g.gain.value = v.g;
      osc.connect(g);
      g.connect(filter);
      osc.start();
    });

    filter.connect(ambientGain);
    ambientGain.connect(comp);

    // 2. Dedicated SFX bus for crisp clicks, chimes, and water bubbles (never buried under drone gain)
    const sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.65;
    sfxGain.connect(comp);

    this.ctx = ctx;
    this.ambientGain = ambientGain;
    this.sfxGain = sfxGain;
    this.filter = filter;
  }

  private unmute(): void {
    this.enabled = true;
    this.ensureContext();
    if (!this.ctx || !this.ambientGain || !this.sfxGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;
    const now = this.ctx.currentTime;
    this.ambientGain.gain.cancelScheduledValues(now);
    this.ambientGain.gain.setTargetAtTime(0.24, now, 0.45);
    this.sfxGain.gain.cancelScheduledValues(now);
    this.sfxGain.gain.setTargetAtTime(0.65, now, 0.04);
    this.playClick();
  }

  private mute(): void {
    this.enabled = false;
    if (!this.ctx || !this.ambientGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.ambientGain.gain.cancelScheduledValues(now);
    this.ambientGain.gain.setTargetAtTime(0.0001, now, 0.18);
    this.sfxGain.gain.cancelScheduledValues(now);
    this.sfxGain.gain.setTargetAtTime(0.0001, now, 0.05);
  }

  /** Light glass-ceramic tactile sound accompanying UI clicks and tab selections. */
  playClick(): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1180, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.045);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.14, now + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  /** Soft crystalline two-voice harmonic bloom when transitioning between scenes/chapters. */
  chimeChapter(chapterIndex: number): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;

    const notes = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33]; // D major pentatonic
    const rootFreq = notes[chapterIndex % notes.length];
    const now = this.ctx.currentTime;

    // Gentle filter swell on the ambient bed matching the scene transition
    if (this.filter) {
      this.filter.frequency.setTargetAtTime(1220, now, 0.08);
      this.filter.frequency.setTargetAtTime(780, now + 0.25, 0.7);
    }

    [rootFreq, rootFreq * 1.5].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.045);

      const peak = idx === 0 ? 0.18 : 0.075;
      env.gain.setValueAtTime(0.0001, now + idx * 0.045);
      env.gain.linearRampToValueAtTime(peak, now + idx * 0.045 + 0.025);
      env.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.045 + 1.15);

      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 1.25);
    });
  }

  /** Effervescent underwater bubble burst sound when clicking/touching the Origin fluid scene. */
  playWaterRipple(): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const drops = [
      { delay: 0.0, f0: 360, f1: 880, dur: 0.11, gain: 0.15 },
      { delay: 0.055, f0: 520, f1: 1180, dur: 0.095, gain: 0.11 },
      { delay: 0.115, f0: 440, f1: 990, dur: 0.12, gain: 0.09 },
    ];

    drops.forEach((d) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + d.delay;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(d.f0, t);
      osc.frequency.exponentialRampToValueAtTime(d.f1, t + d.dur);

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(d.gain, t + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t + d.dur + 0.03);

      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + d.dur + 0.04);
    });
  }

  /** Delicate crystalline bubble-pop chirp for the Ventures pink pearl clusters. */
  playBubblePop(pitchNorm = 0.5): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const pentatonic = [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66];
    const base = pentatonic[Math.floor(Math.max(0, Math.min(0.999, pitchNorm)) * pentatonic.length)];
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base * 0.72, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.48, now + 0.048);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.11, now + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.072);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /** Warm elastic liquid-membrane hum / wobble resonance when stretching or releasing hero soap bubbles. */
  playBubbleStretch(intensity = 0.6, isRelease = false): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'sine';
    const startF = isRelease ? 210 + intensity * 140 : 180 + intensity * 90;
    const endF = isRelease ? 146.83 : 293.66;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(endF, now + (isRelease ? 0.24 : 0.14));

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.12 * Math.max(0.4, intensity), now + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, now + (isRelease ? 0.28 : 0.17));

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + (isRelease ? 0.3 : 0.19));
  }

  /** Soft glass-bell harmonic when brushing or flicking a stalked lollipop stamen orb. */
  playGlassChime(orbIndex = 0): void {
    if (!this.enabled) return;
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const notes = [440.0, 493.88, 587.33, 659.25, 739.99, 880.0, 987.77];
    const freq = notes[Math.abs(orbIndex) % notes.length];
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.095, now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.ambientGain = null;
      this.sfxGain = null;
      this.filter = null;
    }
    this.unlocked = false;
  }
}
