/**
 * Warm, clearly audible Web Audio ambient synthesizer + delicate tactile UI & fluid acoustics.
 * Engineered for reliable playback on iOS Safari / iPhone (even when the hardware Ring/Silent
 * switch is enabled!) as well as desktop browsers:
 *   - Switches iOS 17+ `navigator.audioSession.type = 'playback'` inside the user tap gesture
 *   - Plays an in-memory silent WAV `<audio playsinline loop>` element synchronously on unmute
 *     to force iOS AVAudioSession into Playback category on iOS 14-18+
 *   - Handles iOS WebKit's non-standard `'interrupted'` AudioContext state + visibility recovery
 *   - Uses two dedicated buses: ambientBus (warm harmonic pad tuned for phone & laptop speakers)
 *     and sfxBus (crystalline clicks, chapter chimes, water ripples, bubble pops)
 */

// Builds a 0.5-second 8 kHz 8-bit unsigned mono silent PCM WAV (all 0x80 = true digital silence).
// Playing this via <audio playsinline loop> inside a user tap switches iOS AVAudioSession from
// Ambient (muted by the hardware Ring/Silent switch) to Playback (audible regardless of switch)
// while looping gently twice per second instead of thrashing CoreAudio with a 1-sample loop.
function createSilentWavUrl(): string {
  const sampleRate = 8000;
  const numSamples = 4000; // 0.5s
  const buffer = new ArrayBuffer(44 + numSamples);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true); // byte rate (8-bit mono)
  view.setUint16(32, 1, true); // block align
  view.setUint16(34, 8, true); // 8 bits per sample
  writeStr(36, 'data');
  view.setUint32(40, numSamples, true);
  new Uint8Array(buffer, 44).fill(0x80);
  return URL.createObjectURL(new Blob([buffer], { type: 'audio/wav' }));
}

interface NavigatorWithAudioSession extends Navigator {
  audioSession?: {
    type: 'auto' | 'playback' | 'transient' | 'transient-solo' | 'ambient' | 'play-and-record';
  };
}

