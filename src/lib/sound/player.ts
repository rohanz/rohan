// Plays the site's sounds in the browser. Everything is made live from code:
// hits and tinkly notes are rendered to a short buffer and played once; a pad
// is a handful of oscillators. This module is only downloaded when a visitor
// turns sound on (scripts/swiss/sound.ts), so it costs nobody else anything.
import { hits, type HitName } from './hits';
import { rapidGain, render, type Feel } from './render';
import { renderBloom, renderFold, renderGlide, renderTinkle, reverbTail } from './tones';

let context: AudioContext | undefined;
let output: GainNode | undefined; // everything plays into this; setAudible fades it
let reverb: AudioNode | undefined;
let reverbRoom: AudioBuffer | undefined;
let plays = 0;
let lastRapid = -Infinity;
const nextSeed = () => (plays++ * 7919 + Math.random() * 1e9) | 0;

/**
 * Gives the player its AudioContext. The caller makes it inside a click or key
 * handler (scripts/swiss/sound.ts): browsers only let audio start from a user
 * gesture, and this module arrives by a dynamic import, after the gesture.
 */
export function useContext(ctx: AudioContext): void {
  if (context) return;
  context = ctx;
  output = ctx.createGain();
  // Made now, in a quiet moment, so the first ripple note does not have to make it in the middle of a scroll.
  setTimeout(() => room(ctx), 0);
}

// Everything now sounding, as a way to cut each one dead. Used only when the whole page goes silent (below).
const voices = new Set<() => void>();
let audible = true;
let silence: ReturnType<typeof setTimeout> | undefined;
/**
 * Fades everything in or out within a tenth of a second: for the sound switch,
 * and for a tab or window the visitor has left. Once the fade is over, whatever
 * was still sounding is stopped for good and the context is suspended, so a
 * muted or backgrounded page does no audio work and lets the device's audio
 * output sleep. Stopping first matters: a suspended context freezes its clock,
 * and a pad or reverb tail left in it would carry on from where it froze when
 * sound came back.
 *
 * While sound is on and the visitor is here, the context is left running
 * between sounds on purpose: resuming takes a moment, and a hover click that
 * waits for it arrives late. A reviewer asked for a suspend whenever nothing
 * is sounding; that was weighed and turned down for this reason.
 */
export function setAudible(now: boolean): void {
  if (now === audible) return;
  audible = now;
  clearTimeout(silence); // only the latest change may suspend, and only after its own whole fade
  if (!context || !output) return;
  output.gain.setTargetAtTime(now ? 1 : 0, context.currentTime, 0.03);
  if (now) void context.resume();
  else {
    silence = setTimeout(() => {
      voices.forEach((cut) => cut());
      voices.clear();
      reverb?.disconnect(); // and its tail with it: the next reverberant sound makes a fresh one
      reverb = undefined;
      // A moment more before sleeping, so the audio thread carries the stops out: asked for and then frozen at
      // once, they would only happen when sound came back.
      silence = setTimeout(() => void context?.suspend(), 100);
    }, 200);
  }
}

let wired = false;
function ready(): AudioContext {
  if (!context) useContext(new AudioContext());
  if (!wired) {
    wired = true;
    // A limiter, as a safety net for many sounds landing at once. Single
    // sounds stay under its threshold and pass through untouched.
    const limiter = context!.createDynamicsCompressor();
    limiter.threshold.value = -4;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.06;
    limiter.connect(context!.destination);
    output!.connect(limiter);
  }
  // A context can also start out suspended, if the browser did not count the gesture it was made in.
  if (audible && context!.state === 'suspended') void context!.resume();
  return context!;
}

// The shared reverb, made on first use: a convolver whose "room" is two
// seconds of dying noise. Left and right get different noise, which is what
// makes the tail sound wide.
function reverbInput(ctx: AudioContext): AudioNode {
  if (!reverb) {
    const convolver = ctx.createConvolver();
    convolver.buffer = room(ctx);
    convolver.connect(output!);
    reverb = convolver;
  }
  return reverb;
}

// The reverb's "room": two seconds of generated tail. Made once and kept, since it is the one costly thing here
// (about 230,000 samples of noise).
function room(ctx: AudioContext): AudioBuffer {
  if (!reverbRoom) {
    reverbRoom = ctx.createBuffer(2, Math.round(2.4 * ctx.sampleRate), ctx.sampleRate);
    reverbRoom.getChannelData(0).set(reverbTail(2.4, 11, ctx.sampleRate));
    reverbRoom.getChannelData(1).set(reverbTail(2.4, 12, ctx.sampleRate));
  }
  return reverbRoom;
}

// One source node per sound, released when it ends. `wet` (0 to 1) is how much is also sent to the reverb.
function playSamples(ctx: AudioContext, samples: Float32Array, wet = 0): void {
  const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
  buffer.getChannelData(0).set(samples);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(output!);
  let send: GainNode | undefined;
  if (wet > 0) {
    send = ctx.createGain();
    send.gain.value = wet;
    source.connect(send).connect(reverbInput(ctx));
  }
  const release = () => {
    voices.delete(cut);
    source.disconnect();
    send?.disconnect();
  };
  const cut = () => {
    source.onended = null;
    source.stop();
    release();
  };
  voices.add(cut);
  source.onended = release;
  source.start();
}

