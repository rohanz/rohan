// The three canvas exhibits of the quantlab-analyst article, shared by
// classic / transit / blueprint. Pure draw functions over an already-sized
// context — no DOM, no theme lookup. See `palette.ts` for the token contract.
//
// A palette with `tones` (gallery) gets that theme's look: quiet text in `soft`,
// figures in the mono face, square markers, hairlines on whole pixels. Every
// such branch is `g ? gallery : original`, and without tones the calls are
// exactly the original ones (`render-parity.test.ts`).

import { survival, nearestRung, type QuantBlock } from './quant';
import type { VisualPalette } from './palette';

export interface QlaDrawOptions {
  w: number;
  palette: VisualPalette;
}

/** A 1px line's coordinate on a whole pixel's centre, so the hairline stays crisp. */
const crispLine = (v: number) => Math.round(v) + 0.5;
/** A filled square marker centred on (x, y), on whole pixels. */
function square(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  ctx.fillRect(Math.round(x - size / 2), Math.round(y - size / 2), size, size);
}
/** Gallery's faces: text in the UI face at 400/500, figures in the mono face. */
const uiFont = (p: VisualPalette, size: number, weight = 400) => `${weight} ${size}px ${p.fonts.ui}`;
const figFont = (p: VisualPalette, size: number, weight = 400) => `${weight} ${size}px ${p.fonts.figures ?? p.fonts.ui}`;

// ------------------------------------------------------------
// 1. the compounding curve
// ------------------------------------------------------------

/**
 * Only models that can honestly sit on this curve: it assumes 40 claims per
 * memo, so v1 (broken-era accuracy) and the timid base (15 claims) don't
 * qualify. The full journey lives in the roster exhibit.
 */
export const COMPOUND_MODELS = [
  { name: 'v2.1', p: 0.954 },
  { name: 'teacher', p: 0.998 },
];
/** The 95.4% wall, drawn as a dashed vertical. */
export const COMPOUND_WALL_P = 0.954;
/** Teacher-density reference. */
export const COMPOUND_N_CLAIMS = 40;
/**
 * Domain matches what a model can plausibly be: 1.0 (a perfect model) ran the
 * curve into the plot corner, so the axis stops at 99.9%.
 */
export const COMPOUND_P_MIN = 0.90;
export const COMPOUND_P_MAX = 0.999;
/** Hover samples across the accuracy axis. */
export const COMPOUND_CROSS_N = 161;
export const COMPOUND_HEIGHT = 240;

export const compoundCursorP = (i: number): number =>
  COMPOUND_P_MIN + (i / (COMPOUND_CROSS_N - 1)) * (COMPOUND_P_MAX - COMPOUND_P_MIN);

