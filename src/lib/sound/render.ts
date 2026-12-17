// Pure sample rendering for the site's short mechanical sounds (hits.ts). No
// browser APIs here, so every sound can be rendered and measured in a unit test.
//
// The model is a strike on a small object. A sound is one or more "parts"; each
// part is a contact (a short smooth push, like a pawl or a fingertip touching
// down) that sets a few resonances ringing, plus an optional puff of filtered
// noise for the rub or air of the contact. Driving the resonances with a
// smooth push, not an instant jump, is what keeps the start free of pops, and
// it gives the physical behaviour for free: a shorter contact (a harder hit)
// excites more of the high resonances, so harder hits are brighter.

/**
 * One resonance: frequency in Hz, time to die away (to -60 dB) in ms, gain.
 * With `from`, the pitch starts at f times `from` and settles to f within about
 * `glideMs`. A falling start (from above 1) is the "knock" of a body that is
 * squeezed by the hit and relaxes: it is what makes a thud sound solid.
 */
export type Mode = { f: number; ms: number; g: number; from?: number; glideMs?: number };

/** A puff of band-passed noise: centre Hz, sharpness, fade-in ms, die-away ms, gain. */
export type Noise = { f: number; q: number; attackMs: number; ms: number; g: number };

export type Part = {
  /** When this contact happens, in ms from the start of the sound. */
  at: number;
  /** How far `at` may wander per hit, in ms either way. */
  jitter?: number;
  /** Length of the contact push in ms. Short is hard and bright, long is soft and dull. */
  contactMs: number;
  g: number;
  modes: Mode[];
  noise?: Noise;
};

export type Recipe = {
  /** One line on what it is meant to sound like. */
  about: string;
  /** Peak level of a full-intensity hit, 0 to 1. Set per sound so the set is balanced. */
  level: number;
  /**
   * True for a sound that plays a musical note (the music box tine). The
   * per-hit pitch drift that makes a knock sound real would put a note up to
   * a third of a semitone out of tune, so it is left out.
   */
  tuned?: boolean;
  parts: Part[];
};

/** How a hit is played. All but intensity are 1 for the sound as designed. */
export type Feel = {
  /** 0 to 1: how hard the hit is. Louder and brighter as it rises. */
  intensity: number;
  /** Above 1 makes every contact shorter (brighter), below 1 longer (duller). */
  tone: number;
  /** Scales every resonance frequency: above 1 is a smaller object, below 1 a bigger one. */
  size: number;
  /** Scales every die-away time: above 1 rings longer, below 1 is more damped. */
  ring: number;
};

export const DEFAULT_FEEL: Feel = { intensity: 0.6, tone: 1, size: 1, ring: 1 };

const MAX_SECONDS = 1.2;
const FADE_MS = 2;

