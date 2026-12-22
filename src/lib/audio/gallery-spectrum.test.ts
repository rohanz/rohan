import { describe, expect, it } from 'vitest';
import { SONGS } from '../../data/music';
import galleryMusic from '../../data/gallery-music.json';
import { ENVELOPE_RATE, SPECTRUM, bandHeight, bandsFor, decodeEnvelope, envelope, restSpectrum } from './gallery-spectrum';

const RATE = 48000;
const sine = (hz: number, seconds: number, amp = 0.5) =>
  Float32Array.from({ length: Math.round(seconds * RATE) }, (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / RATE));

describe('bandsFor', () => {
  it('lays the bands in Hz, so two sample rates put a band on the same frequency', () => {
    for (const rate of [44100, 48000]) {
      const bands = bandsFor(rate);
      expect(bands).toHaveLength(SPECTRUM.bands);
      bands.forEach((b, k) => k && expect(b.at + b.f).toBeGreaterThan(bands[k - 1].at + bands[k - 1].f));
    }
    const centre = (rate: number, k: number) => ((bandsFor(rate)[k].at + bandsFor(rate)[k].f) * rate) / SPECTRUM.fft;
    expect(centre(44100, 64)).toBeCloseTo(centre(48000, 64), 6);
  });
  it('tilts around the pivot: zero there, up above it', () => {
    const bands = bandsFor(RATE);
    expect(bands[0].tilt).toBeLessThan(0);
    expect(bands.at(-1)!.tilt).toBeGreaterThan(0);
  });
});

describe('bandHeight', () => {
  it('maps floor..ceil dB onto 0..1 and clamps; an empty bin counts as silent', () => {
    const band = { at: 10, f: 0, from: 11, to: 10, tilt: 0 };
    const at = (db: number) => bandHeight(Float32Array.from({ length: 20 }, () => db), band);
    expect(at(SPECTRUM.floor)).toBe(0);
    expect(at(SPECTRUM.ceil)).toBe(1);
    expect(at((SPECTRUM.floor + SPECTRUM.ceil) / 2)).toBeCloseTo(0.5);
    expect(at(-Infinity)).toBe(0);
    expect(at(0)).toBe(1);
  });
});

describe('restSpectrum', () => {
  it('stands tallest at the band holding a tone', () => {
    const curve = restSpectrum(sine(1000, 1), RATE);
    const bands = bandsFor(RATE);
    const hz = (k: number) => ((bands[k].at + bands[k].f) * RATE) / SPECTRUM.fft;
    const top = curve.indexOf(Math.max(...curve));
    expect(Math.abs(Math.log2(hz(top) / 1000))).toBeLessThan(0.1);
    expect(curve.every((v) => Number.isInteger(v) && v >= 0 && v <= 1000)).toBe(true);
  });
  it('is all zero for silence', () => {
    expect(restSpectrum(new Float32Array(RATE), RATE).every((v) => v === 0)).toBe(true);
  });
});

describe('envelope', () => {
  it('keeps the lowest and highest sample of every 5 ms, in 127ths, and decodes back', () => {
    const { lo, hi } = envelope(sine(100, 1, 1), RATE);
    expect(lo).toHaveLength(ENVELOPE_RATE);
    // a 100 Hz sine at full scale reaches both peaks in every 10 ms; every 5 ms chunk reaches one of them
    for (let k = 0; k < lo.length; k++) expect(Math.max(-lo[k], hi[k])).toBeGreaterThan(120);
    const b64 = Buffer.from(hi.buffer).toString('base64');
    expect(Array.from(decodeEnvelope(b64), (v) => Math.round(v * 127))).toEqual(Array.from(hi));
  });
});

describe('src/data/gallery-music.json', () => {
  it('has every song, a full resting spectrum and its waveform at ENVELOPE_RATE', () => {
    expect(galleryMusic.rate).toBe(ENVELOPE_RATE);
    const songs = galleryMusic.songs as Record<string, { freq: number[]; lo: string; hi: string }>;
    expect(Object.keys(songs).sort()).toEqual(SONGS.map((s) => s.audio).sort());
    for (const entry of Object.values(songs)) {
      expect(entry.freq).toHaveLength(SPECTRUM.bands);
      const lo = decodeEnvelope(entry.lo), hi = decodeEnvelope(entry.hi);
      expect(lo.length).toBe(hi.length);
      expect(lo.length / ENVELOPE_RATE).toBeGreaterThan(5); // at least the waveform's window
      expect(lo.every((v, k) => v <= hi[k])).toBe(true);
      // no band pinned at the top at rest, and the bass stands off the foot
      expect(Math.max(...entry.freq)).toBeLessThan(900);
      expect(Math.min(...entry.freq.slice(0, 16))).toBeGreaterThan(100);
    }
  });
});
