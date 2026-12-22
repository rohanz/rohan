import { describe, expect, it } from 'vitest';
import { ART_NAMES, samplePaper, samplePreview, widthsFor } from './art';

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
  it('has exactly the 24 paintings the pages use', () => {
    expect(ART_NAMES).toEqual(Object.keys(PAPER).sort());
  });

  it.each(Object.entries(PAPER))('%s: sampled paper colour is near %s', async (name, paper) => {
    // sharp and Pillow decode and resample a hair differently: allow 2 per channel.
    const got = await samplePaper(`src/assets/gallery/art/${name}.jpg`);
    const ch = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    ch(got).forEach((v, i) => expect(Math.abs(v - ch(paper)[i])).toBeLessThanOrEqual(2));
  });

  it('makes a small WebP preview', async () => {
    const uri = await samplePreview('src/assets/gallery/art/hero.jpg');
    expect(uri).toMatch(/^data:image\/webp;base64,/);
    expect(uri.length).toBeLessThan(2000);
  });

  it('derives 480, 800 and the full width, skipping any not smaller than the master', () => {
    expect(widthsFor(1122)).toEqual([480, 800, 1122]);
    expect(widthsFor(1400)).toEqual([480, 800, 1400]);
    expect(widthsFor(600)).toEqual([480, 600]);
    expect(widthsFor(400)).toEqual([400]);
  });
});