/** Small seeded random generator (mulberry32), so a seed always gives the same hit. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

// Adds one ringing resonance, driven by the contact push that starts at `start`.
// The filter is a two-pole resonator scaled so a push of total size 1 rings at
// about its gain for low frequencies and less for frequencies the push is too
// slow to excite.
function addMode(out: Float32Array, start: number, push: Float32Array, mode: Mode, sr: number) {
  const { f, ms, g } = mode;
  if (f >= sr * 0.45) return; // too close to the top of the range to render cleanly
  const w = (2 * Math.PI * f) / sr;
  const r = Math.pow(10, -3 / ((ms / 1000) * sr)); // -60 dB after `ms`
  let a1 = 2 * r * Math.cos(w);
  const a2 = -r * r;
  const scale = g * Math.sin(w);
  // For a gliding mode: how far the pitch still is from f, shrinking every sample.
  let offset = (mode.from ?? 1) - 1;
  const settle = Math.exp(-1 / (((mode.glideMs ?? 1) / 1000) * sr));
  let y1 = 0;
  let y2 = 0;
  for (let n = start; n < out.length; n++) {
    if (offset !== 0) {
      a1 = 2 * r * Math.cos(Math.min(w * (1 + offset), 2.8));
      offset = Math.abs(offset) < 1e-4 ? 0 : offset * settle;
    }
    const x = n - start < push.length ? push[n - start] : 0;
    const y = x + a1 * y1 + a2 * y2;
    y2 = y1;
    y1 = y;
    out[n] += y * scale;
  }
}

// Adds a puff of noise: white noise shaped by a quick fade-in and a natural
// die-away, then band-passed so it has a colour instead of a hiss.
function addNoise(out: Float32Array, start: number, noise: Noise, g: number, random: () => number, sr: number) {
  const w = (2 * Math.PI * Math.min(noise.f, sr * 0.45)) / sr;
  const alpha = Math.sin(w) / (2 * noise.q);
  const b0 = alpha / (1 + alpha);
  const a1 = (-2 * Math.cos(w)) / (1 + alpha);
  const a2 = (1 - alpha) / (1 + alpha);
  const attack = Math.max(1, (noise.attackMs / 1000) * sr);
  const decay = Math.pow(10, -3 / ((noise.ms / 1000) * sr));
  let env = 1;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let n = start; n < out.length; n++) {
    const i = n - start;
    if (i >= attack) env *= decay;
    const x = (random() * 2 - 1) * env * Math.min(1, i / attack);
    const y = b0 * (x - x2) - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    out[n] += y * g;
  }
}

/**
 * One ingredient of a hit as it is actually rendered: a resonance or a noise
 * puff, with the frequency and die-away time this hit's variation gave it.
 * `part` is the index of its contact in the recipe; `at` is when that contact
 * happens in this hit, in ms. Ingredients are numbered in this order: by part,
 * then the part's modes, then its noise.
 */
export type Ingredient = { part: number; at: number; kind: 'mode' | 'noise'; f: number; ms: number };

// Draws every per-hit variation from `wobble` (0 to 1; a constant 0.5 means
// "exactly as designed"). Always draws in the same order, so a seed always
// gives the same plan whatever is later left silent.
function plan(recipe: Recipe, feel: Feel, wobble: () => number) {
  // vary(0.1) is a factor between 0.9 and 1.1.
  const vary = (amount: number) => 1 + (wobble() * 2 - 1) * amount;
  const intensity = clamp(feel.intensity, 0, 1);

  // A real object struck twice never gives the same sound: the strike lands
  // somewhere slightly different, so the whole thing drifts a little in pitch
  // and each resonance gets a slightly different share.
  const drift = recipe.tuned ? 1 : vary(0.012);
  // A harder strike is a shorter contact, which is what makes it brighter.
  const contactScale = (1.35 - 0.7 * intensity) / feel.tone;

  return recipe.parts.map((part) => {
    const at = Math.max(0, part.at + (wobble() * 2 - 1) * (part.jitter ?? 0));
    const contactMs = part.contactMs * contactScale * vary(0.12);
    const modes = part.modes.map((m) => ({
      ...m,
      f: m.f * feel.size * drift * (recipe.tuned ? 1 : vary(0.008)),
      ms: m.ms * feel.ring * vary(0.08),
      g: m.g * vary(0.12),
    }));
    const noise = part.noise && { ...part.noise, ms: part.noise.ms * feel.ring, f: part.noise.f * feel.size * vary(0.05) };
    const longest = Math.max(0, ...modes.map((m) => m.ms), noise ? noise.attackMs + noise.ms : 0);
    return { at, contactMs, modes, noise, g: part.g, end: at + contactMs + longest };
  });
}

