/**
 * Lush, evolving generative Brian Eno-inspired Web Audio ambient soundscape +
 * delicate tactile UI and fluid acoustics.
 *
 * Architecture:
 *  - Three-state volume control: 'off' | 'on' (100%) | 'quarter' (25%)
 *  - Procedural 5.0s stereo studio shimmer reverb (ConvolverNode) + warm ping-pong tape delay
 *  - Slowly drifting 6-chord Lydian/Maj9 harmonic progression with 6 stereo-panned warm pad voices
 *    breathing on non-repeating prime-ratio LFO cycles
 *  - Autonomous generative felt-bell / glass-harp harmonic droplets floating in stereo reverb
 *  - Subtle filtered pink-noise "warm room air" breath + deep sub-root swell
 *  - Full iOS Safari / iPhone Playback-category unlock preserved (audible even with hardware mute switch)
 */

export type SoundMode = 'off' | 'on' | 'quarter';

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
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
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

interface ChordVoicing {
  name: string;
  /** 6 pad voice frequencies (Hz) spanning warm bass to luminous upper-mid extensions */
  pad: readonly [number, number, number, number, number, number];
  /** Melodic upper-extension pool for gentle felt-bell / glass-harp droplets */
  melody: readonly number[];
  /** Warm low-sub root (Hz) */
  sub: number;
}

// Soul-calming D Lydian / D Major 9th progression (lush, open, floating, never tense)
const CHORD_PROGRESSION: ReadonlyArray<ChordVoicing> = [
  {
    name: 'Dmaj9',
    sub: 73.42, // D2
    pad: [146.83, 220.0, 277.18, 329.63, 369.99, 440.0], // D3 A3 C#4 E4 F#4 A4
    melody: [554.37, 587.33, 659.25, 739.99, 880.0, 987.77, 1174.66],
  },
  {
    name: 'Bm11',
    sub: 61.74, // B1
    pad: [123.47, 185.0, 220.0, 293.66, 329.63, 440.0], // B2 F#3 A3 D4 E4 A4
    melody: [493.88, 587.33, 659.25, 739.99, 880.0, 1108.73],
  },
  {
    name: 'Gmaj9#11',
    sub: 98.0, // G2
    pad: [146.83, 196.0, 246.94, 293.66, 369.99, 440.0], // D3 G3 B3 D4 F#4 A4
    melody: [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66],
  },
  {
    name: 'A6/9',
    sub: 82.41, // E2 (gentle open pedal)
    pad: [164.81, 220.0, 277.18, 329.63, 369.99, 493.88], // E3 A3 C#4 E4 F#4 B4
    melody: [554.37, 659.25, 739.99, 880.0, 987.77, 1108.73],
  },
  {
    name: 'F#m9',
    sub: 92.5, // F#2
    pad: [146.83, 185.0, 220.0, 277.18, 329.63, 415.3], // D3 F#3 A3 C#4 E4 G#4
    melody: [554.37, 659.25, 739.99, 830.61, 880.0, 1108.73],
  },
  {
    name: 'Em9',
    sub: 82.41, // E2
    pad: [164.81, 196.0, 246.94, 293.66, 369.99, 440.0], // E3 G3 B3 D4 F#4 A4
    melody: [493.88, 587.33, 659.25, 739.99, 880.0, 987.77],
  },
];

interface PadVoiceNode {
  oscA: OscillatorNode;
  oscB: OscillatorNode;
  gain: GainNode;
  panner: StereoPannerNode;
}

