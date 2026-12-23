// The themes' concrete palettes, mapped onto the role tokens in `palette.ts`.
// Every value in the forks' palettes is the literal that fork already painted
// with — this file exists to name them, not to change them. Gallery's is built
// from the page's own tokens (below).

import type { VisualPalette, VisualTones } from './palette';
import { withOklchHue } from './color';

// The A/B demo's Grit take: the red twin (OKLCH hue 25) of the Cream colour.
const gritTwin = (cream: string) => withOklchHue(cream, 25);

// ------------------------------------------------------------
// classic (the default theme) — the ONLY fork with dark mode
// ------------------------------------------------------------
// Built per call so the theme listener can rebuild and redraw. The chart-series
// amber is bright in dark and a dark amber in light: the muted brown site
// accent is invisible against chart greys and isn't amber.

const CLASSIC_AMBER = '#FFCC80';
const CLASSIC_RED = '#E05555';
const CLASSIC_BROWN = '#8D6E63';

export function classicPalette(isLight: boolean): VisualPalette {
  const ink = (a: number) => (isLight ? `rgba(62,39,35,${a})` : `rgba(232,230,227,${a})`);
  // qlfAccent / qlfWarn in the old `shared.js`
  const accent = isLight ? '#C77800' : '#FFCC80';
  const warn = isLight ? '#B23B3B' : '#E05555';
  return {
    ink,
    fonts: { ui: 'Inter, sans-serif', title: 'Chillax, Inter, sans-serif' },
    bqst: {
      seriesPrimary: CLASSIC_AMBER,
      seriesComparison: CLASSIC_RED,
      seriesBloom: isLight ? '#2E8B7E' : '#5CC4B4',
      seriesReference: CLASSIC_BROWN,
      seriesReferenceAlpha: 0.48,
      aliasAudible: isLight ? CLASSIC_BROWN : '#A98778',
      aliasOversampled: CLASSIC_AMBER,
      aliasWarn: CLASSIC_RED,
      aliasBandHeadroom: isLight ? 'rgba(141, 110, 99, 0.10)' : 'rgba(141, 110, 99, 0.09)',
      waveProcessed: '#FFADCB', // classic's bqst-demo.js still paints its own
      waveGrit: gritTwin('#FFADCB'),
    },
    qla: {
      compoundCurve: accent,
      compoundModelMarker: ink(0.85),
      rosterSeries: accent,
      quantImportant: accent,
      // Opaque equivalent of ink(0.55) pre-blended onto each theme's
      // background: dots must be solid or the connector line ghosts through.
      quantDot: isLight ? '#90817B' : '#8B8A92',
      agentComparison: warn,
    },
    qlf: {
      cheat: warn,
      honest: accent,
      hold: ink(0.55),
      kalman: accent,
      ols: warn,
      survivors: warn,
      rsp: accent,
      wedgeFill: isLight ? 'rgba(178,59,59,0.14)' : 'rgba(224,85,85,0.16)',
      wedgeGapLabelPx: 11,
      wedgeGapLabelDx: 12,
    },
  };
}

// ------------------------------------------------------------
// transit — light only
// ------------------------------------------------------------
// Train-line blue is the comparison series, the projects red the primary, and
// a warm grey the dry/reference.

const TRANSIT_BLUE = '#33b4e5';
const TRANSIT_RED = '#d13d59';
const TRANSIT_MUTED = '#8a8578';

export const transitPalette: VisualPalette = (() => {
  const ink = (a: number) => `rgba(26,26,26,${a})`;
  return {
    ink,
    fonts: { ui: 'Inter, sans-serif', title: "'Helvetica Neue', Helvetica, Arial, sans-serif" },
    bqst: {
      seriesPrimary: TRANSIT_BLUE,
      seriesComparison: TRANSIT_RED,
      seriesBloom: '#2e9e5b',
      seriesReference: TRANSIT_MUTED,
      seriesReferenceAlpha: 0.48,
      aliasAudible: TRANSIT_MUTED,
      aliasOversampled: TRANSIT_BLUE,
      aliasWarn: TRANSIT_RED,
      aliasBandHeadroom: 'rgba(138,133,120, 0.1)',
      waveProcessed: '#e488ad',
      waveGrit: gritTwin('#e488ad'),
    },
    qla: {
      compoundCurve: TRANSIT_RED,
      compoundModelMarker: ink(0.85),
      rosterSeries: TRANSIT_RED,
      quantImportant: TRANSIT_RED,
      // Opaque equivalent of ink@0.55 pre-blended onto the card (#eae7de).
      quantDot: '#7a7875',
      agentComparison: TRANSIT_BLUE,
    },
    qlf: {
      cheat: TRANSIT_RED,
      honest: TRANSIT_BLUE,
      hold: ink(0.55),
      kalman: TRANSIT_RED,
      ols: TRANSIT_BLUE,
      survivors: TRANSIT_RED,
      rsp: TRANSIT_BLUE,
      wedgeFill: 'rgba(209,61,89,0.13)',
      wedgeGapLabelPx: 11,
      wedgeGapLabelDx: 12,
    },
  };
})();

