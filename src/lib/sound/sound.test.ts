// The copy of soundfeel's model kept for the soundfeel article's demo (see render.ts and fold.ts): it must behave as
// the demo needs, and render what the library renders, since the article says the demo runs the same arithmetic.
import { createHash } from 'node:crypto';
import { renderSound } from 'soundfeel/core';
import { describe, expect, it } from 'vitest';
import { FOLD, HIT_START } from '../visuals/soundfeel-model';
import { renderFold } from './fold';
import { hitNames, hits } from './hits';
import { DEFAULT_FEEL, ingredients, peak, render, type Feel, type Recipe } from './render';

const SR = 48000;
const full: Feel = { ...DEFAULT_FEEL, intensity: 1 };
const worst = (a: Float32Array, b: Float32Array) => {
  expect(a.length).toBe(b.length);
  let w = 0;
  a.forEach((v, n) => { w = Math.max(w, Math.abs(v - b[n])); });
  return w;
};

// The main pitch of a ringing sound, from where the wave crosses zero going up (after the strike).
function pitch(s: Float32Array): number {
  let first = -1;
  let last = -1;
  let cycles = -1;
  for (let i = 2400; i < 16800; i++) {
    if (s[i - 1] < 0 && s[i] >= 0) {
      if (first < 0) first = i;
      last = i;
      cycles++;
    }
  }
  return (cycles * SR) / (last - first);
}

describe('the copy renders what the installed soundfeel renders', () => {
  const options = (seed: number) => ({ seed, sampleRate: SR, key: 'C major' as const, material: 'plastic' as const });

  it('the detent, notch and rocker, sample for sample, at soundfeel’s defaults', () => {
    for (const name of ['detent', 'notch', 'rocker'] as const) {
      for (const seed of [1, 7, 12345]) expect(worst(render(hits[name], HIT_START[name], seed, SR), renderSound(name, {}, options(seed))), name).toBe(0);
    }
  });

  // soundfeel tunes the tine to the key's C6 (1046.5 Hz); the copy's recipe rings at 1047, under a cent sharp.
  // Retuned by that much, it is the same sound.
  it('the tine, but for under a cent of pitch', () => {
    for (const seed of [1, 7]) {
      const copy = render(hits.tine, { ...HIT_START.tine, size: 1046.502 / 1047 }, seed, SR);
      expect(worst(copy, renderSound('tine', {}, options(seed)))).toBeLessThan(peak(copy) * 1e-3);
    }
  });

  // soundfeel's chord is equal-tempered; the copy's is written to the hundredth of a hertz.
  it('the fold (its reversed stage) on the home chord', () => {
    const copy = renderFold(FOLD.notes, FOLD.seconds, FOLD.level, SR, 'reversed');
    expect(worst(copy, renderSound('fold', { note: 1 }, options(1)))).toBeLessThan(peak(copy) * 0.01);
  });
});

describe('every hit', () => {
  for (const name of hitNames) {
    const recipe = hits[name];

    it(`${name} starts and ends silent, so it cannot pop, and never clips`, () => {
      for (let seed = 1; seed <= 20; seed++) {
        const s = render(recipe, full, seed, SR);
        expect(Math.abs(s[0])).toBeLessThan(0.01);
        expect(Math.abs(s[s.length - 1])).toBe(0);
        expect(peak(s)).toBeLessThan(0.9);
        expect(peak(s)).toBeGreaterThan(recipe.level * 0.5);
      }
    });

    it(`${name} differs from hit to hit, repeats for the same seed, and is quieter when soft`, () => {
      const a = render(recipe, full, 1, SR);
      expect(Array.from(render(recipe, full, 1, SR))).toEqual(Array.from(a));
      expect(Array.from(render(recipe, full, 2, SR))).not.toEqual(Array.from(a));
      expect(peak(render(recipe, { ...DEFAULT_FEEL, intensity: 0.2 }, 3, SR))).toBeLessThan(peak(render(recipe, full, 3, SR)) * 0.6);
    });
  }

  it('the music box tine is in tune on every hit, and the size dial sets its note', () => {
    for (let seed = 1; seed <= 10; seed++) {
      expect(pitch(render(hits.tine, full, seed, SR))).toBeCloseTo(1047, -1);
      // Four semitones up, an octave down.
      expect(pitch(render(hits.tine, { ...full, size: 2 ** (4 / 12 - 1) }, seed, SR))).toBeCloseTo(659.6, -1);
    }
  });
});

