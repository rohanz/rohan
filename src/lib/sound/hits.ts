// Four short mechanical sounds. Each recipe describes a small object
// being struck; render.ts turns a recipe into samples. Frequencies are in Hz
// and times in ms. Gains inside a recipe only set the mix between its parts:
// the overall level is balanced from `level` when the sound is first rendered.
//
// These four are what Rohan kept after auditioning about fifty, and are
// soundfeel's detent, notch, rocker and tine. A copy for the soundfeel
// article's demo; see render.ts.
import type { Recipe } from './render';

export const hits = {
  // A ratchet is two events, and the gap between them is what reads as
  // "mechanical": the pawl lifts off one tooth (a faint tick), then snaps onto
  // the next (the click) and the housing answers with a short low knock.
  detent: {
    about: 'ratchet detent: a faint lift, then a dry snap with a small body behind it',
    level: 0.5,
    parts: [
      { at: 0, contactMs: 0.3, g: 0.18, modes: [{ f: 3900, ms: 5, g: 1 }] },
      {
        at: 7,
        jitter: 1.2,
        contactMs: 0.22,
        g: 1,
        modes: [
          { f: 2150, ms: 9, g: 1 },
          { f: 3480, ms: 6, g: 0.7 },
          { f: 5600, ms: 4, g: 0.45 },
          { f: 430, ms: 16, g: 0.5 },
        ],
        noise: { f: 4200, q: 1.2, attackMs: 0.3, ms: 5, g: 0.25 },
      },
    ],
  },

  // A heavier detent, one step of a big weighted dial: the same dry contact
  // lower down, over a solid knock whose pitch falls as it starts.
  notch: {
    about: 'notch: a heavier detent, one step of a big weighted dial',
    level: 0.5,
    parts: [
      {
        at: 0,
        contactMs: 0.28,
        g: 1,
        modes: [
          { f: 1520, ms: 11, g: 1 },
          { f: 1520 * 1.6, ms: 7, g: 0.5 },
          { f: 1520 * 2.8, ms: 4, g: 0.25 },
          { f: 255, ms: 28, g: 0.85, from: 1.3, glideMs: 4 },
        ],
      },
    ],
  },

  // A rocker switch makes two contacts: leaving one side, arriving on the other.
  rocker: {
    about: 'rocker: a chunky switch, two clicks a moment apart, the second lower',
    level: 0.48,
    parts: [
      { at: 0, contactMs: 0.25, g: 0.75, modes: [{ f: 2700, ms: 6, g: 1 }, { f: 290, ms: 14, g: 0.5, from: 1.2, glideMs: 3 }] },
      {
        at: 13,
        jitter: 2,
        contactMs: 0.3,
        g: 1,
        modes: [
          { f: 1900, ms: 9, g: 1 },
          { f: 3150, ms: 6, g: 0.5 },
          { f: 235, ms: 26, g: 0.8, from: 1.25, glideMs: 4 },
        ],
      },
    ],
  },

  // One tooth of a music box comb: a plucked steel tine. It plays notes (the
  // chord monitor's keys), so it is `tuned`: its pitch is set by the size dial
  // and never drifts.
  tine: {
    about: 'tine: one plucked tooth of a music box comb',
    level: 0.2,
    tuned: true,
    parts: [
      {
        at: 0,
        contactMs: 0.25,
        g: 1,
        modes: [{ f: 1047, ms: 420, g: 1 }, { f: 1047 * 6.27, ms: 50, g: 0.1 }],
        noise: { f: 3000, q: 1, attackMs: 0.3, ms: 4, g: 0.15 },
      },
    ],
  },
} satisfies Record<string, Recipe>;

export type HitName = keyof typeof hits;
export const hitNames = Object.keys(hits) as HitName[];
