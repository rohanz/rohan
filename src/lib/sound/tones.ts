// Pure sample rendering for the site's pitched, ringing sounds: the tinkly
// note a ripple ring plucks, the page-change sounds (fold, bloom, glide), and
// the tail of the reverb. No browser APIs here, so each can be rendered and
// measured in a unit test.
import { seeded } from './render';

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * Adds one ringing tone that starts at `at` seconds and dies away to -60 dB in
 * `t60` seconds. Computed with a two-multiply recurrence, not Math.sin, so it
 * costs almost nothing.
 */
function ring(out: Float32Array, at: number, f: number, t60: number, g: number, sr: number, attack: number) {
  if (f >= sr * 0.45 || t60 <= 0) return;
  const w = (2 * Math.PI * f) / sr;
  const r = Math.pow(10, -3 / (t60 * sr));
  const a1 = 2 * r * Math.cos(w);
  const a2 = -r * r;
  let y1 = 0;
  let y2 = -Math.sin(w); // makes the output a sine of height about 1 starting from 0
  const start = Math.round(at * sr);
  const end = Math.min(out.length, start + Math.ceil(t60 * sr));
  const ramp = Math.max(1, attack * sr); // a short fade-in so a tone never starts with a tick
  for (let n = start; n < end; n++) {
    const y = a1 * y1 + a2 * y2;
    y2 = y1;
    y1 = y;
    out[n] += y * g * Math.min(1, (n - start) / ramp);
  }
}

/** Scales to a peak of `level` and fades both ends (times in seconds), so the last sample is exactly 0. */
function shape(out: Float32Array, level: number, fadeIn: number, fadeOut: number, sr: number): Float32Array {
  let top = 0;
  for (const s of out) top = Math.max(top, Math.abs(s));
  const scale = level / (top || 1);
  const a = Math.min(out.length, Math.round(fadeIn * sr));
  const b = Math.min(out.length, Math.round(fadeOut * sr));
  for (let i = 0; i < out.length; i++) out[i] *= scale;
  for (let i = 0; i < a; i++) out[i] *= i / a;
  for (let i = 0; i < b; i++) out[out.length - 1 - i] *= i / b;
  return out;
}

/**
 * One tinkly note: a small tine struck and left to ring for half a second.
 *
 * `tone` (0 to 1) is how hard and glassy the strike is: at 0 the overtone is
 * gone and the attack is a few ms, a soft mallet; at 1 it is a pin. High notes
 * are also turned down a little, because the same level sounds harsher up there.
 * `intensity` (0 to 1) is loudness; even 0 is audible, at a quarter of full.
 */
export function renderTinkle(f: number, intensity: number, seed: number, sr = 48000, tone = 0.5): Float32Array {
  const random = seeded(seed);
  const out = new Float32Array(Math.round(0.5 * sr));
  const t = clamp(tone, 0, 1);
  ring(out, 0, f, 0.45, 1, sr, 0.0004 + 0.004 * (1 - t));
  ring(out, 0, f * 2.76, 0.06, 0.25 * t, sr, 0.0003); // the strike: a bar's second overtone, very short
  const i = clamp(intensity, 0, 1);
  const high = Math.min(1, Math.sqrt(900 / f));
  return shape(out, 0.2 * high * (0.25 + 0.75 * i) * (0.9 + 0.2 * random()), 0.0005, 0.01, sr);
}

/**
 * The fold: the notes of a chord (`notes`, Hz, low to high) struck one after
 * another, then played backwards, so each swells in and they close down to
 * one, landing at the very end.
 * A reversed sound alone starts from nothing, and on a press that felt late
 * (Rohan), so a short soft pluck of the landing note is laid over the start:
 * the press is heard at once, then the swell runs into the landing. A version
 * with no reverse at all (struck notes running downward) lost the character.
 *
 * `stage` stops the construction early, for the site-sound article's demo:
 * 'struck' is the notes before reversing, 'reversed' is without the pluck,
 * 'full' (the default) is what the site plays. Each is scaled to `level`.
 */
export function renderFold(
  notes: number[],
  seconds: number,
  level: number,
  sr = 48000,
  stage: 'struck' | 'reversed' | 'full' = 'full',
): Float32Array {
  const out = new Float32Array(Math.round(seconds * sr));
  notes.forEach((f, i) => {
    const at = seconds * 0.07 * i;
    // Each note rings for twice the time it has, so when reversed the swell is already
    // well up at the start instead of rising from nothing (that read as a late start).
    ring(out, at, f, (seconds - at) * 2, 1 - 0.12 * i, sr, 0.004);
  });
  if (stage !== 'struck') out.reverse();
  if (stage === 'full') ring(out, 0, notes[0], seconds * 0.5, 0.4, sr, 0.001); // the pluck on the press
  return shape(out, level, 0.0005, 0.012, sr);
}

/**
 * The bloom: the fold's opposite. The same notes struck low to high in a quick
 * run and left to ring, for opening something. Struck, so it sounds on the press.
 */
export function renderBloom(notes: number[], seconds: number, level: number, sr = 48000): Float32Array {
  const out = new Float32Array(Math.round(seconds * sr));
  notes.forEach((f, i) => {
    const at = seconds * 0.07 * i;
    ring(out, at, f, (seconds - at) * 0.95, 1 - 0.12 * i, sr, 0.004);
  });
  return shape(out, level, 0.0005, 0.012, sr);
}

/** One soft tone sliding from `from` to `to` (Hz), swelling in and fading: up is the lift, down the settle. */
export function renderGlide(from: number, to: number, seconds: number, level: number, sr = 48000): Float32Array {
  const out = new Float32Array(Math.round(seconds * sr));
  // The tone, a near-twin for a little movement, and a quiet fifth above for colour.
  for (const [ratio, g] of [[1, 1], [1.002, 0.7], [1.5, 0.2]]) {
    let phase = 0;
    for (let n = 0; n < out.length; n++) {
      const t = n / out.length;
      phase += (2 * Math.PI * from * (to / from) ** t * ratio) / sr; // equal musical steps per moment
      out[n] += Math.sin(phase) * g * Math.sin(Math.PI * t) ** 2;
    }
  }
  return shape(out, level, 0.008, 0.012, sr);
}

/**
 * The reverb's tail: noise dying away over `seconds`, losing its top as it
 * goes, as sound does in a room. Playing a sound through this (a convolver)
 * gives it that room.
 */
export function reverbTail(seconds: number, seed: number, sr = 48000): Float32Array {
  const random = seeded(seed);
  const out = new Float32Array(Math.round(seconds * sr));
  const decay = Math.pow(10, -3 / out.length);
  let env = 1;
  let low = 0;
  for (let n = 0; n < out.length; n++) {
    // A one-pole low-pass that closes as the tail dies: bright at first, dull at the end.
    const open = 0.08 + 0.6 * env;
    low += open * (random() * 2 - 1 - low);
    out[n] = low * env * Math.min(1, n / (0.004 * sr)); // 4 ms fade-in, so the reverb does not double the strike
    env *= decay;
  }
  return out;
}
