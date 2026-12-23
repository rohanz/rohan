// The gallery theme's interface sound, in soundfeel's terms: what each moment sounds like. Rohan chose all of it by
// ear on the gallery prototype (Dec 2026, the prototype's "own" mapping); scripts/gallery/sound.ts says when each
// moment happens and plays what this table gives. data/gallery-sound.test.ts pins every entry.
//
// Three layers, so that kinds of action differ and like actions are alike:
//   touch  (a mouse arriving on anything that can be pressed)  classic's detent, in plastic, at half its level
//   act    (something in the page changes)                     small untuned struck sounds, in wood
//   go     (going to another page)                             a strike on button-down; 100 ms after the release,
//                                                              the page's chord (a section) or a bloom (a write-up)
// Whatever makes sound itself (the music player, the BQST player, the piano) gets none, and while a song or the
// BQST player plays nothing at all sounds.
//
// What Rohan heard and turned down, so nobody adds it back unasked: a tuned hover, or one that follows position;
// notes as home scrolls (only strikes); a note on a menu link; any sound on pressing a control that plays audio; a
// sound on leaving a hovered thing; a ratchet of small ticks between home's rail stops; the hover at classic's
// full level (too loud beside a press).
import type { PlayOptions } from 'soundfeel/core';
import { SECTIONS } from './soundfeel';

/** Every tuned note here (G, B, D; the G and E minor chords) is also in the C major of the section chords. */
export const KEY = 'G major';
/** The shortest and dullest material: every struck sound is over in 2 to 25 ms. */
export const MATERIAL = 'wood';

/**
 * Sounds the theme defines for itself (sound.ts makes them with soundfeel's `define()` from these core recipes):
 * - the hover is classic's detent as it sounds there, in plastic (soundfeel has one material per page);
 * - the plain press is the tap in glass (Rohan's choice from 24 level-matched candidates);
 * - a section link's strike is the notch under a name of its own: soundfeel softens a sound played within 90 ms of
 *   the same sound, and a menu press just after a home stop's strike (also a notch) must not be softened by it.
 */
export const DEFINED = {
  'detent-plastic': { from: 'detent', material: 'plastic' },
  'tap-glass': { from: 'tap', material: 'glass' },
  'notch-go': { from: 'notch' },
} as const;

export type Sound = readonly [name: string, options: PlayOptions];

/** Each section's chord for the fold: classic's (data/soundfeel.ts), by gallery path. */
export const CHORDS: Record<string, string[]> = {
  '/gallery': SECTIONS['/'],
  '/gallery/projects': SECTIONS['/projects'],
  '/gallery/music': SECTIONS['/music'],
  '/gallery/about': SECTIONS['/about'],
};

/** The hover, at half classic's level: Rohan found it too loud beside a press (peak -17 dB against -14 dB). */
const HOVER_LEVEL = 0.5;
/** The glass tap at this level peaks where the wood tap it replaced did (-13.7 dB). */
const PRESS_LEVEL = 1.42;
/** One place along a row of a widget's buttons, as a size ratio (a little under a semitone). */
const STEP = 1.05;
const near = (n: number) => +n.toFixed(2);

/** Where a link to another page goes, as sound.ts reads it. `turn`: from a write-up, its next or previous one. */
export type Go = { section: string } | { article: true; turn?: 'next' | 'prev' };