export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private ambientGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private filter: BiquadFilterNode | null = null;
  private iosUnlockAudio: HTMLAudioElement | null = null;
  private silentWavUrl: string | null = null;
  private enabled = false;
  private unlocked = false;
  private boundRecovery: (() => void) | null = null;

  constructor() {
    if (typeof document !== 'undefined') {
      this.boundRecovery = () => {
        if (!document.hidden && this.enabled) {
          this.resumeContext();
        }
      };
      document.addEventListener('visibilitychange', this.boundRecovery);
      window.addEventListener('pageshow', this.boundRecovery);
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /** Request iOS Playback audio session category so audio works even if hardware Silent switch is on. */
  private engagePlaybackSession(): void {
    try {
      const nav = navigator as NavigatorWithAudioSession;
      if (nav.audioSession && nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Ignore on browsers without Web Audio Session API
    }

    try {
      if (!this.iosUnlockAudio) {
        if (!this.silentWavUrl) {
          this.silentWavUrl = createSilentWavUrl();
        }
        const el = document.createElement('audio');
        el.setAttribute('playsinline', '');
        el.setAttribute('webkit-playsinline', '');
        el.setAttribute('x-webkit-airplay', 'deny');
        el.loop = true;
        el.preload = 'auto';
        el.volume = 0.01;
        el.src = this.silentWavUrl;
        this.iosUnlockAudio = el;
      }
      const playPromise = this.iosUnlockAudio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        void playPromise.catch(() => {
          // Silently ignore if called outside a direct user gesture
        });
      }
    } catch {
      // Ignore if Audio element creation fails
    }
  }

  private releasePlaybackSession(): void {
    if (this.iosUnlockAudio) {
      try {
        this.iosUnlockAudio.pause();
      } catch {
        // Ignore
      }
    }
  }

  /** Plays a 1-sample silent buffer synchronously to force WebKit AudioContext unlock inside a tap. */
  private kickWebKitBuffer(ctx: AudioContext): void {
    try {
      const buffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // Ignore
    }
  }

  private resumeContext(onRunning?: () => void): void {
    if (!this.ctx) return;
    // Note: iOS Safari can enter non-standard `'interrupted'` state (not just `'suspended'`),
    // so check `!== 'running'` rather than `=== 'suspended'`.
    if ((this.ctx.state as string) !== 'running') {
      void this.ctx.resume().then(
        () => {
          onRunning?.();
        },
        () => {
          // Ignore resume errors outside gesture
        }
      );
    } else {
      onRunning?.();
    }
  }

  /** Unlock Web Audio inside a user gesture when audio is enabled. */
  unlock(): boolean {
    if (!this.enabled) return false;
    this.engagePlaybackSession();
    this.ensureContext();
    if (!this.ctx || !this.ambientGain || !this.sfxGain) return false;
    this.kickWebKitBuffer(this.ctx);

    const applyGains = () => {
      if (!this.ctx || !this.ambientGain || !this.sfxGain || !this.enabled) return;
      if (!this.unlocked) {
        this.unlocked = true;
        const now = this.ctx.currentTime;
        this.ambientGain.gain.cancelScheduledValues(now);
        this.ambientGain.gain.setTargetAtTime(0.32, now, 0.45);
        this.sfxGain.gain.cancelScheduledValues(now);
        this.sfxGain.gain.setTargetAtTime(0.82, now, 0.04);
      }
    };

    this.resumeContext(applyGains);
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

    // Auto-recover if iOS Safari interrupts and later resumes the audio session
    ctx.onstatechange = () => {
      if (this.enabled && (ctx.state as string) === 'interrupted') {
        void ctx.resume().catch(() => {});
      }
    };

    // Master compressor keeps ambient + chimes silky, warm, and clearly audible on iPhone & laptop speakers
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 16;
    comp.ratio.value = 4;
    comp.connect(ctx.destination);

    // 1. Ambient harmonic pad bus (voiced with warm mid & upper-mid harmonics audible on iPhone micro-speakers)
    const ambientGain = ctx.createGain();
    ambientGain.gain.value = 0.0001;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1040;
    filter.Q.value = 0.85;

    // Slow organic filter breath LFO (0.09 Hz)
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.value = 0.09;
    lfoGain.gain.value = 380;
    lfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    lfo.start();

    // Lush Dmaj9 ambient chord voiced cleanly above iPhone 250 Hz speaker roll-off
    const voices: Array<{ f: number; detune: number; type: OscillatorType; g: number }> = [
      { f: 146.83, detune: -4, type: 'sine', g: 0.22 },
      { f: 220.0, detune: -3, type: 'triangle', g: 0.19 },
      { f: 293.66, detune: 4, type: 'triangle', g: 0.18 },
      { f: 369.99, detune: -5, type: 'sine', g: 0.14 },
      { f: 440.0, detune: 6, type: 'sine', g: 0.12 },
      { f: 587.33, detune: -4, type: 'sine', g: 0.075 },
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

    // 2. Dedicated SFX bus for crisp clicks, chimes, and water bubbles
    const sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.82;
    sfxGain.connect(comp);

    this.ctx = ctx;
    this.ambientGain = ambientGain;
    this.sfxGain = sfxGain;
    this.filter = filter;
  }

  private unmute(): void {
    this.enabled = true;
    // Engage iOS Playback session synchronously inside the tap event stack!
    this.engagePlaybackSession();
    this.ensureContext();
    if (!this.ctx || !this.ambientGain || !this.sfxGain) return;
    this.kickWebKitBuffer(this.ctx);

    const activate = () => {
      if (!this.ctx || !this.ambientGain || !this.sfxGain || !this.enabled) return;
      this.unlocked = true;
      const now = this.ctx.currentTime;
      this.ambientGain.gain.cancelScheduledValues(now);
      this.ambientGain.gain.setTargetAtTime(0.32, now, 0.35);
      this.sfxGain.gain.cancelScheduledValues(now);
      this.sfxGain.gain.setTargetAtTime(0.82, now, 0.03);
      this.playConfirmationChime();
    };

    this.resumeContext(activate);
  }

  private mute(): void {
    this.enabled = false;
    this.unlocked = false;
    this.releasePlaybackSession();
    if (!this.ctx || !this.ambientGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.ambientGain.gain.cancelScheduledValues(now);
    this.ambientGain.gain.setTargetAtTime(0.0001, now, 0.16);
    this.sfxGain.gain.cancelScheduledValues(now);
    this.sfxGain.gain.setTargetAtTime(0.0001, now, 0.04);
  }

  /** Immediate crystalline two-tone confirmation chirp when toggling Sound On (audible on phone speakers). */
  private playConfirmationChime(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    [587.33, 880.0].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.05;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.16, t + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.35);
    });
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
    env.gain.linearRampToValueAtTime(0.16, now + 0.006);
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

    const notes = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33];
    const rootFreq = notes[chapterIndex % notes.length];
    const now = this.ctx.currentTime;

    if (this.filter) {
      this.filter.frequency.setTargetAtTime(1380, now, 0.08);
      this.filter.frequency.setTargetAtTime(1020, now + 0.25, 0.7);
    }

    [rootFreq, rootFreq * 1.5].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + idx * 0.045);

      const peak = idx === 0 ? 0.2 : 0.09;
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
      { delay: 0.0, f0: 360, f1: 880, dur: 0.11, gain: 0.17 },
      { delay: 0.055, f0: 520, f1: 1180, dur: 0.095, gain: 0.13 },
      { delay: 0.115, f0: 440, f1: 990, dur: 0.12, gain: 0.1 },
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
    env.gain.linearRampToValueAtTime(0.13, now + 0.006);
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
    env.gain.linearRampToValueAtTime(0.14 * Math.max(0.4, intensity), now + 0.018);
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
    env.gain.linearRampToValueAtTime(0.11, now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.45);
  }

  dispose(): void {
    if (this.boundRecovery && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.boundRecovery);
      window.removeEventListener('pageshow', this.boundRecovery);
      this.boundRecovery = null;
    }
    this.releasePlaybackSession();
    this.iosUnlockAudio = null;
    if (this.silentWavUrl) {
      URL.revokeObjectURL(this.silentWavUrl);
      this.silentWavUrl = null;
    }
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
