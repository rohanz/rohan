import { buildAnalyserGraph, ensureAudioContext, type AnalyserGraph } from '../../lib/audio/graph';
import { FREQ_BANDS, computeBands, smoothCurve, onePole } from '../../lib/audio/analysis';
import { deviceDpr, sizeCanvasWithDpr } from '../../lib/visuals/canvas';
import { VuChannel } from '../../lib/visuals/bqst-vu';
import { VU_CALIBRATION_GAIN, VU_LAMP_FROM, vuAverage, vuNeedleDegrees } from '../../lib/visuals/vu-face';
import { isRestPicture } from '../../lib/audio/rest-picture';
import restData from '../../data/music-rest.json';

let context: AudioContext | null = null;
// A media element can be connected only once, including after route swaps.
const graphs = new WeakMap<HTMLAudioElement, AnalyserGraph | null>();
// The scope keeps its phosphor trail on its own offscreen layer: the visible
// canvas is cleared every frame for the correlation marker, and the decaying
// trail is composited onto it.
type Layer = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D };
type Surface = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; w: number; h: number; trail?: Layer };
const surfaces = new WeakMap<HTMLElement, Surface[]>();
// Fade span for the meters, read from the --dur-fade token so the canvases move
// in step with the row's CSS colour fade. 250ms if the token is missing.
function fadeMs(): number {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--dur-fade').trim();
  const ms = raw.endsWith('ms') ? parseFloat(raw) : raw.endsWith('s') ? parseFloat(raw) * 1000 : NaN;
  return Number.isFinite(ms) && ms > 0 ? ms : 250;
}
// Inset for trace amplitude, the scope's scale and the correlation
// track. Axes and traces still run the full width of their cell, edge to edge,
// so the meters read as part of the grid.
const METER_PADDING = 12;
const outros = new Map<HTMLElement, number>();
function cancelOutro(row: HTMLElement) {
  const id = outros.get(row);
  if (id !== undefined) { cancelAnimationFrame(id); outros.delete(row); }
}

function resize(row: HTMLElement) {
  const next: Surface[] = [];
  row.querySelectorAll<HTMLCanvasElement>('canvas[data-viz]').forEach((canvas) => {
    // Measure the cell: sizeCanvasWithDpr pins the canvas' own CSS box, so
    // reading the canvas back would never see the cell grow or shrink.
    const cell = canvas.parentElement ?? canvas;
    const w = cell.clientWidth, h = cell.clientHeight;
    if (!w || !h) return;
    const surface: Surface = { canvas, ctx: sizeCanvasWithDpr(canvas, w, h, deviceDpr()), w, h };
    if (canvas.dataset.viz === 'stereo') {
      const layer = document.createElement('canvas');
      surface.trail = { canvas: layer, ctx: sizeCanvasWithDpr(layer, w, h, deviceDpr()) };
    }
    next.push(surface);
  });
  surfaces.set(row, next);
}

// Phosphor persistence for the scope: the trail layer erases this fraction of
// its previous frame (destination-out, toward transparent) so old dots decay
// over ~8 frames, and is composited onto the freshly cleared canvas.
const PHOSPHOR_DECAY = 0.22;

// The meters' static faces (grids, axes, the VU meters) are rendered in the page
// by SwissMeterFace.astro, so they paint with the first frame and follow the
// row's colour tokens. The canvas above each face carries only signal;
// the VU meters have no canvas, their printed needle is rotated in place.
function clearSurface(surface: Surface) {
  surface.ctx.globalAlpha = 1; // the outro leaves this canvas faded
  surface.ctx.clearRect(0, 0, surface.w, surface.h);
}

/** Correlation meter geometry: a line along the scope's bottom edge. The track
 * spans the cell; the marker's travel stops 4px short so it stays whole. */
function corrTrack(w: number, h: number) {
  return { x0: 4, x1: w - 4, y: Math.round(h - METER_PADDING - 3) };
}

