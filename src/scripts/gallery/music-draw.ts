// The gallery music page's six drawings, on canvases, in the panel's text colour: `scope` (key wave, the
// signal now), `waveform` (hist, the snippet as an audio editor draws it), `spectrum` (freq), `stereo` (a
// goniometer with a short trail), `level` and `vu`. Pure drawing: everything comes in a Signal, which
// music.ts fills, at rest or live or between the two. Two line weights, as the gallery's line drawings.
import { VuChannel, vuDbToScaleFraction } from '../../lib/visuals/bqst-vu';
import { VU_BOX, VU_SWEEP_DEG, vuFace, vuNeedleDegrees } from '../../lib/visuals/vu-face';

export { VuChannel };

const HAIR = 1, LINE = 1.75;
/** The stretch of the snippet the waveform shows (s). */
export const HISTORY_S = 5;
/** One fixed vertical scale for the scope and the waveform: full scale is 90% of the half-height. Never fitted
 *  to the signal (a height that readjusts is hard to read); the snippets peak at 0.89 to 1.0. */
const SCALE = 0.9, STEREO_GAIN = 1.5;

/**
 * The stereo scope: round dots that stay a moment, fading, as a phosphor screen's. Each frame is SCOPE_PTS dots,
 * every SCOPE_STEP-th sample, SCOPE_DOT CSS px across. The newest frame is inked SCOPE_NOW (as the resting
 * figure); the ones before start at SCOPE_INK and fade to 1/e in TRAIL_TAU ms, by the clock, so every refresh
 * rate gives the same trail. The frames are kept as numbers and all drawn again each frame: pixels faded a
 * little each frame never reach nothing in 8 bits (a grey ghost stays), and a kept picture must be thrown away
 * on every resize and song. TRAIL_FRAMES holds the trail at 120 fps down to TRAIL_FLOOR of its first ink.
 * Chosen from six looks and four trail lengths; small square dots with a long trail read as insects.
 */
export const SCOPE_DOT = 4, SCOPE_STEP = 4, SCOPE_PTS = 64, SCOPE_NOW = 0.85, SCOPE_INK = 0.3;
export const TRAIL_TAU = 60, TRAIL_FRAMES = 24, TRAIL_FLOOR = 0.08;

export interface Envelope { lo: Float32Array; hi: Float32Array; rate: number }
export interface Trail { side: Float32Array; mid: Float32Array; at: Float64Array; head: number; n: number }
type Pair<T> = { L: T; R: T };
/** One moment as drawn. wave: -1..1; song, t / restSong, restT: the waveform's live and resting place; curve:
 *  0..1 per band; side, mid: the resting stereo figure; trail, now, live (0..1): the stereo scope; corr: -1..1;
 *  level, peak: 0..1; vu: 0..1 along the face; lamp: lit. */
