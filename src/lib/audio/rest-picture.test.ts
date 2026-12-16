import { describe, expect, test } from 'vitest';
import { FREQ_BANDS, shapedBand } from './analysis';
import {
  ANALYSER, averageSpectrum, byteSpectrumModel, fft, isRestPicture, scopePoints,
  snippetCorrelation, waveFrame,
} from './rest-picture';
import restData from '../../data/music-rest.json';
import { SONGS } from '../../data/music';

const sine = (n: number, cyclesPerSample: number, amp = 1) =>
  Float32Array.from({ length: n }, (_, i) => amp * Math.sin(2 * Math.PI * cyclesPerSample * i));

describe('waveFrame', () => {
  test('takes consecutive samples of the mono mix from one frame, in hundredths', () => {
    // Three frames of four samples: silent, loud, medium. Three quarters up the loudness ranking is the medium one.
    const left = Float32Array.from([0, 0, 0, 0, 1, -1, 1, -1, 0.5, -0.5, 0.25, -0.25]);
    expect(waveFrame(left, left, 4, 4)).toEqual([50, -50, 25, -25]);
    // Fewer points than samples keeps every second sample.
    expect(waveFrame(left, left, 2, 4)).toEqual([50, 25]);
  });
  test('opposite channels cancel in the mono mix, and silence is a flat line', () => {
    const left = Float32Array.from([0.5, -0.5, 0.5, -0.5]);
    expect(waveFrame(left, left.map((v) => -v), 4, 4).every((v) => Object.is(v, 0))).toBe(true);
    expect(waveFrame(new Float32Array(2), new Float32Array(2), 4, 4)).toEqual([0, 0, 0, 0]);
  });
});

describe('snippetCorrelation', () => {
  test('mono is 100, opposite channels -100, silence counts as mono', () => {
    const tone = sine(1000, 0.01);
    expect(snippetCorrelation(tone, tone)).toBe(100);
    expect(snippetCorrelation(tone, tone.map((v) => -v))).toBe(-100);
    expect(snippetCorrelation(new Float32Array(100), new Float32Array(100))).toBe(100);
  });
});

describe('scopePoints', () => {
  test('evenly spaced L/R pairs in hundredths, clamped', () => {
    const left = Float32Array.from([0.1, 0.2, 0.3, 2]);
    const right = Float32Array.from([-0.1, -0.2, -0.3, -2]);
    expect(scopePoints(left, right, 2)).toEqual([20, -20, 100, -100]);
  });
});

describe('fft', () => {
  test('a cosine at bin 3 lands in bins 3 and N-3', () => {
    const n = 16;
    const re = Float64Array.from({ length: n }, (_, i) => Math.cos((2 * Math.PI * 3 * i) / n));
    const im = new Float64Array(n);
    fft(re, im);
    const mags = Array.from(re, (r, k) => Math.hypot(r, im[k]));
    mags.forEach((m, k) => expect(m).toBeCloseTo(k === 3 || k === n - 3 ? n / 2 : 0, 9));
  });
});

describe('byteSpectrumModel', () => {
  test('silence reads zero; a full-scale sine saturates its bin', () => {
    const frame = byteSpectrumModel();
    expect(frame(new Float32Array(ANALYSER.fftSize), ANALYSER.fftSize).every((b) => b === 0)).toBe(true);
    const bin = 100;
    const tone = sine(ANALYSER.fftSize * 8, bin / ANALYSER.fftSize);
    const loud = byteSpectrumModel();
    let bytes: Uint8Array = new Uint8Array();
    // Let the time smoothing settle.
    for (let end = ANALYSER.fftSize; end <= tone.length; end += ANALYSER.fftSize) bytes = loud(tone, end);
    expect(bytes[bin]).toBe(255);
    expect(bytes[bin * 4]).toBeLessThan(bytes[bin]);
  });
});

describe('averageSpectrum', () => {
  test('silence is a flat zero curve', () => {
    const curve = averageSpectrum(new Float32Array(48000));
    expect(curve).toHaveLength(FREQ_BANDS);
    expect(curve.every((c) => c === 0)).toBe(true);
  });
  test('a tone peaks in the band that holds its bin', () => {
    const bin = 200;
    const curve = averageSpectrum(sine(48000, bin / ANALYSER.fftSize, 0.5));
    const peak = curve.indexOf(Math.max(...curve));
    const bins = new Uint8Array(ANALYSER.fftSize / 2);
    bins[bin] = 255;
    const band = Array.from({ length: FREQ_BANDS }, (_, i) => shapedBand(bins, i)).findIndex((v) => v > 0);
    expect(Math.abs(peak - band)).toBeLessThanOrEqual(1);
    expect(curve.every((c) => c >= 0 && c <= 700)).toBe(true);
  });
});

describe('src/data/music-rest.json', () => {
  test('every entry is a known snippet with a drawable picture', () => {
    const audio = new Set(SONGS.map((s) => s.audio));
    for (const [key, entry] of Object.entries(restData)) {
      expect(audio.has(key), key).toBe(true);
      expect(isRestPicture(entry), key).toBe(true);
    }
  });
  test('malformed entries are rejected, so the page falls back to no picture', () => {
    expect(isRestPicture(undefined)).toBe(false);
    expect(isRestPicture({ wave: [0, 0], freq: [], scope: [], corr: 0 })).toBe(false);
    // The first version's envelope data is no longer drawable.
    expect(isRestPicture({ waveMin: [0, 0], waveMax: [0, 0], freq: [], scope: [] })).toBe(false);
  });
});
