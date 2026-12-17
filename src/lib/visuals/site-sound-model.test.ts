import { describe, expect, it } from 'vitest';
import { FIELD_CHORDS, HOME, NAV } from '../../data/sound';
import { fft } from '../audio/rest-picture';
import { hitNames, hits } from '../sound/hits';
import { ingredients, render } from '../sound/render';
import { renderFold } from '../sound/tones';
import {
  CONTACT_LABELS, DEMO_GAIN, FIELD_LABELS, FOLD_STAGES, HIT_START, RIPPLE_NOTES, SLIDERS, SR,
  firstShare, noteName, peakOf, reverbRoom, rippleNotes, rippleRun, tinkle,
} from './site-sound-model';

// Linear convolution by FFT (the reverb is too long to convolve directly in a test).
function convolve(a: Float32Array, b: Float32Array): Float64Array {
  let n = 1;
  while (n < a.length + b.length) n <<= 1;
  const [ar, ai, br, bi] = [0, 0, 0, 0].map(() => new Float64Array(n));
  ar.set(a);
  br.set(b);
  fft(ar, ai);
  fft(br, bi);
  for (let k = 0; k < n; k++) {
    const re = ar[k] * br[k] - ai[k] * bi[k];
    ai[k] = -(ar[k] * bi[k] + ai[k] * br[k]); // conjugated, so a forward FFT inverts it
    ar[k] = re;
  }
  fft(ar, ai);
  return ar.map((v) => v / n);
}

// The scale a ConvolverNode applies to its buffer by default (normalize = true), from the Web Audio spec.
function convolverScale(channels: Float32Array[]): number {
  let power = 0;
  for (const c of channels) for (const v of c) power += v * v;
  return (0.00125 / Math.max(0.000125, Math.sqrt(power / (channels.length * channels[0].length)))) * (44100 / SR);
}

describe('site-sound widgets', () => {
  it('start each hit at a setting the site uses, inside the sliders', () => {
    expect(Object.keys(HIT_START).sort()).toEqual([...hitNames].sort());
    for (const feel of Object.values(HIT_START)) {
      for (const key of ['intensity', 'size', 'ring'] as const) {
        expect(feel[key]).toBeGreaterThanOrEqual(SLIDERS[key].min);
        expect(feel[key]).toBeLessThanOrEqual(SLIDERS[key].max);
      }
    }
  });

  it('never clip at the sliders\' extremes (sampled: full force, ten seeds) or with the demo gain', () => {
    for (const name of hitNames) {
      for (const size of [SLIDERS.size.min, 1, SLIDERS.size.max]) {
        for (const ring of [SLIDERS.ring.min, 1, SLIDERS.ring.max]) {
          for (let seed = 1; seed <= 10; seed++) expect(peakOf(render(hits[name], { ...HIT_START[name], intensity: 1, size, ring }, seed, SR))).toBeLessThan(0.9);
        }
      }
    }
    for (const { stage } of FOLD_STAGES) expect(peakOf(renderFold(NAV.sections['/'], NAV.fold.seconds, NAV.fold.level, SR, stage)) * DEMO_GAIN).toBeLessThan(0.5);
    const room = reverbRoom();
    const wet = HOME.ripple.wet * convolverScale(room);
    FIELD_CHORDS.forEach((_, field) => {
      const dry = rippleRun(field, 1);
      for (const side of room) {
        const tail = convolve(dry, side);
        let top = 0;
        tail.forEach((v, i) => { top = Math.max(top, Math.abs((dry[i] ?? 0) + v * wet)); });
        expect(top * DEMO_GAIN).toBeLessThan(0.5);
      }
    });
  });

  it('names every contact of the recipes that have more than one', () => {
    for (const name of hitNames) {
      const contacts = hits[name].parts.length;
      if (contacts > 1) expect(CONTACT_LABELS[name]).toHaveLength(contacts);
      else expect(CONTACT_LABELS[name]).toBeUndefined();
    }
  });

  // What the strike demo's rows show: a harder hit is a shorter contact, which rings the high resonances more.
  it('a harder hit rings its highest resonance more, against its lowest', () => {
    for (const name of hitNames) {
      const ratio = (intensity: number) => {
        const feel = { ...HIT_START[name], intensity };
        const modes = ingredients(hits[name], feel, 3).map((g, i) => ({ ...g, i })).filter((g) => g.kind === 'mode');
        const [low, high] = [modes.reduce((a, b) => (b.f < a.f ? b : a)), modes.reduce((a, b) => (b.f > a.f ? b : a))];
        const alone = (i: number) => peakOf(render(hits[name], feel, 3, SR, (k) => k === i));
        return alone(high.i) / alone(low.i);
      };
      expect(ratio(1)).toBeGreaterThan(ratio(0.1) * 1.3);
    }
  });

  it('the pluck is what makes the reversed fold start loud', () => {
    const share = (stage: 'struck' | 'reversed' | 'full') => firstShare(renderFold(NAV.sections['/'], NAV.fold.seconds, NAV.fold.level, SR, stage));
    expect(share('reversed')).toBeLessThan(0.1);
    expect(share('full')).toBeGreaterThan(share('reversed') * 3);
    expect(share('struck')).toBeGreaterThan(share('full'));
  });

  it('labels five fields of fourteen rising notes, each field starting higher', () => {
    expect(FIELD_LABELS).toHaveLength(FIELD_CHORDS.length);
    const runs = FIELD_CHORDS.map((_, f) => rippleNotes(f));
    for (const run of runs) {
      expect(run).toHaveLength(RIPPLE_NOTES);
      run.slice(1).forEach((hz, k) => expect(hz).toBeGreaterThan(run[k]));
    }
    runs.slice(1).forEach((run, f) => expect(run[0]).toBeGreaterThan(runs[f][0]));
    expect(rippleRun(0, 1).length).toBeGreaterThan(tinkle(261.63, 1).length);
  });

  it('names notes', () => {
    expect(noteName(261.63)).toBe('C4');
    expect(noteName(440)).toBe('A4');
    expect(noteName(2349.32)).toBe('D7');
    expect(noteName(277.18)).toBe('C♯4');
  });
});
