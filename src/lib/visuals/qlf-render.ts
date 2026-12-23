// The three canvas exhibits of the quantlab-research article, shared by
// classic / transit / blueprint. Pure draw functions over an already-sized
// context — no DOM, no theme lookup. See `palette.ts` for the token contract.
//
// What each chart plots (its scales, the OLS segments and clip markers, the
// wedge) lives once, in the `*Frame` and `trace*` helpers. How it is drawn has
// two versions: the one below for classic / transit / blueprint, whose calls
// are pinned by `render-parity.test.ts`, and the `*Toned` functions at the end
// for a palette with `tones` (gallery). The toned language differs in nearly
// every styling call and in draw order (dashes, weights, pixel-snapped
// hairlines, end labels, a bracket, the figures face), so role-gating it into
// one routine would put a branch on most lines; the split keeps each readable.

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

type Scale = (v: number) => number;
type LookaheadSeries = { dates: string[]; cheatEq: number[]; honestEq: number[]; holdEq: number[] };

/** The lookahead chart's scales; both versions plot through these. */
function lookaheadFrame(w: number, lr: { l: number; r: number }, { cheatEq, honestEq, holdEq }: LookaheadSeries) {
  const n = cheatEq.length;
  const h = LOOKAHEAD_HEIGHT;
  const pad = { l: lr.l, r: lr.r, t: 14, b: 26 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const maxV = Math.max(cheatEq[n - 1], honestEq[n - 1], holdEq[n - 1]) * 1.05;
  const minV = 0.9;
  const x: Scale = (i) => pad.l + (i / (n - 1)) * pw;
  const y: Scale = (v) => pad.t + (1 - (v - minV) / (maxV - minV)) * ph;
  return { n, h, pad, maxV, gridStep: maxV > 2.5 ? 0.5 : 0.25, x, y };
}

/** Begins a path through one series (the caller strokes it). */
function path(ctx: CanvasRenderingContext2D, n: number, x: Scale, y: Scale, values: number[]) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    if (i === 0) ctx.moveTo(x(i), y(values[i]));
    else ctx.lineTo(x(i), y(values[i]));
  }
}

