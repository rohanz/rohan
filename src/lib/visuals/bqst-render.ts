// The four BQST DSP-lab canvases, shared by classic / transit / blueprint.
//
// Pure draw functions: they take an already-sized 2D context in LOGICAL pixels
// plus a palette, and touch nothing else. Sizing, mounting, the drive knob and
// teardown stay in each theme's own file, because those genuinely differ.
//
// `w` is the canvas' raw `getBoundingClientRect().width` — deliberately NOT
// clamped to the 280 minimum the backing store uses, because the originals
// laid out against the raw width and the <520px caption variants depend on it.

import { biquadResponse, foldFrequency, gainToDb } from './dsp';
import { toneHarmonicsDb, hybridGritHarmonicsDb, bloomHarmonicsDb, transferCurve } from './bqst-sat';
import type { VisualPalette } from './palette';

/**
 * Gallery's chart type, used when the palette carries `tones` and a `figures`
 * face: figures (ticks) in the mono face, words in the grotesque, never bold,
 * one size whatever the width. `null` for every other theme, which keeps the
 * fonts and ink alphas each chart always drew with (render-parity.test.ts).
 */
function galleryType(palette: VisualPalette) {
  if (!palette.tones || !palette.fonts.figures) return null;
  return {
    tick: `400 12px ${palette.fonts.figures}`,
    axis: `400 13px ${palette.fonts.ui}`,
    title: `500 14px ${palette.fonts.title}`,
    tickColor: palette.ink(0.62),
    axisColor: palette.ink(0.78),
  };
}

interface Stroke { color: string; width: number; dash: number[] }
type SeriesName = 'dry' | 'cream' | 'grit' | 'bloom' | 'hardware' | 'cut';
/**
 * Gallery's series strokes. Its five tones give lines only two lightness levels
 * that stand clearly apart (ink, and a mid tone: the accent and `soft` are 1.0
 * to 2.0:1 from each other), so a series is never told from its neighbour by
 * colour alone: the main series is ink and solid, the comparison the accent and
 * long-dashed, the third (bloom) a heavy solid mid tone, and a reference thin
 * and dotted. The legend draws its keys from the same table.
 */
const GALLERY_SERIES: Record<SeriesName, { role: 'seriesPrimary' | 'seriesComparison' | 'seriesBloom' | 'seriesReference'; width: number; dash: number[] }> = {
  dry: { role: 'seriesReference', width: 1.5, dash: [1.5, 3.5] },
  cream: { role: 'seriesPrimary', width: 2.25, dash: [] },
  grit: { role: 'seriesComparison', width: 2.5, dash: [9, 4] },
  bloom: { role: 'seriesBloom', width: 4, dash: [] },
  hardware: { role: 'seriesReference', width: 2, dash: [6, 4] },
  cut: { role: 'seriesReference', width: 1.75, dash: [1.5, 3.5] },
};
/** Gallery's high-shelf fan: the comparison's long dash, so it parts from the ink fan where they cross. */
const GALLERY_HIGH_SHELF_DASH = [8, 3];
/** A mode's own colour where the palette gives one (`bqst.modes`), else its role's tone. */
const modeColor = (name: SeriesName, palette: VisualPalette): string => {
  const modes = palette.bqst.modes;
  return modes && (name === 'cream' || name === 'grit' || name === 'bloom') ? modes[name] : palette.bqst[GALLERY_SERIES[name].role];
};
const galleryStroke = (name: SeriesName, palette: VisualPalette): Stroke =>
  ({ ...GALLERY_SERIES[name], color: modeColor(name, palette) });

export interface BqstDrawOptions {
  w: number;
  palette: VisualPalette;
}

export const BQST_EQ_HEIGHT = 360;
export const BQST_TRANSFER_HEIGHT = 340;
export const BQST_HARMONICS_HEIGHT = 340;
export const BQST_ALIASING_HEIGHT = 300;
export const BQST_MATCH_HEIGHT = 320;

