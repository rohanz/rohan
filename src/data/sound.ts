// The site's sound design: which sound plays where, and how. Rohan chose all
// of this by ear (December 2026) on a dev panel that has since been removed;
// these are the settings he settled on. Change a number here to retune.
//
// The sounds themselves are made in src/lib/sound; the scripts that play them
// are src/scripts/swiss/sound.ts (every classic page) and home-sound.ts (home).
//
// Tried and dropped, so nobody adds them back unasked: a click for every bit
// of scroll, a swell before each checkpoint, a sound per finished section
// drawing, a hover click on the home page's project cards, a tone on pressing
// every link, a tone when a field closes, and a sound on the sound switch itself.
// Rohan's summary of the fuller versions: "way too much".
import type { Feel } from '../lib/sound/render';

const plain = { tone: 1, size: 1, ring: 1 };

/**
 * Hover: one ratchet detent as the pointer arrives on something. These are the detent's dials as Rohan set them.
 *
 * What clicks is marked in the markup, not listed here: an element with `data-detent` clicks, and
 * `data-detent="small"` (filters, label links, contents links) plays the same detent `smallPitch` times higher, so
 * it reads as a smaller part. Things inside a marked element do not click again (a card's tags, a song's play
 * button). Deliberately unmarked: the home page's project cards, which already have the ball's effects
 * (a detent as well was too much), its "click for selected work" cue (which
 * switches sound on instead), and the sound switch.
 */
export const HOVER = {
  feel: { intensity: 0.29, tone: 1.12, size: 0.84, ring: 0.85 } satisfies Feel,
  smallPitch: 1.3,
};

/**
 * Going to another page. The page swap is instant, so these are short: they start on the press and are over about
 * as the new page settles (the long versions on the audition page, about a second, trailed on well after it).
 * - to a section's front page: the fold, on that section's own chord. The four chords (C add9, A minor 11, F major 9,
 *   G sus2) are all in C major, the home page's key (see FIELD_CHORDS): a first version moved one C major shape up for each
 *   section, which made projects D major, out of key.
 * - opening a project's article: the bloom, the fold's opposite, on the projects chord.
 * - a link marked `data-sound="lift"` (next project) or `data-sound="settle"` (previous project): one tone
 *   sliding up or down an octave, C to C.
 * Any other link is silent.
 */
export const NAV = {
  // Levels are set against the home page's sounds (a ripple note peaks at about 0.05): at 0.16 to 0.2 these were
  // a fair bit too loud next to them (Rohan).
  fold: { seconds: 0.24, level: 0.105 },
  bloom: { seconds: 0.3, level: 0.095 },
  // Each chord low to high, in Hz; the fold lands on the first note, the chord's root. Voiced to be calm: low, wide
  // at the bottom (root then fifth), with the colour notes (ninths, sevenths) on top and no bare triads. The first
  // set was plain triads voiced high from the fifth, which Rohan found not calming.
  sections: {
    '/': [261.63, 392, 587.33, 659.25, 783.99], // c add9: c g d e g
    '/projects': [220, 329.63, 392, 523.25, 587.33], // a minor 11: a e g c d
    '/music': [174.61, 261.63, 329.63, 392, 440], // f major 9: f c e g a
    '/about': [196, 293.66, 392, 440, 587.33], // g sus2: g d g a d
  } as Record<string, number[]>,
  glide: { low: 261.63, high: 523.25, seconds: 0.32, level: 0.082 },
};

/**
 * Pressing something that is not a link to another page. What sounds is marked in the markup with `data-press`:
 * - `data-press="notch"` (an article's contents list): the page jumps to a section, so it gets the checkpoint's
 *   notch, softer than the home page's.
 * - `data-press="rocker"` (the project filters): a filter is a switch. Choosing one is the card-lighting rocker;
 *   going back to "all" is its lower, softer twin. Pressing the filter that is already chosen is silent.
 * Social links are deliberately unmarked: a press there leaves the site.
 */
export const PRESS = {
  notch: { ...plain, intensity: 0.5 } satisfies Feel,
  rockerOn: { ...plain, intensity: 0.7 } satisfies Feel,
  rockerOff: { ...plain, intensity: 0.45, size: 0.8 } satisfies Feel,
};

/** The home page's sounds. See scripts/swiss/home-sound.ts for when each plays. */
export const HOME = {
  /** The ball meets a checkpoint. */
  checkpoint: { ...plain, intensity: 0.75 } satisfies Feel,
  /** The ball lights a project card, and (lower and softer) unlights it on the way back up. */
  cardOn: { ...plain, intensity: 0.7 } satisfies Feel,
  cardOff: { ...plain, intensity: 0.45, size: 0.8 } satisfies Feel,
  /** The chord monitor's keys: the music box. */
  keys: { ...plain, intensity: 0.58 } satisfies Feel,
  /**
   * The tinkly note each ripple ring plucks as a field opens. Intensity 0 is the quietest the note goes (a quarter
   * of full), which is where Rohan set it on the panel, later asking for a touch more; `tone` is how hard it is struck (0 soft, 1 sharp); `wet` how much reverb.
   */
  ripple: { intensity: 0.07, tone: 0.15, wet: 0.7 },
  /** The level of the pad under an open field: very quiet (raised a little from the panel's 0.01 at Rohan's ask). */
  padLevel: 0.019,
};

/**
 * One chord per field of the home page, in page order, in the key of C. The lowest notes climb a step at a time
 * (C, D, E, F) and then rise to the C above, so each field sounds higher than the one before and the page ends on
 * its home chord. The key is set by the fourth field: the chord monitor's drawing there plays a Cmaj7, and the chord
 * under it should suit that. It is F major seventh, which with Cmaj7 on top makes one rich F chord.
 *
 * `notes` (Hz) is the pad. The ripple notes start at `root` and only ever rise, through `tones`: five notes an
 * octave that fit the chord, as semitones above the root. Five an octave is what lets fourteen rings rise without
 * ending harshly high (the highest is about 2350 Hz).
 */
export const FIELD_CHORDS: { root: number; tones: number[]; notes: number[] }[] = [
  { root: 261.63, tones: [0, 2, 4, 7, 9], notes: [130.81, 196, 293.66, 329.63] }, // c with an added ninth
  { root: 293.66, tones: [0, 3, 5, 7, 10], notes: [146.83, 220, 261.63, 349.23] }, // d minor seventh
  { root: 329.63, tones: [0, 3, 5, 7, 10], notes: [164.81, 246.94, 293.66, 392] }, // e minor seventh
  { root: 349.23, tones: [0, 2, 4, 7, 9], notes: [174.61, 261.63, 329.63, 440] }, // f major seventh: under the chord monitor
  { root: 392, tones: [0, 2, 5, 7, 9], notes: [261.63, 329.63, 392, 587.33] }, // c with an added ninth, an octave up: home
];

/** The chord the chord monitor's drawing names (Cmaj7), as semitones above C, one per key in the order they press. */
export const MONITOR_CHORD = [0, 4, 7, 11, 12, 16, 19];

/** The frequency of the ripple note for ring `k` (0 is the first ring) of a field's chord: it only ever rises. */
export function rippleNote(chord: (typeof FIELD_CHORDS)[number], k: number): number {
  return chord.root * 2 ** (Math.floor(k / chord.tones.length) + chord.tones[k % chord.tones.length] / 12);
}
