// Canvas renderers for the quantlab-agentic article. Pure drawing functions:
// callers own DOM, animation state, sizing and theme selection.
//
// A palette with `tones` (gallery) gets that theme's look: bars are flat blocks
// of `qla.bar` edged in ink, the comparison is told by a dash and an open marker
// as well as its colour, quiet text is `soft`, figures are in the mono face.
// Every such branch is `g ? gallery : original`; without tones the calls are
// exactly the original ones.

import type { VisualPalette } from './palette';

const uiFont = (p: VisualPalette, size: number, weight = 400) => `${weight} ${size}px ${p.fonts.ui}`;
const figFont = (p: VisualPalette, size: number, weight = 400) => `${weight} ${size}px ${p.fonts.figures ?? p.fonts.ui}`;

/** Gallery: a flat bar of the category colour with an ink hairline round it, so
 *  it holds its edge on either sheet (the category colours are pastel in both). */
function block(ctx: CanvasRenderingContext2D, palette: VisualPalette, x: number, y: number, w: number, h: number) {
  if (w <= 0 || h <= 0) return;
  ctx.fillStyle = palette.qla.bar ?? palette.qla.compoundCurve;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = palette.ink(0.55);
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

export interface Qla2DrawOptions { w: number; palette: VisualPalette }
export interface RatchetRow { status: string; metric: number | null; cost: number; lr: number }
export interface BenchRow {
  workload: string;
  concurrency: string;
  rps: string;
  tokens_per_s: string;
}

export const LADDER_HEIGHT = 280;
export const RATCHET_HEIGHT = 252;
export const BENCH_HEIGHT = 286;
export const COSTS_HEIGHT = 205;

/** The first wording that fits in `maxW` at the current font, else the last (shortest) one. */
function fitText(ctx: CanvasRenderingContext2D, candidates: string[], maxW: number): string {
  for (const text of candidates) if (ctx.measureText(text).width <= maxW) return text;
  return candidates[candidates.length - 1];
}

function modelLabel(name: string): string { return MODEL_LABELS[name] ?? name; }
const MODEL_LABELS: Record<string, string> = {
  base: 'untrained (base 9B)',
  sft: 'after imitation (SFT)',
  grpo: 'final model (RL)',
  grpo_v2: 'RL variant v2',
  teacher: 'its teacher (frontier API)',
};

export function drawLadder(
  ctx: CanvasRenderingContext2D,
  { w, palette }: Qla2DrawOptions,
  scores: Record<string, number>,
  bounds?: { min: number; max: number },
): void {
  const g = palette.tones;
  const h = LADDER_HEIGHT;
  const ORDER = ['base', 'sft', 'grpo', 'teacher'];
  const names = ORDER.filter((n) => n in scores);
  // gallery: on a phone the names go above their bars, so the bars keep the full width
  const stacked = !!g && w < 480;
  const pad = stacked ? { l: 4, r: 56, t: 10, b: 42 }
    : { l: Math.min(200, Math.max(165, w * 0.28)), r: g ? 64 : 68, t: 18, b: 42 };
  const pw = w - pad.l - pad.r;
  const rowH = (h - pad.t - pad.b) / names.length;
  const values = names.map((n) => scores[n]);
  // Bounds may be supplied by the caller so a view transition can hold one
  // fixed axis; recomputing per animation frame makes the gridlines flicker.
  const min = bounds ? bounds.min : Math.floor((Math.min(...values) - 0.015) * 100) / 100;
  const max = bounds ? bounds.max : Math.ceil((Math.max(...values) + 0.015) * 100) / 100;
  const x = (v: number) => pad.l + ((v - min) / (max - min)) * pw;
  ctx.clearRect(0, 0, w, h);

  ctx.font = g ? figFont(palette, 12) : `600 13px ${palette.fonts.ui}`;
  if (g) ctx.lineWidth = 1;
  // The usual step, widened only when its labels would collide (phones leave the
  // axis under 100px: 5% steps put "80%85%90%" edge to edge).
  const baseStep = (max - min) > 0.12 ? 0.05 : 0.02;
  const minGap = ctx.measureText('100%').width + 12;
  const tickStep = [baseStep, 0.05, 0.1, 0.2].find((s) => s >= baseStep && (s / (max - min)) * pw >= minGap) ?? 0.2;
  const ticks: number[] = [];
  for (let t = Math.ceil(min / tickStep) * tickStep; t <= max + 1e-9; t += tickStep) ticks.push(t);
  ticks.forEach((tick) => {
    const tx = g ? Math.round(x(tick)) + 0.5 : x(tick);
    ctx.strokeStyle = palette.ink(0.12);
    ctx.beginPath(); ctx.moveTo(tx, pad.t); ctx.lineTo(tx, h - pad.b); ctx.stroke();
    ctx.fillStyle = g ? g.soft : palette.ink(0.5);
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.round(tick * 100)}%`, tx, h - (g ? 25 : 23));
  });

  if (g) {
    names.forEach((name, i) => {
      const value = scores[name];
      const bh = Math.round(rowH * (stacked ? 0.4 : 0.56));
      const y = Math.round(pad.t + i * rowH + rowH * (stacked ? 0.42 : 0.2));
      const teacher = name === 'teacher';
      const bw = Math.max(0, Math.round(x(value) - pad.l));
      ctx.fillStyle = palette.ink(0.05);
      ctx.fillRect(pad.l, y, pw, bh);
      // the teacher is the reference: an ink outline, not a block
      if (teacher) {
        ctx.strokeStyle = palette.qla.compoundCurve;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(pad.l + 0.75, y + 0.75, Math.max(0, bw - 1.5), bh - 1.5);
      } else block(ctx, palette, pad.l, y, bw, bh);
      ctx.fillStyle = g.ink;
      ctx.font = uiFont(palette, 13, teacher ? 500 : 400);
      if (stacked) {
        ctx.textAlign = 'left';
        ctx.fillText(modelLabel(name), pad.l, y - 6);
      } else {
        ctx.textAlign = 'right';
        ctx.fillText(modelLabel(name), pad.l - 10, y + bh / 2 + 4.5);
      }
      ctx.textAlign = 'left';
      ctx.font = figFont(palette, 12, teacher ? 500 : 400);
      ctx.fillText(`${(value * 100).toFixed(1)}%`, Math.min(w - 50, x(value) + 7), y + bh / 2 + 4);
    });
    ctx.fillStyle = g.soft;
    ctx.font = uiFont(palette, 12);
    ctx.textAlign = 'center';
    ctx.fillText('evaluation reward', pad.l + pw / 2, h - 6);
    return;
  }

  names.forEach((name, i) => {
    const value = scores[name];
    const y = pad.t + i * rowH + rowH * 0.2;
    const bh = rowH * 0.58;
    const teacher = name === 'teacher';
    ctx.fillStyle = palette.ink(0.08);
    ctx.fillRect(pad.l, y, pw, bh);
    ctx.fillStyle = teacher ? palette.ink(0.06) : palette.qla.compoundCurve;
    ctx.fillRect(pad.l, y, Math.max(0, x(value) - pad.l), bh);
    if (teacher) {
      ctx.strokeStyle = palette.qla.agentComparison;
      ctx.lineWidth = 2;
      ctx.strokeRect(pad.l + 1, y + 1, Math.max(0, x(value) - pad.l - 2), bh - 2);
    }
    ctx.fillStyle = teacher ? palette.qla.agentComparison : palette.ink(0.72);
    ctx.font = `${teacher ? 700 : 600} 13px ${palette.fonts.ui}`;
    ctx.textAlign = 'right';
    ctx.fillText(modelLabel(name), pad.l - 9, y + bh * 0.68);
    ctx.textAlign = 'left';
    ctx.fillText(`${(value * 100).toFixed(1)}%`, Math.min(w - 34, x(value) + 6), y + bh * 0.68);
  });
  ctx.fillStyle = palette.ink(0.5);
  ctx.font = `600 14px ${palette.fonts.ui}`;
  ctx.textAlign = 'center';
  ctx.fillText('evaluation reward', pad.l + pw / 2, h - 5);
}

export function drawRatchet(
  ctx: CanvasRenderingContext2D,
  { w, palette }: Qla2DrawOptions,
  rows: RatchetRow[],
): void {
  const h = RATCHET_HEIGHT;
  ctx.clearRect(0, 0, w, h);
  const runs = rows.filter((r) => r.status === 'success' && r.metric !== null);
  if (!runs.length) return;
  if (palette.tones) { drawRatchetGallery(ctx, w, palette, palette.tones, runs); return; }
  const pad = { l: 64, r: 26 };
  const gw = (w - pad.l - pad.r) / runs.length;
  const barW = Math.min(96, gw * 0.42);
  const y0 = h - 78;
  const lo = 0.76; const hi = 0.85;
  const scale = (v: number) => ((v - lo) / (hi - lo)) * (y0 - 50);
  // y axis + gridlines, matching the ladder's chart furniture
  ctx.textAlign = 'right';
  for (let tick = lo; tick <= hi + 0.001; tick += 0.03) {
    const ty = y0 - scale(tick);
    ctx.strokeStyle = palette.ink(0.1); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad.l, ty); ctx.lineTo(w - pad.r, ty); ctx.stroke();
    ctx.fillStyle = palette.ink(0.5); ctx.font = `600 12px ${palette.fonts.ui}`;
    ctx.fillText(`${Math.round(tick * 100)}%`, pad.l - 8, ty + 4);
  }
  runs.forEach((run, i) => {
    const cx = pad.l + gw * i + gw / 2;
    const bh = scale(run.metric as number);
    const last = i === runs.length - 1;
    ctx.fillStyle = last ? palette.qla.compoundCurve : palette.ink(0.4);
    ctx.fillRect(cx - barW / 2, y0 - bh, barW, bh);
    ctx.textAlign = 'center';
    ctx.fillStyle = last ? palette.qla.compoundCurve : palette.ink(0.8);
    ctx.font = `700 14px ${palette.fonts.ui}`;
    ctx.fillText((run.metric as number).toFixed(3), cx, y0 - bh - 8);
    // Labels shorten on narrow screens so neighbouring columns never collide.
    const labelW = gw - 8;
    ctx.fillStyle = palette.ink(0.85); ctx.font = `700 13px ${palette.fonts.ui}`;
    ctx.fillText(fitText(ctx, [`experiment ${i + 1}`, `exp ${i + 1}`], labelW), cx, y0 + 20);
    ctx.fillStyle = palette.ink(0.55); ctx.font = `600 12px ${palette.fonts.ui}`;
    const lr = Number(run.lr).toExponential(0);
    ctx.fillText(fitText(ctx, [`learning rate ${lr}`, `lr ${lr}`], labelW), cx, y0 + 38);
    if (i > 0) {
      const prev = runs[i - 1].metric as number;
      const delta = ((run.metric as number) - prev) * 100;
      ctx.fillStyle = palette.qla.compoundCurve; ctx.font = `700 13px ${palette.fonts.ui}`;
      ctx.fillText(`+${delta.toFixed(1)}`, cx - gw / 2, y0 - scale(prev) - 26);
    }
  });
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.ink(0.5); ctx.font = `600 12px ${palette.fonts.ui}`;
  ctx.fillText(fitText(ctx, [
    'score on the frozen 150-question evaluation slice',
    'score on the frozen 150-question slice',
    'frozen 150-question slice',
  ], w - pad.l - pad.r), pad.l, h - 8);
}
/** `drawRatchet` with tones: earlier runs grey, the run the agent kept a block. */
function drawRatchetGallery(
  ctx: CanvasRenderingContext2D, w: number, palette: VisualPalette,
  g: NonNullable<VisualPalette['tones']>, runs: RatchetRow[],
): void {
  const h = RATCHET_HEIGHT;
  const pad = { l: 46, r: 12 };
  const gw = (w - pad.l - pad.r) / runs.length;
  const barW = Math.round(Math.min(96, gw * 0.42));
  const y0 = h - 78;
  const lo = 0.76; const hi = 0.85;
  const scale = (v: number) => ((v - lo) / (hi - lo)) * (y0 - 50);
  ctx.textAlign = 'right';
  ctx.font = figFont(palette, 11);
  ctx.lineWidth = 1;
  for (let tick = lo; tick <= hi + 0.001; tick += 0.03) {
    const ty = Math.round(y0 - scale(tick)) + 0.5;
    ctx.strokeStyle = palette.ink(0.1);
    ctx.beginPath(); ctx.moveTo(pad.l, ty); ctx.lineTo(w - pad.r, ty); ctx.stroke();
    ctx.fillStyle = g.soft;
    ctx.fillText(`${Math.round(tick * 100)}%`, pad.l - 8, ty + 4);
  }
  runs.forEach((run, i) => {
    const cx = Math.round(pad.l + gw * i + gw / 2);
    const bh = Math.round(scale(run.metric as number));
    const last = i === runs.length - 1;
    if (last) block(ctx, palette, cx - barW / 2, y0 - bh, barW, bh);
    else {
      // earlier runs: a quiet ink that still keeps 3:1 on the sheet in both palettes (0.22 was 1.6:1)
      ctx.fillStyle = palette.ink(0.5);
      ctx.fillRect(cx - barW / 2, y0 - bh, barW, bh);
    }
    ctx.textAlign = 'center';
    ctx.fillStyle = g.ink;
    ctx.font = figFont(palette, 13, last ? 500 : 400);
    ctx.fillText((run.metric as number).toFixed(3), cx, y0 - bh - 8);
    const labelW = gw - 8;
    ctx.font = uiFont(palette, 13, 500);
    ctx.fillText(fitText(ctx, [`experiment ${i + 1}`, `exp ${i + 1}`], labelW), cx, y0 + 21);
    ctx.fillStyle = g.soft;
    ctx.font = uiFont(palette, 12);
    const lr = Number(run.lr).toExponential(0);
    ctx.fillText(fitText(ctx, [`learning rate ${lr}`, `lr ${lr}`], labelW), cx, y0 + 39);
    if (i > 0) {
      const delta = ((run.metric as number) - (runs[i - 1].metric as number)) * 100;
      ctx.fillStyle = g.ink;
      ctx.font = figFont(palette, 13, 500);
      // between the two bars, a line above this bar's figure, so on a phone it clears both figures
      ctx.fillText(`+${delta.toFixed(1)}`, cx - gw / 2, y0 - bh - 30);
    }
  });
  ctx.textAlign = 'left';
  ctx.fillStyle = g.soft;
  ctx.font = uiFont(palette, 12);
  ctx.fillText(fitText(ctx, [
    'score on the frozen 150-question evaluation slice',
    'score on the frozen 150-question slice',
    'frozen 150-question slice',
  ], w - pad.l - pad.r), pad.l, h - 8);
}

function benchSeries(rows: BenchRow[], mode: 'tokens' | 'episodes'): Array<{ x: number; y: number }> {
  const workload = mode === 'tokens' ? 'synthetic' : 'real_episode';
  return rows.filter((row) => row.workload === workload).map((row) => ({
    x: Number(row.concurrency),
    y: mode === 'tokens' ? Number(row.tokens_per_s) : Number(row.rps) * 60,
  }));
}


export function drawBench(
  ctx: CanvasRenderingContext2D,
  { w, palette }: Qla2DrawOptions,
  bench: { bf16: BenchRow[]; fp8: BenchRow[] },
  mode: 'tokens' | 'episodes',
): void {
  const g = palette.tones;
  const snap = g ? (v: number) => Math.round(v) + 0.5 : (v: number) => v;
  const h = BENCH_HEIGHT;
  const pad = { l: 66, r: 22, t: 24, b: 48 };
  const bf16 = benchSeries(bench.bf16, mode);
  const fp8 = benchSeries(bench.fp8, mode);
  const maxY = Math.max(...bf16.map((p) => p.y), ...fp8.map((p) => p.y)) * 1.12;
  const xs = bf16.map((p) => p.x);
  const x = (v: number) => pad.l + (xs.indexOf(v) / (xs.length - 1)) * (w - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - v / maxY) * (h - pad.t - pad.b);
  ctx.clearRect(0, 0, w, h);
  ctx.font = g ? figFont(palette, 12) : `600 13px ${palette.fonts.ui}`;
  if (g) ctx.lineWidth = 1;

  [0, 0.5, 1].forEach((f) => {
    const value = maxY * f;
    ctx.strokeStyle = palette.ink(0.12);
    ctx.beginPath(); ctx.moveTo(pad.l, snap(y(value))); ctx.lineTo(w - pad.r, snap(y(value))); ctx.stroke();
    ctx.fillStyle = g ? g.soft : palette.ink(0.5); ctx.textAlign = 'right';
    ctx.fillText(mode === 'tokens' ? Math.round(value).toLocaleString() : value.toFixed(0), pad.l - (g ? 7 : 6), y(value) + (g ? 4 : 3));
  });
  xs.forEach((value) => {
    if (!g) ctx.fillStyle = palette.ink(0.55);
    ctx.textAlign = 'center';
    ctx.fillText(String(value), x(value), h - (g ? 23 : 19));
  });
  if (g) {
    ctx.font = uiFont(palette, 12);
    ctx.fillText('concurrent requests', (pad.l + w - pad.r) / 2, h - 6);
  } else {
    ctx.fillStyle = palette.ink(0.55); ctx.fillText('concurrent requests', (pad.l + w - pad.r) / 2, h - 5);
  }
  ctx.save();
  ctx.translate(g ? 14 : 13, pad.t + (h - pad.t - pad.b) / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(mode === 'tokens' ? 'tokens per second' : 'episodes per minute', 0, 0);
  ctx.restore();

  const drawLine = (points: Array<{ x: number; y: number }>, color: string, dashed: boolean) => {
    if (g) ctx.strokeStyle = color;
    else { ctx.strokeStyle = color; ctx.fillStyle = color; }
    ctx.lineWidth = g ? 2 : 2.5;
    ctx.setLineDash(dashed ? [6, 4] : []); ctx.beginPath();
    points.forEach((point, i) => i ? ctx.lineTo(x(point.x), y(point.y)) : ctx.moveTo(x(point.x), y(point.y)));
    ctx.stroke(); ctx.setLineDash([]);
    if (g) {
      // gallery: full precision has filled squares, FP8 open ones (the legend's swatches match, qla2.css)
      points.forEach((point) => {
        const px = Math.round(x(point.x)), py = Math.round(y(point.y));
        if (dashed) {
          ctx.fillStyle = g.sheet;
          ctx.fillRect(px - 5, py - 5, 10, 10);
          ctx.lineWidth = 1.5;
          ctx.strokeRect(px - 4.25, py - 4.25, 8.5, 8.5);
          ctx.lineWidth = 2;
        } else {
          ctx.fillStyle = color;
          ctx.fillRect(px - 4, py - 4, 8, 8);
        }
      });
      return;
    }
    points.forEach((point) => { ctx.beginPath(); ctx.arc(x(point.x), y(point.y), 3.5, 0, Math.PI * 2); ctx.fill(); });
  };
  drawLine(bf16, palette.qla.compoundCurve, false);
  drawLine(fp8, palette.qla.agentComparison, true);

  if (mode === 'episodes') {
    const a = bf16.find((p) => p.x === 16);
    const b = bf16.find((p) => p.x === 32);
    if (a && b && b.y < a.y) {
      const drop = Math.round((1 - b.y / a.y) * 100);
      const lift = g ? 10 : 8;
      ctx.strokeStyle = palette.qla.compoundCurve; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x(a.x) + 4, y(a.y) - lift); ctx.lineTo(x(b.x) - 4, y(b.y) - lift); ctx.stroke();
      ctx.fillStyle = g ? g.ink : palette.qla.compoundCurve;
      ctx.font = g ? uiFont(palette, 13, 500) : `700 13px ${palette.fonts.ui}`;
      ctx.textAlign = 'center'; ctx.fillText(`bf16: ${drop}% drop`, (x(a.x) + x(b.x)) / 2, Math.min(y(a.y), y(b.y)) - (g ? 17 : 15));
    }
  }
}

export function drawCosts(
  ctx: CanvasRenderingContext2D,
  { w, palette }: Qla2DrawOptions,
  costs: Array<{ phase: string; usd: number }>,
): void {
  const h = COSTS_HEIGHT;
  const total = costs.reduce((sum, row) => sum + row.usd, 0);
  const x0 = 12, y0 = 42, bh = 42, pw = w - 24;
  const shortLabels = ['API', 'SFT', 'GRPO v1', 'GRPO v2', 'autoresearch', 'eval serving', 'benchmarks'];
  ctx.clearRect(0, 0, w, h);
  let cursor = x0;
  const segmentMids: number[] = [];
  costs.forEach((row, i) => {
    const sw = (row.usd / total) * pw;
    segmentMids.push(cursor + sw / 2);
    ctx.fillStyle = i % 2 ? palette.qla.agentComparison : palette.qla.compoundCurve;
    ctx.globalAlpha = 0.58 + (i % 3) * 0.18;
    ctx.fillRect(cursor, y0, sw, bh);
    ctx.globalAlpha = 1;
    if (sw > 42) {
      ctx.fillStyle = palette.ink(0.9); ctx.font = `700 13px ${palette.fonts.ui}`;
      ctx.textAlign = 'center'; ctx.fillText(`$${row.usd}`, cursor + sw / 2, y0 + 25);
    }
    cursor += sw;
  });
  ctx.strokeStyle = palette.ink(0.35); ctx.strokeRect(x0, y0, pw, bh);
  costs.forEach((row, i) => {
    const labelX = costs.length === 1 ? x0 + pw / 2 : x0 + (i / (costs.length - 1)) * pw;
    const labelY = 117 + (i % 2) * 30;
    ctx.strokeStyle = palette.ink(0.18);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(segmentMids[i], y0 + bh); ctx.lineTo(labelX, labelY - 11); ctx.stroke();
    ctx.fillStyle = palette.ink(0.62);
    ctx.font = `600 12px ${palette.fonts.ui}`;
    ctx.textAlign = i === 0 ? 'left' : i === costs.length - 1 ? 'right' : 'center';
    ctx.fillText(shortLabels[i] ?? modelLabel(row.phase), labelX, labelY);
  });
  ctx.fillStyle = palette.ink(0.5); ctx.font = `600 13px ${palette.fonts.ui}`;
  ctx.textAlign = 'left'; ctx.fillText('share of all-in cost', x0, 24);
  ctx.fillStyle = palette.ink(0.82); ctx.font = `600 18px ${palette.fonts.title}`;
  ctx.textAlign = 'right'; ctx.fillText(`$${total} total`, w - 12, 25);
}


export const PROMOTION_HEIGHT = 232;
export function drawPromotion(
  ctx: CanvasRenderingContext2D,
  { w, palette }: Qla2DrawOptions,
  ladder: Record<string, Record<string, number>>,
): void {
  const h = PROMOTION_HEIGHT;
  ctx.clearRect(0, 0, w, h);
  // Each label and note carries a short form for narrow screens.
  const groups: Array<{ label: string[]; note: string[]; a: number; b: number }> = [
    { label: ['validation set', 'validation'], note: ['the slice the agent optimized', 'the slice it optimized'],
      a: ladder.val.grpo, b: ladder.val.grpo_v2 },
    { label: ['unseen question types', 'unseen types'], note: ['what it never measured', 'never measured'],
      a: ladder.unseen_templates.grpo, b: ladder.unseen_templates.grpo_v2 },
  ];
  if (palette.tones) { drawPromotionGallery(ctx, w, palette, palette.tones, groups); return; }
  const pad = { l: 30, r: 30 };
  const gw = (w - pad.l - pad.r) / groups.length;
  const barW = Math.min(74, gw * 0.24);
  const y0 = 150; const scale = (v: number) => (v - 0.7) / 0.25 * 96;
  groups.forEach((g, i) => {
    const cx = pad.l + gw * i + gw / 2;
    const better = g.b >= g.a;
    ctx.fillStyle = palette.ink(0.35);
    ctx.fillRect(cx - barW - 8, y0 - scale(g.a), barW, scale(g.a));
    ctx.fillStyle = better ? palette.qla.compoundCurve : palette.qla.agentComparison;
    ctx.fillRect(cx + 8, y0 - scale(g.b), barW, scale(g.b));
    ctx.textAlign = 'center';
    ctx.font = `700 13px ${palette.fonts.ui}`;
    ctx.fillStyle = palette.ink(0.75);
    ctx.fillText(`${(g.a * 100).toFixed(1)}%`, cx - barW / 2 - 8, y0 - scale(g.a) - 7);
    ctx.fillStyle = better ? palette.qla.compoundCurve : palette.qla.agentComparison;
    ctx.fillText(`${(g.b * 100).toFixed(1)}%`, cx + barW / 2 + 8, y0 - scale(g.b) - 7);
    ctx.fillStyle = palette.ink(0.85); ctx.font = `700 13px ${palette.fonts.ui}`;
    ctx.fillText(fitText(ctx, g.label, gw - 8), cx, y0 + 22);
    ctx.fillStyle = palette.ink(0.5); ctx.font = `600 12px ${palette.fonts.ui}`;
    ctx.fillText(fitText(ctx, g.note, gw - 8), cx, y0 + 40);
    const delta = (g.b - g.a) * 100;
    ctx.fillStyle = better ? palette.qla.compoundCurve : palette.qla.agentComparison;
    ctx.font = `700 14px ${palette.fonts.ui}`;
    ctx.fillText(`${delta >= 0 ? '+' : ''}${delta.toFixed(1)}`, cx, 26);
  });
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.ink(0.5); ctx.font = `600 12px ${palette.fonts.ui}`;
  const key = 'grey = old recipe · colored = the agent\u2019s recipe, trained at full scale';
  if (ctx.measureText(key).width <= w - pad.l - pad.r) {
    ctx.fillText(key, pad.l, h - 6);
  } else {
    // Two lines on narrow screens; the group notes end at y0 + 40, well above h - 22.
    ctx.fillText('grey = old recipe', pad.l, h - 22);
    ctx.fillText('colored = the agent\u2019s recipe, trained at full scale', pad.l, h - 6);
  }
}

/** `drawPromotion` with tones: the old recipe a grey bar, the agent's a block; the
 *  change is signed, so the sign (not a colour) says better or worse. */
function drawPromotionGallery(
  ctx: CanvasRenderingContext2D, w: number, palette: VisualPalette,
  g: NonNullable<VisualPalette['tones']>,
  groups: Array<{ label: string[]; note: string[]; a: number; b: number }>,
): void {
  const h = PROMOTION_HEIGHT;
  const pad = { l: 12, r: 12 };
  const gw = (w - pad.l - pad.r) / groups.length;
  const barW = Math.round(Math.min(74, gw * 0.28));
  // on a phone the figures are wider than the bars: a smaller face and a wider gap keep them apart
  const narrow = barW < 50;
  const gap = narrow ? 10 : 6;
  const size = narrow ? 12 : 13;
  const y0 = 150;
  const scale = (v: number) => Math.round((v - 0.7) / 0.25 * 120);
  ctx.strokeStyle = palette.ink(0.35);
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(pad.l, y0 + 0.5); ctx.lineTo(w - pad.r, y0 + 0.5); ctx.stroke();
  groups.forEach((grp, i) => {
    const cx = Math.round(pad.l + gw * i + gw / 2);
    ctx.fillStyle = palette.ink(0.5); // as the ratchet's earlier runs: 3:1 on the sheet
    ctx.fillRect(cx - barW - gap, y0 - scale(grp.a), barW, scale(grp.a));
    block(ctx, palette, cx + gap, y0 - scale(grp.b), barW, scale(grp.b));
    ctx.textAlign = 'center';
    ctx.font = figFont(palette, size);
    ctx.fillStyle = g.soft;
    ctx.fillText(`${(grp.a * 100).toFixed(1)}%`, cx - barW / 2 - gap, y0 - scale(grp.a) - 8);
    ctx.fillStyle = g.ink;
    ctx.font = figFont(palette, size, 500);
    ctx.fillText(`${(grp.b * 100).toFixed(1)}%`, cx + barW / 2 + gap, y0 - scale(grp.b) - 8);
    ctx.font = uiFont(palette, 13, 500);
    ctx.fillText(fitText(ctx, grp.label, gw - 8), cx, y0 + 22);
    ctx.fillStyle = g.soft;
    ctx.font = uiFont(palette, 12);
    ctx.fillText(fitText(ctx, grp.note, gw - 8), cx, y0 + 40);
    const delta = (grp.b - grp.a) * 100;
    ctx.fillStyle = g.ink;
    ctx.font = figFont(palette, 14, 500);
    ctx.fillText(`${delta >= 0 ? '+' : ''}${delta.toFixed(1)}`, cx, 26);
  });
  ctx.textAlign = 'left';
  ctx.fillStyle = g.soft;
  ctx.font = uiFont(palette, 12);
  const key = 'grey = old recipe · colored = the agent\u2019s recipe, trained at full scale';
  if (ctx.measureText(key).width <= w - pad.l - pad.r) ctx.fillText(key, pad.l, h - 8);
  else {
    ctx.fillText('grey = old recipe', pad.l, h - 24);
    ctx.fillText('colored = the agent\u2019s recipe, trained at full scale', pad.l, h - 8);
  }
}