export interface Signal {
  live: number; now: number; song: number; t: number; restSong: number; restT: number;
  wave: Float32Array; curve: Float32Array; side: Float32Array; mid: Float32Array; trail: Trail; corr: number;
  level: Pair<number>; peak: Pair<number>; vu: Pair<number>; lamp: Pair<boolean>;
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
let dim = 1; // every stroke's ink is multiplied by this: how two waveforms are drawn across each other
function stroke(ctx: CanvasRenderingContext2D, alpha: number, width: number, path: () => void) {
  ctx.globalAlpha = alpha * dim; ctx.lineWidth = width; ctx.beginPath(); path(); ctx.stroke();
}

/** One frame of the stereo scope: SCOPE_PTS points from `from`, as round dots about (cx, cy), `g` px for full
 *  scale. One path, so dots of one frame lying on each other are inked once and only time builds the middle up. */
export function dots(ctx: CanvasRenderingContext2D, side: Float32Array, mid: Float32Array, from: number, cx: number, cy: number, g: number, ink: number) {
  ctx.beginPath();
  for (let k = from; k < from + SCOPE_PTS; k++) {
    const x = cx + side[k] * g, y = cy - mid[k] * g;
    ctx.moveTo(x + SCOPE_DOT / 2, y); ctx.arc(x, y, SCOPE_DOT / 2, 0, Math.PI * 2);
  }
  ctx.globalAlpha = ink; ctx.fill();
}

/** A level meter: hairline steps (upwards if tall, rightwards if wide), heavy up to the level, one line at the peak. */
function drawLevel(ctx: CanvasRenderingContext2D, w: number, h: number, level: number, peak: number) {
  const tall = h > w, len = tall ? h : w, across = tall ? w : h, steps = Math.max(8, Math.round(len / 7));
  const mark = (t: number, alpha: number, width: number) => stroke(ctx, alpha, width, () => {
    const at = Math.round(1 + t * (len - 2)) + 0.5;
    if (tall) { ctx.moveTo(0, h - at); ctx.lineTo(across, h - at); } else { ctx.moveTo(at, 0); ctx.lineTo(at, across); }
  });
  for (let k = 0; k < steps; k++) { const t = k / (steps - 1); mark(t, t <= level ? 1 : 0.22, HAIR); }
  if (peak > 0) mark(peak, 1, 3);
}

// The VU face, from the site's own (vu-face.ts): geometry in a box whose width is the arc's chord.
const FACE = vuFace();
const VU_SWEEP = (VU_SWEEP_DEG * Math.PI) / 180;
const rad = (deg: number) => (deg * Math.PI) / 180;
const ZERO = rad(vuNeedleDegrees(vuDbToScaleFraction(0)));
/** Narrower than this, a face drops its fine numbers (7 and 3 on the minus side), as the site's does. */
const VU_FINE_BELOW = 180;

export function drawAll(canvases: HTMLCanvasElement[], sig: Signal, waves: Envelope[], font: string) {
  if (!canvases.length) return;
  const ink = getComputedStyle(canvases[0]).color;
  const dpr = Math.min(2, devicePixelRatio || 1);
  for (const canvas of canvases) {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) continue;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = ink; ctx.fillStyle = ink; ctx.lineJoin = 'round';
    DRAW[canvas.dataset.viz as keyof typeof DRAW]?.(ctx, w, h, sig, waves, font);
  }
}

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number, sig: Signal, waves: Envelope[], font: string) => void;
const DRAW: Record<'wave' | 'hist' | 'freq' | 'stereo' | 'level' | 'vu', Draw> = {
  // An oscilloscope trace: the signal now, one line.
  wave(ctx, w, h, sig) {
    const mid = Math.round(h / 2) + 0.5, amp = (h / 2) * SCALE, data = sig.wave;
    stroke(ctx, 0.22, HAIR, () => { ctx.moveTo(0, mid); ctx.lineTo(w, mid); });
    stroke(ctx, 1, LINE, () => { for (let k = 0; k < data.length; k++) { const x = (k / (data.length - 1)) * w, y = mid - data[k] * amp; if (k) ctx.lineTo(x, y); else ctx.moveTo(x, y); } });
  },
  // One hairline per pixel column from the lowest to the highest sample, a heavier line at the playhead. The
  // playhead crosses the first HISTORY_S seconds, then stays at the right edge with the sound just played behind
  // it. Columns are counted from the snippet's start, so the picture moves by whole columns and does not shimmer.
  hist(ctx, w, h, sig, waves) {
    const mid = Math.round(h / 2) + 0.5, amp = (h / 2) * SCALE;
    stroke(ctx, 0.22, HAIR, () => { ctx.moveTo(0, mid); ctx.lineTo(w, mid); });
    const one = (e: Envelope | undefined, t: number) => {
      if (!e) return;
      const cols = Math.floor(w), per = (HISTORY_S / cols) * e.rate, first = Math.round((Math.max(0, t - HISTORY_S) * e.rate) / per);
      stroke(ctx, 0.8, HAIR, () => {
        for (let x = 0; x < cols; x++) {
          let lo = 1, hi = -1;
          for (let k = Math.floor((first + x) * per), to = Math.min(e.lo.length, Math.floor((first + x + 1) * per)); k < to; k++) { if (e.lo[k] < lo) lo = e.lo[k]; if (e.hi[k] > hi) hi = e.hi[k]; }
          if (hi >= lo) { ctx.moveTo(x + 0.5, mid - hi * amp); ctx.lineTo(x + 0.5, mid - lo * amp + 1); }
        }
      });
      const head = clamp((t * e.rate) / per - first, 1, w - 1);
      stroke(ctx, 1, LINE, () => { ctx.moveTo(head, 0); ctx.lineTo(head, h); });
    };
    // Paused and resumed, rest and live are the same picture; they differ when a song ended (back to its start)
    // or another is shown, and then one fades across the other.
    const same = sig.song === sig.restSong && Math.abs(sig.t - sig.restT) < 0.05;
    if (sig.live < 1) { dim = same ? 1 : 1 - sig.live; one(waves[sig.restSong], sig.restT); }
    if (sig.live === 1 || (sig.live > 0 && !same)) { dim = sig.live; one(waves[sig.song], sig.t); }
    dim = 1;
  },
  // One hairline per band standing on the foot, and the heavier line over their tops.
  freq(ctx, w, h, sig) {
    const m = sig.curve.length, foot = h - 0.5, top = h - 14;
    const x = (i: number) => ((i + 0.5) / m) * w, y = (i: number) => foot - sig.curve[i] * top;
    stroke(ctx, 0.3, HAIR, () => { for (let i = 0; i < m; i++) { const px = Math.round(x(i)) + 0.5; ctx.moveTo(px, foot); ctx.lineTo(px, y(i)); } });
    stroke(ctx, 1, LINE, () => { for (let i = 0; i < m; i++) { if (i) ctx.lineTo(x(i), y(i)); else ctx.moveTo(x(i), y(i)); } });
  },
  // A goniometer in a ring (mid up, side across), and under it a track from out of phase (left) to mono (right)
  // with the correlation marked. Ring, axes and track are drawn new each frame: only the dots have a trail.
  stereo(ctx, w, h, sig) {
    const r = Math.max(4, Math.min(w / 2, (h - 22) / 2) - 2), cx = w / 2, cy = (h - 22) / 2, q = r * Math.SQRT1_2, g = q * STEREO_GAIN;
    stroke(ctx, 0.5, HAIR, () => ctx.arc(cx, cy, r, 0, Math.PI * 2));
    stroke(ctx, 0.18, HAIR, () => { for (const [dx, dy] of [[0, r], [r, 0], [q, q], [q, -q]]) { ctx.moveTo(cx - dx, cy - dy); ctx.lineTo(cx + dx, cy + dy); } });
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r - 1, 0, Math.PI * 2); ctx.clip();
    // the resting figure going as the live one comes; then every kept frame, oldest first, the newest at full ink
    if (sig.live < 1) dots(ctx, sig.side, sig.mid, 0, cx, cy, g, SCOPE_NOW * (1 - sig.live));
    const t = sig.trail;
    if (sig.live > 0) for (let f = t.n - 1; f >= 0; f--) {
      const slot = (t.head - f + TRAIL_FRAMES) % TRAIL_FRAMES, age = sig.now - t.at[slot];
      if (f && age > -Math.log(TRAIL_FLOOR) * TRAIL_TAU) continue;
      dots(ctx, t.side, t.mid, slot * SCOPE_PTS, cx, cy, g, (f ? SCOPE_INK * Math.exp(-age / TRAIL_TAU) : SCOPE_NOW) * sig.live);
    }
    ctx.restore();
    const y = Math.round(cy + r + 12) + 0.5, half = Math.min(r, 90);
    stroke(ctx, 0.5, HAIR, () => { ctx.moveTo(cx - half, y); ctx.lineTo(cx + half, y); ctx.moveTo(cx + 0.5, y - 3); ctx.lineTo(cx + 0.5, y + 3); });
    ctx.globalAlpha = 1; ctx.fillRect(cx + half * sig.corr - 1.5, y - 6, 3, 12);
  },
  // Left and right: side by side if the canvas is tall, one over the other if wide.
  level(ctx, w, h, sig) {
    const tall = h > w, gap = 6, size = ((tall ? w : h) - gap) / 2;
    (['L', 'R'] as const).forEach((ch, k) => {
      ctx.save();
      ctx.translate(tall ? k * (size + gap) : 0, tall ? 0 : k * (size + gap));
      drawLevel(ctx, tall ? size : w, tall ? h : size, sig.level[ch], sig.peak[ch]);
      ctx.restore();
    });
  },
  // Two of the site's VU faces in this page's line, one over the other unless the canvas is twice as wide as
  // tall: a shallow arc with its pivot far below the cell (the cell's edge cuts the needle), numbered ticks, a
  // heavier band from 0 to +3, a square lamp that fills while the needle is past 0, the channel letter where
  // the site's face says VU (the half is already labelled `vu`). Ink only: the hot zone is heavier, not coloured.
  vu(ctx, w, h, sig, _waves, font) {
    const over = w < 2 * h, cw = over ? w : w / 2, ch = over ? h / 2 : h;
    ctx.font = `400 11px ${font}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    (['L', 'R'] as const).forEach((name, k) => {
      const x0 = over ? 0 : k * cw, y0 = over ? k * ch : 0;
      // every face stands on its own hairline, which is what cuts its needle off
      stroke(ctx, 0.22, HAIR, () => { const foot = Math.round(y0 + ch) - 0.5; ctx.moveTo(x0, foot); ctx.lineTo(x0 + cw, foot); if (k && !over) { const at = Math.round(x0) + 0.5; ctx.moveTo(at, 0); ctx.lineTo(at, h); } });
      ctx.save();
      ctx.beginPath(); ctx.rect(x0, y0, cw, ch); ctx.clip();
      // The face's box (VU_BOX units) is 76% of the cell wide, its top (the arc's top) a third down the cell.
      const chord = cw * 0.76, s = chord / VU_BOX.width, R = chord / 2 / Math.sin(VU_SWEEP), cx = x0 + cw / 2, top = y0 + Math.max(26, ch * 0.345), py = top + R, bx = cx - chord / 2;
      const X = (u: number) => bx + u * s, Y = (u: number) => top + u * s;
      const label = (l: { left: number; top: number; dx: number; dy: number }): [number, number] => [bx + (l.left / 100) * chord + l.dx, top + (l.top / 100) * VU_BOX.height * s + l.dy];
      const text = (alpha: number, t: string, [x, y]: [number, number]) => { ctx.globalAlpha = alpha; ctx.fillText(t, x, y); };
      stroke(ctx, 0.7, HAIR, () => ctx.arc(cx, py, R, -Math.PI / 2 - VU_SWEEP, -Math.PI / 2 + ZERO));
      stroke(ctx, 1, 3, () => ctx.arc(cx, py, R - 1, -Math.PI / 2 + ZERO, -Math.PI / 2 + VU_SWEEP));
      // the face's major ticks are longer (3.1 units against 1.7): drawn full, the minor ones at .4
      const long = (t: (typeof FACE.ticks)[number]) => Math.hypot(t.x2 - t.x1, t.y2 - t.y1) > 2.4;
      for (const [alpha, major] of [[0.4, false], [1, true]] as const) stroke(ctx, alpha, HAIR, () => {
        for (const t of FACE.ticks) if (long(t) === major) { ctx.moveTo(X(t.x1), Y(t.y1)); ctx.lineTo(X(t.x2), Y(t.y2)); }
      });
      for (const n of FACE.numbers) if (cw >= VU_FINE_BELOW || !n.fine) text(0.85, n.text, label(n));
      text(0.85, '−', label(FACE.minus)); text(0.85, '+', label(FACE.plus));
      text(0.85, name, [cx, Math.min(top + R * (1 - Math.cos(VU_SWEEP)) + 12, y0 + ch - 12)]);
      stroke(ctx, 0.7, HAIR, () => ctx.rect(x0 + cw - 18.5, y0 + 9.5, 9, 9));
      if (sig.lamp[name]) { ctx.globalAlpha = 1; ctx.fillRect(x0 + cw - 19, y0 + 9, 10, 10); }
      const a = rad(vuNeedleDegrees(sig.vu[name])), len = FACE.needleLength * s;
      stroke(ctx, 1, 1.25, () => { ctx.moveTo(cx, py); ctx.lineTo(cx + Math.sin(a) * len, py - Math.cos(a) * len); });
      ctx.restore();
    });
  },
};
