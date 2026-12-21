// The site's sound in soundfeel's terms must keep Rohan's tuning: every note and chord in data/soundfeel.ts is the
// pitch the site's own engine played before the move to soundfeel (its Hz are written out below), and every role
// names a sound in what the site loads (soundfeel/core and the system family, see sound.ts).
import { keyNote, noteHz, renderSound, sounds } from 'soundfeel/core';
import { system } from 'soundfeel/more/system';
import { describe, expect, it } from 'vitest';
import { FIELDS, KEY, MONITOR_DEGREES, ROLES, SECTIONS, rippleDegree } from './soundfeel';

const cents = (a: number, b: number) => Math.abs(1200 * Math.log2(a / b));
const TINE_LOW = 698.46; // soundfeel's tine register (degree 1 is C6 in C)
const CHIME_LOW = 466.16; // the tinkle's (degree 1 is C5)

// The old engine's chords, in Hz.
const OLD_SECTIONS: Record<string, number[]> = {
  '/': [261.63, 392, 587.33, 659.25, 783.99],
  '/projects': [220, 329.63, 392, 523.25, 587.33],
  '/music': [174.61, 261.63, 329.63, 392, 440],
  '/about': [196, 293.66, 392, 440, 587.33],
};
// Each field's pad, and its ripple: a root and five notes an octave as semitones above it, only ever rising.
const OLD_FIELDS = [
  { root: 261.63, tones: [0, 2, 4, 7, 9], notes: [130.81, 196, 293.66, 329.63] },
  { root: 293.66, tones: [0, 3, 5, 7, 10], notes: [146.83, 220, 261.63, 349.23] },
  { root: 329.63, tones: [0, 3, 5, 7, 10], notes: [164.81, 246.94, 293.66, 392] },
  { root: 349.23, tones: [0, 2, 4, 7, 9], notes: [174.61, 261.63, 329.63, 440] },
  { root: 392, tones: [0, 2, 5, 7, 9], notes: [261.63, 329.63, 392, 587.33] },
];
const oldRipple = (f: (typeof OLD_FIELDS)[number], k: number) =>
  f.root * 2 ** (Math.floor(k / f.tones.length) + f.tones[k % f.tones.length] / 12);
const OLD_MONITOR = [0, 4, 7, 11, 12, 16, 19]; // Cmaj7 as semitones above C5

describe('the site’s sound keeps the pitches Rohan chose', () => {
  it('section chords', () => {
    expect(Object.keys(SECTIONS).sort()).toEqual(Object.keys(OLD_SECTIONS).sort());
    for (const [path, chord] of Object.entries(SECTIONS)) {
      expect(chord).toHaveLength(OLD_SECTIONS[path].length);
      chord.forEach((name, i) => expect(cents(noteHz(name), OLD_SECTIONS[path][i]), `${path} ${name}`).toBeLessThan(1));
    }
  });

  it('home pads and ripple notes', () => {
    expect(FIELDS).toHaveLength(OLD_FIELDS.length);
    FIELDS.forEach((field, i) => {
      field.pad.forEach((name, n) => expect(cents(noteHz(name), OLD_FIELDS[i].notes[n])).toBeLessThan(1));
      for (let k = 0; k < 14; k++) {
        expect(cents(keyNote(KEY, rippleDegree(field, k), CHIME_LOW), oldRipple(OLD_FIELDS[i], k))).toBeLessThan(1);
      }
    });
  });

  it('the chord monitor’s music box', () => {
    MONITOR_DEGREES.forEach((d, i) => {
      expect(cents(keyNote(KEY, d, TINE_LOW), 523.25 * 2 ** (OLD_MONITOR[i] / 12))).toBeLessThan(1);
    });
  });

  it('every role names a sound the site loads; only the download uses the catalogue (its system family)', () => {
    for (const [name, role] of Object.entries(ROLES)) {
      expect(role.sound in sounds || role.sound in system, name).toBe(true);
      expect(role.sound in sounds, name).toBe(name !== 'download');
    }
  });

  // Why a press on a section link strikes a tap: since soundfeel 0.3.0 the fold has no pluck of its own (0.2.0 laid
  // one over its start to answer the press), so on its own it starts almost silent.
  it('the fold starts quiet: its first 5 ms are the reversed chord alone', () => {
    const sr = 48000;
    const rmsDb = (a: Float32Array, to: number) => {
      let t = 0;
      for (let i = 0; i < Math.round(to * sr); i++) t += a[i] ** 2;
      return 20 * Math.log10(Math.sqrt(t / Math.round(to * sr)));
    };
    for (const [path, chord] of Object.entries(SECTIONS)) {
      // With soundfeel 0.2.0's pluck these were -36.8 to -38.2 dB; without it -52.1 to -55.8 dB.
      expect(rmsDb(renderSound('fold', { chord }, { sampleRate: sr }), 0.005), path).toBeLessThan(-50);
    }
  });
});
