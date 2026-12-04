import type { Position } from '@qa/engine';
import { NOTE_HZ, type SoundName } from './cues';

/** Loudness of each bus at full volume; the settings slider scales the master on top. */
const SFX_LEVEL = 0.55;
const MUSIC_LEVEL = 0.16;

export type AudioSettings = { sfx: boolean; music: boolean; volume: number };

type Ctx = AudioContext;

/**
 * All game sound, made with the Web Audio API (P-6.3). Nothing is downloaded: every effect is a
 * few oscillators and filtered noise, so there are no asset licences to track. Browsers only allow
 * audio after a user gesture, so the context is created on the first click or key press.
 * Without Web Audio (old browsers, jsdom in tests) every call does nothing.
 */
export class Synth {
  private ctx: Ctx | null = null;
  private master: GainNode | null = null;
  private sfxBus: GainNode | null = null;
  private musicBus: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private music: AmbientMusic | null = null;
  private settings: AudioSettings = { sfx: true, music: true, volume: 50 };

  /** Create (or resume) the audio context. Call from a user gesture. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC =
      typeof window === 'undefined'
        ? undefined
        : (window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
    if (!AC) return;
    try {
      const ctx = new AC();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 4;
      comp.connect(ctx.destination);
      this.master = ctx.createGain();
      this.master.connect(comp);
      this.sfxBus = ctx.createGain();
      this.sfxBus.connect(this.master);
      this.musicBus = ctx.createGain();
      this.musicBus.connect(this.master);
      this.noise = makeNoise(ctx);
      this.ctx = ctx;
      this.apply();
    } catch {
      this.ctx = null;
    }
  }

  get ready(): boolean {
    return this.ctx !== null;
  }

  configure(settings: AudioSettings) {
    this.settings = settings;
    this.apply();
  }

  private apply() {
    const { ctx, master, sfxBus, musicBus } = this;
    if (!ctx || !master || !sfxBus || !musicBus) return;
    const t = ctx.currentTime;
    // Perceived loudness is roughly logarithmic, so square the slider.
    const v = Math.max(0, Math.min(100, this.settings.volume)) / 100;
    master.gain.setTargetAtTime(v * v, t, 0.05);
    sfxBus.gain.setTargetAtTime(this.settings.sfx ? SFX_LEVEL : 0, t, 0.05);
    musicBus.gain.setTargetAtTime(this.settings.music ? MUSIC_LEVEL : 0, t, 0.4);
    if (this.settings.music && this.settings.volume > 0) {
      this.music ??= new AmbientMusic(ctx, musicBus);
      this.music.start();
    } else {
      this.music?.stop();
    }
  }

  /** Play one effect, `delayMs` from now. `note` picks the pitch for landing sounds. */
  play(name: SoundName, delayMs = 0, note?: Position) {
    const { ctx, sfxBus } = this;
    if (!ctx || !sfxBus || !this.settings.sfx || this.settings.volume === 0) return;
    if (ctx.state !== 'running') return;
    const t = ctx.currentTime + Math.max(0, delayMs) / 1000 + 0.01;
    const v = new Voices(ctx, sfxBus, this.noise);
    const hz = note ? NOTE_HZ[note] : 523.25;
    switch (name) {
      case 'click':
        v.tone({ t, freq: 1800, dur: 0.035, gain: 0.12, type: 'triangle', glide: 1200 });
        break;
      case 'pop':
        // An emote bubble: a quick upward blip.
        v.tone({ t, freq: 520, dur: 0.12, gain: 0.16, type: 'sine', glide: 1040 });
        break;
      case 'whoosh':
        v.noise({ t, dur: 0.32, gain: 0.22, from: 600, to: 3200, q: 1.2 });
        break;
      case 'tap':
        v.tone({ t, freq: 220, dur: 0.12, gain: 0.25, type: 'sine', glide: 160 });
        break;
      case 'land':
        // A soft thump under a bell tone at the square's own note.
        v.tone({ t, freq: 140, dur: 0.14, gain: 0.35, type: 'sine', glide: 70 });
        v.tone({ t, freq: hz, dur: 0.5, gain: 0.2, type: 'triangle' });
        v.tone({ t, freq: hz * 2, dur: 0.3, gain: 0.06, type: 'sine' });
        break;
      case 'measure':
        // A wobbling shimmer: the state is still undecided.
        for (let i = 0; i < 6; i++) {
          v.tone({
            t: t + i * 0.06,
            freq: 900 + (i % 2 ? 180 : 0) + i * 40,
            dur: 0.09,
            gain: 0.07,
            type: 'sine',
          });
        }
        v.noise({ t, dur: 0.45, gain: 0.08, from: 4000, to: 7000, q: 6 });
        break;
      case 'collapse':
        v.tone({ t, freq: hz * 2, dur: 0.06, gain: 0.18, type: 'square', glide: hz });
        v.noise({ t, dur: 0.08, gain: 0.2, from: 2500, to: 800, q: 2 });
        break;
      case 'fogIn':
        v.noise({ t, dur: 1.0, gain: 0.25, from: 300, to: 1200, q: 0.8, attack: 0.35 });
        v.tone({ t, freq: 110, dur: 1.0, gain: 0.12, type: 'sine', glide: 82, attack: 0.3 });
        v.tone({ t, freq: 165, dur: 1.0, gain: 0.06, type: 'triangle', glide: 123, attack: 0.3 });
        break;
      case 'fogOut':
        v.noise({ t, dur: 0.6, gain: 0.16, from: 1500, to: 400, q: 0.8 });
        [0, 4, 7, 12].forEach((semi, i) =>
          v.tone({ t: t + i * 0.05, freq: 523.25 * 2 ** (semi / 12), dur: 0.35, gain: 0.07 }),
        );
        break;
      case 'kickoff':
        // A referee-style whistle: high sine with a fast trill.
        v.tone({ t, freq: 2300, dur: 0.38, gain: 0.1, type: 'sine', vibrato: 28 });
        break;
      case 'dice':
        for (let i = 0; i < 9; i++) {
          v.noise({
            t: t + i * 0.11 + (i % 3) * 0.02,
            dur: 0.04,
            gain: 0.18,
            from: 3000,
            to: 1500,
            q: 3,
          });
        }
        break;
      case 'touchdown': {
        // Fanfare: a rising major arpeggio over a low hit and a cheer of noise.
        v.tone({ t, freq: 90, dur: 0.4, gain: 0.45, type: 'sine', glide: 45 });
        v.noise({ t, dur: 1.4, gain: 0.12, from: 800, to: 2400, q: 0.5, attack: 0.15 });
        const steps = [0, 4, 7, 12, 16];
        steps.forEach((semi, i) => {
          const f = 392 * 2 ** (semi / 12);
          v.tone({
            t: t + i * 0.09,
            freq: f,
            dur: 0.5,
            gain: 0.13,
            type: 'sawtooth',
            lowpass: 2400,
          });
          v.tone({ t: t + i * 0.09, freq: f * 2, dur: 0.3, gain: 0.05, type: 'sine' });
        });
        v.tone({
          t: t + 0.5,
          freq: 784,
          dur: 0.9,
          gain: 0.12,
          type: 'sawtooth',
          lowpass: 2000,
          vibrato: 6,
        });
        break;
      }
      case 'turn':
        v.tone({ t, freq: 659.25, dur: 0.18, gain: 0.12, type: 'triangle' });
        v.tone({ t: t + 0.12, freq: 987.77, dur: 0.3, gain: 0.12, type: 'triangle' });
        break;
      case 'tick':
        v.tone({ t, freq: 1200, dur: 0.05, gain: 0.12, type: 'square', lowpass: 3000 });
        break;
      case 'win':
        [0, 4, 7, 12, 7, 12, 16].forEach((semi, i) =>
          v.tone({
            t: t + i * 0.12,
            freq: 523.25 * 2 ** (semi / 12),
            dur: i === 6 ? 0.9 : 0.2,
            gain: 0.13,
            type: 'sawtooth',
            lowpass: 2600,
          }),
        );
        break;
      case 'lose':
        [7, 3, 0, -5].forEach((semi, i) =>
          v.tone({
            t: t + i * 0.22,
            freq: 392 * 2 ** (semi / 12),
            dur: i === 3 ? 0.9 : 0.3,
            gain: 0.12,
            type: 'triangle',
          }),
        );
        break;
      case 'draw':
        [0, 7, 0].forEach((semi, i) =>
          v.tone({
            t: t + i * 0.2,
            freq: 440 * 2 ** (semi / 12),
            dur: 0.3,
            gain: 0.11,
            type: 'triangle',
          }),
        );
        break;
    }
  }
}