export function drawEq(ctx: CanvasRenderingContext2D, { w, palette }: BqstDrawOptions): void {
  const p = palette.bqst;
  const gridColor = palette.ink;
  const textColor = palette.ink;
  const axisFont = `700 14px ${palette.fonts.ui}`;
  const tickFont = `600 12px ${palette.fonts.ui}`;
  const g = galleryType(palette);
  const h = BQST_EQ_HEIGHT;
  const pad = { l: 62, r: 24, t: 34, b: 68 };
  const plotW = w - pad.l - pad.r;
  const plotH = h - pad.t - pad.b;
  const minF = 20, maxF = 20000;
  const internalRate = 192000;
  const minDb = -7, maxDb = 7;

  ctx.clearRect(0, 0, w, h);

  const xFor = (f: number) => pad.l + (Math.log10(f) - Math.log10(minF)) / (Math.log10(maxF) - Math.log10(minF)) * plotW;
  const yFor = (db: number) => pad.t + (maxDb - db) / (maxDb - minDb) * plotH;

  ctx.strokeStyle = gridColor(0.12);
  ctx.lineWidth = 1;
  [20, 50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000].forEach((f) => {
    const x = xFor(f);
    ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, pad.t + plotH); ctx.stroke();
  });
  [-6, -3, 0, 3, 6].forEach((db) => {
    const y = yFor(db);
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + plotW, y); ctx.stroke();
  });

  ctx.fillStyle = g?.tickColor ?? textColor(0.55);
  ctx.font = g?.tick ?? tickFont;
  ctx.textAlign = 'center';
  // gallery's mono ticks are wider: narrow, its 10k would run into 20k
  (g && w < 520 ? [20, 100, 1000, 20000] : [20, 100, 1000, 10000, 20000]).forEach((f) => ctx.fillText(f >= 1000 ? `${f / 1000}k` : String(f), xFor(f), h - 30));
  ctx.fillStyle = g?.axisColor ?? textColor(0.72);
  ctx.font = g?.axis ?? axisFont;
  ctx.fillText('frequency (Hz)', pad.l + plotW / 2, h - 8);
  ctx.fillStyle = g?.tickColor ?? textColor(0.55);
  ctx.font = g?.tick ?? tickFont;
  ctx.textAlign = 'right';
  [-6, 0, 6].forEach((db) => ctx.fillText(`${db > 0 ? '+' : ''}${db}`, pad.l - 8, yFor(db) + 4));
  ctx.save();
  ctx.translate(16, pad.t + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillStyle = g?.axisColor ?? textColor(0.72);
  ctx.font = g?.axis ?? axisFont;
  ctx.fillText('gain (dB)', 0, 0);
  ctx.restore();

  function plotCurve(kind: string, f0: number, gainDb: number, color: string, alpha: number, width = 2.0, dash: boolean | number[] = false) {
    ctx.strokeStyle = color;
    ctx.globalAlpha = alpha;
    ctx.lineWidth = width;
    ctx.setLineDash(Array.isArray(dash) ? dash : dash ? [5, 5] : []);
    ctx.beginPath();
    for (let i = 0; i <= 360; i++) {
      const f = Math.pow(10, Math.log10(minF) + (i / 360) * (Math.log10(maxF) - Math.log10(minF)));
      const response = biquadResponse(kind, f0, internalRate, gainDb, 0.38, Math.min(f, internalRate * 0.499));
      const x = xFor(f);
      const y = yFor(gainToDb(response));
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }

  [74, 84, 98, 116, 131, 166, 230, 361].forEach((f, i, all) => {
    // gallery: a narrower fan, so the palest position keeps 3:1 on the sheet
    const alpha = 0.94 - (i / Math.max(1, all.length - 1)) * (g ? 0.24 : 0.44);
    plotCurve('low', f, 6, p.seriesPrimary, alpha, f === 131 ? 2.8 : g ? 1.6 : 1.9);
  });
  [1600, 1800, 2100, 2500, 3400, 4800, 7100, 18000].forEach((f, i, all) => {
    const alpha = (g ? 0.70 : 0.50) + (i / Math.max(1, all.length - 1)) * (g ? 0.24 : 0.44);
    plotCurve('high', f, 6, p.seriesComparison, alpha, f === 4800 ? 2.8 : g ? 1.6 : 1.9, g ? GALLERY_HIGH_SHELF_DASH : false);
  });
  if (g) {
    const cut = galleryStroke('cut', palette);
    plotCurve('low', 131, -6, cut.color, p.seriesReferenceAlpha, cut.width, cut.dash);
    plotCurve('high', 4800, -6, cut.color, p.seriesReferenceAlpha, cut.width, cut.dash);
  } else {
    plotCurve('low', 131, -6, p.seriesReference, p.seriesReferenceAlpha, 2.0, true);
    plotCurve('high', 4800, -6, p.seriesReference, p.seriesReferenceAlpha, 2.0, true);
  }

  ctx.fillStyle = g?.axisColor ?? textColor(0.82);
  ctx.font = g?.title ?? `600 ${w < 520 ? 12 : 14}px ${palette.fonts.title}`;
  ctx.textAlign = 'left';
  ctx.fillText(w < 520 ? 'broad shelf curves' : 'broad shelf curves, not surgical bands', pad.l, 22);
}

export function drawTransfer(
  ctx: CanvasRenderingContext2D,
  { w, palette }: BqstDrawOptions,
  driveDb: number,
): void {
  const p = palette.bqst;
  const gridColor = palette.ink;
  const textColor = palette.ink;
  const axisFont = `700 14px ${palette.fonts.ui}`;
  const tickFont = `600 12px ${palette.fonts.ui}`;
  const g = galleryType(palette);
  const h = BQST_TRANSFER_HEIGHT;
  // gallery names each curve where it leaves the plot, when the chart is wide enough for the margin that needs
  const endLabels = !!g && w >= 420;
  const pad = { l: 62, r: endLabels ? 58 : 24, t: 30, b: 52 };
  const plotW = w - pad.l - pad.r;
  const plotH = h - pad.t - pad.b;
  const xFor = (x: number) => pad.l + ((x + 1.5) / 3) * plotW;
  const yFor = (y: number) => pad.t + ((1.35 - y) / 2.7) * plotH;

  ctx.clearRect(0, 0, w, h);
  ctx.strokeStyle = gridColor(0.12);
  ctx.lineWidth = 1;
  [-1, -0.5, 0, 0.5, 1].forEach((v) => {
    ctx.beginPath(); ctx.moveTo(xFor(v), pad.t); ctx.lineTo(xFor(v), pad.t + plotH); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(pad.l, yFor(v)); ctx.lineTo(pad.l + plotW, yFor(v)); ctx.stroke();
  });

  function line(points: Array<[number, number]>, { color, width, dash }: Stroke) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(xFor(x), yFor(y)) : ctx.lineTo(xFor(x), yFor(y))));
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // All the lines end at the same plot edge: the input sweep (+/-1.5) is
  // wider than the output axis (+/-1.35), so unclipped lines overran it.
  ctx.save();
  ctx.beginPath(); ctx.rect(pad.l, pad.t, plotW, plotH); ctx.clip();
  // Every mode measured from the plugin the same way, from a 1 kHz tone.
  if (g) {
    line([[-1.5, -1.5], [1.5, 1.5]], galleryStroke('dry', palette));
    // Bloom first: its wide soft stroke sits under the other two where they meet.
    line(transferCurve('bloom', driveDb), galleryStroke('bloom', palette));
    line(transferCurve('cream', driveDb), galleryStroke('cream', palette));
    line(transferCurve('grit', driveDb), galleryStroke('grit', palette));
  } else {
    line([[-1.5, -1.5], [1.5, 1.5]], { color: p.seriesReference, width: 1.8, dash: [6, 6] });
    line(transferCurve('cream', driveDb), { color: p.seriesPrimary, width: 3, dash: [] });
    line(transferCurve('grit', driveDb), { color: p.seriesComparison, width: 3, dash: [] });
    line(transferCurve('bloom', driveDb), { color: p.seriesBloom, width: 3, dash: [] });
  }
  ctx.restore();
  if (g && endLabels) {
    // Each curve is named where it leaves the plot: beside its exit when that is through the top or bottom, else
    // in the right margin at its height, those stepped apart where they meet.
    ctx.fillStyle = g.axisColor;
    ctx.font = g.axis;
    // with mode colours, each name is underlined in its curve's colour (the words stay ink: not every series
    // colour is 4.5:1, so none colours text)
    const name = (text: string, x: number, y: number) => {
      ctx.fillText(text, x, y);
      if (!p.modes || text === 'dry') return;
      ctx.fillStyle = modeColor(text as SeriesName, palette);
      ctx.fillRect(x, y + 3, ctx.measureText(text).width, 2);
      ctx.fillStyle = g.axisColor;
    };
    const right: Array<{ name: string; y: number }> = [];
    ([['dry', [[-1.5, -1.5], [1.5, 1.5]]], ['cream', transferCurve('cream', driveDb)], ['grit', transferCurve('grit', driveDb)], ['bloom', transferCurve('bloom', driveDb)]] as Array<[string, Array<[number, number]>]>)
      .forEach(([label, pts]) => {
        const exit = pts.find(([x, y]) => x > 0 && Math.abs(y) > 1.35);
        if (exit && exit[0] < 1.25) {
          ctx.textAlign = 'left';
          name(label, xFor(exit[0]) + 7, exit[1] > 0 ? pad.t + 12 : pad.t + plotH - 4);
        } else {
          right.push({ name: label, y: yFor(Math.max(-1.35, Math.min(1.35, pts[pts.length - 1][1]))) });
        }
      });
    right.sort((a, b) => a.y - b.y);
    const gap = 15;
    right.forEach((e, i) => { if (i > 0) e.y = Math.max(e.y, right[i - 1].y + gap); });
    const below = right.length ? right[right.length - 1].y - (pad.t + plotH) : 0;
    if (below > 0) right.forEach((e) => { e.y -= below; });
    ctx.textAlign = 'left';
    right.forEach((e) => name(e.name, pad.l + plotW + 7, e.y + 4));
  }

  ctx.fillStyle = g?.tickColor ?? textColor(0.58);
  ctx.font = g?.tick ?? tickFont;
  ctx.textAlign = 'center';
  [-1, 0, 1].forEach((v) => ctx.fillText(`${v > 0 ? '+' : ''}${v}`, xFor(v), h - 27));
  ctx.fillStyle = g?.axisColor ?? textColor(0.72);
  ctx.font = g?.axis ?? axisFont;
  ctx.fillText('input level', pad.l + plotW / 2, h - 4);
  ctx.fillStyle = g?.tickColor ?? textColor(0.58);
  ctx.font = g?.tick ?? tickFont;
  ctx.textAlign = 'right';
  [-1, 0, 1].forEach((v) => ctx.fillText(`${v > 0 ? '+' : ''}${v}`, pad.l - 8, yFor(v) + 4));
  ctx.save();
  ctx.translate(16, pad.t + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = g?.axisColor ?? textColor(0.72);
  ctx.textAlign = 'center';
  ctx.font = g?.axis ?? axisFont;
  ctx.fillText('output level', 0, 0);
  ctx.restore();

}

