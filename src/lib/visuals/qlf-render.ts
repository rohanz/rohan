// The three canvas exhibits of the quantlab-research article, shared by
// classic / transit / blueprint. Pure draw functions over an already-sized
// context — no DOM, no theme lookup. See `palette.ts` for the token contract.
//
// A palette with `tones` (gallery) is drawn by the `*Toned` functions at the
// end of this file instead: a different series language (dashes, weights, end
// labels, mono figures) that would otherwise thread a branch through every
// line. The other themes never reach them, so their calls stay exactly as
// recorded in `render-parity.test.ts`. A change to what a chart PLOTS (scales,
// data, cursor) must be made in both versions.

import type { VisualPalette, VisualTones } from './palette';

export interface QlfDrawOptions {
  w: number;
  palette: VisualPalette;
}

// ------------------------------------------------------------
// 1. the lookahead cheat
// ------------------------------------------------------------

export const LOOKAHEAD_HEIGHT = 260;
/** Left/right padding the crosshair hit test also uses. */
export const LOOKAHEAD_PAD = { l: 44, r: 14 };

export function drawLookahead(
  ctx: CanvasRenderingContext2D,
  { w, palette }: QlfDrawOptions,
  series: { dates: string[]; cheatEq: number[]; honestEq: number[]; holdEq: number[] },
  cursor: number | null,
  /** The curves' names; only a toned palette draws them (at the curves' right-hand ends). */
  labels?: { cheat: string; honest: string; hold: string },
): void {
  if (palette.tones) { drawLookaheadToned(ctx, w, palette, palette.tones, series, cursor, labels); return; }
  const qlText = palette.ink;
  const c = palette.qlf;
  const { dates, cheatEq, honestEq, holdEq } = series;
  const n = cheatEq.length;
  const h = LOOKAHEAD_HEIGHT;
  ctx.clearRect(0, 0, w, h);

  const pad = { l: LOOKAHEAD_PAD.l, r: LOOKAHEAD_PAD.r, t: 14, b: 26 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const maxV = Math.max(cheatEq[n - 1], honestEq[n - 1], holdEq[n - 1]) * 1.05;
  const minV = 0.9;
  const x = (i: number) => pad.l + (i / (n - 1)) * pw;
  const y = (v: number) => pad.t + (1 - (v - minV) / (maxV - minV)) * ph;

  ctx.strokeStyle = qlText(0.12);
  ctx.fillStyle = qlText(0.5);
  ctx.font = `600 11px ${palette.fonts.ui}`;
  ctx.lineWidth = 1;
  const gridStep = maxV > 2.5 ? 0.5 : 0.25;
  for (let g = 1; g <= maxV; g += gridStep) {
    ctx.beginPath();
    ctx.moveTo(pad.l, y(g));
    ctx.lineTo(w - pad.r, y(g));
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillText(`$${g.toFixed(2)}`, pad.l - 6, y(g) + 4);
  }
  [0, Math.floor(n / 2), n - 1].forEach((i) => {
    ctx.textAlign = i === 0 ? 'left' : (i === n - 1 ? 'right' : 'center');
    ctx.fillText(dates[i], x(i), h - 8);
  });

  function plot(eq: number[], color: string, width: number, alpha: number) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      if (i === 0) ctx.moveTo(x(i), y(eq[i]));
      else ctx.lineTo(x(i), y(eq[i]));
    }
    ctx.stroke();
    ctx.restore();
  }
  // buy & hold reference, always quiet
  ctx.setLineDash([4, 4]);
  plot(holdEq, c.hold, 1.5, 1);
  ctx.setLineDash([]);
  plot(cheatEq, c.cheat, 2.5, 1);
  plot(honestEq, c.honest, 2.5, 1);

  if (cursor !== null) {
    const cx = x(cursor);
    ctx.strokeStyle = qlText(0.35);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, pad.t);
    ctx.lineTo(cx, h - pad.b);
    ctx.stroke();
    ([[cheatEq, c.cheat], [honestEq, c.honest], [holdEq, c.hold]] as Array<[number[], string]>).forEach((pair) => {
      ctx.fillStyle = pair[1];
      ctx.beginPath();
      ctx.arc(cx, y(pair[0][cursor]), 4, 0, Math.PI * 2);
      ctx.fill();
    });
  }
}