export function drawCompound(
  ctx: CanvasRenderingContext2D,
  { w, palette }: QlaDrawOptions,
  cursor: number | null,
): void {
  const qlText = palette.ink;
  const g = palette.tones;
  const snap = g ? crispLine : (v: number) => v;
  const h = COMPOUND_HEIGHT;
  ctx.clearRect(0, 0, w, h);

  const pad = { l: 44, r: 14, t: 14, b: 30 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const pMin = COMPOUND_P_MIN, pMax = COMPOUND_P_MAX;
  const x = (v: number) => pad.l + ((v - pMin) / (pMax - pMin)) * pw;
  const y = (v: number) => pad.t + (1 - v) * ph;

  ctx.strokeStyle = qlText(0.12);
  ctx.fillStyle = g ? g.soft : qlText(0.5);
  ctx.font = g ? figFont(palette, 11) : `600 11px ${palette.fonts.ui}`;
  ctx.lineWidth = 1;
  [0, 0.25, 0.5, 0.75, 1].forEach((t) => {
    ctx.beginPath();
    ctx.moveTo(pad.l, snap(y(t)));
    ctx.lineTo(w - pad.r, snap(y(t)));
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillText(`${Math.round(t * 100)}%`, pad.l - (g ? 7 : 6), y(t) + 4);
  });
  // gallery: on a phone 97.5% would touch 99.9%, so the axis keeps one label in two there
  const xTicks = g && pw < 360 ? [0.90, 0.95, 0.999] : [0.90, 0.925, 0.95, 0.975, 0.999];
  xTicks.forEach((t) => {
    ctx.textAlign = t === 0.999 ? 'right' : 'center';
    ctx.fillText(`${(t * 100).toFixed(1)}%`, x(t), h - 10);
  });

  // the wall: dashed vertical at 95.4%
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = qlText(g ? 0.45 : 0.4);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(snap(x(COMPOUND_WALL_P)), pad.t);
  ctx.lineTo(snap(x(COMPOUND_WALL_P)), h - pad.b);
  ctx.stroke();
  ctx.setLineDash([]);
  if (g) {
    // left of the line, where the curve is still near the floor (right of it sits the teacher's label)
    ctx.fillStyle = g.soft;
    ctx.textAlign = 'right';
    ctx.font = uiFont(palette, 12);
    ctx.fillText('the wall', x(COMPOUND_WALL_P) - 7, pad.t + 12);
  } else {
    ctx.fillStyle = qlText(0.55);
    ctx.textAlign = 'left';
    ctx.font = `600 11px ${palette.fonts.ui}`;
    ctx.fillText('the wall', x(COMPOUND_WALL_P) + 6, pad.t + 12);
  }

  ctx.strokeStyle = palette.qla.compoundCurve;
  ctx.lineWidth = g ? 2 : 2.5;
  ctx.beginPath();
  for (let i = 0; i <= 160; i++) {
    const pv = pMin + (i / 160) * (pMax - pMin);
    const yv = y(survival(pv, COMPOUND_N_CLAIMS));
    if (i === 0) ctx.moveTo(x(pv), yv);
    else ctx.lineTo(x(pv), yv);
  }
  ctx.stroke();

  ctx.font = g ? uiFont(palette, 12, 500) : `700 11px ${palette.fonts.ui}`;
  COMPOUND_MODELS.forEach((m) => {
    const mx = x(m.p);
    const my = y(survival(m.p, COMPOUND_N_CLAIMS));
    ctx.fillStyle = palette.qla.compoundModelMarker;
    if (g) square(ctx, mx, my, 9);
    else {
      ctx.beginPath();
      ctx.arc(mx, my, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.textAlign = m.p > 0.985 ? 'right' : 'center';
    if (g) ctx.fillText(m.name, m.p > 0.985 ? mx - 9 : mx, my - 11);
    else ctx.fillText(m.name, m.p > 0.985 ? mx - 7 : mx, my - 9);
  });

  // hover crosshair, the chart's sole interaction
  if (cursor !== null) {
    const pv = compoundCursorP(cursor);
    const hx = snap(x(pv));
    ctx.strokeStyle = qlText(g ? 0.4 : 0.35);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(hx, pad.t);
    ctx.lineTo(hx, h - pad.b);
    ctx.stroke();
    ctx.fillStyle = palette.qla.compoundCurve;
    if (g) square(ctx, hx, y(survival(pv, COMPOUND_N_CLAIMS)), 7);
    else {
      ctx.beginPath();
      ctx.arc(hx, y(survival(pv, COMPOUND_N_CLAIMS)), 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ------------------------------------------------------------
// 2. the roster
// ------------------------------------------------------------

export interface RosterModel { id: string; name: string; passRate: string }
export const ROSTER_HEIGHT = 190;
/** Left/right padding the click-to-select hit test also uses. */
export const ROSTER_PAD = { l: 40, r: 14 };

/** "n/a" -> NaN, which the chart skips. */
export const rosterPassVal = (m: RosterModel): number => parseInt(m.passRate, 10);

export function drawRoster(
  ctx: CanvasRenderingContext2D,
  { w, palette }: QlaDrawOptions,
  models: RosterModel[],
  teacher: number,
  selected: number,
): void {
  const qlText = palette.ink;
  const g = palette.tones;
  const snap = g ? crispLine : (v: number) => v;
  const series = palette.qla.rosterSeries;
  const h = ROSTER_HEIGHT;
  ctx.clearRect(0, 0, w, h);

  const pad = { l: ROSTER_PAD.l, r: ROSTER_PAD.r, t: g ? 22 : 16, b: g ? 30 : 34 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const x = (i: number) => pad.l + (models.length === 1 ? pw / 2 : (i / (models.length - 1)) * pw);
  const y = (v: number) => pad.t + (1 - v / 100) * ph;

  // grid + y labels
  ctx.font = g ? figFont(palette, 11) : `600 10px ${palette.fonts.ui}`;
  ctx.lineWidth = 1;
  [0, 25, 50, 75, 100].forEach((t) => {
    ctx.strokeStyle = qlText(0.1);
    ctx.beginPath();
    ctx.moveTo(pad.l, snap(y(t)));
    ctx.lineTo(w - pad.r, snap(y(t)));
    ctx.stroke();
    ctx.fillStyle = g ? g.soft : qlText(0.45);
    ctx.textAlign = 'right';
    if (g) ctx.fillText(`${t}%`, pad.l - 6, y(t) + 4);
    else ctx.fillText(`${t}%`, pad.l - 5, y(t) + 3);
  });

  // teacher reference
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = qlText(0.5);
  ctx.beginPath();
  ctx.moveTo(pad.l, snap(y(teacher)));
  ctx.lineTo(w - pad.r, snap(y(teacher)));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = g ? g.soft : qlText(0.55);
  ctx.textAlign = 'left';
  if (g) ctx.font = uiFont(palette, 12);
  ctx.fillText(`teacher ${teacher}%`, pad.l + 4, y(teacher) - (g ? 6 : 5));

  if (g) {
    drawRosterGalleryMarks(ctx, palette, g, models, selected, { x, y, h, pw });
    return;
  }

  // connecting line over models with a numeric pass rate
  ctx.strokeStyle = series;
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  let started = false;
  models.forEach((m, i) => {
    const v = rosterPassVal(m);
    if (isNaN(v)) return;
    if (!started) { ctx.moveTo(x(i), y(v)); started = true; }
    else ctx.lineTo(x(i), y(v));
  });
  ctx.stroke();
  ctx.globalAlpha = 1;

  // dots + x labels
  models.forEach((m, i) => {
    const v = rosterPassVal(m);
    const isSel = i === selected;
    if (!isNaN(v)) {
      ctx.fillStyle = isSel ? series : qlText(0.5);
      ctx.beginPath();
      ctx.arc(x(i), y(v), isSel ? 6 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      if (isSel) {
        ctx.strokeStyle = series;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(x(i), y(v), 9, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.fillStyle = isSel ? series : qlText(0.5);
    ctx.font = isSel ? `700 10px ${palette.fonts.ui}` : `600 10px ${palette.fonts.ui}`;
    ctx.textAlign = 'center';
    ctx.fillText(m.id, x(i), h - 18);
    if (isSel && !isNaN(v)) {
      ctx.font = `700 11px ${palette.fonts.ui}`;
      ctx.fillText(`${v}%`, x(i), y(v) - 12);
    }
  });
}

/** Gallery's roster line, markers and labels (`drawRoster` with tones): squares, the
 *  selected one a block of the category colour outlined in ink, and model ids that
 *  never overlap on a phone. */
function drawRosterGalleryMarks(
  ctx: CanvasRenderingContext2D,
  palette: VisualPalette,
  g: NonNullable<VisualPalette['tones']>,
  models: RosterModel[],
  selected: number,
  { x, y, h, pw }: { x: (i: number) => number; y: (v: number) => number; h: number; pw: number },
): void {
  const series = palette.qla.rosterSeries;
  ctx.strokeStyle = palette.ink(0.45);
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  let started = false;
  models.forEach((m, i) => {
    const v = rosterPassVal(m);
    if (isNaN(v)) return;
    if (!started) { ctx.moveTo(x(i), y(v)); started = true; }
    else ctx.lineTo(x(i), y(v));
  });
  ctx.stroke();

  // Model ids under the axis: the selected one first, then the others left to right,
  // each left out where it would touch one already drawn (on a phone "14b" and
  // "14bmax" would). Under a 44px step they also step down a size.
  const idSize = pw / Math.max(1, models.length - 1) < 44 ? 11 : 12;
  const drawn: Array<[number, number]> = [];
  const idLabel = (m: RosterModel, i: number) => {
    const isSel = i === selected;
    ctx.font = uiFont(palette, idSize, isSel ? 500 : 400);
    const first = i === 0, last = i === models.length - 1;
    const align: CanvasTextAlign = first ? 'left' : last ? 'right' : 'center';
    const lx = first ? x(i) - 6 : last ? x(i) + 6 : x(i);
    const tw = ctx.measureText(m.id).width;
    const left = align === 'left' ? lx : align === 'right' ? lx - tw : lx - tw / 2;
    if (drawn.some(([a, b]) => left < b + 6 && left + tw > a - 6)) return;
    drawn.push([left, left + tw]);
    ctx.fillStyle = isSel ? series : g.soft;
    ctx.textAlign = align;
    ctx.fillText(m.id, lx, h - 9);
  };
  idLabel(models[selected], selected);
  models.forEach((m, i) => { if (i !== selected) idLabel(m, i); });

  models.forEach((m, i) => {
    const v = rosterPassVal(m);
    if (isNaN(v)) return;
    if (i === selected) {
      ctx.fillStyle = palette.qla.bar ?? g.fill;
      square(ctx, x(i), y(v), 13);
      ctx.strokeStyle = series;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(Math.round(x(i) - 6.5) + 0.25, Math.round(y(v) - 6.5) + 0.25, 12.5, 12.5);
      const last = i === models.length - 1;
      ctx.fillStyle = series;
      ctx.font = figFont(palette, 12, 500);
      ctx.textAlign = last ? 'right' : 'center';
      ctx.fillText(`${v}%`, last ? x(i) + 6 : x(i), y(v) - 12);
    } else {
      ctx.fillStyle = g.soft;
      square(ctx, x(i), y(v), 6);
    }
  });
}

// ------------------------------------------------------------
// 3. the imatrix quantization explainer
// ------------------------------------------------------------

export const QUANT_HEIGHT = 210;

export function drawQuant(
  ctx: CanvasRenderingContext2D,
  { w, palette }: QlaDrawOptions,
  blocks: QuantBlock[],
  levels: number[][],
  ladders: number[][],
): void {
  const qlText = palette.ink;
  const g = palette.tones;
  const snap = g ? crispLine : (v: number) => v;
  const h = QUANT_HEIGHT;
  ctx.clearRect(0, 0, w, h);

  const pad = { l: 24, r: 24 };
  const pw = w - pad.l - pad.r;
  const x = (v: number) => pad.l + ((v + 1.02) / 2.04) * pw;
  const axisY = h - 34;
  const rowH = 15;
  const dotY = (level: number) => axisY - 18 - level * rowH;
  const rungTop = 26;

  // number line
  ctx.strokeStyle = qlText(g ? 0.35 : 0.3);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.l, g ? axisY + 0.5 : axisY);
  ctx.lineTo(w - pad.r, g ? axisY + 0.5 : axisY);
  ctx.stroke();
  ctx.fillStyle = g ? g.soft : qlText(0.5);
  ctx.font = g ? uiFont(palette, 12) : `600 11px ${palette.fonts.ui}`;
  ctx.textAlign = 'center';
  const crisp = g || palette.qla.quantMarker === 'square' ? Math.round : (v: number) => v;
  ctx.fillText('weight value', crisp(w / 2), h - (g ? 10 : 12));

  // block dividers (subtle, dashed) and block labels
  ctx.strokeStyle = qlText(g ? 0.25 : 0.18);
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 5]);
  [blocks[1].lo, blocks[2].lo].forEach((bv) => {
    ctx.beginPath();
    ctx.moveTo(snap(x(bv)), axisY + 8);
    ctx.lineTo(snap(x(bv)), 8);
    ctx.stroke();
  });
  ctx.setLineDash([]);
  ctx.fillStyle = g ? g.soft : qlText(0.45);
  blocks.forEach((block) => {
    ctx.fillText(block.label, crisp(x((block.lo + block.hi) / 2)), g ? 17 : 16);
  });

  // each block's ladder: uniformly spaced rung ticks
  ctx.strokeStyle = qlText(0.4);
  ctx.lineWidth = 1.5;
  ladders.forEach((rungs) => {
    rungs.forEach((r) => {
      ctx.beginPath();
      ctx.moveTo(x(r), axisY + 8);
      ctx.lineTo(x(r), rungTop);
      ctx.stroke();
    });
  });

  if (g) {
    drawQuantGalleryWeights(ctx, palette, g, blocks, levels, ladders, x, dotY);
    return;
  }

  // error lines first (under the dots), then the dots
  blocks.forEach((block, bi) => {
    block.weights.forEach((wt, wi) => {
      const rx = x(nearestRung(ladders[bi], wt.v));
      const wx = x(wt.v);
      const wy = dotY(levels[bi][wi]);
      ctx.save();
      ctx.globalAlpha = 0.6;
      ctx.strokeStyle = wt.imp ? palette.qla.quantImportant : qlText(0.6);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(rx, wy);
      ctx.stroke();
      ctx.restore();
    });
  });
  blocks.forEach((block, bi) => {
    block.weights.forEach((wt, wi) => {
      ctx.fillStyle = wt.imp ? palette.qla.quantImportant : palette.qla.quantDot;
      const mx = x(wt.v), my = dotY(levels[bi][wi]);
      if (palette.qla.quantMarker === 'square') {
        ctx.fillRect(Math.round(mx) - 4, Math.round(my) - 4, 8, 8);
      } else {
        ctx.beginPath();
        ctx.arc(mx, my, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    });
  });
}

/** Gallery's weights (`drawQuant` with tones): error lines in ink, then each weight
 *  as a square, an important one filled with ink and any other open, so the two
 *  are told apart by shape as well as tone. */
function drawQuantGalleryWeights(
  ctx: CanvasRenderingContext2D,
  palette: VisualPalette,
  g: NonNullable<VisualPalette['tones']>,
  blocks: QuantBlock[],
  levels: number[][],
  ladders: number[][],
  x: (v: number) => number,
  dotY: (level: number) => number,
): void {
  ctx.lineWidth = 2;
  blocks.forEach((block, bi) => {
    block.weights.forEach((wt, wi) => {
      const wy = dotY(levels[bi][wi]);
      ctx.strokeStyle = palette.ink(wt.imp ? 0.6 : 0.3);
      ctx.beginPath();
      ctx.moveTo(x(wt.v), wy);
      ctx.lineTo(x(nearestRung(ladders[bi], wt.v)), wy);
      ctx.stroke();
    });
  });
  ctx.lineWidth = 1.5;
  blocks.forEach((block, bi) => {
    block.weights.forEach((wt, wi) => {
      const mx = Math.round(x(wt.v)), my = Math.round(dotY(levels[bi][wi]));
      if (wt.imp) {
        ctx.fillStyle = palette.qla.quantImportant;
        square(ctx, mx, my, 8);
      } else {
        ctx.fillStyle = g.sheet;
        square(ctx, mx, my, 8);
        ctx.strokeStyle = palette.qla.quantDot;
        ctx.strokeRect(mx - 3.25, my - 3.25, 6.5, 6.5);
      }
    });
  });
}
