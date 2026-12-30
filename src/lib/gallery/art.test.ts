import { describe, expect, it } from 'vitest';
import { ART_NAMES, PREVIEW_W, samplePaper, samplePreview, washOf, widthsFor } from './art';
import { SONGS } from '../../data/music';

// The paper colour under each painting, as the prototype's build sampled it (its data.js).
const PAPER: Record<string, string> = {
  'about': '#fcd7a6',
  'bqst': '#fcd7a0',
  'careersphere': '#fcd39d',
  'clickstream-engine': '#fcdfaf',
  'datacenter-atlas': '#fbdbad',
  'hero': '#f9d8b2',
  'kite': '#fcdbad',
  'kites-home': '#f6cf9f',
  'live-chord-monitor': '#fdd8aa',
  'mle-agent': '#fbce9d',
  'mpst': '#f9debb', // sampled by samplePaper itself (Dec 2026), after the prototype
  'patentease': '#fcd7a2',
  'quantlab-agentic': '#fbdaaa',
  'quantlab-analyst': '#fbe2c1',
  'quantlab-research': '#f9d5a4',
  'quantlab-systems': '#f8dbb6',
  'room': '#fde0b6',
  'song-call-me-back': '#fadbb2',
  'song-dont-want-me': '#f5d3ad',
  'song-loose-ends': '#f9d6ab',
  'song-where-have-u-been': '#f9d5a8',
  'soundfeel': '#fcd8a7',
  'tesla-feed': '#fbd6a9',
  'this-website': '#fcdaae',
  'yourcast': '#fbdbb4',
};

describe('gallery paintings', () => {
  it('has exactly the 25 paintings the pages use', () => {
    expect(ART_NAMES).toEqual(Object.keys(PAPER).sort());
  });

  it.each(Object.entries(PAPER))('%s: sampled paper colour is near %s', async (name, paper) => {
    // sharp and Pillow decode and resample a hair differently: allow 2 per channel.
    const got = await samplePaper(`src/assets/gallery/art/${name}.jpg`);
    const ch = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    ch(got).forEach((v, i) => expect(Math.abs(v - ch(paper)[i])).toBeLessThanOrEqual(2));
  });

  // The wash under a loading painting (GalleryPicture --ph-blur): see samplePreview for why it is built so.
  it.each(ART_NAMES)('%s: its preview is a small SVG blur of a 16px copy, in the painting\'s proportions', async (name) => {
    const css = await samplePreview(`src/assets/gallery/art/${name}.jpg`);
    const svg = decodeURIComponent(css.slice('url("data:image/svg+xml,'.length, -'")'.length));
    expect(svg).toContain("color-interpolation-filters='sRGB'");
    expect(svg).toMatch(/<feGaussianBlur stdDeviation='[\d.]+'\/>/);
    const [, w, h] = svg.match(/viewBox='0 0 (\d+) (\d+)'/)!.map(Number);
    expect(w).toBe(PREVIEW_W);
    const tall = name.startsWith('song-') || name === 'kite' ? undefined : 1402 / 1122;
    if (tall) expect(h).toBe(Math.round(PREVIEW_W * tall));
    // nothing in it that would end the CSS url("...") or the style attribute early
    expect(svg).not.toMatch(/"/);
    // the page weight: about 200 bytes of WebP, under 600 characters in all
    const webp = Buffer.from(svg.match(/base64,([^']+)'/)![1], 'base64');
    expect(webp.length).toBeLessThan(260);
    expect(css.length).toBeLessThan(700);
  });

  // A cover or a write-up's picture (washOf, public/): an opaque one keeps square edges (the blur's alpha set back
  // to 1), one with transparency blurs into the sheet; a missing file has none.
  it.each(SONGS.map((s) => s.cover))('the cover %s has a square-edged wash', async (cover) => {
    const css = await washOf(cover);
    expect(css).toMatch(/feGaussianBlur.*feFuncA/);
    expect(css!.length).toBeLessThan(900);
  });
  it('a transparent picture\'s wash keeps its blur into the sheet; a missing one has none', async () => {
    expect(await washOf('/assets/images/projects/bqst/asset-knob-large.webp')).not.toMatch(/feFuncA/);
    expect(await washOf('/assets/images/projects/careersphere/sphere.webp?v=1')).toMatch(/feFuncA/);
    expect(await washOf('/assets/images/nothing-here.webp')).toBeUndefined();
  });

  it('derives 480, 800 and the full width, skipping any not smaller than the master', () => {
    expect(widthsFor(1122)).toEqual([480, 800, 1122]);
    expect(widthsFor(1400)).toEqual([480, 800, 1400]);
    expect(widthsFor(600)).toEqual([480, 600]);
    expect(widthsFor(400)).toEqual([400]);
  });
});
