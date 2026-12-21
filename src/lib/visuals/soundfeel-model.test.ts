import { noteHz, recipeOf } from 'soundfeel/core';
import { describe, expect, it } from 'vitest';
import { SECTIONS } from '../../data/soundfeel';
import { renderFold } from '../sound/fold';
import { hitNames, hits } from '../sound/hits';
import { DEFAULT_FEEL, ingredients, render } from '../sound/render';
import { CONTACT_LABELS, DEMO_GAIN, FOLD, FOLD_STAGES, HIT_START, SLIDERS, SR, firstShare, noteName, peakOf } from './soundfeel-model';

describe('soundfeel article widgets', () => {
  it('start each hit at soundfeel’s defaults, and fold the home page’s chord', () => {
    for (const name of hitNames) expect(HIT_START[name], name).toEqual({ ...DEFAULT_FEEL, ...recipeOf(name)!.defaults });
    FOLD.notes.forEach((hz, i) => expect(Math.abs(1200 * Math.log2(hz / noteHz(SECTIONS['/'][i])))).toBeLessThan(1));
  });

  it('start each hit inside the sliders', () => {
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
    for (const { stage } of FOLD_STAGES) expect(peakOf(renderFold(FOLD.notes, FOLD.seconds, FOLD.level, SR, stage)) * DEMO_GAIN).toBeLessThan(0.5);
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
    const share = (stage: 'struck' | 'reversed' | 'full') => firstShare(renderFold(FOLD.notes, FOLD.seconds, FOLD.level, SR, stage));
    expect(share('reversed')).toBeLessThan(0.1);
    expect(share('full')).toBeGreaterThan(share('reversed') * 3);
    expect(share('struck')).toBeGreaterThan(share('full'));
  });


  it('names notes', () => {
    expect(noteName(261.63)).toBe('C4');
    expect(noteName(440)).toBe('A4');
    expect(noteName(2349.32)).toBe('D7');
    expect(noteName(277.18)).toBe('C♯4');
  });
});
