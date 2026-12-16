// The classic music page's resting picture: each meter frozen on one moment
// of its snippet, shown dimmed while a row is not playing. This file is the
// analysis only (decoded PCM -> numbers). It is run by hand (npm run music:rest,
// tools/music-rest-data.mjs) and the resulting src/data/music-rest.json is committed; the page
// draws those numbers with the live meters' own code (drawSignal in
// src/scripts/swiss/music-viz.ts), so rest and live cannot drift apart.
import { FREQ_BANDS, shapedBand, smoothCurve } from './analysis';

/** One snippet's resting picture, as stored in src/data/music-rest.json.
 *  Integers keep the file small: amplitudes are hundredths of full scale,
 *  spectrum heights thousandths of the meter's height. */
export interface RestPicture {
  /** One live frame of the mono mix ((L + R) / 2), WAVE_POINTS samples, -100..100. */
  wave: number[];
  /** FREQ_BANDS heights, 0..1000: the live spectrum's curve averaged over the snippet. */
  freq: number[];
  /** Interleaved L, R sample pairs, -100..100, spread evenly through the snippet. */
  scope: number[];
  /** How alike left and right are over the snippet, -100 (opposite) to 100 (mono). */
  corr: number;
}

// The live waveform draws one analyser buffer, WAVE_FRAME samples (43ms at
// 48kHz), per frame. The resting trace is one such buffer; every fourth sample
// is kept, which is still two points per pixel at the cell's widest.
export const WAVE_FRAME = 2048;
export const WAVE_POINTS = 512;
// As many dots as the live scope plots per frame.
export const SCOPE_POINTS = 512;

// -- analysis (build time) ---------------------------------------------------

/**
 * One frame of the mono mix to stand for the snippet: of all the consecutive
 * WAVE_FRAME-sample frames, the one whose loudness (RMS) sits three quarters
 * of the way up the ranking. That is a typical full passage: not an intro or a
 * gap, and not the single loudest instant either.
 */
export function waveFrame(left: Float32Array, right: Float32Array, points = WAVE_POINTS, frame = WAVE_FRAME): number[] {
  const n = Math.min(left.length, right.length);
  const frames: { start: number; rms: number }[] = [];
  for (let start = 0; start + frame <= n; start += frame) {
    let sum = 0;
    for (let i = start; i < start + frame; i++) sum += ((left[i] + right[i]) / 2) ** 2;
    frames.push({ start, rms: Math.sqrt(sum / frame) });
  }
  if (!frames.length) return new Array<number>(points).fill(0);
  const ranked = [...frames].sort((a, b) => a.rms - b.rms);
  const { start } = ranked[Math.floor((ranked.length - 1) * 0.75)];
  const step = frame / points;
  return Array.from({ length: points }, (_, p) => {
    const i = start + Math.floor(p * step);
    return toHundredths((left[i] + right[i]) / 2);
  });
}

/** Pearson correlation of the two channels over the whole snippet, in hundredths (silence counts as mono, like the live meter). */
export function snippetCorrelation(left: Float32Array, right: Float32Array): number {
  const n = Math.min(left.length, right.length);
  let sl = 0, sr = 0;
  for (let i = 0; i < n; i++) { sl += left[i]; sr += right[i]; }
  const ml = sl / (n || 1), mr = sr / (n || 1);
  let num = 0, dl = 0, dr = 0;
  for (let i = 0; i < n; i++) { const a = left[i] - ml, b = right[i] - mr; num += a * b; dl += a * a; dr += b * b; }
  const den = Math.sqrt(dl * dr);
  return toHundredths(den > 1e-9 ? num / den : 1);
}

/** `count` L/R pairs at even steps (offset half a step), as hundredths. */
export function scopePoints(left: Float32Array, right: Float32Array, count = SCOPE_POINTS): number[] {
  const n = Math.min(left.length, right.length);
  if (!n) return [];
  const out: number[] = [];
  for (let p = 0; p < count; p++) {
    const i = Math.min(n - 1, Math.floor(((p + 0.5) * n) / count));
    out.push(toHundredths(left[i]), toHundredths(right[i]));
  }
  return out;
}

