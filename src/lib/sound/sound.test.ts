import { describe, expect, it } from 'vitest';
import { FIELD_CHORDS, HOME, HOVER, MONITOR_CHORD, NAV, rippleNote } from '../../data/sound';
import { hitNames, hits } from './hits';
import { DEFAULT_FEEL, MIN_GAP_MS, peak, rapidGain, render, type Feel } from './render';
import { renderBloom, renderFold, renderGlide, renderTinkle, reverbTail } from './tones';

const SR = 48000;
const full: Feel = { ...DEFAULT_FEEL, intensity: 1 };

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
      // The chord monitor's e: four semitones up, an octave down.
      expect(pitch(render(hits.tine, { ...full, size: 2 ** (4 / 12 - 1) }, seed, SR))).toBeCloseTo(659.6, -1);
    }
  });
});

describe('rapid firing', () => {
  it('drops hits that come too close together and plays slow ones at full level', () => {
    expect(rapidGain(MIN_GAP_MS - 1)).toBe(0);
    expect(rapidGain(90)).toBe(1);
    expect(rapidGain(500)).toBe(1);
  });

  it('keeps loudness steady as speed rises: power per second does not grow', () => {
    const power = (gapMs: number) => rapidGain(gapMs) ** 2 * (1000 / gapMs);
    expect(power(45)).toBeCloseTo(power(90), 5);
  });
});

describe('the ripple note and its reverb', () => {
  it('a note starts and ends silent, is quiet, and is audible even at intensity 0', () => {
    const loud = renderTinkle(880, 1, 1, SR, HOME.ripple.tone);
    const soft = renderTinkle(880, 0, 1, SR, HOME.ripple.tone);
    expect(Math.abs(loud[0])).toBeLessThan(0.01);
    expect(Math.abs(loud[loud.length - 1])).toBe(0);
    expect(peak(loud)).toBeLessThan(0.3);
    expect(peak(soft)).toBeGreaterThan(0.02);
    expect(peak(soft)).toBeLessThan(peak(loud) * 0.4);
  });

  it('a sharper tone reaches its peak sooner', () => {
    const peakAt = (s: Float32Array) => s.reduce((best, x, n) => (Math.abs(x) > Math.abs(s[best]) ? n : best), 0);
    expect(peakAt(renderTinkle(880, 1, 1, SR, 1))).toBeLessThan(peakAt(renderTinkle(880, 1, 1, SR, 0)));
  });

  it('the reverb tail dies away and never starts with a bang', () => {
    const tail = reverbTail(2.4, 11, SR);
    const level = (from: number, to: number) => Math.sqrt(tail.slice(from, to).reduce((a, x) => a + x * x, 0) / (to - from));
    expect(Math.abs(tail[0])).toBe(0);
    expect(level(48000, 52800)).toBeLessThan(level(4800, 9600) * 0.2);
    expect(level(110000, 115000)).toBeLessThan(level(4800, 9600) * 0.01);
  });
});

describe('the recorded sound design (src/data/sound.ts)', () => {
  it('has a chord for each of the five fields, with bass notes that only rise', () => {
    expect(FIELD_CHORDS).toHaveLength(5);
    const bass = FIELD_CHORDS.map((c) => Math.min(...c.notes));
    expect([...bass].sort((a, b) => a - b)).toEqual(bass);
  });

  it('ripple notes only rise across the fourteen rings and stay under 2400 Hz', () => {
    for (const chord of FIELD_CHORDS) {
      const run = Array.from({ length: 14 }, (_, k) => rippleNote(chord, k));
      expect([...run].sort((a, b) => a - b)).toEqual(run);
      expect(run[13]).toBeLessThan(2400);
    }
  });

  it('the chord under the chord monitor (the fourth field) suits its Cmaj7: all in C major, sharing two notes', () => {
    const pitchClass = (hz: number) => ((Math.round(12 * Math.log2(hz / 261.63)) % 12) + 12) % 12;
    const pad = FIELD_CHORDS[3].notes.map(pitchClass);
    const keys = MONITOR_CHORD.map((s) => s % 12);
    const cMajor = [0, 2, 4, 5, 7, 9, 11];
    for (const p of pad) expect(cMajor).toContain(p);
    expect(pad.filter((p) => keys.includes(p)).length).toBeGreaterThanOrEqual(2);
  });

  it('keeps the pad very quiet and the small hover pitch above the normal one', () => {
    expect(HOME.padLevel).toBeLessThanOrEqual(0.02);
    expect(HOVER.smallPitch).toBeGreaterThan(1);
  });
});

describe('page change sounds', () => {
  it('start and end silent, stay quiet and are short enough for an instant page swap', () => {
    const fold = renderFold(NAV.sections['/about'], NAV.fold.seconds, NAV.fold.level, SR);
    const lift = renderGlide(NAV.glide.low, NAV.glide.high, NAV.glide.seconds, NAV.glide.level, SR);
    const bloom = renderBloom(NAV.sections['/projects'], NAV.bloom.seconds, NAV.bloom.level, SR);
    for (const s of [fold, lift, bloom]) {
      expect(Math.abs(s[0])).toBe(0);
      expect(Math.abs(s[s.length - 1])).toBe(0);
      expect(peak(s)).toBeLessThan(0.3);
      expect(s.length / SR).toBeLessThan(0.5);
    }
  });

  it('the fold sounds at once (it plays on a press), still swells to its end, and each section has its own pitch', () => {
    const fold = renderFold(NAV.sections['/'], NAV.fold.seconds, NAV.fold.level, SR);
    // Within 5 ms it is already clearly audible: a fifth of its loudest.
    expect(peak(fold.slice(0, SR * 0.005))).toBeGreaterThan(peak(fold) * 0.2);
    // And it is still the reverse: loudest at the end, where it lands.
    expect(peak(fold.slice(fold.length * 0.8))).toBeGreaterThan(peak(fold.slice(0, fold.length * 0.5)));
    const chords = Object.values(NAV.sections);
    expect(new Set(chords.map((c) => c[0])).size).toBe(4);
    // Every section's chord is in C major, the home page's key.
    const cMajor = [0, 2, 4, 5, 7, 9, 11];
    for (const hz of chords.flat()) expect(cMajor).toContain(((Math.round(12 * Math.log2(hz / 261.63)) % 12) + 12) % 12);
  });
});