export function drawLookahead(
  ctx: CanvasRenderingContext2D,
  { w, palette }: QlfDrawOptions,
  series: LookaheadSeries,
  cursor: number | null,
  /** The curves' names; only a toned palette draws them (at the curves' right-hand ends). */
  labels?: { cheat: string; honest: string; hold: string },
): void {
  if (palette.tones) { drawLookaheadToned(ctx, w, palette, palette.tones, series, cursor, labels); return; }
  const qlText = palette.ink;
  const c = palette.qlf;
  const { dates, cheatEq, honestEq, holdEq } = series;
  const { n, h, pad, maxV, gridStep, x, y } = lookaheadFrame(w, LOOKAHEAD_PAD, series);
  ctx.clearRect(0, 0, w, h);

  ctx.strokeStyle = qlText(0.12);
  ctx.fillStyle = qlText(0.5);
  ctx.font = `600 11px ${palette.fonts.ui}`;
  ctx.lineWidth = 1;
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
    path(ctx, n, x, y, eq);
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

type KalmanSeries = { dates: string[]; kalman_beta: number[]; ols: Array<number | null> };

/** The Kalman chart's scales; both versions plot through these. */
function kalmanFrame(w: number, lr: { l: number; r: number }, n: number) {
  const h = KALMAN_HEIGHT;
  const pad = { l: lr.l, r: lr.r, t: 22, b: 26 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const lo = KALMAN_Y_LO;
  const hi = KALMAN_Y_HI;
  const x: Scale = (i) => pad.l + (i / (n - 1)) * pw;
  const y: Scale = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * ph;
  const yClamped: Scale = (v) => y(Math.max(lo, Math.min(hi, v)));
  return { h, pad, ph, lo, hi, x, y, yClamped };
}

/**
 * Begins the rolling-OLS path (the caller strokes it): nulls (window not yet
 * full) break the line, values outside the range are clamped to its edge.
 */
function traceOls(ctx: CanvasRenderingContext2D, ols: Array<number | null>, x: Scale, yClamped: Scale) {
  ctx.beginPath();
  let pen = false;
  for (let i = 0; i < ols.length; i++) {
    if (ols[i] === null) { pen = false; continue; }
    const yy = yClamped(ols[i] as number);
    if (!pen) { ctx.moveTo(x(i), yy); pen = true; }
    else ctx.lineTo(x(i), yy);
  }
}

/** A small triangle at the top or bottom edge for each OLS value outside the range. */
function markOlsClips(
  ctx: CanvasRenderingContext2D,
  ols: Array<number | null>,
  color: string,
  f: { lo: number; hi: number; x: Scale; top: number; bottom: number },
) {
  ctx.fillStyle = color;
  for (let i = 0; i < ols.length; i++) {
    const v = ols[i];
    if (v === null || (v >= f.lo && v <= f.hi)) continue;
    const above = v > f.hi;
    const ex = f.x(i);
    const ey = above ? f.top : f.bottom;
    ctx.beginPath();
    ctx.moveTo(ex, ey);
    ctx.lineTo(ex - 3.5, ey + (above ? 6 : -6));
    ctx.lineTo(ex + 3.5, ey + (above ? 6 : -6));
    ctx.closePath();
    ctx.fill();
  }
}

export function drawKalman(
  ctx: CanvasRenderingContext2D,
  { w, palette }: QlfDrawOptions,
  km: KalmanSeries,
  splitIdx: number,
  cursor: number | null,
): void {
  if (palette.tones) { drawKalmanToned(ctx, w, palette, palette.tones, km, splitIdx, cursor); return; }
  const qlText = palette.ink;
  const c = palette.qlf;
  const { dates, kalman_beta, ols } = km;
  const n = dates.length;
  const { h, pad, ph, lo, hi, x, y, yClamped } = kalmanFrame(w, KALMAN_PAD, n);
  ctx.clearRect(0, 0, w, h);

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
  traceOls(ctx, ols, x, yClamped);
  ctx.stroke();
  markOlsClips(ctx, ols, c.ols, { lo, hi, x, top: pad.t, bottom: h - pad.b });

  // kalman track
  ctx.strokeStyle = c.kalman;
  ctx.lineWidth = 2.5;
  path(ctx, n, x, y, kalman_beta);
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

type SurvivorshipSeries = { dates: string[]; survivors: number[]; rsp: number[] };

/** The survivorship chart's scales and end gap; both versions plot through these. */
function survivorshipFrame(w: number, lr: { l: number; r: number }, { survivors, rsp }: SurvivorshipSeries) {
  const n = survivors.length;
  const h = SURVIVORSHIP_HEIGHT;
  const pad = { l: lr.l, r: lr.r, t: 14, b: 26 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const maxV = Math.max(survivors[n - 1], rsp[n - 1]) * 1.05;
  const x: Scale = (i) => pad.l + (i / (n - 1)) * pw;
  const y: Scale = (v) => pad.t + (1 - (v - 0.9) / (maxV - 0.9)) * ph;
  return { n, h, pad, maxV, x, y, endGapPct: (survivors[n - 1] / rsp[n - 1] - 1) * 100 };
}

/** Begins the closed path of the wedge between the two curves (the caller fills it). */
function traceWedge(ctx: CanvasRenderingContext2D, n: number, x: Scale, y: Scale, { survivors, rsp }: SurvivorshipSeries) {
  ctx.beginPath();
  for (let i = 0; i < n; i++) ctx.lineTo(x(i), y(survivors[i]));
  for (let i = n - 1; i >= 0; i--) ctx.lineTo(x(i), y(rsp[i]));
  ctx.closePath();
}

export function drawSurvivorship(
  ctx: CanvasRenderingContext2D,
  { w, palette }: QlfDrawOptions,
  sv: SurvivorshipSeries,
  cursor: number | null,
): void {
  if (palette.tones) { drawSurvivorshipToned(ctx, w, palette, palette.tones, sv, cursor); return; }
  const qlText = palette.ink;
  const c = palette.qlf;
  const { dates, survivors, rsp } = sv;
  const { n, h, pad, maxV, x, y, endGapPct } = survivorshipFrame(w, SURVIVORSHIP_PAD, sv);
  ctx.clearRect(0, 0, w, h);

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
  traceWedge(ctx, n, x, y, sv);
  ctx.fillStyle = c.wedgeFill;
  ctx.fill();

  function plot(seriesValues: number[], color: string) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    path(ctx, n, x, y, seriesValues);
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
  series: LookaheadSeries,
  cursor: number | null,
  labels?: { cheat: string; honest: string; hold: string },
): void {
  const c = palette.qlf;
  const { dates, cheatEq, honestEq, holdEq } = series;
  const { n, h, pad, maxV, gridStep, x, y } = lookaheadFrame(w, qlfPads(palette).lookahead, series);
  ctx.clearRect(0, 0, w, h);

  axisStyle(ctx, palette, t);
  for (let g = 1; g <= maxV; g += gridStep) {
    gridLine(ctx, pad.l, w - pad.r, y(g));
    ctx.textAlign = 'right';
    ctx.fillText(`$${g.toFixed(2)}`, pad.l - 6, y(g) + 4);
  }
  dateTicks(ctx, dates, x, n, h - 8);

  const curves = [
    { eq: holdEq, color: c.hold, text: t.soft, width: 1.5, dash: DOTS, label: labels?.hold },
    // a series colour (t.bad) is for marks, not all of them 4.5:1: the name is ink beside its curve's end
    { eq: cheatEq, color: c.cheat, text: t.bad ? t.ink : c.cheat, width: 2, dash: DASH_FLAWED, label: labels?.cheat },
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
  km: KalmanSeries,
  splitIdx: number,
  cursor: number | null,
): void {
  const c = palette.qlf;
  const { dates, kalman_beta, ols } = km;
  const n = dates.length;
  const { h, pad, ph, lo, hi, x, y, yClamped } = kalmanFrame(w, qlfPads(palette).kalman, n);
  ctx.clearRect(0, 0, w, h);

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

  // 250-day rolling OLS: thin, deliberately jagged
  traceOls(ctx, ols, x, yClamped);
  stroke(ctx, c.ols, 1.25);
  markOlsClips(ctx, ols, c.ols, { lo, hi, x, top: pad.t, bottom: h - pad.b });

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
  sv: SurvivorshipSeries,
  cursor: number | null,
): void {
  const c = palette.qlf;
  const { dates, survivors, rsp } = sv;
  const { n, h, pad, maxV, x, y, endGapPct } = survivorshipFrame(w, qlfPads(palette).survivorship, sv);
  ctx.clearRect(0, 0, w, h);

  axisStyle(ctx, palette, t);
  for (let g = 1; g <= maxV; g += 1) {
    gridLine(ctx, pad.l, w - pad.r, y(g));
    ctx.textAlign = 'right';
    ctx.fillText(`$${g}`, pad.l - 6, y(g) + 4);
  }
  dateTicks(ctx, dates.map((d) => d.slice(0, 7)), x, n, h - 8);

  // the wedge between the curves, a flat block of the accent's area colour
  traceWedge(ctx, n, x, y, sv);
  ctx.fillStyle = c.wedgeFill;
  ctx.fill();

  path(ctx, n, x, y, rsp);
  stroke(ctx, c.rsp, 2);
  // the survivors' line runs along the wedge's own edge: a band of the sheet under it parts it from the wedge
  // (in dusk the accent line and the wedge's pastel were nearly one colour)
  path(ctx, n, x, y, survivors);
  stroke(ctx, palette.tones!.sheet, 5);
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