export function drawHarmonics(
  ctx: CanvasRenderingContext2D,
  { w, palette }: BqstDrawOptions,
  driveDb: number,
  toneHz = 1000,
): void {
  const p = palette.bqst;
  const gridColor = palette.ink;
  const textColor = palette.ink;
  const axisFont = `700 14px ${palette.fonts.ui}`;
  const tickFont = `600 12px ${palette.fonts.ui}`;
  const g = galleryType(palette);
  const h = BQST_HARMONICS_HEIGHT;
  // gallery's mono "-80 dB" is wider than the grotesque's
  const pad = { l: g ? 84 : 78, r: 24, t: 34, b: 62 };
  const plotW = w - pad.l - pad.r;
  const plotH = h - pad.t - pad.b;
  const minHarmonicDb = -84;
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = gridColor(0.12);
  ctx.lineWidth = 1;
  [-20, -40, -60, -80].forEach((db) => {
    const y = pad.t + ((0 - db) / Math.abs(minHarmonicDb)) * plotH;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + plotW, y); ctx.stroke();
    ctx.fillStyle = g?.tickColor ?? textColor(0.5);
    ctx.font = g?.tick ?? tickFont;
    ctx.textAlign = 'right';
    ctx.fillText(`${db} dB`, pad.l - 8, y + 4);
  });

  const harmonics = [2, 3, 4, 5, 6, 7, 8, 9, 10];
  const cream = toneHarmonicsDb('cream', driveDb, toneHz, harmonics);
  // Grit is BQST 1.2.0's default Hybrid, measured from the plugin (the captured path is not ported).
  const grit = hybridGritHarmonicsDb(driveDb, toneHz, harmonics);
  // Bloom, BQST 1.4.0's valve-style type, measured from the plugin the same way.
  const bloom = bloomHarmonicsDb(driveDb, toneHz, harmonics);
  const series: Array<[number[], string]> = p.modes
    ? [[cream, p.modes.cream], [grit, p.modes.grit], [bloom, p.modes.bloom]]
    : [[cream, p.seriesPrimary], [grit, p.seriesComparison], [bloom, p.seriesBloom]];
  const groupW = plotW / harmonics.length;
  const barW = Math.min(12, groupW * 0.24);
  const yFor = (db: number) => pad.t + ((0 - Math.max(minHarmonicDb, db)) / Math.abs(minHarmonicDb)) * plotH;

  harmonics.forEach((hn, i) => {
    const x = pad.l + i * groupW + groupW * 0.5;
    series.forEach(([levels, color], k) => {
      const y = yFor(levels[i]);
      const bx = x + (k - 1.5) * barW + (k - 1) * 2;
      if (g && k > 0) {
        // gallery: three patterns, since its tones cannot keep three bars apart by colour (GALLERY_SERIES):
        // cream filled, grit hatched in its accent, bloom outlined
        const bh = Math.max(0, pad.t + plotH - y);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx + 0.75, y + 0.75, barW - 1.5, Math.max(0, bh - 0.75));
        if (k === 1) {
          ctx.save();
          ctx.beginPath(); ctx.rect(bx, y, barW, bh); ctx.clip();
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          for (let d = -barW; d < bh; d += 4) { ctx.moveTo(bx, y + d + barW); ctx.lineTo(bx + barW, y + d); }
          ctx.stroke();
          ctx.restore();
        }
        return;
      }
      ctx.fillStyle = color;
      ctx.fillRect(bx, y, barW, pad.t + plotH - y);
    });
    ctx.fillStyle = g?.tickColor ?? textColor(0.62);
    ctx.font = g?.tick ?? `12px ${palette.fonts.ui}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${hn}`, x, h - 24);
  });
  ctx.fillStyle = g?.axisColor ?? textColor(0.72);
  ctx.font = g?.axis ?? axisFont;
  ctx.textAlign = 'center';
  ctx.fillText('harmonic number', pad.l + plotW / 2, h - 2);
  ctx.save();
  ctx.translate(16, pad.t + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillText('level vs fundamental (dB)', 0, 0);
  ctx.restore();

  ctx.fillStyle = g?.axisColor ?? textColor(0.82);
  ctx.font = g?.title ?? `600 ${w < 520 ? 12 : 14}px ${palette.fonts.title}`;
  ctx.textAlign = 'left';
  ctx.fillText(w < 520 ? 'relative harmonic energy' : 'relative harmonic energy below the fundamental', pad.l, 22);
}