// ------------------------------------------------------------
// 2. kalman vs rolling OLS
// ------------------------------------------------------------

export const KALMAN_HEIGHT = 240;
export const KALMAN_PAD = { l: 44, r: 14 };
/**
 * Clamp the y-range so rolling OLS's wildest swings (roughly -1.6 to +1.8)
 * don't crush the kalman detail into a flat band; clipped points get small
 * edge markers instead.
 */
export const KALMAN_Y_LO = -0.5;
export const KALMAN_Y_HI = 1.5;

export function drawKalman(
  ctx: CanvasRenderingContext2D,
  { w, palette }: QlfDrawOptions,
  km: { dates: string[]; kalman_beta: number[]; ols: Array<number | null> },
  splitIdx: number,
  cursor: number | null,
): void {
  if (palette.tones) { drawKalmanToned(ctx, w, palette, palette.tones, km, splitIdx, cursor); return; }
  const qlText = palette.ink;
  const c = palette.qlf;
  const { dates, kalman_beta, ols } = km;
  const n = dates.length;
  const h = KALMAN_HEIGHT;
  ctx.clearRect(0, 0, w, h);

  const pad = { l: KALMAN_PAD.l, r: KALMAN_PAD.r, t: 22, b: 26 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const lo = KALMAN_Y_LO;
  const hi = KALMAN_Y_HI;
  const x = (i: number) => pad.l + (i / (n - 1)) * pw;
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * ph;
  const yClamped = (v: number) => y(Math.max(lo, Math.min(hi, v)));

  ctx.strokeStyle = qlText(0.12);
  ctx.fillStyle = qlText(0.5);
  ctx.font = `600 11px ${palette.fonts.ui}`;
  ctx.lineWidth = 1;
  for (let g = lo; g <= hi + 1e-9; g += 0.5) {
    ctx.beginPath();
    ctx.moveTo(pad.l, y(g));
    ctx.lineTo(w - pad.r, y(g));
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillText(g.toFixed(1), pad.l - 6, y(g) + 4);
  }
  [0, Math.floor(n / 2), n - 1].forEach((i) => {
    ctx.textAlign = i === 0 ? 'left' : (i === n - 1 ? 'right' : 'center');
    ctx.fillText(dates[i].slice(0, 7), x(i), h - 8);
  });

  // selection window: shade the whole 2016-2020 region behind the series,
  // with a crisp boundary line where trading begins
  const sx = x(splitIdx);
  ctx.fillStyle = qlText(0.09);
  ctx.fillRect(pad.l, pad.t, sx - pad.l, ph);
  ctx.strokeStyle = qlText(0.55);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(sx, pad.t);
  ctx.lineTo(sx, h - pad.b);
  ctx.stroke();

  // 250-day rolling OLS: thin solid, deliberately jagged; null-valued early
  // points (window not yet full) break the line into segments, and values
  // outside the clamped range are clipped with edge markers
  ctx.strokeStyle = c.ols;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  let pen = false;
  for (let i = 0; i < n; i++) {
    if (ols[i] === null) { pen = false; continue; }
    const yy = yClamped(ols[i] as number);
    if (!pen) { ctx.moveTo(x(i), yy); pen = true; }
    else ctx.lineTo(x(i), yy);
  }
  ctx.stroke();
  ctx.fillStyle = c.ols;
  for (let i = 0; i < n; i++) {
    const v = ols[i];
    if (v === null || (v >= lo && v <= hi)) continue;
    const above = v > hi;
    const ex = x(i);
    const ey = above ? pad.t : h - pad.b;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - 3.5, ey + (above ? 6 : -6));
    ctx.lineTo(ex + 3.5, ey + (above ? 6 : -6));
    ctx.closePath();
    ctx.fill();
  }

  // kalman track
  ctx.strokeStyle = c.kalman;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    if (i === 0) ctx.moveTo(x(i), y(kalman_beta[i]));
    else ctx.lineTo(x(i), y(kalman_beta[i]));
  }
  ctx.stroke();

  // crosshair cursor
  if (cursor !== null) {
    const cx = x(cursor);
    ctx.strokeStyle = qlText(0.35);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, pad.t);
    ctx.lineTo(cx, h - pad.b);
    ctx.stroke();
    ctx.fillStyle = c.kalman;
    ctx.beginPath();
    ctx.arc(cx, y(kalman_beta[cursor]), 5, 0, Math.PI * 2);
    ctx.fill();
    if (ols[cursor] !== null) {
      ctx.fillStyle = c.ols;
      ctx.beginPath();
      ctx.arc(cx, yClamped(ols[cursor] as number), 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ------------------------------------------------------------
// 3. the survivorship wedge
// ------------------------------------------------------------

export const SURVIVORSHIP_HEIGHT = 250;
export const SURVIVORSHIP_PAD = { l: 44, r: 60 };

export function drawSurvivorship(
  ctx: CanvasRenderingContext2D,
  { w, palette }: QlfDrawOptions,
  sv: { dates: string[]; survivors: number[]; rsp: number[] },
  cursor: number | null,
): void {
  if (palette.tones) { drawSurvivorshipToned(ctx, w, palette, palette.tones, sv, cursor); return; }
  const qlText = palette.ink;
  const c = palette.qlf;
  const { dates, survivors, rsp } = sv;
  const n = dates.length;
  const endGapPct = (survivors[n - 1] / rsp[n - 1] - 1) * 100;
  const h = SURVIVORSHIP_HEIGHT;
  ctx.clearRect(0, 0, w, h);

  const pad = { l: SURVIVORSHIP_PAD.l, r: SURVIVORSHIP_PAD.r, t: 14, b: 26 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const maxV = Math.max(survivors[n - 1], rsp[n - 1]) * 1.05;
  const x = (i: number) => pad.l + (i / (n - 1)) * pw;
  const y = (v: number) => pad.t + (1 - (v - 0.9) / (maxV - 0.9)) * ph;

  ctx.strokeStyle = qlText(0.12);
  ctx.fillStyle = qlText(0.5);
  ctx.font = `600 11px ${palette.fonts.ui}`;
  ctx.lineWidth = 1;
  for (let g = 1; g <= maxV; g += 1) {
    ctx.beginPath();
    ctx.moveTo(pad.l, y(g));
    ctx.lineTo(w - pad.r, y(g));
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillText(`$${g}`, pad.l - 6, y(g) + 4);
  }
  [0, Math.floor(n / 2), n - 1].forEach((i) => {
    ctx.textAlign = i === 0 ? 'left' : (i === n - 1 ? 'right' : 'center');
    ctx.fillText(dates[i].slice(0, 7), x(i), h - 8);
  });

  // shaded wedge between the curves
  ctx.beginPath();
  for (let i = 0; i < n; i++) ctx.lineTo(x(i), y(survivors[i]));
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(x(i), y(rsp[i]));
  ctx.closePath();
  ctx.fillStyle = c.wedgeFill;
  ctx.fill();

  function plot(seriesValues: number[], color: string) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      if (i === 0) ctx.moveTo(x(i), y(seriesValues[i]));
      else ctx.lineTo(x(i), y(seriesValues[i]));
    }
    ctx.stroke();
  }
  plot(survivors, c.survivors);
  plot(rsp, c.rsp);

  if (cursor !== null) {
    const cx = x(cursor);
    ctx.strokeStyle = qlText(0.35);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, pad.t);
    ctx.lineTo(cx, h - pad.b);
    ctx.stroke();
    ctx.fillStyle = c.survivors;
    ctx.beginPath();
    ctx.arc(cx, y(survivors[cursor]), 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.rsp;
    ctx.beginPath();
    ctx.arc(cx, y(rsp[cursor]), 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // endpoint gap bracket
  ctx.font = `700 ${c.wedgeGapLabelPx}px ${palette.fonts.ui}`;
  const gx = x(n - 1) + 2;
  ctx.strokeStyle = qlText(0.5);
  ctx.beginPath();
  ctx.moveTo(gx, y(survivors[n - 1]) + 8);
  ctx.lineTo(gx, y(rsp[n - 1]) - 8);
  ctx.stroke();
  ctx.fillStyle = qlText(0.7);
  ctx.save();
  ctx.translate(gx + c.wedgeGapLabelDx, (y(survivors[n - 1]) + y(rsp[n - 1])) / 2 + 14);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.fillText(`+${endGapPct.toFixed(0)}% gap`, 0, 0);
  ctx.restore();
}

// ------------------------------------------------------------
// the toned versions (a palette with `tones`: gallery)
// ------------------------------------------------------------
// Series language shared by the three: the sound method is ink, solid and
// heavier; the flawed one (cheat, rolling OLS, survivors only) is the accent
// line, dashed or thin; a reference is soft and dotted. Ticks and dates are in
// the figures face. The legend swatches in the theme's stylesheet copy these
// dashes and weights.

/** Left/right paddings the crosshair hit test must share with the renderer. */
export function qlfPads(palette: VisualPalette) {
  return palette.tones
    // the lookahead's right padding holds the curves' names; the survivorship's
    // only its gap bracket
    ? { lookahead: { l: 46, r: 72 }, kalman: { l: 46, r: 14 }, survivorship: { l: 46, r: 40 } }
    : { lookahead: LOOKAHEAD_PAD, kalman: KALMAN_PAD, survivorship: SURVIVORSHIP_PAD };
}

const DASH_FLAWED = [7, 4];
const DOTS = [1, 3.5];

type Scale = (v: number) => number;

const figuresFont = (palette: VisualPalette, px: number) =>
  `400 ${px}px ${palette.fonts.figures ?? palette.fonts.ui}`;

/** Hairline grid and soft tick labels. */
function axisStyle(ctx: CanvasRenderingContext2D, palette: VisualPalette, t: VisualTones) {
  ctx.strokeStyle = palette.ink(0.1);
  ctx.fillStyle = t.soft;
  ctx.font = figuresFont(palette, 11);
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
}

function gridLine(ctx: CanvasRenderingContext2D, x0: number, x1: number, y: number) {
  ctx.beginPath();
  ctx.moveTo(x0, Math.round(y) + 0.5);
  ctx.lineTo(x1, Math.round(y) + 0.5);
  ctx.stroke();
}

/** First, middle and last date under the plot; the middle one only where it clears the other two. */
function dateTicks(ctx: CanvasRenderingContext2D, labels: string[], x: Scale, n: number, y: number) {
  const mid = Math.floor(n / 2);
  const half = ctx.measureText(labels[mid]).width / 2;
  const roomy = x(mid) - half > x(0) + ctx.measureText(labels[0]).width + 12
    && x(mid) + half < x(n - 1) - ctx.measureText(labels[n - 1]).width - 12;
  (roomy ? [0, mid, n - 1] : [0, n - 1]).forEach((i) => {
    ctx.textAlign = i === 0 ? 'left' : (i === n - 1 ? 'right' : 'center');
    ctx.fillText(labels[i], x(i), y);
  });
}

function path(ctx: CanvasRenderingContext2D, n: number, x: Scale, y: Scale, values: number[]) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    if (i === 0) ctx.moveTo(x(i), y(values[i]));
    else ctx.lineTo(x(i), y(values[i]));
  }
}

function stroke(ctx: CanvasRenderingContext2D, color: string, width: number, dash: number[] = []) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.lineCap = dash.length && dash[0] <= 1 ? 'round' : 'butt';
  ctx.setLineDash(dash);
  ctx.stroke();
  ctx.restore();
}

