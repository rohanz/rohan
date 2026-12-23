// Palette + typography contract for the shared article visuals.
//
// The BQST DSP lab and the quantlab exhibits used to exist as three
// hand-maintained forks (classic / transit / blueprint). The maths and the
// drawing code were identical; only colour, font and canvas DPR differed. The
// shared renderers in this folder therefore take a palette OBJECT — they never
// read a theme, a CSS variable or `document`.
//
// Tokens are named for the ROLE they play in a chart, never for a hue. The
// blueprint fork is the reason: it had `BLUE`, `PINK` and `TEAL` constants all
// set to the same grey `#74757C`, and its `BLUE` was not blue.
//
// Where all three forks agree on a role's meaning, the token lives in a shared
// group (`bqst.seriesPrimary` etc.). Where they genuinely disagree — classic
// paints the rolling-OLS series in its warn colour while transit paints it in
// its comparison colour — the token is named for the series it draws
// (`qlf.ols`), because collapsing those onto one "comparison" role could only
// be done by changing a rendered colour.
//
// Dark mode: classic serves BOTH themes and rebuilds its palette on
// `theme-changed`; transit and blueprint are light-only and pass fixed
// palettes. Nothing here is baked into the renderers.

/** Fonts, as CSS font-family tails (the renderers prepend weight/size). */
export interface VisualFonts {
  /** Labels, ticks, axis titles — the UI face. */
  ui: string;
  /** Chart headline captions — the display face. */
  title: string;
  /**
   * Optional (gallery): the face for figures on a canvas (ticks, values), a
   * monospace to match the page's own figures. Absent: figures use `ui` at the
   * weights and sizes each renderer always drew them with.
   */
  figures?: string;
}

/**
 * Optional (gallery): a theme whose widgets read the page's own colour tokens
 * hands the renderers its five tones, and a renderer that finds them draws in
 * that theme's look (quiet text in `soft` rather than a translucent ink, a
 * knockout on `sheet`, ...). Absent — classic, transit, blueprint, Swiss — every
 * renderer draws exactly what it drew before these existed
 * (`render-parity.test.ts` holds that).
 */
export interface VisualTones {
  /** Text, axes, the main series. */
  ink: string;
  /** Secondary text and the reference series; text-strength (4.5:1 on `sheet`). */
  soft: string;
  /** The ground the widget is drawn on. */
  sheet: string;
  /** The page's accent for AREAS: bars, bands, blocks. Not strong enough for text. */
  fill: string;
  /** The same accent made strong enough for a thin line or small text. */
  line: string;
  /**
   * Optional: series colours for marks (lines, bars, outlines), in the order a
   * chart gives them out; each 3:1 on `sheet` and apart from the others and
   * from `ink` under the common colour-vision deficiencies. Not for text.
   * Absent: a renderer tells series apart by tone and pattern only.
   */
  series?: string[];
  /** Optional, with `series`: the good / bad pair (buy / sell, honest / flawed), two of `series`. */
  good?: string;
  bad?: string;
}

export interface BqstPalette {
  /** Low-shelf curves, "cream" transfer curve, cream harmonic bars. */
  seriesPrimary: string;
  /** High-shelf curves, "grit" transfer curve, grit harmonic bars. */
  seriesComparison: string;
  /** Bloom's transfer trace and harmonic bars: a third series, apart from both. */
  seriesBloom: string;
  /** Dry signal / cut-reference dashed curves. */
  seriesReference: string;
  /** Alpha the cut-reference curves are drawn at (blueprint lifts it). */
  seriesReferenceAlpha: number;
  /** Harmonics that stay inside the audible band. */
  aliasAudible: string;
  /** Harmonics above the 22.05 kHz Nyquist line (they need oversampling). */
  aliasOversampled: string;
  /** Foldback alias positions — the danger colour. */
  aliasWarn: string;
  /** Wash over the band above Nyquist while it cannot be represented. */
  aliasBandHeadroom: string;
  /**
   * The A/B demo's processed ("bqst") waveform. Its clean waveform, beat grid
   * and bar lines reuse `seriesReference`, `ink` and `seriesPrimary`.
   */
  waveProcessed: string;
  /** The A/B demo's Grit waveform, when the demo has a grit take. */
  waveGrit: string;
  /**
   * Optional (gallery): one colour per saturation mode, the same in every chart
   * that names a mode (transfer, harmonics, hardware match). Absent: those
   * series use `seriesPrimary` / `seriesComparison` / `seriesBloom` as always.
   */
  modes?: { cream: string; grit: string; bloom: string };
}

export interface QlaPalette {
  /** The p^n survival curve and its crosshair dot. */
  compoundCurve: string;
  /** The two measured-model markers on the survival curve. */
  compoundModelMarker: string;
  /** Roster: the connecting line, the selected dot/ring and its labels. */
  rosterSeries: string;
  /** Quant explainer: importance-weighted weights (dots + error lines). */
  quantImportant: string;
  /** Quant explainer: ordinary weight dots. Must be OPAQUE — a translucent
   *  dot lets its own connector line ghost through. */
  quantDot: string;
  /** Marker shape for the quantization weights; legends should match. Default circle. */
  quantMarker?: 'circle' | 'square';
  /** Agentic widgets: comparison model / successful commit / secondary segment. */
  agentComparison: string;
  /** Optional (gallery): a filled bar or block in the accent's area colour. */
  bar?: string;
}

export interface QlfPalette {
  /** Lookahead: the impossible same-bar-close equity curve. */
  cheat: string;
  /** Lookahead: the next-open equity curve. */
  honest: string;
  /** Lookahead: the buy-and-hold reference (drawn dashed). */
  hold: string;
  /** Kalman exhibit: the filtered hedge-ratio track. */
  kalman: string;
  /** Kalman exhibit: the 250-day rolling OLS track and its clip markers. */
  ols: string;
  /** Survivorship: the survivors-only curve. */
  survivors: string;
  /** Survivorship: the real equal-weight ETF curve. */
  rsp: string;
  /** Survivorship: the fill between the two curves. */
  wedgeFill: string;
  /** Survivorship: px size of the rotated end-gap label. */
  wedgeGapLabelPx: number;
  /** Survivorship: x offset of the rotated end-gap label from the bracket. */
  wedgeGapLabelDx: number;
  /** Optional (gallery): the wash over a chart's selected window. */
  selectionWindow?: string;
  /** Optional (gallery): order book, the buy side's filled depth. */
  bookBuy?: string;
  /** Optional (gallery): order book, the sell side's outlined depth. */
  bookSell?: string;
  /** Optional (gallery): text set on a `bookBuy`/area block. */
  onFill?: string;
}

export interface VisualPalette {
  /**
   * Text, gridlines, axes and every other neutral mark, as a function of
   * alpha. Classic returns warm-grey-on-dark or brown-on-light; transit and
   * blueprint return their fixed ink.
   */
  ink(alpha: number): string;
  fonts: VisualFonts;
  /** Optional (gallery); see `VisualTones`. */
  tones?: VisualTones;
  bqst: BqstPalette;
  qla: QlaPalette;
  qlf: QlfPalette;
}

/** Canvas backing-store scale. A per-theme setting, never assumed. */
export type DevicePixelRatioFn = () => number;