type ToneOpts = {
  t: number;
  freq: number;
  dur: number;
  gain: number;
  type?: OscillatorType;
  /** Slide to this frequency by the end. */
  glide?: number;
  attack?: number;
  lowpass?: number;
  /** Trill rate in Hz. */
  vibrato?: number;
};

type NoiseOpts = {
  t: number;
  dur: number;
  gain: number;
  /** Band-pass sweep, Hz. */
  from: number;
  to: number;
  q: number;
  attack?: number;
};

/** Short-lived nodes for one effect; they disconnect themselves when they stop. */
class Voices {
  constructor(
    private ctx: Ctx,
    private out: AudioNode,
    private noiseBuf: AudioBuffer | null,
  ) {}

  private envelope(t: number, dur: number, peak: number, attack = 0.005): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    return g;
  }

  tone(o: ToneOpts) {
    const { ctx } = this;
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.freq, o.t);
    if (o.glide) osc.frequency.exponentialRampToValueAtTime(o.glide, o.t + o.dur);
    const env = this.envelope(o.t, o.dur, o.gain, o.attack);
    let last: AudioNode = osc;
    if (o.lowpass) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.lowpass;
      osc.connect(f);
      last = f;
    }
    last.connect(env);
    env.connect(this.out);
    let lfo: OscillatorNode | null = null;
    if (o.vibrato) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = o.vibrato;
      const depth = ctx.createGain();
      depth.gain.value = o.freq * 0.04;
      lfo.connect(depth);
      depth.connect(osc.frequency);
      lfo.start(o.t);
      lfo.stop(o.t + o.dur + 0.05);
    }
    osc.start(o.t);
    osc.stop(o.t + o.dur + 0.05);
    osc.onended = () => {
      env.disconnect();
      lfo?.disconnect();
    };
  }

  noise(o: NoiseOpts) {
    if (!this.noiseBuf) return;
    const { ctx } = this;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = o.q;
    f.frequency.setValueAtTime(o.from, o.t);
    f.frequency.exponentialRampToValueAtTime(o.to, o.t + o.dur);
    const env = this.envelope(o.t, o.dur, o.gain, o.attack);
    src.connect(f);
    f.connect(env);
    env.connect(this.out);
    src.start(o.t, Math.random() * 0.5);
    src.stop(o.t + o.dur + 0.05);
    src.onended = () => env.disconnect();
  }
}

