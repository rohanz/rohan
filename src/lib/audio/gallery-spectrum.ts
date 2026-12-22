// The gallery music page's spectrum and waveform: the one definition of how the spectrum drawing reads an
// analyser, used both live (scripts/gallery/music.ts, from AnalyserNode.getFloatFrequencyData) and at rest
// (tools/music-rest-data.mjs, which models that analyser over the decoded snippet and stores the average in
// src/data/gallery-music.json). Rest and live go through bandHeight(), so the two cannot drift apart.
//
// Not the classic page's spectrum (analysis.ts): that one reads the analyser's byte output, which stops at
// -30 dB; these loud masters' bass is louder than that and lay flat against the top. This one reads dB.
import { fft } from './rest-picture';

/**
 * - fft, smoothing: the AnalyserNode's fftSize and smoothingTimeConstant (4096: at 1024 the bass bands were
 *   all read between the same two or three bins).
 * - bands, lo, hi: log-spaced bands from lo to hi Hz (below 40 Hz and above 16 kHz these masters and their
 *   MP3 encoding hold almost nothing).
 * - tilt, pivot: dB per octave added around pivot Hz, the usual analyser slope; without it the bass towers.
 * - floor, ceil: the dB (after tilt) at the drawing's foot and top. On the four snippets the loudest band of
 *   any frame is about -30 dB and a typical one -50 to -60, so nothing reaches the top.
 * - silent: the dB an empty bin counts as (the analyser says minus infinity).
 */
export const SPECTRUM = {
  fft: 4096, smoothing: 0.8, bands: 128, lo: 40, hi: 16000, tilt: 4.5, pivot: 1000, floor: -90, ceil: -26, silent: -200,
} as const;

/** The waveform's resolution: lowest and highest sample per 1/rate seconds. 200 (5 ms) keeps every pixel
 *  column of a five-second window filled up to 1000 columns wide. */
export const ENVELOPE_RATE = 200;

export interface Band {
  /** The bin below the band's centre, and how far (0..1) the centre lies towards the next. */
  at: number;
  f: number;
  /** The whole bins inside the band (from > to for a bass band narrower than a bin). */
  from: number;
  to: number;
  /** dB added for the display slope. */
  tilt: number;
}

/** How the bands lie on an analyser's bins at this sample rate. Placed in Hz, so 44.1 and 48 kHz agree. */
export function bandsFor(sampleRate: number): Band[] {
  const S = SPECTRUM;
  const perHz = S.fft / sampleRate;
  const edge = (k: number) => S.lo * (S.hi / S.lo) ** (k / S.bands) * perHz;
  return Array.from({ length: S.bands }, (_, k) => {
    const a = edge(k), b = edge(k + 1), c = Math.sqrt(a * b);
    return { at: Math.floor(c), f: c - Math.floor(c), from: Math.ceil(a), to: Math.floor(b), tilt: S.tilt * Math.log2(c / perHz / S.pivot) };
  });
}

/** One band's height (0..1) from one frame of dB per bin: the level at its centre, read between the two
 *  bins it lies between (or the bass draws as steps), or the loudest bin inside it if louder; plus the tilt. */
export function bandHeight(db: ArrayLike<number>, band: Band): number {
  const S = SPECTRUM;
  const bin = (k: number) => Math.max(db[k], S.silent);
  let level = bin(band.at) * (1 - band.f) + bin(band.at + 1) * band.f;
  for (let k = band.from; k <= band.to; k++) level = Math.max(level, bin(k));
  return Math.min(1, Math.max(0, (level + band.tilt - S.floor) / (S.ceil - S.floor)));
}

/**
 * The resting spectrum: the live drawing averaged over the whole snippet, in thousandths of its height. A
 * model of the AnalyserNode read once per 60 fps frame, after the Web Audio spec: the last `fft` samples under
 * a Blackman window, |FFT| / fft, smoothed over time, in dB; then bandHeight().
 */
export function restSpectrum(mono: Float32Array, sampleRate: number, fps = 60): number[] {
  const n = SPECTRUM.fft, hop = Math.round(sampleRate / fps), bands = bandsFor(sampleRate);
  const window = Float64Array.from({ length: n }, (_, i) => {
    const t = (2 * Math.PI * i) / n;
    return 0.42 - 0.5 * Math.cos(t) + 0.08 * Math.cos(2 * t);
  });
  const re = new Float64Array(n), im = new Float64Array(n);
  const smoothed = new Float64Array(n / 2), db = new Float64Array(n / 2), sums = new Float64Array(bands.length);
  let frames = 0;
  for (let end = n; end <= mono.length; end += hop) {
    for (let i = 0; i < n; i++) { re[i] = mono[end - n + i] * window[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < n / 2; k++) {
      smoothed[k] = SPECTRUM.smoothing * smoothed[k] + (1 - SPECTRUM.smoothing) * (Math.hypot(re[k], im[k]) / n);
      db[k] = smoothed[k] > 0 ? 20 * Math.log10(smoothed[k]) : -Infinity;
    }
    bands.forEach((band, b) => { sums[b] += bandHeight(db, band); });
    frames++;
  }
  return Array.from(sums, (s) => Math.round((frames ? s / frames : 0) * 1000));
}

/** The snippet's waveform as an audio editor draws it: the lowest and highest sample of every 1/ENVELOPE_RATE
 *  seconds of the mono mix, in 127ths. */
export function envelope(mono: Float32Array, sampleRate: number): { lo: Int8Array; hi: Int8Array } {
  const step = sampleRate / ENVELOPE_RATE, count = Math.floor(mono.length / step);
  const lo = new Int8Array(count), hi = new Int8Array(count);
  const q = (v: number) => Math.round(Math.max(-1, Math.min(1, v)) * 127);
  for (let c = 0; c < count; c++) {
    let a = Infinity, b = -Infinity;
    for (let i = Math.floor(c * step), to = Math.floor((c + 1) * step); i < to; i++) { a = Math.min(a, mono[i]); b = Math.max(b, mono[i]); }
    lo[c] = q(a); hi[c] = q(b);
  }
  return { lo, hi };
}

/** A stored envelope half (base64 of signed bytes, as the tool writes it) as -1..1. */
export function decodeEnvelope(base64: string): Float32Array {
  const bytes = Uint8Array.from(atob(base64), (ch) => ch.charCodeAt(0));
  return Float32Array.from(new Int8Array(bytes.buffer), (v) => v / 127);
}