export interface BqstMatchCurves { toneDb: number[]; saturationDb: number[] }
export interface BqstMatchSetting {
  driveDb: number;
  vintage: boolean;
  hardware: BqstMatchCurves;
  bqst: BqstMatchCurves;
}

/**
 * BQST's Cream against the hardware it was fitted to, per third octave, on
 * held-out audio. 'tone' plots each band's level change against the dry input;
 * 'saturation' plots how far below the signal the new harmonic energy sits
 * (higher = more saturation).
 */
export function drawMatch(
  ctx: CanvasRenderingContext2D,
  { w, palette }: BqstDrawOptions,
  centresHz: number[],
  setting: BqstMatchSetting,
  metric: 'tone' | 'saturation',
): void {
  const p = palette.bqst;
  const ink = palette.ink;
  const h = BQST_MATCH_HEIGHT;
  const narrow = w < 520;
  const g = galleryType(palette);
  // gallery keeps its 12px ticks narrow too, so its pad does not shrink
  const pad = { l: narrow && !g ? 50 : 62, r: 16, t: 20, b: 52 };
  const plotW = w - pad.l - pad.r;
  const plotH = h - pad.t - pad.b;
  const tone = metric === 'tone';
  const [lo, hi] = tone ? [-1.5, 1.5] : [-26, -8];
  const f0 = centresHz[0], f1 = centresHz[centresHz.length - 1];
  const xFor = (f: number) => pad.l + (Math.log(f / f0) / Math.log(f1 / f0)) * plotW;
  const yFor = (v: number) => pad.t + ((hi - Math.max(lo, Math.min(hi, v))) / (hi - lo)) * plotH;

  ctx.clearRect(0, 0, w, h);
  ctx.lineWidth = 1;
  [50, 100, 200, 500, 1000, 2000, 5000, 10000].forEach((f) => {
    const x = Math.round(xFor(f)) + 0.5;
    ctx.strokeStyle = ink(0.12);
    ctx.beginPath(); ctx.moveTo(x, pad.t); ctx.lineTo(x, pad.t + plotH); ctx.stroke();
  });
  const ticks = tone ? [-1.5, -1, -0.5, 0, 0.5, 1, 1.5] : [-26, -22, -18, -14, -10];
  const labelled = tone ? [-1, 0, 1] : ticks;
  ctx.font = g?.tick ?? `600 12px ${palette.fonts.ui}`;
  ctx.textAlign = 'right';
  ticks.forEach((v) => {
    const y = Math.round(yFor(v)) + 0.5;
    ctx.strokeStyle = ink(v === 0 && tone ? 0.45 : 0.12);
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(pad.l + plotW, y); ctx.stroke();
    if (!labelled.includes(v)) return;
    ctx.fillStyle = g?.tickColor ?? ink(0.55);
    ctx.fillText(`${v > 0 ? '+' : ''}${v}`, pad.l - 8, y + 4);
  });
  ctx.fillStyle = g?.tickColor ?? ink(0.55);
  ctx.textAlign = 'center';
  (narrow ? [100, 1000, 10000] : [50, 100, 200, 500, 1000, 2000, 5000, 10000]).forEach((f) => {
    ctx.fillText(f >= 1000 ? `${f / 1000}k` : String(f), xFor(f), h - 30);
  });
  ctx.fillStyle = g?.axisColor ?? ink(0.72);
  ctx.font = g?.axis ?? `700 ${narrow ? 12 : 14}px ${palette.fonts.ui}`;
  ctx.fillText('frequency (Hz)', pad.l + plotW / 2, h - 8);
  ctx.save();
  ctx.translate(16, pad.t + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(tone ? 'level change (dB)' : 'new harmonic energy (dB)', 0, 0);
  ctx.restore();

  const line = (values: number[], { color, width, dash }: { color: string; width: number; dash?: number[] }) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    values.forEach((v, i) => {
      const x = xFor(centresHz[i]), y = yFor(v);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  };
  ctx.save();
  ctx.beginPath(); ctx.rect(pad.l, pad.t, plotW, plotH); ctx.clip();
  const hardware = tone ? setting.hardware.toneDb : setting.hardware.saturationDb;
  const cream = tone ? setting.bqst.toneDb : setting.bqst.saturationDb;
  if (g) {
    line(hardware, galleryStroke('hardware', palette));
    line(cream, galleryStroke('cream', palette));
    ctx.setLineDash([]);
  } else {
    line(hardware, { color: p.seriesReference, width: 2 });
    line(cream, { color: p.seriesPrimary, width: 2.5 });
  }
  ctx.restore();
}

/** Harmonics drawn in the aliasing chart: a 6 kHz tone up to its 7th (42 kHz). */
export const ALIASING_HARMONICS = [1, 2, 3, 4, 5, 6, 7];
export const ALIASING_FUNDAMENTAL = 6000;
export const ALIASING_SAMPLE_RATE = 44100;

/**
 * One frequency axis (0-48 kHz) with a 6 kHz tone's harmonics.
 *
 * `oversampled` runs from 0 (no oversampling: everything above the 22.05 kHz
 * Nyquist line folds back) to 1 (4x: the harmonics have room up to 88.2 kHz
 * and are filtered before the return to 44.1 kHz). In between it cross-fades,
 * so the widget can animate the switch.
 *
 * A harmonic at f above Nyquist aliases to 44.1k - f: the mirror image around
 * Nyquist. Each pair is joined by a square bracket under the axis; every pair
 * is centred on Nyquist, so giving wider pairs deeper brackets nests them and
 * they never cross.
 */
export function drawAliasing(ctx: CanvasRenderingContext2D, { w, palette }: BqstDrawOptions, oversampled = 0): void {
  const p = palette.bqst;
  const ink = palette.ink;
  const h = BQST_ALIASING_HEIGHT;
  const t = Math.max(0, Math.min(1, oversampled));
  const nyquist = ALIASING_SAMPLE_RATE / 2;
  const maxFreq = 48000;
  const narrow = w < 520;
  const g = galleryType(palette);
  const pad = { l: narrow ? 14 : 22, r: narrow ? 14 : 22 };
  const axisY = 196;
  const stemMax = 128;
  const x0 = pad.l;
  const x1 = w - pad.r;
  const xFor = (freq: number) => x0 + (freq / maxFreq) * (x1 - x0);
  const nyX = xFor(nyquist);
  const warnAlpha = 1 - t;

  ctx.clearRect(0, 0, w, h);
  ctx.lineCap = 'butt';

  // The band above Nyquist, shaded while it cannot be represented.
  if (warnAlpha > 0) {
    ctx.globalAlpha = warnAlpha;
    ctx.fillStyle = p.aliasBandHeadroom;
    ctx.fillRect(nyX, 26, x1 - nyX, axisY - 26);
    ctx.strokeStyle = ink(0.85);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(nyX) + 0.5, 26);
    ctx.lineTo(Math.round(nyX) + 0.5, axisY);
    ctx.stroke();
    ctx.fillStyle = g?.axisColor ?? ink(0.62);
    ctx.font = g?.axis ?? `600 ${narrow ? 11 : 13}px ${palette.fonts.ui}`;
    ctx.textAlign = 'left';
    ctx.fillText(narrow ? 'ABOVE 22.05 KHZ' : 'ABOVE NYQUIST · 22.05 KHZ', nyX + 10, 46);
    ctx.globalAlpha = 1;
  }
  if (t > 0) {
    ctx.globalAlpha = t;
    ctx.fillStyle = g?.axisColor ?? ink(0.62);
    ctx.font = g?.axis ?? `600 ${narrow ? 11 : 13}px ${palette.fonts.ui}`;
    ctx.textAlign = 'right';
    ctx.fillText(narrow ? '4× NYQUIST: 88.2 KHZ →' : 'NYQUIST AT 4×: 88.2 KHZ →', x1, 46);
    ctx.globalAlpha = 1;
  }

  // Axis and ticks.
  ctx.strokeStyle = ink(0.85);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x0, axisY + 0.5);
  ctx.lineTo(x1, axisY + 0.5);
  ctx.stroke();
  ctx.fillStyle = g?.tickColor ?? ink(0.62);
  ctx.font = g?.tick ?? `500 ${narrow ? 11 : 13}px ${palette.fonts.ui}`;
  ctx.textAlign = 'center';
  [0, 10000, 20000, 30000, 40000].forEach((freq) => {
    const x = Math.round(xFor(freq)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, axisY);
    ctx.lineTo(x, axisY + 5);
    ctx.stroke();
    ctx.fillText(freq === 0 ? '0' : `${freq / 1000} kHz`, x, axisY + 21);
  });

  // Heights are whole multiples of the 6px dash period (minus the trailing
  // gap), so a dashed stem always ends on a full dash instead of a sliver.
  const DASH = 3;
  const stems = ALIASING_HARMONICS.map((k) => {
    const freq = ALIASING_FUNDAMENTAL * k;
    const raw = stemMax / Math.pow(k, 0.8);
    return { k, freq, alias: foldFrequency(freq, ALIASING_SAMPLE_RATE), height: Math.round(raw / (DASH * 2)) * DASH * 2 - DASH };
  });

  // Fold brackets first, so stems and labels sit on top.
  const bracketTop = axisY + 32;
  if (warnAlpha > 0) {
    ctx.globalAlpha = warnAlpha;
    ctx.strokeStyle = p.aliasWarn;
    ctx.lineWidth = 1.5;
    stems.filter((s) => s.freq > nyquist).forEach((s, i) => {
      const from = Math.round(xFor(s.freq));
      const to = Math.round(xFor(s.alias));
      const depth = Math.round(bracketTop + 10 + i * 12);
      ctx.beginPath();
      ctx.moveTo(from, bracketTop);
      ctx.lineTo(from, depth);
      ctx.lineTo(to, depth);
      ctx.lineTo(to, bracketTop);
      ctx.stroke();
    });
    ctx.globalAlpha = 1;
  }

  stems.forEach((s) => {
    const over = s.freq > nyquist;
    const x = Math.round(xFor(s.freq)) + 0.5;
    const top = axisY - s.height;
    ctx.lineWidth = 2.5;
    if (over) {
      // Dashed while it cannot exist at 44.1 kHz, solid once there is room.
      ctx.strokeStyle = p.aliasOversampled;
      ctx.setLineDash(t < 0.5 ? [DASH, DASH] : []);
      ctx.beginPath();
      ctx.moveTo(x, axisY);
      ctx.lineTo(x, top);
      ctx.stroke();
      ctx.setLineDash([]);
      if (warnAlpha > 0) {
        const ax = Math.round(xFor(s.alias)) + 0.5;
        ctx.globalAlpha = warnAlpha;
        ctx.strokeStyle = p.aliasWarn;
        ctx.beginPath();
        ctx.moveTo(ax, axisY);
        ctx.lineTo(ax, top);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    } else {
      ctx.strokeStyle = p.aliasAudible;
      ctx.beginPath();
      ctx.moveTo(x, axisY);
      ctx.lineTo(x, top);
      ctx.stroke();
    }
    // with series colours (gallery), the labels stay ink: a series colour is for marks
    ctx.fillStyle = over && !palette.tones?.series ? p.aliasOversampled : p.aliasAudible;
    ctx.font = g ? `400 ${narrow ? 12 : 13}px ${palette.fonts.figures}` : `600 ${narrow ? 12 : 14}px ${palette.fonts.ui}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${s.k}×`, x, top - 9);
  });
}