function makeNoise(ctx: Ctx): AudioBuffer {
  const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

/** Chords of the ambient loop, as semitones above C2. All fit the pentatonic notes of the board. */
const CHORDS = [
  [12, 19, 26, 28], // C  G  D  E
  [9, 16, 24, 31], //  A  E  C  G
  [5, 12, 21, 28], //  F  C  A  E
  [7, 14, 23, 26], //  G  D  B  D
];
const CHORD_S = 8;

/**
 * Space-themed background music: a slow pad that changes chord every 8 s, with a few random
 * twinkles from the board's scale on top. Generated live, so it never repeats exactly.
 */
class AmbientMusic {
  private timer: ReturnType<typeof setInterval> | null = null;
  private next = 0;
  private chord = 0;

  constructor(
    private ctx: Ctx,
    private out: AudioNode,
  ) {}

  start() {
    if (this.timer) return;
    this.next = this.ctx.currentTime + 0.1;
    this.schedule();
    // Look ahead a little so a busy main thread never leaves a gap.
    this.timer = setInterval(() => this.schedule(), 1000);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private schedule() {
    const { ctx } = this;
    while (this.next < ctx.currentTime + 2) {
      this.pad(this.next, CHORDS[this.chord % CHORDS.length]!);
      this.twinkles(this.next);
      this.chord++;
      this.next += CHORD_S;
    }
  }

  private pad(t: number, chord: readonly number[]) {
    const { ctx } = this;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(500, t);
    filter.frequency.linearRampToValueAtTime(1100, t + CHORD_S / 2);
    filter.frequency.linearRampToValueAtTime(500, t + CHORD_S + 2);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.25, t + 2.5);
    env.gain.setValueAtTime(0.25, t + CHORD_S - 0.5);
    env.gain.linearRampToValueAtTime(0.0001, t + CHORD_S + 2.5);
    filter.connect(env);
    env.connect(this.out);
    for (const semi of chord) {
      const f = 65.41 * 2 ** (semi / 12);
      for (const detune of [-7, 7]) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.value = f;
        osc.detune.value = detune;
        osc.connect(filter);
        osc.start(t);
        osc.stop(t + CHORD_S + 2.6);
        osc.onended = () => osc.disconnect();
      }
    }
    setTimeout(() => env.disconnect(), (t - ctx.currentTime + CHORD_S + 3) * 1000);
  }

  private twinkles(t: number) {
    const notes = Object.values(NOTE_HZ);
    const count = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < count; i++) {
      const at = t + 1 + Math.random() * (CHORD_S - 2);
      const f = notes[Math.floor(Math.random() * notes.length)]! * 2;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f;
      const env = this.ctx.createGain();
      env.gain.setValueAtTime(0.0001, at);
      env.gain.exponentialRampToValueAtTime(0.18, at + 0.02);
      env.gain.exponentialRampToValueAtTime(0.0001, at + 2.2);
      osc.connect(env);
      env.connect(this.out);
      osc.start(at);
      osc.stop(at + 2.3);
      osc.onended = () => env.disconnect();
    }
  }
}

/** One synth for the whole app. */
export const synth = new Synth();
