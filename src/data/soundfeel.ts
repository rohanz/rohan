// The site's sound design, in soundfeel's terms: which sound plays for each moment, and how. Rohan chose all of it
// by ear. The scripts that play it are src/scripts/swiss/sound.ts (every classic page) and home-sound.ts (home).
//
// soundfeel (npm, pinned in package.json) was extracted from this site's own engine, so its detent, notch, rocker,
// tine, tinkle, fold, bloom, lift and settle at their defaults are the settings Rohan had chosen here; only what
// differs from a default is written below. One thing changed in the move (December 2026): soundfeel 0.3.0's fold
// has no soft pluck at its start any more, so a struck sound (`strike`, a tap) plays on the press instead, and the
// fold follows when the page change starts. `soundfeel.test.ts` pins every note and chord to the pitches the old
// engine played.
//
// Tried and dropped, so nobody adds them back unasked: a click for every bit of scroll, a swell before each
// checkpoint, a sound per finished section drawing, a hover click on the home page's project cards, a tone on pressing
// every link, a tone when a field closes, and a sound on the sound switch itself. Rohan's summary of the fuller
// versions: "way too much".
//
// Gone with its card (Dec 2026): while live chord monitor was on the home page, each key its drawing pressed plucked
// soundfeel's tine, a Cmaj7 from C5 (degrees -6, -4, -2, 0, 1, 3, 5 in C; the `musicBox` role). soundfeel took that
// slot and the sound went with the card; restore it from git history if that card comes back.
import type { PlayOptions } from 'soundfeel/core';

/** The site's key: the chords below are written in it, and soundfeel's `note` degrees count from its tonic. */
export const KEY = 'C major';
export const MATERIAL = 'plastic';

/** One moment on the site that sounds: soundfeel's sound for it, and any dials that differ from its defaults. */
export type Role = { sound: string; options: PlayOptions };

/**
 * Every role.
 * - hover: the detent as a mouse arrives on anything marked `data-detent`; `data-detent="small"` plays it at
 *   `SMALL_PITCH` times the pitch (filters, label links, contents links), so it reads as a smaller part.
 * - contents: pressing an article's contents link (`data-press="notch"`), softer than the home checkpoint.
 * - filter: a project filter (`data-press="rocker"`); going back to "all" is its off version (softer, lower).
 * - strike: pressing a project card or a section link, as the button goes down (see sound.ts).
 * - section / article / next / previous: going to another page: the fold on the section's chord (`SECTIONS`), the
 *   bloom on the projects chord, and a lift or settle for links marked `data-sound="lift"` / `"settle"`.
 * - disclosure: the narrow-window menu and the article's contents disclosure opening (and, falling, closing).
 * - copy, copyError: a command copied from a copy-lines block, or refused. download: the résumé download.
 * - checkpoint, card, ripple: the home page (scripts/swiss/home-sound.ts).
 */
export const ROLES = {
  hover: { sound: 'detent', options: {} },
  contents: { sound: 'notch', options: { intensity: 0.5 } },
  filter: { sound: 'rocker', options: {} },
  strike: { sound: 'tap', options: {} },
  section: { sound: 'fold', options: {} },
  article: { sound: 'bloom', options: {} },
  next: { sound: 'lift', options: {} },
  previous: { sound: 'settle', options: {} },
  disclosure: { sound: 'lift', options: {} },
  copy: { sound: 'copy', options: {} },
  copyError: { sound: 'error', options: {} },
  download: { sound: 'downloaded', options: {} }, // in the catalogue's system family (soundfeel/more/system)
  checkpoint: { sound: 'notch', options: {} },
  card: { sound: 'rocker', options: {} },
  ripple: { sound: 'tinkle', options: {} },
} satisfies Record<string, Role>;
export type RoleName = keyof typeof ROLES;

/** The small detent: the same sound, a smaller part. */
export const SMALL_PITCH = 1.3;

/**
 * Each section's chord for the fold, low to high: home C add9, projects A minor 11, music F major 9, about G sus2,
 * all in C major (a first version moved one shape up a step per section, which put projects in D major, out of
 * key). Voiced to be calm: low, wide at the bottom (root then fifth), colour notes on top, no bare triads.
 * Opening an article blooms on the projects chord.
 */
export const SECTIONS: Record<string, string[]> = {
  '/': ['C4', 'G4', 'D5', 'E5', 'G5'],
  '/projects': ['A3', 'E4', 'G4', 'C5', 'D5'],
  '/music': ['F3', 'C4', 'E4', 'G4', 'A4'],
  '/about': ['G3', 'D4', 'G4', 'A4', 'D5'],
};

/**
 * The home page's fields, in page order. `pad` is the held chord under the open field. Its 14 ripple rings pluck
 * notes that only rise: ring k is `root + 7 * floor(k / 5) + steps[k % 5]`, as degrees of the tinkle (degree 1 is
 * C5, so -6 is C4), five notes an octave that fit the chord. The lowest notes climb C, D, E, F and then rise to the
 * C above, so the page ends on its home chord.
 */
export const FIELDS: { pad: string[]; root: number; steps: number[] }[] = [
  { pad: ['C3', 'G3', 'D4', 'E4'], root: -6, steps: [0, 1, 2, 4, 5] }, // C add9
  { pad: ['D3', 'A3', 'C4', 'F4'], root: -5, steps: [0, 2, 3, 4, 6] }, // D minor 7
  { pad: ['E3', 'B3', 'D4', 'G4'], root: -4, steps: [0, 2, 3, 4, 6] }, // E minor 7
  { pad: ['F3', 'C4', 'E4', 'A4'], root: -3, steps: [0, 1, 2, 4, 5] }, // F major 7
  { pad: ['C4', 'E4', 'G4', 'D5'], root: -2, steps: [0, 1, 3, 4, 5] }, // C add9, an octave up
];

/** The ripple note's degree for ring `k` (0 is the first ring) of a field. */
export const rippleDegree = (field: (typeof FIELDS)[number], k: number) =>
  field.root + 7 * Math.floor(k / field.steps.length) + field.steps[k % field.steps.length];

/** A pad's level is how far its field is open (level 1 is the old engine's very quiet 0.019); below this it stops. */
export const PAD_THRESHOLD = 0.005;
