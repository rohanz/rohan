import { describe, expect, it } from 'vitest';
import { parallelLanes, parallelSignal, processNotes, saturate, squash, waveLanes } from './demo-dsp';

describe('why split into bands', () => {
  it('whole mix squashes the high note at the bass peaks; per band keeps it steady', () => {
    for (const drive of [12, 24]) {
      expect(squash(waveLanes('whole', drive).high)).toBeLessThan(0.4);
      expect(squash(waveLanes('bands', drive).high)).toBeGreaterThan(0.97);
    }
  });

  it('more drive squashes more in whole mix', () => {
    expect(squash(waveLanes('whole', 0).high)).toBeGreaterThan(0.8);
    expect(squash(waveLanes('whole', 24).high)).toBeLessThan(squash(waveLanes('whole', 12).high));
  });

  it('per band, the sound is each note saturated on its own', () => {
    const low = Float64Array.of(0.2, -0.25), high = Float64Array.of(0.05, 0.07);
    const out = processNotes('bands', 12, low, high), g = 10 ** (12 / 20);
    expect(out[1]).toBeCloseTo(saturate(-0.25, g) + saturate(0.07, g), 12);
    expect(processNotes('whole', 12, low, high)[1]).toBeCloseTo(saturate(-0.18, g), 12);
  });
});

describe('parallel', () => {
  const x = parallelSignal(600);

  it('at 0 % mix the output is the original and nothing is added', () => {
    const { added, output, original } = parallelLanes(x, 0);
    expect(original).toBe(x);
    expect(Array.from(output)).toEqual(Array.from(x));
    expect(added.every((v) => v === 0)).toBe(true);
  });

  it('at 100 % the output is the saturated signal, and the original is untouched', () => {
    const copy = Float64Array.from(x);
    const { output } = parallelLanes(x, 1);
    expect(Array.from(x)).toEqual(Array.from(copy));
    for (let i = 0; i < x.length; i++) expect(output[i]).toBeCloseTo(Math.tanh(3 * x[i]) / 3, 12);
    const half = parallelLanes(x, 0.5).added, full = parallelLanes(x, 1).added;
    for (let i = 0; i < x.length; i++) expect(half[i]).toBeCloseTo(full[i] / 2, 12);
  });
});