// Renders a recipe without balancing its level. `sounding(i)` says whether
// ingredient i is heard (see Ingredient for the numbering).
function renderRaw(recipe: Recipe, feel: Feel, wobble: () => number, noiseRandom: () => number, sr: number, sounding = (_i: number) => true): Float32Array {
  const plans = plan(recipe, feel, wobble);
  const seconds = Math.min(MAX_SECONDS, Math.max(...plans.map((p) => p.end)) / 1000);
  const out = new Float32Array(Math.ceil(seconds * sr));

  let i = 0;
  for (const p of plans) {
    const start = Math.round((p.at / 1000) * sr);
    // The contact push: one smooth bump (a raised cosine) with total size 1.
    const length = Math.max(2, Math.round((p.contactMs / 1000) * sr));
    const push = new Float32Array(length);
    for (let n = 0; n < length; n++) push[n] = ((1 - Math.cos((2 * Math.PI * (n + 0.5)) / length)) / length) * p.g;
    for (const m of p.modes) if (sounding(i++)) addMode(out, start, push, m, sr);
    // A silent puff is still made, at no gain: its noise uses up the shared random numbers that the level after it reads.
    if (p.noise) addNoise(out, start, p.noise, sounding(i++) ? p.noise.g * p.g : 0, noiseRandom, sr);
  }

  // The tail is already about 60 dB down; this short fade makes the last sample exactly 0.
  const fade = Math.min(out.length, Math.round((FADE_MS / 1000) * sr));
  for (let n = 0; n < fade; n++) out[out.length - 1 - n] *= n / fade;
  return out;
}

export function peak(samples: Float32Array): number {
  let top = 0;
  for (const s of samples) top = Math.max(top, Math.abs(s));
  return top;
}

// Recipes are written with rough gains, so each is measured once (as designed,
// at full intensity) and scaled to its stated level. Cached per recipe and rate.
const balance = new WeakMap<Recipe, Map<number, number>>();
function balanceFor(recipe: Recipe, sr: number): number {
  let byRate = balance.get(recipe);
  if (!byRate) balance.set(recipe, (byRate = new Map()));
  let scale = byRate.get(sr);
  if (scale === undefined) {
    const reference = renderRaw(recipe, { ...DEFAULT_FEEL, intensity: 1 }, () => 0.5, seeded(1), sr);
    scale = recipe.level / (peak(reference) || 1);
    byRate.set(sr, scale);
  }
  return scale;
}

/**
 * Renders one hit of a recipe as samples between -1 and 1.
 * The same seed gives the same hit; a new seed gives a slightly different one.
 * With `sounding`, only the ingredients it accepts are heard, in exactly the
 * hit the same seed gives with all of them (see ingredients()).
 */
export function render(recipe: Recipe, feel: Feel, seed: number, sr = 48000, sounding?: (i: number) => boolean): Float32Array {
  const random = seeded(seed);
  const out = renderRaw(recipe, feel, random, random, sr, sounding);
  const intensity = clamp(feel.intensity, 0, 1);
  // Soft hits are quieter as well as duller; about 1 dB of level wander per hit.
  const gain = balanceFor(recipe, sr) * (0.2 + 0.8 * Math.pow(intensity, 1.5)) * (1 + (random() * 2 - 1) * 0.1);
  for (let i = 0; i < out.length; i++) out[i] *= gain;
  return out;
}

/** The ingredients of the hit render() gives for this seed, numbered as `sounding` counts them. */
export function ingredients(recipe: Recipe, feel: Feel, seed: number): Ingredient[] {
  return plan(recipe, feel, seeded(seed)).flatMap((p, part) => [
    ...p.modes.map((m) => ({ part, at: p.at, kind: 'mode' as const, f: m.f, ms: m.ms })),
    ...(p.noise ? [{ part, at: p.at, kind: 'noise' as const, f: p.noise.f, ms: p.noise.ms }] : []),
  ]);
}

/** Hits closer together than this are dropped: the ear hears a buzz, not clicks. */
export const MIN_GAP_MS = 14;

/**
 * Level for a hit that follows the previous one by `gapMs`, for sounds fired
 * by scrolling. Below 90 ms apart each hit is turned down by the square root
 * of the gap, which keeps the total loudness steady however fast you turn:
 * twice as many clicks, each with half the energy. The floor keeps single
 * clicks audible at full speed.
 */
export function rapidGain(gapMs: number): number {
  if (gapMs < MIN_GAP_MS) return 0;
  return clamp(Math.sqrt(gapMs / 90), 0.4, 1);
}
