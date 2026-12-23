// Gallery's chart series colours (styles/gallery/article.css, .pp-sheet --series-1..5) and how galleryPalette
// hands them out. The colours are checked where they are defined, so a later edit to one hex cannot quietly make
// two series alike: each 3:1 on its sheet, and every pair (ink included, which is a series too) apart to full
// colour vision (OKLab dE x100 >= 15) and under protanopia, deuteranopia and tritanopia (Machado, Oliveira and
// Fernandes 2009 at severity 1.0, dE >= 8). Every pair, not only neighbours: BQST's three mode curves cross.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { galleryPalette } from './themes';
import type { VisualTones } from './palette';

const article = readFileSync('src/styles/gallery/article.css', 'utf8');
const tokens = readFileSync('src/styles/gallery/tokens.css', 'utf8');

const seriesIn = (block: string) => [1, 2, 3, 4, 5].map((i) => block.match(new RegExp(`--series-${i}: (#[0-9a-f]{6})`))![1]);
const dawnBlock = article.slice(article.indexOf('.pp-sheet {'));
const duskBlock = article.slice(article.indexOf('[data-palette="dusk"] .pp-sheet'));
const duskTokens = tokens.slice(tokens.indexOf('[data-palette="dusk"]'));
const PALETTES = {
  dawn: { sheet: dawnBlock.match(/--sheet: (#[0-9a-f]{6})/)![1], ink: dawnBlock.match(/--sheet-ink: (#[0-9a-f]{6})/)![1], series: seriesIn(dawnBlock) },
  dusk: { sheet: duskTokens.match(/--alt: (#[0-9a-f]{6})/)![1], ink: duskTokens.match(/--ink: (#[0-9a-f]{6})/)![1], series: seriesIn(duskBlock) },
};

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c: number) => { c = Math.min(1, Math.max(0, c)); return c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055; };
const lum = (hex: string) => { const [r, g, b] = rgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const MACHADO: Record<string, number[][]> = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
/** OKLab of a colour as seen with `kind` (none: full colour vision); the simulated colour is clipped to sRGB. */
function oklab(hex: string, kind?: string): number[] {
  let c = rgb(hex).map(lin);
  if (kind) c = MACHADO[kind].map((row) => gam(row[0] * c[0] + row[1] * c[1] + row[2] * c[2])).map(lin);
  const [r, g, b] = c;
  const [l, m, s] = [
    0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b,
    0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b,
    0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b,
  ].map(Math.cbrt);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
const dE = (a: string, b: string, kind?: string) => 100 * Math.hypot(...oklab(a, kind).map((v, i) => v - oklab(b, kind)[i]));

describe.each(Object.entries(PALETTES))('gallery series colours in %s', (_, p) => {
  it('each is 3:1 on the sheet', () => {
    for (const c of p.series) expect(contrast(c, p.sheet), c).toBeGreaterThanOrEqual(3);
  });
  it('every pair, ink included, stays apart to full colour vision and under the three deficiencies', () => {
    const all = [...p.series, p.ink];
    for (let i = 0; i < all.length; i++) {
      for (let j = i + 1; j < all.length; j++) {
        expect(dE(all[i], all[j]), `${all[i]} / ${all[j]}`).toBeGreaterThanOrEqual(15);
        for (const kind of Object.keys(MACHADO)) expect(dE(all[i], all[j], kind), `${all[i]} / ${all[j]} ${kind}`).toBeGreaterThanOrEqual(8);
      }
    }
  });
});

describe('galleryPalette and the series colours', () => {
  const base: VisualTones = { ink: '#1a1a1a', soft: '#6f6e6b', sheet: '#faf8f4', fill: '#c4e3cf', line: '#5f6b64' };
  const faces = { ui: 'sans-serif', figures: 'monospace' };
  it('without them, draws in tones only, as before', () => {
    const p = galleryPalette(base, faces);
    expect(p.bqst.modes).toBeUndefined();
    expect(p.qlf.cheat).toBe(base.line);
    expect([p.qlf.bookBuy, p.qlf.bookSell]).toEqual([base.fill, base.line]);
  });
  it('with them, gives each write-up one meaning per colour', () => {
    const series = PALETTES.dawn.series;
    const p = galleryPalette({ ...base, series, good: series[3], bad: series[4] }, faces);
    // bqst: the modes take 2, 5 and 3, so the aliasing harmonics take 1, not a warning red that would read as grit
    expect(p.bqst.modes).toEqual({ cream: series[1], grit: series[4], bloom: series[2] });
    expect([p.bqst.aliasOversampled, p.bqst.aliasWarn, p.bqst.aliasAudible]).toEqual([series[0], series[0], base.ink]);
    // quantlab-research: every flawed method is the bad colour, the sound ones ink
    expect([p.qlf.cheat, p.qlf.ols, p.qlf.survivors]).toEqual([series[4], series[4], series[4]]);
    expect([p.qlf.honest, p.qlf.kalman, p.qlf.rsp]).toEqual([base.ink, base.ink, base.ink]);
    // quantlab-systems: buy and sell follow the trading convention, green and red (red is also its rejection,
    // told apart by form); text on the green buy block is ink
    expect([p.qlf.bookBuy, p.qlf.bookSell, p.qlf.onFill]).toEqual([series[3], series[4], base.ink]);
    // quantlab-agentic: the benchmark's second series is 1
    expect(p.qla.agentComparison).toBe(series[0]);
  });
});