const toHundredths = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 100) + 0; // + 0 turns -0 into 0

// The live page's analyser (src/lib/audio/graph.ts: fftSize 4096, smoothing
// 0.78) with the Web Audio default dB range, modelled after the Web Audio
// spec's getByteFrequencyData: Blackman window, |FFT| / N, smoothing over
// time, dB, then -100..-30 dB mapped onto 0..255.
export const ANALYSER = { fftSize: 4096, smoothing: 0.78, minDb: -100, maxDb: -30 } as const;

/** In-place iterative radix-2 forward FFT; `re.length` must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const wr = Math.cos(ang * k);
        const wi = Math.sin(ang * k);
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * wr - im[b] * wi;
        const ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}

/** A stateful model of the analyser's byte-frequency output. */
export function byteSpectrumModel(fftSize: number = ANALYSER.fftSize) {
  const window = Float64Array.from({ length: fftSize }, (_, i) => {
    const t = (2 * Math.PI * i) / fftSize;
    return 0.42 - 0.5 * Math.cos(t) + 0.08 * Math.cos(2 * t);
  });
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  const smoothed = new Float64Array(fftSize / 2);
  const out = new Uint8Array(fftSize / 2);
  /** The byte spectrum of the `fftSize` samples ending at `end` (zeros before 0). */
  return (mono: Float32Array, end: number): Uint8Array => {
    for (let i = 0; i < fftSize; i++) {
      const s = end - fftSize + i;
      re[i] = (s >= 0 && s < mono.length ? mono[s] : 0) * window[i];
      im[i] = 0;
    }
    fft(re, im);
    const range = ANALYSER.maxDb - ANALYSER.minDb;
    for (let k = 0; k < fftSize / 2; k++) {
      const mag = Math.hypot(re[k], im[k]) / fftSize;
      smoothed[k] = ANALYSER.smoothing * smoothed[k] + (1 - ANALYSER.smoothing) * mag;
      const db = smoothed[k] > 0 ? 20 * Math.log10(smoothed[k]) : -Infinity;
      out[k] = Math.max(0, Math.min(255, Math.floor((255 / range) * (db - ANALYSER.minDb))));
    }
    return out;
  };
}

/**
 * The live spectrum's curve, averaged: one analyser frame every `hop` samples
 * (800 is one 60fps frame at 48kHz), each reduced to bands by `shapedBand`
 * like the live meter, averaged, then smoothed by `smoothCurve` as drawn.
 * The live per-band smoothing is a one-pole filter, which leaves the average
 * unchanged, so it is skipped. Returns thousandths of the meter's height.
 */
export function averageSpectrum(mono: Float32Array, hop = 800): number[] {
  const frame = byteSpectrumModel();
  const sums = new Float64Array(FREQ_BANDS);
  let frames = 0;
  for (let end = hop; end <= mono.length; end += hop) {
    const bytes = frame(mono, end);
    for (let i = 0; i < FREQ_BANDS; i++) sums[i] += shapedBand(bytes, i);
    frames++;
  }
  const curve = new Float64Array(FREQ_BANDS);
  smoothCurve(frames ? sums.map((s) => s / frames) : sums, curve);
  return Array.from(curve, (c) => Math.round(c * 1000));
}

/** Everything the page stores for one snippet, from its decoded channels. */
export function analyseSnippet(left: Float32Array, right: Float32Array): RestPicture {
  const mono = left.map((l, i) => (l + (right[i] ?? 0)) / 2);
  return { wave: waveFrame(left, right), freq: averageSpectrum(mono), scope: scopePoints(left, right), corr: snippetCorrelation(left, right) };
}

/** Whether a stored entry has the shape the page draws (else: no resting picture). */
export function isRestPicture(value: unknown): value is RestPicture {
  const v = value as RestPicture | null;
  const ints = (a: unknown) => Array.isArray(a) && a.every(Number.isInteger);
  return !!v && ints(v.wave) && v.wave.length > 1 && ints(v.freq) && v.freq.length === FREQ_BANDS
    && ints(v.scope) && v.scope.length % 2 === 0 && Number.isInteger(v.corr) && Math.abs(v.corr) <= 100;
}