// The two VU meters of a row, left then right. Their ballistics outlive one
// play: a row played again mid-fall picks its needles up where they are.
type Vu = { cell: HTMLElement; lamp: HTMLElement | null; channel: VuChannel; hotUntil: number };
const vus = new WeakMap<HTMLElement, Vu[]>();
// The lamp stays lit this long after the needle last ran hot.
const LAMP_HOLD_MS = 1000;
function vuMeters(row: HTMLElement): Vu[] {
  let meters = vus.get(row);
  if (!meters) {
    meters = Array.from(row.querySelectorAll<HTMLElement>('.sw-meter-vu'), (cell) => ({
      cell, lamp: cell.querySelector<HTMLElement>('.sw-vu-lamp'), channel: new VuChannel(), hotUntil: 0,
    }));
    vus.set(row, meters);
  }
  return meters;
}

/** Feed each channel `seconds` of its own buffer (silence when null) and move
 *  its needle and lamp; returns whether anything is still moving or lit. */
function stepVu(row: HTMLElement, buffers: Float32Array[] | null, seconds: number, now: number): boolean {
  let active = false;
  vuMeters(row).forEach((vu, i) => {
    const moved = vu.channel.advance((buffers ? vuAverage(buffers[i]) : 0) * VU_CALIBRATION_GAIN, seconds);
    const needle = vu.channel.needle;
    if (needle > VU_LAMP_FROM) vu.hotUntil = now + LAMP_HOLD_MS;
    const lit = now < vu.hotUntil;
    vu.cell.style.setProperty('--vu-needle', `${vuNeedleDegrees(needle).toFixed(2)}deg`);
    vu.lamp?.classList.toggle('is-lit', lit);
    active ||= moved || lit || needle > 1e-3;
  });
  return active;
}

/** Reduced motion skips the fall: needles and lamps straight to rest. */
function restVu(row: HTMLElement) {
  for (const vu of vuMeters(row)) {
    vu.channel = new VuChannel();
    vu.hotUntil = 0;
  }
  stepVu(row, null, 0, 0);
}

// What the three canvases draw: one moment of signal. Live, it is the
// analysers' current buffers; at rest, it is a stored moment of the same song
// (src/data/music-rest.json). Both go through drawSignal, so the resting
// picture is the live drawing, only dimmer. (Earlier versions drew the resting
// picture separately as SVG, and it never quite matched: Rohan's "looks low
// res... use the same code from the visualizations".)
type Signal = {
  wave: ArrayLike<number>; // bytes, 128 is silence, as the analyser gives them
  curve: ArrayLike<number>; // the spectrum curve, 0 to 1 of the meter's height
  left: Float32Array;
  right: Float32Array;
  corr: number; // +1 mono, 0 wide, -1 out of phase
};
// How strong the resting picture's ink is next to the live signal's.
const REST_ALPHA = 0.38;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

const rests = new WeakMap<HTMLElement, Signal | null>();
/** The row's stored resting moment, or null if its song has none. */
function restSignal(row: HTMLElement): Signal | null {
  if (!rests.has(row)) {
    const key = row.querySelector<HTMLElement>('[data-audio]')?.dataset.audio ?? '';
    const entry: unknown = (restData as Record<string, unknown>)[key];
    rests.set(row, isRestPicture(entry) ? {
      wave: entry.wave.map((v) => 128 + v * 1.28),
      curve: entry.freq.map((v) => v / 1000),
      left: Float32Array.from(entry.scope.filter((_, i) => i % 2 === 0), (v) => v / 100),
      right: Float32Array.from(entry.scope.filter((_, i) => i % 2 === 1), (v) => v / 100),
      corr: entry.corr / 100,
    } : null);
  }
  return rests.get(row) ?? null;
}

/** Draws one moment of signal on a canvas, over whatever is there. `alpha`
 *  scales the ink. `persist` (the live scope at full strength) keeps the
 *  scope's phosphor trail between frames. */