// ------------------------------------------------------------
// blueprint — light only
// ------------------------------------------------------------
// Chart series avoid ink navy (too close to the chrome grey in value): poppy
// red is primary, chrome grey the reference, and a lighter blueprint blue
// carries a third distinguishable series. Ink navy stays on text/grids.
//
// This is where hue-named tokens broke down: the old fork had `BLUE`, `PINK`
// and `TEAL` constants all equal to the same chrome grey, and `BLUE` was grey.

const BP_RED = '#C74B50';
const BP_LIGHT_NAVY = '#5C77C4';
const BP_CHROME_GREY = '#74757C';

export const blueprintPalette: VisualPalette = (() => {
  const ink = (a: number) => `rgba(31,42,86,${a})`;
  return {
    ink,
    fonts: { ui: "'Be Vietnam Pro', sans-serif", title: "'Be Vietnam Pro', sans-serif" },
    bqst: {
      seriesPrimary: BP_RED,
      seriesComparison: BP_LIGHT_NAVY,
      seriesBloom: '#C98A1B',
      seriesReference: BP_CHROME_GREY,
      seriesReferenceAlpha: 0.72,
      aliasAudible: BP_LIGHT_NAVY,
      // dropdown-current grey (40% navy over cream): reads as the 'ghost'
      // above-Nyquist content, clearly apart from the audible series
      aliasOversampled: BP_CHROME_GREY,
      aliasWarn: BP_RED,
      aliasBandHeadroom: 'rgba(116,117,124, 0.1)',
      waveProcessed: '#e488ad', // the original bqst pink
      waveGrit: gritTwin('#e488ad'),
    },
    qla: {
      compoundCurve: BP_RED,
      compoundModelMarker: BP_CHROME_GREY,
      rosterSeries: BP_RED,
      quantImportant: BP_RED,
      quantDot: BP_CHROME_GREY,
      agentComparison: BP_LIGHT_NAVY,
    },
    qlf: {
      cheat: BP_RED,
      honest: BP_LIGHT_NAVY,
      hold: BP_CHROME_GREY,
      kalman: BP_RED,
      // NOT the light navy the other second-series roles use: this fork paints
      // the textbook estimator in chrome grey. Exactly the kind of per-series
      // divergence that stops these tokens collapsing into one "comparison".
      ols: BP_CHROME_GREY,
      survivors: BP_RED,
      rsp: BP_LIGHT_NAVY,
      wedgeFill: 'rgba(228,136,173,0.18)',
      wedgeGapLabelPx: 15,
      wedgeGapLabelDx: 14,
    },
  };
})();

// ------------------------------------------------------------
// gallery — dawn and dusk, read from the page
// ------------------------------------------------------------
// Unlike the forks above, gallery names no colour here: its adapter
// (`src/scripts/article-widgets.ts`) reads the reading sheet's tokens
// (`styles/gallery/article.css`, .pp-sheet) into five tones and the page's two
// faces, and this maps them onto the roles; it is rebuilt when the palette
// switches. Five tones are all there is, so a second series is told from the
// first by more than colour (a dash, a weight, a direct label): the sound
// method of each pair is ink and solid, the flawed one the accent line.

/** Hex `#rrggbb` to an `rgba()` at `a` (the tones arrive as hex). */
const rgbaOf = (hex: string, a: number) =>
  `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',')},${a})`;
/** Rough lightness of a hex tone (its red channel is enough to compare these greys). */
const isDark = (hex: string) => parseInt(hex.slice(1, 3), 16) < 128;
/** WCAG relative luminance of a hex colour. */
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** Of ink and sheet, the one that reads better on `fill` (a series colour can be darker or lighter than either). */
const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const textOn = (fill: string, t: VisualTones) => (contrast(fill, t.ink) >= contrast(fill, t.sheet) ? t.ink : t.sheet);