/** Procedurally generates a silky 5.0-second stereo cathedral/studio shimmer impulse response. */
function createLushReverbImpulse(ctx: AudioContext, durationSec = 5.0): AudioBuffer {
  const sr = ctx.sampleRate || 44100;
  const len = Math.floor(sr * durationSec);
  const impulse = ctx.createBuffer(2, len, sr);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    let lp2 = 0;
    // Slight deterministic stereo decorrelation via different seed offsets
    let seed = ch === 0 ? 0x13579bdf : 0x2468ace1;
    const nextRand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return (seed / 4294967296) * 2 - 1;
    };

    for (let i = 0; i < len; i++) {
      const t = i / len;
      // Smooth pre-delay & soft attack bloom (first 45ms) so reverb swells like velvet
      const attack = Math.min(1, i / (sr * 0.045));
      // Dual-stage exponential tail for deep warmth without harshness
      const decay = Math.pow(1 - t, 2.75) * 0.72 + Math.exp(-t * 6.5) * 0.28;
      const white = nextRand();
      // Progressive lowpass darkening along the tail
      const damp = 0.14 + (1 - t) * 0.28;
      lp += damp * (white - lp);
      lp2 += 0.35 * (lp - lp2);
      data[i] = lp2 * attack * decay * 0.9;
    }
  }
  return impulse;
}

/** Generates a 3-second seamless pink-noise loop for soft organic room-air texture. */
function createPinkAirBuffer(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate || 44100;
  const len = Math.floor(sr * 3.0);
  const buf = ctx.createBuffer(2, len, sr);

  for (let ch = 0; ch < 2; ch++) {
    const out = buf.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
      b6 = white * 0.115926;
      // Crossfade edges for seamless loop
      const fade = Math.min(1, i / (sr * 0.08), (len - 1 - i) / (sr * 0.08));
      out[i] = pink * fade;
    }
  }
  return buf;
}