function cursorLine(ctx: CanvasRenderingContext2D, palette: VisualPalette, cx: number, top: number, bottom: number) {
  ctx.strokeStyle = palette.ink(0.4);
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(Math.round(cx) + 0.5, top);
  ctx.lineTo(Math.round(cx) + 0.5, bottom);
  ctx.stroke();
}

function dot(ctx: CanvasRenderingContext2D, color: string, x: number, y: number, r: number) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawLookaheadToned(
  ctx: CanvasRenderingContext2D,
  w: number,
  palette: VisualPalette,
  t: VisualTones,
  series: { dates: string[]; cheatEq: number[]; honestEq: number[]; holdEq: number[] },
  cursor: number | null,
  labels?: { cheat: string; honest: string; hold: string },
): void {
  const c = palette.qlf;
  const { dates, cheatEq, honestEq, holdEq } = series;
  const n = cheatEq.length;
  const h = LOOKAHEAD_HEIGHT;
  ctx.clearRect(0, 0, w, h);

  const pad = { ...qlfPads(palette).lookahead, t: 14, b: 26 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const maxV = Math.max(cheatEq[n - 1], honestEq[n - 1], holdEq[n - 1]) * 1.05;
  const minV = 0.9;
  const x = (i: number) => pad.l + (i / (n - 1)) * pw;
  const y = (v: number) => pad.t + (1 - (v - minV) / (maxV - minV)) * ph;

  axisStyle(ctx, palette, t);
  const gridStep = maxV > 2.5 ? 0.5 : 0.25;
  for (let g = 1; g <= maxV; g += gridStep) {
    gridLine(ctx, pad.l, w - pad.r, y(g));
    ctx.textAlign = 'right';
    ctx.fillText(`$${g.toFixed(2)}`, pad.l - 6, y(g) + 4);
  }
  dateTicks(ctx, dates, x, n, h - 8);

  const curves = [
    { eq: holdEq, color: c.hold, text: t.soft, width: 1.5, dash: DOTS, label: labels?.hold },
    { eq: cheatEq, color: c.cheat, text: c.cheat, width: 2, dash: DASH_FLAWED, label: labels?.cheat },
    { eq: honestEq, color: c.honest, text: c.honest, width: 2.25, dash: [], label: labels?.honest },
  ];
  curves.forEach((s) => { path(ctx, n, x, y, s.eq); stroke(ctx, s.color, s.width, s.dash); });

  // names at the right-hand ends, pushed apart where two ends meet
  if (labels) {
    ctx.font = `400 12px ${palette.fonts.ui}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const ends = curves.map((s) => ({ ...s, ly: y(s.eq[n - 1]) })).sort((a, b) => a.ly - b.ly);
    for (let i = 1; i < ends.length; i++) ends[i].ly = Math.max(ends[i].ly, ends[i - 1].ly + 15);
    ends.forEach((s) => { ctx.fillStyle = s.text; ctx.fillText(s.label as string, x(n - 1) + 8, s.ly); });
    ctx.textBaseline = 'alphabetic';
  }

  if (cursor !== null) {
    const cx = x(cursor);
    cursorLine(ctx, palette, cx, pad.t, h - pad.b);
    curves.forEach((s) => dot(ctx, s.color, cx, y(s.eq[cursor]), 3.5));
  }
}

function drawKalmanToned(
  ctx: CanvasRenderingContext2D,
  w: number,
  palette: VisualPalette,
  t: VisualTones,
  km: { dates: string[]; kalman_beta: number[]; ols: Array<number | null> },
  splitIdx: number,
  cursor: number | null,
): void {
  const c = palette.qlf;
  const { dates, kalman_beta, ols } = km;
  const n = dates.length;
  const h = KALMAN_HEIGHT;
  ctx.clearRect(0, 0, w, h);

  const pad = { ...qlfPads(palette).kalman, t: 22, b: 26 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const lo = KALMAN_Y_LO;
  const hi = KALMAN_Y_HI;
  const x = (i: number) => pad.l + (i / (n - 1)) * pw;
  const y = (v: number) => pad.t + (1 - (v - lo) / (hi - lo)) * ph;
  const yClamped = (v: number) => y(Math.max(lo, Math.min(hi, v)));

  // selection window: a faint ink wash behind the whole 2016-2020 region, with
  // a crisp boundary where trading begins. Not the accent: thinned over a dark
  // sheet it turns muddy, and at full strength the OLS line vanishes on it.
  const sx = x(splitIdx);
  ctx.fillStyle = c.selectionWindow ?? palette.ink(0.08);
  ctx.fillRect(pad.l, pad.t, sx - pad.l, ph);

  axisStyle(ctx, palette, t);
  for (let g = lo; g <= hi + 1e-9; g += 0.5) {
    gridLine(ctx, pad.l, w - pad.r, y(g));
    ctx.textAlign = 'right';
    ctx.fillText(g.toFixed(1), pad.l - 6, y(g) + 4);
  }
  dateTicks(ctx, dates.map((d) => d.slice(0, 7)), x, n, h - 8);
  ctx.strokeStyle = palette.ink(0.55);
  ctx.beginPath();
  ctx.moveTo(Math.round(sx) + 0.5, pad.t);
  ctx.lineTo(Math.round(sx) + 0.5, h - pad.b);
  ctx.stroke();

  // 250-day rolling OLS: thin, deliberately jagged; nulls (window not yet
  // full) break the line, values outside the clamped range get edge markers
  ctx.beginPath();
  let pen = false;
  for (let i = 0; i < n; i++) {
    if (ols[i] === null) { pen = false; continue; }
    const yy = yClamped(ols[i] as number);
    if (!pen) { ctx.moveTo(x(i), yy); pen = true; }
    else ctx.lineTo(x(i), yy);
  }
  stroke(ctx, c.ols, 1.25);
  ctx.fillStyle = c.ols;
  for (let i = 0; i < n; i++) {
    const v = ols[i];
    if (v === null || (v >= lo && v <= hi)) continue;
    const above = v > hi;
    const ex = x(i);
    const ey = above ? pad.t : h - pad.b;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - 3.5, ey + (above ? 6 : -6));
    ctx.lineTo(ex + 3.5, ey + (above ? 6 : -6));
    ctx.closePath();
    ctx.fill();
  }

  path(ctx, n, x, y, kalman_beta);
  stroke(ctx, c.kalman, 2.25);

  if (cursor !== null) {
    const cx = x(cursor);
    cursorLine(ctx, palette, cx, pad.t, h - pad.b);
    dot(ctx, c.kalman, cx, y(kalman_beta[cursor]), 4);
    if (ols[cursor] !== null) dot(ctx, c.ols, cx, yClamped(ols[cursor] as number), 3.5);
  }
}

function drawSurvivorshipToned(
  ctx: CanvasRenderingContext2D,
  w: number,
  palette: VisualPalette,
  t: VisualTones,
  sv: { dates: string[]; survivors: number[]; rsp: number[] },
  cursor: number | null,
): void {
  const c = palette.qlf;
  const { dates, survivors, rsp } = sv;
  const n = dates.length;
  const endGapPct = (survivors[n - 1] / rsp[n - 1] - 1) * 100;
  const h = SURVIVORSHIP_HEIGHT;
  ctx.clearRect(0, 0, w, h);

  const pad = { ...qlfPads(palette).survivorship, t: 14, b: 26 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const maxV = Math.max(survivors[n - 1], rsp[n - 1]) * 1.05;
  const x = (i: number) => pad.l + (i / (n - 1)) * pw;
  const y = (v: number) => pad.t + (1 - (v - 0.9) / (maxV - 0.9)) * ph;

  axisStyle(ctx, palette, t);
  for (let g = 1; g <= maxV; g += 1) {
    gridLine(ctx, pad.l, w - pad.r, y(g));
    ctx.textAlign = 'right';
    ctx.fillText(`$${g}`, pad.l - 6, y(g) + 4);
  }
  dateTicks(ctx, dates.map((d) => d.slice(0, 7)), x, n, h - 8);

  // the wedge between the curves, a flat block of the accent's area colour
  ctx.beginPath();
  for (let i = 0; i < n; i++) ctx.lineTo(x(i), y(survivors[i]));
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(x(i), y(rsp[i]));
  ctx.closePath();
  ctx.fillStyle = c.wedgeFill;
  ctx.fill();

  path(ctx, n, x, y, rsp);
  stroke(ctx, c.rsp, 2);
  path(ctx, n, x, y, survivors);
  stroke(ctx, c.survivors, 2, DASH_FLAWED);

  if (cursor !== null) {
    const cx = x(cursor);
    cursorLine(ctx, palette, cx, pad.t, h - pad.b);
    dot(ctx, c.survivors, cx, y(survivors[cursor]), 3.5);
    dot(ctx, c.rsp, cx, y(rsp[cursor]), 3.5);
  }

  // the gap at the end: a bracket beside the last point, its size written along it
  const gx = Math.round(x(n - 1)) + 6.5;
  const top = y(survivors[n - 1]);
  const bottom = y(rsp[n - 1]);
  ctx.strokeStyle = palette.ink(0.6);
  ctx.lineWidth = 1;
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(gx - 4, top);
  ctx.lineTo(gx, top);
  ctx.lineTo(gx, bottom);
  ctx.lineTo(gx - 4, bottom);
  ctx.stroke();
  ctx.save();
  ctx.fillStyle = t.ink;
  ctx.font = figuresFont(palette, 12);
  ctx.translate(gx + 8, (top + bottom) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`+${endGapPct.toFixed(0)}% gap`, 0, 0);
  ctx.restore();
}