describe('one ingredient at a time', () => {
  it('leaves the ordinary render exactly as it was', () => {
    // Recorded from render() before `sounding` and ingredients() were added (December 2026).
    const hash = createHash('sha256');
    for (const name of hitNames) {
      for (const intensity of [0, 0.29, 1]) {
        for (const seed of [1, 2, 99]) {
          hash.update(Buffer.from(render(hits[name], { intensity, tone: 1.12, size: 0.84, ring: 1.3 }, seed, 48000).buffer));
          hash.update(Buffer.from(render(hits[name], { intensity, tone: 1, size: 1, ring: 1 }, seed, 44100).buffer));
        }
      }
    }
    expect(hash.digest('hex')).toBe('274cb534b16ac3043f2c96672a0c34b12c23d598516fc61ba7d54dce07974b12');
  });

  it('renders ingredients that add up to the whole hit, for every recipe', () => {
    for (const name of hitNames) {
      for (const seed of [1, 7]) {
        const feel = { ...DEFAULT_FEEL, intensity: 0.8 };
        const whole = render(hits[name], feel, seed, SR);
        expect(render(hits[name], feel, seed, SR, () => true)).toEqual(whole);
        const parts = ingredients(hits[name], feel, seed);
        const recipe: Recipe = hits[name];
        expect(parts.length).toBe(recipe.parts.reduce((n, p) => n + p.modes.length + (p.noise ? 1 : 0), 0));
        const sum = new Float64Array(whole.length);
        parts.forEach((_, i) => render(hits[name], feel, seed, SR, (k) => k === i).forEach((v, n) => { sum[n] += v; }));
        let off = 0;
        sum.forEach((v, n) => { off = Math.max(off, Math.abs(v - whole[n])); });
        expect(off).toBeLessThan(1e-6);
      }
    }
  });

  it('labels each ingredient with the pitch and die-away this hit actually used', () => {
    const feel = { ...DEFAULT_FEEL, size: 2, ring: 0.5 };
    const [lift, snap] = [0, 4].map((i) => ingredients(hits.detent, feel, 3)[i]);
    expect(lift).toMatchObject({ part: 0, kind: 'mode' });
    expect(lift.f / (3900 * 2)).toBeCloseTo(1, 1);
    expect(lift.ms / 2.5).toBeCloseTo(1, 0);
    expect(snap.part).toBe(1);
    expect(snap.at).toBeGreaterThan(5);
    expect(ingredients(hits.detent, feel, 3).at(-1)!.kind).toBe('noise');
  });
});

describe('the fold', () => {
  it('starts and ends silent, stays quiet and is short enough for an instant page swap', () => {
    const fold = renderFold(FOLD.notes, FOLD.seconds, FOLD.level, SR, 'reversed');
    expect(Math.abs(fold[0])).toBe(0);
    expect(Math.abs(fold[fold.length - 1])).toBe(0);
    expect(peak(fold)).toBeLessThan(0.3);
    expect(fold.length / SR).toBeLessThan(0.5);
  });

  it('can stop at each stage of its construction, and plays the whole of it by default', () => {
    const stage = (s?: 'struck' | 'reversed' | 'full') => renderFold(FOLD.notes, FOLD.seconds, FOLD.level, SR, s);
    expect(Array.from(stage())).toEqual(Array.from(stage('full')));
    const struck = stage('struck');
    const reversed = stage('reversed');
    const head = (s: Float32Array) => peak(s.slice(0, s.length * 0.25));
    const tail = (s: Float32Array) => peak(s.slice(s.length * 0.75));
    // Struck notes are loudest near the start, the reverse near the end.
    expect(head(struck)).toBeGreaterThan(tail(struck) * 2);
    expect(tail(reversed)).toBeGreaterThan(head(reversed) * 2);
    // Without the pluck the reverse starts quiet; the pluck is what made it sound at once.
    const first5ms = (s: Float32Array) => peak(s.slice(0, SR * 0.005)) / peak(s);
    expect(first5ms(reversed)).toBeLessThan(first5ms(stage('full')));
  });
});