export class AmbientAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private reverbSend: GainNode | null = null;
  private delaySend: GainNode | null = null;
  private padFilter: BiquadFilterNode | null = null;
  private subOsc: OscillatorNode | null = null;
  private padVoices: PadVoiceNode[] = [];

  private iosUnlockAudio: HTMLAudioElement | null = null;
  private silentWavUrl: string | null = null;

  private mode: SoundMode = 'off';
  private unlocked = false;
  private chordIndex = 0;
  private chapterTint = 0;

  private chordTimer: number | null = null;
  private melodyTimer: number | null = null;
  private lastMelodyNote = -1;
  private boundRecovery: (() => void) | null = null;

  constructor() {
    if (typeof document !== 'undefined') {
      this.boundRecovery = () => {
        if (!document.hidden && this.mode !== 'off') {
          this.resumeContext();
        }
      };
      document.addEventListener('visibilitychange', this.boundRecovery);
      window.addEventListener('pageshow', this.boundRecovery);
    }
  }

  getMode(): SoundMode {
    return this.mode;
  }

  isEnabled(): boolean {
    return this.mode !== 'off';
  }

  /** Three-state cycle: off -> on (100%) -> quarter (25%) -> off */
  cycleMode(): SoundMode {
    const next: SoundMode =
      this.mode === 'off' ? 'on' : this.mode === 'on' ? 'quarter' : 'off';
    this.setMode(next);
    return next;
  }

  /** Backwards-compatible toggle helper */
  toggle(): boolean {
    const next = this.cycleMode();
    return next !== 'off';
  }

  setMode(next: SoundMode): void {
    const prev = this.mode;
    this.mode = next;
    if (next === 'off') {
      this.muteInternal();
      return;
    }

    const volumeScalar = next === 'quarter' ? 0.25 : 1.0;

    // Engage iOS Playback session synchronously inside the tap event stack!
    this.engagePlaybackSession();
    this.ensureContext();
    if (!this.ctx || !this.masterGain || !this.ambientGain || !this.sfxGain) return;
    this.kickWebKitBuffer(this.ctx);

    const activate = () => {
      if (!this.ctx || !this.masterGain || !this.ambientGain || !this.sfxGain || this.mode === 'off') {
        return;
      }
      this.unlocked = true;
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setTargetAtTime(volumeScalar, now, prev === 'off' ? 0.42 : 0.14);

      this.ambientGain.gain.cancelScheduledValues(now);
      this.ambientGain.gain.setTargetAtTime(0.46, now, 0.55);

      this.sfxGain.gain.cancelScheduledValues(now);
      this.sfxGain.gain.setTargetAtTime(0.78, now, 0.04);

      this.startGenerativeSchedulers();
      this.playConfirmationChime(next === 'quarter');
    };

    this.resumeContext(activate);
  }

  private getActiveProgression(): ReadonlyArray<ChordVoicing> {
    return CHORD_PROGRESSION;
  }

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
        void playPromise.catch(() => {});
      }
    } catch {
      // Ignore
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
    if ((this.ctx.state as string) !== 'running') {
      void this.ctx.resume().then(
        () => onRunning?.(),
        () => {}
      );
    } else {
      onRunning?.();
    }
  }

  unlock(): boolean {
    if (this.mode === 'off') return false;
    this.engagePlaybackSession();
    this.ensureContext();
    if (!this.ctx || !this.masterGain || !this.ambientGain || !this.sfxGain) return false;
    this.kickWebKitBuffer(this.ctx);

    const volumeScalar = this.mode === 'quarter' ? 0.25 : 1.0;
    const applyGains = () => {
      if (!this.ctx || !this.masterGain || !this.ambientGain || !this.sfxGain || this.mode === 'off') {
        return;
      }
      if (!this.unlocked) {
        this.unlocked = true;
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setTargetAtTime(volumeScalar, now, 0.35);
        this.ambientGain.gain.cancelScheduledValues(now);
        this.ambientGain.gain.setTargetAtTime(0.46, now, 0.5);
        this.sfxGain.gain.cancelScheduledValues(now);
        this.sfxGain.gain.setTargetAtTime(0.78, now, 0.04);
        this.startGenerativeSchedulers();
      }
    };

    this.resumeContext(applyGains);
    return true;
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    ctx.onstatechange = () => {
      if (this.mode !== 'off' && (ctx.state as string) === 'interrupted') {
        void ctx.resume().catch(() => {});
      }
    };

    // Master dynamics + master volume bus (supports 0% / 25% / 100% cleanly)
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 3.2;
    comp.attack.value = 0.015;
    comp.release.value = 0.25;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    comp.connect(masterGain);
    masterGain.connect(ctx.destination);

    // 1. Lush Stereo Shimmer Reverb bus (5.0s algorithmic hall)
    const reverbSend = ctx.createGain();
    reverbSend.gain.value = 0.72;
    const convolver = ctx.createConvolver();
    convolver.buffer = createLushReverbImpulse(ctx, 5.0);
    const reverbReturn = ctx.createGain();
    reverbReturn.gain.value = 0.68;
    const reverbWarmth = ctx.createBiquadFilter();
    reverbWarmth.type = 'lowpass';
    reverbWarmth.frequency.value = 2600;
    reverbSend.connect(convolver);
    convolver.connect(reverbWarmth);
    reverbWarmth.connect(reverbReturn);
    reverbReturn.connect(comp);

    // 2. Warm Stereo Ping-Pong Tape Delay (adds spacious dimensionality to droplets & chimes)
    const delaySend = ctx.createGain();
    delaySend.gain.value = 0.42;
    const delayL = ctx.createDelay(2.0);
    const delayR = ctx.createDelay(2.0);
    delayL.delayTime.value = 0.56;
    delayR.delayTime.value = 0.84;

    const fbL = ctx.createGain();
    const fbR = ctx.createGain();
    fbL.gain.value = 0.34;
    fbR.gain.value = 0.32;

    const tapeFilterL = ctx.createBiquadFilter();
    tapeFilterL.type = 'lowpass';
    tapeFilterL.frequency.value = 1750;
    const tapeFilterR = ctx.createBiquadFilter();
    tapeFilterR.type = 'lowpass';
    tapeFilterR.frequency.value = 1550;

    const panDelayL = ctx.createStereoPanner();
    panDelayL.pan.value = -0.55;
    const panDelayR = ctx.createStereoPanner();
    panDelayR.pan.value = 0.55;

    delaySend.connect(delayL);
    delayL.connect(tapeFilterL);
    tapeFilterL.connect(panDelayL);
    panDelayL.connect(comp);
    panDelayL.connect(reverbSend);
    tapeFilterL.connect(fbL);
    fbL.connect(delayR);

    delayR.connect(tapeFilterR);
    tapeFilterR.connect(panDelayR);
    panDelayR.connect(comp);
    panDelayR.connect(reverbSend);
    tapeFilterR.connect(fbR);
    fbR.connect(delayL);

    // 3. Ambient Bed Bus
    const ambientGain = ctx.createGain();
    ambientGain.gain.value = 0.0001;
    ambientGain.connect(comp);
    ambientGain.connect(reverbSend);

    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 1080;
    padFilter.Q.value = 0.65;
    padFilter.connect(ambientGain);

    // Dual non-periodic organic filter breathing LFOs (prime-ratio periods: 13.7s & 23.3s)
    const lfoA = ctx.createOscillator();
    const lfoAGain = ctx.createGain();
    lfoA.type = 'sine';
    lfoA.frequency.value = 1 / 13.7;
    lfoAGain.gain.value = 320;
    lfoA.connect(lfoAGain);
    lfoAGain.connect(padFilter.frequency);
    lfoA.start();

    const lfoB = ctx.createOscillator();
    const lfoBGain = ctx.createGain();
    lfoB.type = 'sine';
    lfoB.frequency.value = 1 / 23.3;
    lfoBGain.gain.value = 190;
    lfoB.connect(lfoBGain);
    lfoBGain.connect(padFilter.frequency);
    lfoB.start();

    // 4. Six stereo-spread dual-oscillator warm pad voices with independent breathing envelopes
    const initChord = this.getActiveProgression()[0];
    const voiceConfig: ReadonlyArray<{
      pan: number;
      baseGain: number;
      breathPeriod: number;
      detuneCents: number;
      typeA: OscillatorType;
      typeB: OscillatorType;
    }> = [
      { pan: -0.45, baseGain: 0.14, breathPeriod: 11.3, detuneCents: -5, typeA: 'sine', typeB: 'triangle' },
      { pan: 0.42, baseGain: 0.125, breathPeriod: 14.9, detuneCents: 6, typeA: 'triangle', typeB: 'sine' },
      { pan: -0.68, baseGain: 0.11, breathPeriod: 17.3, detuneCents: -7, typeA: 'sine', typeB: 'sine' },
      { pan: 0.64, baseGain: 0.095, breathPeriod: 19.7, detuneCents: 5, typeA: 'triangle', typeB: 'sine' },
      { pan: -0.25, baseGain: 0.085, breathPeriod: 22.9, detuneCents: -4, typeA: 'sine', typeB: 'triangle' },
      { pan: 0.28, baseGain: 0.065, breathPeriod: 29.3, detuneCents: 8, typeA: 'sine', typeB: 'sine' },
    ];

    this.padVoices = voiceConfig.map((cfg, idx) => {
      const freq = initChord.pad[idx];
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      oscA.type = cfg.typeA;
      oscB.type = cfg.typeB;
      oscA.frequency.value = freq;
      oscB.frequency.value = freq;
      oscA.detune.value = cfg.detuneCents;
      oscB.detune.value = -cfg.detuneCents * 0.85;

      const vGain = ctx.createGain();
      vGain.gain.value = cfg.baseGain;

      // Independent slow swell LFO per voice so voices constantly weave in & out like Eno tape loops
      const vLfo = ctx.createOscillator();
      const vLfoDepth = ctx.createGain();
      vLfo.type = 'sine';
      vLfo.frequency.value = 1 / cfg.breathPeriod;
      vLfoDepth.gain.value = cfg.baseGain * 0.48;
      vLfo.connect(vLfoDepth);
      vLfoDepth.connect(vGain.gain);
      vLfo.start();

      const panner = ctx.createStereoPanner();
      panner.pan.value = cfg.pan;

      oscA.connect(vGain);
      oscB.connect(vGain);
      vGain.connect(panner);
      panner.connect(padFilter);

      oscA.start();
      oscB.start();

      return { oscA, oscB, gain: vGain, panner };
    });

    // 5. Deep Sub-Harmonic Breath (warm chest resonance, gently breathing every 16.5s)
    const subOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    subOsc.frequency.value = initChord.sub;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.085;
    const subLfo = ctx.createOscillator();
    const subLfoGain = ctx.createGain();
    subLfo.type = 'sine';
    subLfo.frequency.value = 1 / 16.5;
    subLfoGain.gain.value = 0.038;
    subLfo.connect(subLfoGain);
    subLfoGain.connect(subGain.gain);
    subOsc.connect(subGain);
    subGain.connect(ambientGain);
    subOsc.start();
    subLfo.start();

    // 6. Whisper-Soft Filtered Pink-Noise Room Air / Distant Ocean Breath
    const airSrc = ctx.createBufferSource();
    airSrc.buffer = createPinkAirBuffer(ctx);
    airSrc.loop = true;
    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 340;
    airFilter.Q.value = 0.9;
    const airLfo = ctx.createOscillator();
    const airLfoGain = ctx.createGain();
    airLfo.type = 'sine';
    airLfo.frequency.value = 1 / 19.1;
    airLfoGain.gain.value = 140;
    airLfo.connect(airLfoGain);
    airLfoGain.connect(airFilter.frequency);
    const airGain = ctx.createGain();
    airGain.gain.value = 0.095;
    airSrc.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(ambientGain);
    airSrc.start();
    airLfo.start();

    // 7. Dedicated SFX bus (fed subtly into reverb for organic spatial cohesion)
    const sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.78;
    sfxGain.connect(comp);
    const sfxReverbTap = ctx.createGain();
    sfxReverbTap.gain.value = 0.32;
    sfxGain.connect(sfxReverbTap);
    sfxReverbTap.connect(reverbSend);

    this.ctx = ctx;
    this.masterGain = masterGain;
    this.ambientGain = ambientGain;
    this.sfxGain = sfxGain;
    this.reverbSend = reverbSend;
    this.delaySend = delaySend;
    this.padFilter = padFilter;
    this.subOsc = subOsc;
  }

  private glideToActiveChord(timeConstant = 3.2): void {
    if (!this.ctx) return;
    const prog = this.getActiveProgression();
    const chord = prog[this.chordIndex % prog.length];
    const now = this.ctx.currentTime;

    this.padVoices.forEach((v, idx) => {
      const f = chord.pad[idx];
      v.oscA.frequency.cancelScheduledValues(now);
      v.oscB.frequency.cancelScheduledValues(now);
      v.oscA.frequency.setTargetAtTime(f, now, timeConstant + idx * 0.22);
      v.oscB.frequency.setTargetAtTime(f, now, timeConstant + idx * 0.24);
    });

    if (this.subOsc) {
      this.subOsc.frequency.cancelScheduledValues(now);
      this.subOsc.frequency.setTargetAtTime(chord.sub, now, timeConstant * 1.15);
    }
  }

  /** Plays a soft, warm felt-piano / glass-harp harmonic droplet into the stereo reverb & tape delay. */
  private triggerAmbientDroplet(): void {
    if (!this.ctx || !this.ambientGain || !this.reverbSend || !this.delaySend || this.mode === 'off') return;
    if ((this.ctx.state as string) !== 'running') return;

    const prog = this.getActiveProgression();
    const chord = prog[this.chordIndex % prog.length];
    let pickIdx = Math.floor(Math.random() * chord.melody.length);
    if (pickIdx === this.lastMelodyNote) {
      pickIdx = (pickIdx + 1 + Math.floor(Math.random() * 2)) % chord.melody.length;
    }
    this.lastMelodyNote = pickIdx;
    const freq = chord.melody[pickIdx];
    const now = this.ctx.currentTime;

    // Warm fundamental + delicate bell overtone (2x or 3x quiet)
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    osc1.type = 'sine';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);
    osc2.frequency.setValueAtTime(freq * 2.0, now);
    osc2.detune.setValueAtTime((Math.random() - 0.5) * 6, now);

    const env1 = this.ctx.createGain();
    const env2 = this.ctx.createGain();
    const dur = 3.2 + Math.random() * 2.4;
    const peak = 0.052 + Math.random() * 0.032;

    env1.gain.setValueAtTime(0.0001, now);
    env1.gain.linearRampToValueAtTime(peak, now + 0.09);
    env1.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    env2.gain.setValueAtTime(0.0001, now);
    env2.gain.linearRampToValueAtTime(peak * 0.24, now + 0.04);
    env2.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.42);

    const noteFilter = this.ctx.createBiquadFilter();
    noteFilter.type = 'lowpass';
    noteFilter.frequency.setValueAtTime(2400, now);
    noteFilter.frequency.exponentialRampToValueAtTime(620, now + dur * 0.85);

    const panner = this.ctx.createStereoPanner();
    panner.pan.value = (Math.random() * 2 - 1) * 0.72;

    osc1.connect(env1);
    osc2.connect(env2);
    env1.connect(noteFilter);
    env2.connect(noteFilter);
    noteFilter.connect(panner);
    panner.connect(this.ambientGain);
    panner.connect(this.reverbSend);
    panner.connect(this.delaySend);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.15);
    osc2.stop(now + dur + 0.15);
  }

  private startGenerativeSchedulers(): void {
    this.stopGenerativeSchedulers();

    // Advance slowly through the lush 6-chord progression every 11–16 seconds
    const scheduleNextChord = () => {
      const waitMs = 11500 + Math.random() * 4800;
      this.chordTimer = window.setTimeout(() => {
        if (this.mode === 'off') return;
        const prog = this.getActiveProgression();
        this.chordIndex = (this.chordIndex + 1) % prog.length;
        this.glideToActiveChord(3.4);
        scheduleNextChord();
      }, waitMs);
    };

    // Gently scatter floating glass-harp / felt-bell droplets every 2.2–4.8 seconds
    const scheduleNextDroplet = (initial = false) => {
      const waitMs = initial ? 900 : 2100 + Math.random() * 2800;
      this.melodyTimer = window.setTimeout(() => {
        if (this.mode === 'off') return;
        this.triggerAmbientDroplet();
        // Occasionally bloom a soft harmonic fifth dyad 380ms later
        if (Math.random() < 0.32) {
          window.setTimeout(() => {
            if (this.mode !== 'off') this.triggerAmbientDroplet();
          }, 360 + Math.random() * 280);
        }
        scheduleNextDroplet(false);
      }, waitMs);
    };

    scheduleNextChord();
    scheduleNextDroplet(true);
  }

  private stopGenerativeSchedulers(): void {
    if (this.chordTimer !== null) {
      window.clearTimeout(this.chordTimer);
      this.chordTimer = null;
    }
    if (this.melodyTimer !== null) {
      window.clearTimeout(this.melodyTimer);
      this.melodyTimer = null;
    }
  }

  private muteInternal(): void {
    this.unlocked = false;
    this.stopGenerativeSchedulers();
    this.releasePlaybackSession();
    if (!this.ctx || !this.masterGain || !this.ambientGain || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.0001, now, 0.18);
    this.ambientGain.gain.cancelScheduledValues(now);
    this.ambientGain.gain.setTargetAtTime(0.0001, now, 0.16);
    this.sfxGain.gain.cancelScheduledValues(now);
    this.sfxGain.gain.setTargetAtTime(0.0001, now, 0.04);
  }

  /** Soft crystalline harmonic confirmation when switching between 100% and 25%. */
  private playConfirmationChime(isLow: boolean): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const notes = isLow ? [587.33, 440.0] : [587.33, 880.0, 1174.66];
    notes.forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.055;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(idx === 2 ? 0.08 : 0.13, t + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      osc.connect(env);
      env.connect(this.sfxGain);
      osc.start(t);
      osc.stop(t + 0.6);
    });
  }

  /** Light glass-ceramic tactile sound accompanying UI clicks and tab selections. */
  playClick(): void {
    if (this.mode === 'off') return;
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

  /** Soft crystalline harmonic bloom + subtle chord shift when navigating between chapters. */
  chimeChapter(chapterIndex: number): void {
    this.chapterTint = chapterIndex;
    if (this.mode === 'off') return;
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;

    const prog = this.getActiveProgression();
    this.chordIndex = chapterIndex % prog.length;
    this.glideToActiveChord(2.6);

    const notes = [293.66, 329.63, 369.99, 440.0, 493.88, 587.33];
    const rootFreq = notes[chapterIndex % notes.length];
    const now = this.ctx.currentTime;

    if (this.padFilter) {
      this.padFilter.frequency.setTargetAtTime(1460, now, 0.14);
      this.padFilter.frequency.setTargetAtTime(1080 + (this.chapterTint % 3) * 85, now + 0.4, 1.1);
    }

    [rootFreq, rootFreq * 1.5, rootFreq * 2.0].forEach((freq, idx) => {
      if (!this.ctx || !this.sfxGain) return;
      const t = now + idx * 0.06;
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = idx === 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const peak = idx === 0 ? 0.16 : idx === 1 ? 0.085 : 0.05;
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(peak, t + 0.03);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 1.55);

      osc.connect(env);
      env.connect(this.sfxGain);
      if (this.delaySend) env.connect(this.delaySend);
      osc.start(t);
      osc.stop(t + 1.65);
    });
  }

  /** Effervescent underwater bubble burst sound when clicking/touching the Origin fluid scene. */
  playWaterRipple(): void {
    if (this.mode === 'off') return;
    this.unlock();
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const drops = [
      { delay: 0.0, f0: 360, f1: 880, dur: 0.11, gain: 0.15 },
      { delay: 0.055, f0: 520, f1: 1180, dur: 0.095, gain: 0.12 },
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
    if (this.mode === 'off') return;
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
    env.gain.linearRampToValueAtTime(0.12, now + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.072);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /** Warm elastic liquid-membrane hum / wobble resonance when stretching or releasing hero soap bubbles. */
  playBubbleStretch(intensity = 0.6, isRelease = false): void {
    if (this.mode === 'off') return;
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
    env.gain.linearRampToValueAtTime(0.13 * Math.max(0.4, intensity), now + 0.018);
    env.gain.exponentialRampToValueAtTime(0.0001, now + (isRelease ? 0.28 : 0.17));

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + (isRelease ? 0.3 : 0.19));
  }

  /** Soft glass-bell harmonic when brushing or flicking a stalked lollipop stamen orb. */
  playGlassChime(orbIndex = 0): void {
    if (this.mode === 'off') return;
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
    env.gain.linearRampToValueAtTime(0.1, now + 0.01);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);

    osc.connect(env);
    env.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.55);
  }

  dispose(): void {
    this.stopGenerativeSchedulers();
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
      this.masterGain = null;
      this.ambientGain = null;
      this.sfxGain = null;
      this.reverbSend = null;
      this.delaySend = null;
      this.padFilter = null;
      this.subOsc = null;
      this.padVoices = [];
    }
    this.unlocked = false;
  }
}