export function galleryPalette(t: VisualTones, faces: { ui: string; figures: string }): VisualPalette {
  const ink = (a: number) => rgbaOf(t.ink, a);
  // On the dark sheet (dusk) `line` mixes the pastel with light ink and is nearly
  // the ink; the pastel itself is what reads as a second colour there.
  const accent = isDark(t.sheet) ? t.fill : t.line;
  return {
    ink,
    tones: t,
    fonts: { ui: faces.ui, title: faces.ui, figures: faces.figures },
    bqst: {
      seriesPrimary: t.ink,
      seriesComparison: accent,
      seriesBloom: t.soft,
      seriesReference: t.soft,
      seriesReferenceAlpha: 0.85,
      aliasAudible: t.ink,
      // a harmonic above Nyquist and the alias it folds to are one harmonic, mirrored. With series colours, the
      // first: red, peach and lavender are the modes on this page, so a warning red would read as grit
      aliasOversampled: t.series?.[0] ?? accent,
      aliasWarn: t.series?.[0] ?? accent,
      aliasBandHeadroom: ink(0.05),
      waveProcessed: t.ink,
      waveGrit: accent,
      // One colour per mode wherever a chart names it: cream the peach, grit the red (its twin's hue in the
      // other themes), bloom the lavender. Only with the sheet's series colours (t.series, slots 2, 5, 3).
      ...(t.series ? { modes: { cream: t.series[1], grit: t.series[4], bloom: t.series[2] } } : {}),
    },
    // compoundCurve is also the accent line of the DOM families (qls, room,
    // mle, clickstream, soundfeel): keep it a strong line colour.
    qla: {
      compoundCurve: t.ink,
      compoundModelMarker: t.line,
      rosterSeries: t.ink,
      quantImportant: t.ink,
      quantDot: t.soft,
      quantMarker: 'square',
      // the agentic write-up's second series (FP8 in the benchmark): series 1, apart from its pass / fail pair
      agentComparison: t.series?.[0] ?? t.line,
      bar: t.fill,
    },
    qlf: {
      // the flawed curve in the bad colour, the sound one in ink
      cheat: t.bad ?? t.line,
      honest: t.ink,
      hold: t.soft,
      kalman: t.ink,
      // the research write-up's flawed methods all take the bad colour, the wedge a wash of it
      ols: t.bad ?? t.line,
      survivors: t.bad ?? t.line,
      rsp: t.ink,
      wedgeFill: t.bad ? rgbaOf(t.bad, 0.16) : t.fill,
      wedgeGapLabelPx: 11,
      wedgeGapLabelDx: 12,
      selectionWindow: ink(0.08),
      // buy and sell: the trading convention, green and red (the owner's call). The one page where red means two
      // things (sell; a rejection in the audit and risk gate), told apart by form: an outlined bar, a wash behind words
      bookBuy: t.good ?? t.fill,
      bookSell: t.bad ?? t.line,
      // text on a `fill` block: the darker of ink and sheet (the category colours stay pastel in dusk, as
      // --cat-ink does in CSS); on a series colour, whichever reads better
      onFill: t.good ? textOn(t.good, t) : isDark(t.ink) ? t.ink : t.sheet,
    },
  };
}

// Swiss — live periwinkle accent, warm rust comparison, pine third series.
// The DOM adapter reads --accent on each page load; renderers remain pure.
const SWISS_COMPARE = '#8f351c';
const SWISS_MUTED = '#6b6b66';

export function swissPalette(accent = '#5f66c2'): VisualPalette {
  const ink = (a: number) => `rgba(20,20,20,${a})`;
  return {
    ink,
    fonts: { ui: "'General Sans', sans-serif", title: 'Chillax, sans-serif' },
    bqst: {
      seriesPrimary: accent,
      seriesComparison: SWISS_COMPARE,
      seriesBloom: '#2f6b52',
      seriesReference: SWISS_MUTED,
      seriesReferenceAlpha: 1,
      aliasAudible: '#141414',
      aliasOversampled: SWISS_MUTED,
      aliasWarn: SWISS_COMPARE,
      aliasBandHeadroom: 'rgba(20,20,20,0.045)',
      waveProcessed: accent,
      waveGrit: gritTwin(accent),
    },
    qla: {
      compoundCurve: accent,
      compoundModelMarker: ink(0.85),
      rosterSeries: accent,
      quantImportant: accent,
      // Opaque neutral dots keep connector lines from showing through.
      quantDot: SWISS_MUTED,
      quantMarker: 'square',
      agentComparison: SWISS_COMPARE,
    },
    qlf: {
      cheat: SWISS_COMPARE,
      honest: accent,
      hold: SWISS_MUTED,
      kalman: accent,
      ols: SWISS_COMPARE,
      survivors: SWISS_COMPARE,
      rsp: accent,
      wedgeFill: 'rgba(143,53,28,0.12)',
      wedgeGapLabelPx: 11,
      wedgeGapLabelDx: 12,
    },
  };
}