/**
 * The 21 tick marks around the drive knob. Identical markup in all three
 * forks; kept here so the CSS custom property stays in one place.
 */
export function bqstKnobTicks(): string {
  return Array.from({ length: 21 }, (_, i) => {
    const angle = -135 + (i / 20) * 270;
    const major = i % 5 === 0 ? ' bqst-tick-major' : '';
    return `<i class="bqst-knob-tick${major}" style="--tick-angle:${angle}deg"></i>`;
  }).join('');
}

/** Gallery's legend key for a line series: a short stroke drawn as the chart draws it. */
function lineKey(name: SeriesName, palette: VisualPalette, label: string): string {
  const { color, width, dash } = galleryStroke(name, palette);
  return `<span><svg width="24" height="8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="${color}" stroke-width="${width}" stroke-dasharray="${dash.join(' ')}"/></svg>${label}</span>`;
}

/**
 * Legend swatch markup for a lab panel: a square of each series' colour, or, in
 * gallery (palette.tones), a stroke key for the line charts, since there the
 * series share tones and differ by dash and weight.
 */
export function legendForBqstVisual(type: string, palette: VisualPalette): string {
  const p = palette.bqst;
  if (palette.tones) {
    // the shelves' widths are not GALLERY_SERIES's: drawEq draws them as a fan
    const shelf = (color: string, label: string, dash: number[] = []) =>
      `<span><svg width="24" height="8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="${color}" stroke-width="2" stroke-dasharray="${dash.join(' ')}"/></svg>${label}</span>`;
    if (type === 'eq') return shelf(p.seriesPrimary, 'low shelf positions') + shelf(p.seriesComparison, 'high shelf positions', GALLERY_HIGH_SHELF_DASH) + lineKey('cut', palette, 'cut reference');
    if (type === 'harmonics') {
      // each key drawn as its bars are (drawHarmonics): filled, hatched, outlined; data-pattern names it for the tests
      const bar = (color: string, label: string, pattern: 'filled' | 'hatched' | 'outlined') => {
        const mark = pattern === 'filled'
          ? `<rect width="10" height="10" fill="${color}"/>`
          : `<rect x="0.75" y="0.75" width="8.5" height="8.5" fill="none" stroke="${color}" stroke-width="1.5"/>`
            + (pattern === 'hatched' ? `<path d="M0 6L6 0M0 10L10 0M4 10L10 4" stroke="${color}" stroke-width="1.25"/>` : '');
        return `<span><svg width="10" height="10" aria-hidden="true" data-pattern="${pattern}" data-paint="${color}">${mark}</svg>${label}</span>`;
      };
      return bar(modeColor('cream', palette), 'cream', 'filled') + bar(modeColor('grit', palette), 'grit', 'hatched') + bar(modeColor('bloom', palette), 'bloom', 'outlined');
    }
    if (type === 'transfer') return lineKey('dry', palette, 'dry signal') + lineKey('cream', palette, 'cream') + lineKey('grit', palette, 'grit') + lineKey('bloom', palette, 'bloom');
    if (type === 'match') return lineKey('hardware', palette, 'hardware') + lineKey('cream', palette, 'cream');
  }
  if (type === 'eq') {
    return `<span><i style="background:${p.seriesPrimary}"></i>low shelf positions</span><span><i style="background:${p.seriesComparison}"></i>high shelf positions</span><span><i style="background:${p.seriesReference}"></i>cut reference</span>`;
  }
  if (type === 'transfer') {
    return `<span><i style="background:${p.seriesReference}"></i>dry signal</span><span><i style="background:${p.seriesPrimary}"></i>cream</span><span><i style="background:${p.seriesComparison}"></i>grit</span><span><i style="background:${p.seriesBloom}"></i>bloom</span>`;
  }
  if (type === 'aliasing') return ''; // labelled directly on the chart
  if (type === 'match') {
    return `<span><i style="background:${p.seriesReference}"></i>hardware</span><span><i style="background:${p.seriesPrimary}"></i>cream</span>`;
  }
  return `<span><i style="background:${p.seriesPrimary}"></i>cream</span><span><i style="background:${p.seriesComparison}"></i>grit</span><span><i style="background:${p.seriesBloom}"></i>bloom</span>`;
}
