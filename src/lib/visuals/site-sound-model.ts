// Pure maths for the site-sound article's widgets (site-sound.ts draws and
// plays). Everything here is computed from the sound engine (src/lib/sound)
// and the recorded settings (src/data/sound.ts), so the widgets show and play
// the site's real sounds. Unit-tested in site-sound-model.test.ts.
import { FIELD_CHORDS, HOME, HOVER, rippleNote } from '../../data/sound';
import type { HitName } from '../sound/hits';
import type { Feel } from '../sound/render';
import { renderTinkle, reverbTail } from '../sound/tones';

/**
 * Every demo sound is rendered at this rate and played from a buffer at this
 * rate (Web Audio resamples it), so what is drawn is exactly what is heard.
 */
export const SR = 48000;

/**
 * Output gain for the fold and ripple demos. On the site both sit under the
 * page and are very quiet by design (a ripple note peaks near 0.06, the fold at
 * 0.105); alone in an article they are hard to hear. Four times keeps a whole
 * ripple run with its reverb under 0.5 (tested). The strike demo plays at the
 * site's own level: its hits reach about 0.67 at full force, and hearing
 * softer hits come out quieter is part of what it shows.
 */
export const DEMO_GAIN = 4;

/** Where each hit starts in the strike demo: the settings the site plays it at. */
export const HIT_START: Record<HitName, Feel> = {
  detent: HOVER.feel,
  notch: HOME.checkpoint,
  rocker: HOME.cardOn,
  tine: HOME.keys,
};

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

/** Labels for the five fields' chords, from the comments on FIELD_CHORDS. */
export const FIELD_LABELS = ['c add9', 'd minor 7', 'e minor 7', 'f major 7', 'c add9, an octave up'];

/** A field has fourteen ripple rings, so fourteen notes. */
export const RIPPLE_NOTES = 14;
/** Seconds between notes when a field's run is played. */
export const RIPPLE_STEP = 0.11;

export const rippleNotes = (field: number) =>
  Array.from({ length: RIPPLE_NOTES }, (_, k) => rippleNote(FIELD_CHORDS[field], k));

/** One ripple note as the home page plucks it. */
export const tinkle = (hz: number, seed: number) => renderTinkle(hz, HOME.ripple.intensity, seed, SR, HOME.ripple.tone);

/** A field's fourteen notes, rising, RIPPLE_STEP apart, mixed into one buffer (dry; the reverb is added on playback). */
export function rippleRun(field: number, seed: number): Float32Array {
  const notes = rippleNotes(field).map((hz, k) => tinkle(hz, seed + k));
  const step = Math.round(RIPPLE_STEP * SR);
  const out = new Float32Array(step * (RIPPLE_NOTES - 1) + notes[0].length);
  notes.forEach((s, k) => s.forEach((v, i) => { out[k * step + i] += v; }));
  return out;
}

/** The reverb's room as player.ts makes it: 2.4 s of tail, different noise left and right. */
export const reverbRoom = (): [Float32Array, Float32Array] => [reverbTail(2.4, 11, SR), reverbTail(2.4, 12, SR)];

const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
/** Nearest note name with its octave (C4 is middle C). */
export function noteName(hz: number): string {
  const midi = Math.round(69 + 12 * Math.log2(hz / 440));
  return `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}