function drawSignal(surface: Surface, signal: Signal, ink: string, accent: string, alpha: number, persist = false) {
  const { ctx, canvas, w, h } = surface;
  const { wave, curve, left, right } = signal;
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = ink;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (canvas.dataset.viz === 'wave') {
    for (let i = 0; i < wave.length; i++) {
      const x = i / (wave.length - 1) * w;
      const y = h / 2 + (wave[i] / 128 - 1) * (h / 2 - METER_PADDING);
      if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else if (canvas.dataset.viz === 'freq') {
    // One continuous line; no highlighted peak.
    for (let i = 0; i < curve.length; i++) {
      const x = i / (curve.length - 1) * w;
      const y = h - METER_PADDING - curve[i] * (h - 2 * METER_PADDING);
      if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  } else {
    // Uniform scale on both axes (a true goniometer); the wide cell just gives
    // wide signals room sideways instead of stretching the figure.
    const rx = Math.max(1, w / 2 - METER_PADDING);
    const ry = Math.max(1, h / 2 - METER_PADDING);
    // Gain chosen so loud peaks reach the cell edge rather than shooting past it.
    const GAIN = 1.25;
    const scale = Math.min(rx, ry) * GAIN;
    const bufLen = Math.min(left.length, right.length);
    const step = Math.max(1, Math.floor(bufLen / 512));
    const trail = persist ? surface.trail : undefined;
    const dc = trail ? trail.ctx : ctx;
    if (trail) {
      dc.globalCompositeOperation = 'destination-out';
      dc.globalAlpha = PHOSPHOR_DECAY;
      dc.fillStyle = '#000';
      dc.fillRect(0, 0, w, h);
      dc.globalCompositeOperation = 'source-over';
    }
    dc.save();
    dc.fillStyle = ink;
    // Batch each size at one opacity; no per-dot state changes or shadows.
    if (!reduced.matches) {
      dc.globalAlpha = .25 * alpha;
      for (let i = 0; i < bufLen; i += step) {
        const x = w / 2 + (left[i] - right[i]) * .5 * scale;
        const y = h / 2 - (left[i] + right[i]) * .5 * scale;
        dc.fillRect(x - 2, y - 2, 4, 4);
      }
    }
    dc.globalAlpha = alpha;
    for (let i = 0; i < bufLen; i += step) {
      const mid = (left[i] + right[i]) * .5;
      const side = (left[i] - right[i]) * .5;
      const x = w / 2 + side * scale;
      const y = h / 2 - mid * scale;
      dc.fillRect(x - 1, y - 1, 2, 2);
    }
    dc.restore();
    dc.globalAlpha = 1;
    if (trail) ctx.drawImage(trail.canvas, 0, 0, w, h);
    // Correlation marker: -1 left, +1 right. It fills the strip below the
    // track (part of the static face), covering the track line where it sits.
    const { x0: bx0, x1: bx1, y: by } = corrTrack(w, h);
    const mx = bx0 + (bx1 - bx0) * (signal.corr + 1) / 2;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = signal.corr < 0 ? accent : ink;
    ctx.fillRect(Math.round(mx) - 2, by, 4, h - by); // top flush with the track
  }
  ctx.globalAlpha = 1;
}

/** Clears the row's canvases and draws its resting picture at `strength`
 *  (1 at rest; the live paint fades it out as the signal fades in). */
function paintRest(row: HTMLElement, strength: number, ink: string, accent: string) {
  const rest = restSignal(row);
  for (const surface of surfaces.get(row) ?? []) {
    clearSurface(surface);
    if (rest && strength > 0) drawSignal(surface, rest, ink, accent, REST_ALPHA * strength);
  }
}

/** At rest the canvases show the resting picture, in the row's current ink. */
function idle(row: HTMLElement) {
  const style = getComputedStyle(row);
  paintRest(row, 1, style.getPropertyValue('--ink').trim(), style.getPropertyValue('--accent').trim());
}

// Rows whose canvases the live paint owns (playing, or fading out after a stop).
const live = new WeakSet<HTMLElement>();
// The row's colours change on hover and focus, fading unless motion is reduced.
// A canvas cannot follow CSS by itself, so a resting row is redrawn each frame
// from the moment either changes until the fade is over. (Listening for the
// fade's own transition missed reduced motion, which has none: the picture
// kept the old ink and vanished against the new background.)
function followFade(row: HTMLElement): () => void {
  let until = 0;
  let frame = 0;
  const step = () => {
    frame = 0;
    if (!live.has(row)) idle(row);
    if (performance.now() < until) frame = requestAnimationFrame(step);
  };
  const kick = () => {
    until = performance.now() + fadeMs() + 50;
    frame ||= requestAnimationFrame(step);
  };
  const events = ['pointerenter', 'pointerleave', 'focusin', 'focusout'];
  events.forEach((type) => row.addEventListener(type, kick));
  return () => { events.forEach((type) => row.removeEventListener(type, kick)); cancelAnimationFrame(frame); };
}

/** Size the canvases without creating an audio context. */
export function observeViz(row: HTMLElement): () => void {
  resize(row);
  idle(row);
  const observer = new ResizeObserver(() => {
    resize(row);
    idle(row);
  });
  observer.observe(row);
  // A window moved to a monitor with a different pixel ratio keeps its CSS size,
  // so ResizeObserver stays quiet; watch the ratio itself and re-rasterise.
  let dprQuery: MediaQueryList | null = null;
  const watchDpr = () => {
    dprQuery?.removeEventListener('change', onDpr);
    dprQuery = matchMedia(`(resolution: ${deviceDpr()}dppx)`);
    dprQuery.addEventListener('change', onDpr, { once: true });
  };
  const onDpr = () => { resize(row); idle(row); watchDpr(); };
  watchDpr();
  const unfollow = followFade(row);
  return () => { unfollow(); observer.disconnect(); dprQuery?.removeEventListener('change', onDpr); cancelOutro(row); surfaces.delete(row); vus.delete(row); };
}

/** Attach only the playing row; cleanup fades back to the resting picture. */
export function attachViz(row: HTMLElement, audio: HTMLAudioElement): () => void {
  try {
    context = ensureAudioContext(context);
  } catch {
    return () => {};
  }
  if (!context) return () => {};
  if (!graphs.has(audio)) graphs.set(audio, buildAnalyserGraph(context, audio));
  const graph = graphs.get(audio);
  if (context.state === 'suspended') void context.resume().catch(() => {});
  if (!graph?.analyser) return () => {};
  cancelOutro(row);
  live.add(row);
  const { analyser, analyserL, analyserR } = graph;
  const wave = new Uint8Array(analyser.frequencyBinCount);
  const freq = new Uint8Array(analyser.frequencyBinCount);
  const left = new Float32Array(analyserL?.fftSize ?? 2048);
  const right = new Float32Array(analyserR?.fftSize ?? 2048);
  const bands = { freqSmoothed: new Float32Array(FREQ_BANDS), freqHighlightTargets: new Float32Array(FREQ_BANDS) };
  const curve = new Float32Array(FREQ_BANDS);
  let frame = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let last = performance.now(); // previous frame, for the VU ballistics
  const fade = fadeMs(); // read once per play, not per frame
  let corrSmoothed = 1; // Pearson correlation of L and R (+1 mono, 0 wide, -1 out of phase)

  // Correlation of the current buffers; NaN-safe for silence.
  function correlation(): number {
    const n = Math.min(left.length, right.length);
    let sl = 0, sr = 0;
    for (let i = 0; i < n; i++) { sl += left[i]; sr += right[i]; }
    const ml = sl / n, mr = sr / n;
    let num = 0, dl = 0, dr = 0;
    for (let i = 0; i < n; i++) { const a = left[i] - ml, b = right[i] - mr; num += a * b; dl += a * a; dr += b * b; }
    const den = Math.sqrt(dl * dr);
    return den > 1e-9 ? num / den : 1;
  }

  // Paints one frame from the current buffers. `alpha` scales the signal ink:
  // the intro and outro crossfade it with the resting picture underneath.
  function paint(alpha: number) {
    // Playback and its outro cross row states; never retain the old palette.
    const style = getComputedStyle(row);
    const ink = style.getPropertyValue('--ink').trim();
    const accent = style.getPropertyValue('--accent').trim();
    computeBands(freq, bands);
    smoothCurve(bands.freqSmoothed, curve);
    paintRest(row, 1 - alpha, ink, accent);
    const signal: Signal = { wave, curve, left, right, corr: corrSmoothed };
    for (const surface of surfaces.get(row) ?? []) {
      // Trails only at full strength: during the intro and outro a persistent
      // scope would stack faint frames and outlast the other meters.
      const persist = !reduced.matches && alpha >= 1;
      if (surface.trail && !persist) surface.trail.ctx.clearRect(0, 0, surface.w, surface.h);
      drawSignal(surface, signal, ink, accent, alpha, persist);
    }
  }

  function draw() {
    if (stopped || audio.ended) return;
    // While the audio is still starting, keep painting through the intro so the
    // signal follows the row's colour fade instead of holding the old palette.
    if (audio.paused && performance.now() - introStart > fade) return;
    if (!document.hidden) {
      analyser!.getByteTimeDomainData(wave);
      analyser!.getByteFrequencyData(freq);
      analyserL?.getFloatTimeDomainData(left);
      analyserR?.getFloatTimeDomainData(right);
      const now = performance.now();
      stepVu(row, [left, right], (now - last) / 1000, now);
      last = now;
      corrSmoothed = onePole(corrSmoothed, correlation(), .12);
      // Fade in over the same span and curve the outro fades out with.
      const t = reduced.matches ? 1 : Math.min(1, (performance.now() - introStart) / fade);
      paint(1 - Math.pow(1 - t, 3));
    } else last = performance.now(); // a hidden tab's gap is not programme

    // Reduced motion samples twice per second, with no intervening RAF loop.
    if (reduced.matches || document.hidden) timer = setTimeout(draw, 500);
    else frame = requestAnimationFrame(draw);
  }
  // Timed once from attach (the click), matching the row's colour fade. Not
  // reset when audio starts: that restart was the stutter.
  const introStart = performance.now();
  function start() {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    draw();
  }
  function onPause() {
    // A previous track's queued pause event can arrive after the next play.
    if (audio.paused) cleanup();
  }
  // Graceful reset: the signals fade back into the resting picture while the VU meters
  // are fed silence and fall back under their own ballistics; the loop ends
  // once the canvases are clear and both needles have stopped.
  function outro() {
    cancelOutro(row);
    if (reduced.matches) { live.delete(row); idle(row); restVu(row); return; }
    const t0 = performance.now();
    let prev = t0;
    let faded = false;
    const step = (now: number) => {
      const t = (now - t0) / fade;
      if (t < 1) paint(Math.pow(1 - t, 3));
      else if (!faded) { live.delete(row); idle(row); faded = true; }
      const moving = stepVu(row, null, (now - prev) / 1000, now);
      prev = now;
      if (t >= 1 && !moving) { outros.delete(row); return; }
      outros.set(row, requestAnimationFrame(step));
    };
    outros.set(row, requestAnimationFrame(step));
  }
  function cleanup() {
    stopped = true;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    audio.removeEventListener('playing', start);
    audio.removeEventListener('pause', onPause);
    audio.removeEventListener('ended', cleanup);
    outro();
  }
  audio.addEventListener('playing', start);
  audio.addEventListener('pause', onPause);
  audio.addEventListener('ended', cleanup);
  start();
  return cleanup;
}
