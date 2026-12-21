// Pure maths for the soundfeel article's widgets (soundfeel.ts draws and
// plays). The sounds come from a copy of soundfeel's model (src/lib/sound),
// not from the library: the demos take a sound apart (each ingredient of a hit
// alone, the fold at each stage of its construction), which the library's
// public API does not offer. The article says so. src/lib/sound/sound.test.ts
// checks the copy renders what the installed soundfeel renders at these settings. The
// fold's 'reversed' stage is soundfeel's fold since 0.3.0, the one the site
// plays; 'full', with the pluck, is the fold before 0.3.0.
// Unit-tested in soundfeel-model.test.ts.
import type { HitName } from '../sound/hits';
import type { Feel } from '../sound/render';

/**
 * Every demo sound is rendered at this rate and played from a buffer at this
 * rate (Web Audio resamples it), so what is drawn is exactly what is heard.
 */
export const SR = 48000;

/**
 * Output gain for the fold demo. On the site the fold sits under the page and
 * is very quiet by design (it peaks at 0.105); alone in an article it is hard
 * to hear. Four times keeps it under 0.5 (tested). The strike demo plays at the
 * site's own level: its hits reach about 0.67 at full force, and hearing
 * softer hits come out quieter is part of what it shows.
 */
export const DEMO_GAIN = 4;

/**
 * Where each hit starts in the strike demo: soundfeel's defaults for these four
 * sounds (`recipeOf(name).defaults`, checked in soundfeel-model.test.ts), which
 * are also the settings the site plays them at.
 */
const plain = { tone: 1, size: 1, ring: 1 };
export const HIT_START: Record<HitName, Feel> = {
  detent: { intensity: 0.29, tone: 1.12, size: 0.84, ring: 0.85 },
  notch: { ...plain, intensity: 0.75 },
  rocker: { ...plain, intensity: 0.7 },
  tine: { ...plain, intensity: 0.58 },
};

/**
 * The fold demo's chord and settings: the home page's C add9 (the site's
 * `SECTIONS['/']` in src/data/soundfeel.ts) at soundfeel's defaults for the fold.
 */
export const FOLD = { notes: [261.63, 392, 587.33, 659.25, 783.99], seconds: 0.24, level: 0.105 };

/** The strike demo's sliders; size and ring are factors around the designed 1. */
export const SLIDERS = {
  intensity: { label: 'how hard', min: 0, max: 1, step: 0.01 },
  size: { label: 'size', min: 0.5, max: 2, step: 0.01 },
  ring: { label: 'ring', min: 0.5, max: 2, step: 0.01 },
} as const;
export type SliderKey = keyof typeof SLIDERS;

/**
 * Plain names for the contacts of the recipes that have more than one (see
 * the comments in hits.ts): the detent's pawl lifts off a tooth then snaps onto
 * the next; the rocker leaves one side then lands on the other.
 */
export const CONTACT_LABELS: Partial<Record<HitName, string[]>> = {
  detent: ['the lift', 'the snap'],
  rocker: ['leaving one side', 'landing on the other'],
};

export const peakOf = (s: Float32Array, from = 0, to = s.length) => {
  let top = 0;
  for (let i = from; i < Math.min(to, s.length); i++) top = Math.max(top, Math.abs(s[i]));
  return top;
};

/** The fold readout: the loudest point in the first 5 ms, as a share of the sound's own peak. */
export const FIRST_MS = 5;
export function firstShare(samples: Float32Array): number {
  return peakOf(samples, 0, Math.round((FIRST_MS / 1000) * SR)) / (peakOf(samples) || 1);
}

export const FOLD_STAGES = [
  { stage: 'struck', label: 'struck' },
  { stage: 'reversed', label: 'reversed' },
  { stage: 'full', label: 'with the pluck' },
] as const;

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
/** Nearest note name with its octave (C4 is middle C). */
export function noteName(hz: number): string {
  const midi = Math.round(69 + 12 * Math.log2(hz / 440));
  return `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}