/** Plays one hit. Every call sounds slightly different. */
export function play(name: HitName, feel: Feel, gain = 1): void {
  const ctx = ready();
  const samples = render(hits[name], feel, nextSeed(), ctx.sampleRate);
  if (gain !== 1) for (let i = 0; i < samples.length; i++) samples[i] *= gain;
  playSamples(ctx, samples);
}

/**
 * Plays a hit that follows a fast gesture (the pointer sweeping across a row
 * of links). Hits that come too close together are dropped or turned down, so
 * speed never adds loudness.
 */
export function playRapid(name: HitName, feel: Feel): void {
  const now = performance.now();
  const gain = rapidGain(now - lastRapid);
  if (gain === 0) return;
  lastRapid = now;
  play(name, feel, gain);
}

/** Plays one tinkly note at `hz`, in reverb. See renderTinkle for intensity and tone. */
export function playTinkle(hz: number, intensity: number, tone: number, wet: number): void {
  const ctx = ready();
  playSamples(ctx, renderTinkle(hz, intensity, nextSeed(), ctx.sampleRate, tone), wet);
}

/** Plays the fold (see renderFold) on the chord `notes`. */
export function playFold(notes: number[], seconds: number, level: number): void {
  const ctx = ready();
  playSamples(ctx, renderFold(notes, seconds, level, ctx.sampleRate));
}

/** Plays the bloom (see renderBloom) on the chord `notes`. */
export function playBloom(notes: number[], seconds: number, level: number): void {
  const ctx = ready();
  playSamples(ctx, renderBloom(notes, seconds, level, ctx.sampleRate));
}

/** Plays one tone sliding from `from` to `to` Hz. */
export function playGlide(from: number, to: number, seconds: number, level: number): void {
  const ctx = ready();
  playSamples(ctx, renderGlide(from, to, seconds, level, ctx.sampleRate));
}

export type PlayingPad = {
  setLevel(level: number): void;
  /** Fades out in under a second and frees everything. */
  stop(): void;
};

/** A pad can never be set louder than this, whatever it is asked for: it sits under everything else. */
export const PAD_MAX_LEVEL = 0.12;

/**
 * Starts a pad: a held chord (`notes`, in Hz) of soft sine tones. Each note
 * has a twin a fraction of a hertz away, so the pair slowly beats, and each
 * swells and sinks at its own slow rate while the brightness breathes: no two
 * rates match, so it never audibly repeats. It fades in within about a third
 * of a second, and setLevel is quick, so a level driven by scroll keeps up.
 */
export function startPad(notes: number[], level: number): PlayingPad {
  const ctx = ready();
  const sources: OscillatorNode[] = [];
  const nodes: AudioNode[] = [];
  const osc = (f: number) => {
    const o = ctx.createOscillator();
    o.frequency.value = f;
    o.start();
    sources.push(o);
    return o;
  };
  const gainNode = (value: number) => {
    const g = ctx.createGain();
    g.gain.value = value;
    nodes.push(g);
    return g;
  };
  const CUTOFF = 1400; // the low-pass the chord's brightness breathes around, in Hz

  const master = gainNode(0);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = CUTOFF;
  nodes.push(filter);
  filter.connect(master).connect(output!);
  osc(0.05).connect(gainNode(CUTOFF * 0.35)).connect(filter.frequency); // one breath every twenty seconds

  const share = 1 / notes.length;
  notes.forEach((f, i) => {
    const note = gainNode(share);
    note.connect(filter);
    osc(f).connect(note);
    osc(f * 1.003).connect(note); // the near-twin that makes the slow drift
    osc(0.05 + 0.019 * (i + 1)).connect(gainNode(share * 0.35)).connect(note.gain); // 8 to 20 seconds a cycle
  });

  const capped = (l: number) => Math.min(PAD_MAX_LEVEL, Math.max(0, l));
  master.gain.setTargetAtTime(capped(level), ctx.currentTime, 0.1);

  let done = false;
  const release = () => {
    voices.delete(cut);
    sources.forEach((s) => s.disconnect());
    nodes.forEach((n) => n.disconnect());
  };
  const cut = () => {
    done = true;
    sources.forEach((s) => { s.onended = null; s.stop(); });
    release();
  };
  voices.add(cut);

  return {
    setLevel(l) {
      if (!done) master.gain.setTargetAtTime(capped(l), ctx.currentTime, 0.06);
    },
    stop() {
      if (done) return;
      done = true;
      const t = ctx.currentTime;
      // A short release (Rohan found a three second one far too long).
      master.gain.setTargetAtTime(0, t, 0.12);
      sources.forEach((s) => s.stop(t + 0.9));
      sources[0].onended = release;
    },
  };
}