/** What each moment sounds like. null: silent. A list plays together. */
export const TABLE = {
  /** a mouse arriving on anything that can be pressed; `small` for the small parts (higher, as on classic) */
  hover: (small: boolean): Sound => ['detent-plastic', small ? { pitch: 1.3, level: HOVER_LEVEL } : { level: HOVER_LEVEL }],
  /** a link to another page, as the button goes down: a section's strike, or a write-up's one tuned note (from a
   *  write-up, next is a third up and previous a third down) */
  down: (to: Go): Sound =>
    'section' in to ? ['notch-go', { intensity: 0.5, level: 0.65 }] : ['tine', { note: to.turn === 'next' ? 5 : to.turn === 'prev' ? 1 : 3, ring: 0.6, level: 0.7 }],
  /** 100 ms after the release: classic's fold on the section's chord at soundfeel's ceiling (at level 1 Rohan could
   *  not hear it after the strike), or the bloom for a write-up */
  arrive: (to: Go): Sound => ('section' in to ? ['fold', { chord: CHORDS[to.section], level: 2 }] : ['bloom', { note: 6, level: 0.7 }]),
  /** a link that leaves the site (a new tab), on button-down */
  out: (): Sound => ['send', {}],
  /** anything pressed that has no sound of its own: a pill, a plain button, the theme box */
  press: (): Sound => ['tap-glass', { level: PRESS_LEVEL }],
  /** a widget's button: the plain press, higher along its row (`i`: its place) */
  control: (i: number): Sound => ['tap-glass', { level: PRESS_LEVEL, pitch: near(STEP ** Math.min(i, 10)) }],
  /** a widget's slider, rising with its value (`at`, 0 to 1) */
  slide: (at: number): Sound => ['tick', { pitch: near(0.8 + 0.8 * at) }],
  /** a project filter; back to "all" is letting go; the one already chosen is silent */
  filter: (all: boolean, current: boolean): Sound | null => (current ? null : ['click', { off: all }]),
  /** the palette: dusk is the darker one, the lower, softer version; the one already on is silent */
  palette: (name: string, current: boolean): Sound | null => (current ? null : ['toggle', { off: name === 'dusk' }]),
  /** the sound switch: on, a chord (what the site sounds like, and proof that it works); off, a last soft click */
  soundOn: (): Sound => ['bloom', { note: 1, level: 0.8 }],
  soundOff: (): Sound => ['toggle', { off: true }],
  /** a row of a write-up's contents */
  toc: (): Sound => ['notch', { intensity: 0.5, pitch: 1.25 }],
  /** a step in place (the testimony arrows): forward is the smaller, higher part */
  step: (forward: boolean): Sound => ['notch', { intensity: 0.5, pitch: forward ? 1.1 : 0.9 }],
  /** home: a stop change is a pair, this at once as it begins ... */
  depart: (): Sound => ['tick', { level: 0.6 }],
  /** ... and the stop's strike GAP later: harder for a new group, softer going back; no notes */
  stop: (forward: boolean, opens: boolean): Sound => ['notch', { intensity: opens ? 0.5 : 0.35, level: forward ? 1 : 0.7 }],
  /** a glossary note shown, or put away */
  gloss: (open: boolean): Sound => (open ? ['pickup', { level: 0.7 }] : ['dismiss', {}]),
  /** a picture opened large, or closed: the only glides */
  zoom: (open: boolean): Sound => [open ? 'lift' : 'settle', { seconds: 0.22, level: 0.8 }],
  /** a command copied, or refused */
  copied: (ok: boolean): Sound => (ok ? ['copy', {}] : ['error', {}]),
  /** a widget's audio could not load */
  error: (): Sound => ['error', {}],
  /** the end of a page that scrolls, once each time it is reached (not home or music, whose scroll steps) */
  end: (): Sound => ['knock', { intensity: 0.35 }],
} as const;

/** Timings, ms. */
export const TIMING = {
  /** from the release of a link to the arriving page's chord or bloom (Rohan's rule: "strike on button-down, chord
   *  100ms after release"; chosen on the prototype's gap sheet, to be confirmed by ear on the router) */
  arrive: 100,
  /** between a home stop change's two sounds: "like a click in a lock or ratchet" */
  pair: 160,
  /** at most one stop pair in this long (held keys, a long flick): never half a pair, never a rattle */
  pairEvery: 250,
  /** at most one hover sound in this long: a sweep over a row is a run, not a rattle */
  hoverEvery: 90,
  /** no hover while the page scrolls, nor for this long after */
  scrollQuiet: 300,
  /** at most one slider tick in this long */
  slideEvery: 90,
} as const;

/**
 * Hover, in order: the first tier with an element around the pointer decides, and that element is the one entered
 * (moving about inside it is silent). `small` true plays the higher detent; null is silent.
 * - silent: the piano's keys and the player's position line (played and dragged, not pointed at), paintings that
 *   are a big surface of their own (home's, which are themselves links; a card's painting is a span inside the
 *   card, and the card answers), a picture that opens large, anything disabled;
 * - small: the small parts, the higher detent (palette cells and the theme picker among them);
 * - a home row is one thing, its "read more" pill a thing in it (so the row comes before the plain links);
 * - everything else that can be pressed.
 */
export const HOVER_TIERS: ReadonlyArray<readonly [selector: string, small: boolean | null]> = [
  ['.lcm-key, .m-progress, a.painting, .pp-zoom, :disabled', null],
  [
    '.bar-sound, .gloss-term, .copy-line-btn, .pj-filters a, .sitefoot nav a, .themes button, .theme-pick :is(button, a), ' +
      '.ab-quote-nav button, .pp-toc a, .pp-step a, .rail a, .pp-prose :is(button:not(.pp-zoom), input[type="range"], [role="slider"])',
    true,
  ],
  ['.more, .dish', false],
  ['a[href], button, [role="button"], summary', false],
];

/** Silent when pressed: controls that make sound themselves (the music player and its list, the BQST player, the
 *  piano), home's links to its own stops (the stop change they cause is what sounds), and the theme menu's links
 *  (to another theme of the site: Rohan wanted no sound there). */
export const NO_PRESS =
  '.lcm-key, .m-progress, [data-play], [data-go], #bqst-audio-demo button, .stage a[href^="#"], .theme-menu a, [data-astro-reload]';
/** Inside these the interface makes no sound at all, hover, press or slider: they are soundfeel's own demos, and
 *  an interface sound over a demo's sound would be heard as part of it. */
export const QUIET = '.snd-widget';
/** While one of these is there (a song or the BQST player playing), nothing sounds at all. */
export const PLAYING = '.m-play[aria-pressed="true"], .bqst-audio-play[aria-pressed="true"]';
