// Site-sound article widgets (slug site-sound), shared by every theme. The
// maths is in site-sound-model.ts (unit-tested); this file draws and plays.
//   #snd-strike  the struck-object model: pick a hit, set how hard, how big
//                and how long it rings, strike it; each ingredient (resonance
//                or noise puff) drawn alone and switchable, then their sum
//                with the previous hit ghosted behind
//   #snd-fold    the page-change fold at each stage of its construction, and
//                how loud each is in its first 5 ms
//   #snd-ripple  a home-page field's fourteen ripple notes on a pitch ladder
//
// Playback is this file's own and uses only the pure renderers: never the
// site's player.ts, and never the site's sound switch. A press on a demo is an
// explicit request to hear it, so it plays whatever the switch says. Every
// sound plays from a buffer rendered at the model's rate, so the drawing is
// exactly what is heard.
import '../../styles/site-sound.css';
import { FIELD_CHORDS, HOME, NAV } from '../../data/sound';
import { sharedAudioContext } from '../audio/shared-context';
import { hitNames, hits, type HitName } from '../sound/hits';
import { ingredients, render, type Feel, type Ingredient } from '../sound/render';
import { renderFold } from '../sound/tones';
import type { VisualPalette } from './palette';
import {
  CONTACT_LABELS, DEMO_GAIN, FIELD_LABELS, FIRST_MS, FOLD_STAGES, HIT_START, RIPPLE_NOTES, RIPPLE_STEP, SLIDERS, SR,
  firstShare, noteName, peakOf, reverbRoom, rippleNotes, rippleRun, tinkle, type SliderKey,
} from './site-sound-model';

export interface SiteSoundOptions {
  root: ParentNode;
  palette: () => VisualPalette;
  onThemeChange?: (redraw: () => void) => () => void;
  sizeCanvas: (canvas: HTMLCanvasElement, w: number, h: number) => CanvasRenderingContext2D;
}

type Cleanups = Array<() => void>;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const freshSeed = () => Math.floor(Math.random() * 2 ** 31);
const pct = (share: number) => `${Math.round(share * 100)}%`;
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ------------------------------------------------------------ playback

/** The demos' own small player: buffers into the shared context, a reverb made on first use, all stopped on cleanup. */
function createPlayer() {
  let quiet: GainNode | null = null; // the fold and ripple demos play through this, at DEMO_GAIN
  let reverb: ConvolverNode | null = null;
  const sources = new Set<AudioBufferSourceNode>();

  /** Call inside the press: browsers only start audio from a user gesture. */
  function context(): AudioContext | null {
    const ctx = sharedAudioContext();
    if (ctx && ctx.state !== 'running') void ctx.resume().catch(() => undefined);
    return ctx;
  }

  function play(samples: Float32Array, { boost = false, wet = 0 } = {}) {
    const ctx = context();
    if (!ctx) return;
    if (!quiet) {
      quiet = ctx.createGain();
      quiet.gain.value = DEMO_GAIN;
      quiet.connect(ctx.destination);
    }
    const buffer = ctx.createBuffer(1, samples.length, SR);
    buffer.getChannelData(0).set(samples);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(boost ? quiet : ctx.destination);
    let send: GainNode | undefined;
    if (wet > 0) {
      if (!reverb) {
        // The same room as the site's (player.ts), left to the convolver's default normalising, as there.
        const [left, right] = reverbRoom();
        const room = ctx.createBuffer(2, left.length, SR);
        room.getChannelData(0).set(left);
        room.getChannelData(1).set(right);
        reverb = ctx.createConvolver();
        reverb.buffer = room;
        reverb.connect(quiet);
      }
      send = ctx.createGain();
      send.gain.value = wet;
      source.connect(send).connect(reverb);
    }
    source.onended = () => {
      sources.delete(source);
      source.disconnect();
      send?.disconnect();
    };
    sources.add(source);
    source.start();
  }

  function stop() {
    sources.forEach((s) => {
      s.onended = null;
      try { s.stop(); } catch { /* already ended */ }
      s.disconnect();
    });
    sources.clear();
    reverb?.disconnect(); // and its tail with it
    quiet?.disconnect();
    reverb = null;
    quiet = null;
  }

  return { play, stop };
}
type Player = ReturnType<typeof createPlayer>;

// ------------------------------------------------------------ shared chrome

/** The card, with the palette's colours set on it for the legends and readouts to share with the canvases. */
function shell(node: HTMLElement, kicker: string, meta: string, options: SiteSoundOptions, cleanups: Cleanups) {
  node.replaceChildren();
  const card = el('div', 'qla-visual snd-widget');
  const header = el('div', 'qla-visual-header');
  header.append(el('span', 'qla-visual-kicker', kicker), el('span', 'qla-visual-meta', meta));
  const body = el('div', 'qla-visual-body');
  card.append(header, body);
  node.append(card);
  const apply = () => {
    const p = options.palette();
    card.style.setProperty('--snd-accent', p.qla.compoundCurve);
    card.style.setProperty('--snd-ghost', p.ink(0.4));
    card.style.setProperty('--snd-muted', p.ink(0.62));
  };
  apply();
  if (options.onThemeChange) cleanups.push(options.onThemeChange(apply));
  return body;
}

function button(text: string, className = 'qla-btn') {
  const b = el('button', className, text);
  b.type = 'button';
  return b;
}

/** View switches: paper buttons, the selected one with the accent border (the shared qla2-mode-btn rule). */
function switches(labels: readonly string[], label: string, onPick: (i: number) => void) {
  const bar = el('div', 'snd-row');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', label);
  const buttons = labels.map((text, i) => {
    const b = button(text, 'qla-btn qla2-mode-btn');
    b.addEventListener('click', () => onPick(i));
    bar.append(b);
    return b;
  });
  const select = (i: number) => buttons.forEach((b, k) => {
    b.classList.toggle('is-active', k === i);
    b.setAttribute('aria-pressed', String(k === i));
  });
  return { bar, select };
}

/** A canvas filling its wrapper's width, redrawn when that width, the theme or the fonts change. */
function canvasBox(label: string, height: (w: number) => number, draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void, options: SiteSoundOptions, cleanups: Cleanups) {
  const wrap = el('div', 'snd-plot');
  const canvas = el('canvas', 'snd-canvas');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', label);
  wrap.append(canvas);
  let width = 0;
  const redraw = () => {
    if (!width) return;
    const h = height(width);
    const ctx = options.sizeCanvas(canvas, width, h);
    ctx.clearRect(0, 0, width, h);
    draw(ctx, width, h);
  };
  const measure = () => {
    const w = Math.round(wrap.getBoundingClientRect().width);
    if (w > 0 && w !== width) { width = w; redraw(); }
  };
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    cleanups.push(() => ro.disconnect());
  }
  if (options.onThemeChange) cleanups.push(options.onThemeChange(redraw));
  return { wrap, canvas, redraw, measure };
}

function text(ctx: CanvasRenderingContext2D, p: VisualPalette, s: string, x: number, y: number, align: CanvasTextAlign = 'left', colour = p.ink(0.62)) {
  ctx.font = `12px ${p.fonts.ui}`;
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(s, x, y);
}

/**
 * Traces `samples` (drawn over `seconds` of axis) as a line: each pixel column
 * goes up to its highest sample and down to its lowest, so a long sound reads
 * as a band and a short one, with fewer samples than columns, as its curve.
 */
function wavePath(ctx: CanvasRenderingContext2D, samples: Float32Array, x0: number, x1: number, mid: number, half: number, full: number, seconds: number) {
  const cols = Math.max(1, Math.round(((samples.length / SR) / seconds) * (x1 - x0)));
  ctx.beginPath();
  for (let c = 0; c < cols; c++) {
    const a = Math.floor((c / cols) * samples.length);
    const b = Math.max(a + 1, Math.floor(((c + 1) / cols) * samples.length));
    // Each column also looks at its neighbours' samples: a tone whose period is longer than one column would
    // otherwise beat against the columns and draw bands that are not in the sound (the tine showed them).
    const from = Math.max(0, a - (b - a - 1));
    const to = Math.min(samples.length, b + (b - a - 1));
    let lo = samples[from];
    let hi = samples[from];
    for (let i = from + 1; i < to; i++) { lo = Math.min(lo, samples[i]); hi = Math.max(hi, samples[i]); }
    const x = x0 + c + 0.5;
    if (c) ctx.lineTo(x, mid - (hi / full) * half);
    else ctx.moveTo(x, mid - (hi / full) * half);
    if (lo !== hi) ctx.lineTo(x, mid - (lo / full) * half);
  }
}

/** Ticks for a time axis of `ms`: a round step giving at most five labels. */
function msTicks(ms: number): number[] {
  const step = [1, 2, 5, 10, 20, 50, 100, 200].find((s) => ms / s <= 5) ?? 500;
  return Array.from({ length: Math.floor(ms / step) + 1 }, (_, i) => i * step);
}

// ------------------------------------------------------------ strike

function mountStrike(node: HTMLElement, options: SiteSoundOptions, player: Player, cleanups: Cleanups) {
  const body = shell(node, 'the struck-object model', `${hitNames.length} recipes, one model`, options, cleanups);
  let name: HitName = 'detent';
  let feel: Feel = { ...HIT_START[name] };
  let seed = 1;
  let parts: Ingredient[] = [];
  let on: boolean[] = [];
  let layers: Float32Array[] = []; // each ingredient alone, from the engine
  let hit: Float32Array = new Float32Array(1); // the sum of the ingredients that are on, as played
  let ghost: Float32Array | null = null; // the previous strike's sum

  const pick = switches(hitNames, 'Choose a hit', (i) => {
    name = hitNames[i];
    feel = { ...HIT_START[name] };
    pick.select(i);
    sync();
    on = [];
    strike(false); // a different object: nothing to compare it with
  });
  const about = el('p', 'snd-note');

  const sliders = el('div', 'snd-sliders');
  const inputs = {} as Record<SliderKey, { input: HTMLInputElement; out: HTMLOutputElement }>;
  for (const key of Object.keys(SLIDERS) as SliderKey[]) {
    const spec = SLIDERS[key];
    const row = el('div', 'snd-slider');
    const input = el('input', 'bqst-tone-slider');
    input.type = 'range';
    input.id = `snd-${key}`;
    input.min = String(spec.min);
    input.max = String(spec.max);
    input.step = String(spec.step);
    const label = el('label', undefined, spec.label);
    label.htmlFor = input.id;
    const out = el('output');
    out.htmlFor.add(input.id);
    input.addEventListener('input', () => { feel = { ...feel, [key]: +input.value }; show(key); });
    input.addEventListener('change', () => strike()); // on release, or each key step
    row.append(label, input, out);
    sliders.append(row);
    inputs[key] = { input, out };
  }
  function show(key: SliderKey) {
    const { input, out } = inputs[key];
    const spec = SLIDERS[key];
    input.style.setProperty('--fill', `${(100 * (feel[key] - spec.min)) / (spec.max - spec.min)}%`);
    out.value = key === 'intensity' ? feel[key].toFixed(2) : `×${feel[key].toFixed(2)}`;
    input.setAttribute('aria-valuetext', out.value);
  }
  function sync() {
    about.textContent = hits[name].about;
    for (const key of Object.keys(SLIDERS) as SliderKey[]) {
      inputs[key].input.value = String(feel[key]);
      show(key);
    }
  }

  const go = button('strike', 'qla-btn qla-btn-accent snd-go');
  go.addEventListener('click', () => strike());
  const actions = el('div', 'snd-row');
  actions.append(go);

  // The layers: a grid of [on/off button, the ingredient alone], grouped by contact, then [label, the sum].
  const hint = el('p', 'snd-note', 'Each row is one ingredient of this hit, alone, on the same scale. Switch one off to hear the hit without it.');
  const grid = el('div', 'snd-layers');
  const rows: Array<{ toggle: HTMLButtonElement; canvas: HTMLCanvasElement; group: HTMLElement | null }> = [];
  const sum = canvasBox('', () => 132, drawSum, options, cleanups);
  const sumLabel = el('span', 'snd-sum-label', 'the sum, as played');
  const legend = el('p', 'snd-legend');
  body.append(pick.bar, about, sliders, actions, hint, grid, legend);

  // One row per ingredient; rebuilt only when the recipe changes, since the count changes with it.
  function buildRows() {
    grid.replaceChildren();
    rows.length = 0;
    parts.forEach((part, i) => {
      const group = hits[name].parts.length > 1 && (i === 0 || parts[i - 1].part !== part.part) ? el('div', 'snd-group') : null;
      if (group) grid.append(group);
      const toggle = button('', 'qla-btn qla2-mode-btn snd-toggle');
      toggle.addEventListener('click', () => {
        on[i] = !on[i];
        hit = render(hits[name], feel, seed, SR, (k) => on[k]);
        player.play(hit);
        update();
      });
      const cell = el('div', 'snd-layer');
      const canvas = el('canvas', 'snd-canvas');
      canvas.setAttribute('aria-hidden', 'true'); // the button names it; the sum below carries the description
      cell.append(canvas);
      grid.append(toggle, cell);
      rows.push({ toggle, canvas, group });
    });
    grid.append(sumLabel, sum.wrap);
  }

  function strike(keepGhost = true) {
    ghost = keepGhost ? hit : null;
    seed = freshSeed();
    const fresh = !on.length;
    parts = ingredients(hits[name], feel, seed);
    if (fresh) on = parts.map(() => true);
    layers = parts.map((_, i) => render(hits[name], feel, seed, SR, (k) => k === i));
    hit = render(hits[name], feel, seed, SR, (k) => on[k]);
    if (fresh) buildRows();
    player.play(hit);
    update();
  }

  function update() {
    const contacts = CONTACT_LABELS[name];
    parts.forEach((part, i) => {
      const { toggle, group } = rows[i];
      const text = part.kind === 'noise' ? `noise · ${Math.round(part.f)} Hz` : `${Math.round(part.f)} Hz · ${Math.round(part.ms)} ms`;
      toggle.textContent = text;
      toggle.classList.toggle('is-active', on[i]);
      toggle.setAttribute('aria-pressed', String(on[i]));
      toggle.setAttribute('aria-label', part.kind === 'noise' ? `noise puff at ${Math.round(part.f)} Hz` : `resonance at ${Math.round(part.f)} Hz, dying away in ${Math.round(part.ms)} ms`);
      if (group) group.textContent = `${contacts?.[part.part] ?? `contact ${part.part + 1}`} · at ${part.at.toFixed(1)} ms`;
    });
    legend.replaceChildren();
    const item = (cls: string, words: string) => {
      const span = el('span', 'snd-legend-item');
      span.append(el('span', `snd-key ${cls}`), document.createTextNode(words));
      legend.append(span);
    };
    item('is-now', 'this hit');
    if (ghost) item('is-ghost', 'last hit');
    const count = on.filter(Boolean).length;
    sum.canvas.setAttribute('aria-label', `Waveform of a ${name} hit at force ${feel.intensity.toFixed(2)}, ${count} of its ${parts.length} ingredients sounding${ghost ? ', with the previous hit behind it' : ''}.`);
    sum.redraw();
  }

  // Every row and the sum share one time axis, this hit's length. The rows share one vertical scale, set by the
  // loudest ingredient, so their sizes compare; the sum has its own, shared with the last hit.
  function drawSum(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const p = options.palette();
    const full = Math.max(peakOf(hit), ghost ? peakOf(ghost) : 0) * 1.05 || 1;
    const seconds = hit.length / SR;
    const waveH = H - 20;
    const mid = waveH / 2;
    ctx.strokeStyle = p.ink(0.16);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(mid) + 0.5);
    ctx.lineTo(W, Math.round(mid) + 0.5);
    ctx.stroke();
    if (ghost) {
      wavePath(ctx, ghost.subarray(0, hit.length), 0, W, mid, mid - 2, full, seconds);
      ctx.strokeStyle = p.ink(0.4);
      ctx.stroke();
    }
    wavePath(ctx, hit, 0, W, mid, mid - 2, full, seconds);
    ctx.strokeStyle = p.qla.compoundCurve;
    ctx.stroke();
    const ms = seconds * 1000;
    for (const t of msTicks(ms)) text(ctx, p, `${t}${t ? '' : ' ms'}`, (t / ms) * W, H - 3, t === 0 ? 'left' : t / ms > 0.95 ? 'right' : 'center');
    drawRows(W, seconds);
  }

  function drawRows(W: number, seconds: number) {
    const p = options.palette();
    const full = Math.max(...layers.map((l) => peakOf(l))) * 1.05 || 1;
    const H = W < 300 ? 36 : 48;
    rows.forEach(({ canvas }, i) => {
      const ctx = options.sizeCanvas(canvas, W, H);
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = p.ink(0.12);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, H / 2 + 0.5);
      ctx.lineTo(W, H / 2 + 0.5);
      ctx.stroke();
      wavePath(ctx, layers[i], 0, W, H / 2, H / 2 - 1, full, seconds);
      ctx.strokeStyle = on[i] ? p.qla.compoundCurve : p.ink(0.3);
      ctx.stroke();
    });
  }

  pick.select(0);
  sync();
  parts = ingredients(hits[name], feel, seed);
  on = parts.map(() => true);
  layers = parts.map((_, i) => render(hits[name], feel, seed, SR, (k) => k === i));
  hit = render(hits[name], feel, seed, SR);
  buildRows();
  update();
  sum.measure();
}

// ------------------------------------------------------------ fold

function mountFold(node: HTMLElement, options: SiteSoundOptions, player: Player, cleanups: Cleanups) {
  const notes = NAV.sections['/'];
  const { seconds, level } = NAV.fold;
  const body = shell(node, 'the fold, built in three steps', `home chord ${notes.map(noteName).join(' ')} · ${Math.round(seconds * 1000)} ms`, options, cleanups);
  const sounds = FOLD_STAGES.map(({ stage }) => renderFold(notes, seconds, level, SR, stage));
  let current = 2; // what the site plays

  const pick = switches(FOLD_STAGES.map((s) => s.label), 'Choose a stage', (i) => {
    current = i;
    pick.select(i);
    player.play(sounds[current], { boost: true });
    update();
  });
  const again = button('play', 'qla-btn qla-btn-accent snd-go');
  again.addEventListener('click', () => player.play(sounds[current], { boost: true }));
  const controls = el('div', 'snd-row');
  controls.append(pick.bar, again);

  const plot = canvasBox('', () => 180, draw, options, cleanups);
  const readout = el('p', 'snd-readout');
  readout.setAttribute('aria-live', 'polite');
  body.append(controls, plot.wrap, readout);

  function update() {
    const share = pct(firstShare(sounds[current]));
    readout.replaceChildren(el('strong', 'snd-big', share), document.createTextNode(` of its peak within the first ${FIRST_MS} ms`));
    plot.canvas.setAttribute('aria-label', `Waveform of the fold, ${FOLD_STAGES[current].label}: within the first ${FIRST_MS} ms it reaches ${share} of its peak.`);
    plot.redraw();
  }

  function draw(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const p = options.palette();
    const accent = p.qla.compoundCurve;
    const s = sounds[current];
    const l = 8;
    const r = 80; // a margin on the right for the two lines' labels, clear of the wave
    const mid = (H - 18) / 2;
    const half = mid - 8;
    const full = level * 1.08;
    const x = (sec: number) => l + (sec / seconds) * (W - l - r);
    // the first 5 ms, shaded
    ctx.fillStyle = p.ink(0.07);
    ctx.fillRect(l, 0, Math.max(2, x(FIRST_MS / 1000) - l), H - 18);
    ctx.strokeStyle = p.ink(0.16);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(l, Math.round(mid) + 0.5);
    ctx.lineTo(W - r, Math.round(mid) + 0.5);
    ctx.stroke();
    wavePath(ctx, s, l, W - r, mid, half, full, seconds);
    ctx.strokeStyle = accent;
    ctx.stroke();
    // its own peak, and the loudest point in the first 5 ms
    const lines: Array<[number, string, string, number[]]> = [
      [peakOf(s), p.ink(0.55), 'peak', [3, 3]],
      [peakOf(s, 0, Math.round((FIRST_MS / 1000) * SR)), p.ink(0.9), `first ${FIRST_MS} ms`, []],
    ];
    for (const [v, colour, label, dash] of lines) {
      const yy = Math.round(mid - (v / full) * half) + 0.5;
      ctx.setLineDash(dash);
      ctx.strokeStyle = colour;
      ctx.beginPath();
      ctx.moveTo(l, yy);
      ctx.lineTo(W - r + 4, yy);
      ctx.stroke();
      ctx.setLineDash([]);
      text(ctx, p, label, W - r + 8, yy + 4, 'left', colour);
    }
    const ms = seconds * 1000;
    for (const t of msTicks(ms)) text(ctx, p, `${t}${t ? '' : ' ms'}`, x(t / 1000), H - 3, t ? 'center' : 'left');
  }

  pick.select(current);
  update();
  plot.measure();
}

// ------------------------------------------------------------ ripple

function mountRipple(node: HTMLElement, options: SiteSoundOptions, player: Player, cleanups: Cleanups) {
  const body = shell(node, 'the ripple notes, field by field', `${RIPPLE_NOTES} notes, ${Math.round(RIPPLE_STEP * 1000)} ms apart`, options, cleanups);
  const runs = FIELD_CHORDS.map((_, f) => rippleNotes(f));
  let field = 0;
  let lit = 0; // how many of the selected field's notes have sounded
  let plucked = -1; // a single note picked on the ladder
  const timers: number[] = [];
  const clearTimers = () => timers.splice(0).forEach((t) => clearTimeout(t));
  cleanups.push(clearTimers);

  const pick = switches(FIELD_LABELS, 'Choose a field', (i) => {
    field = i;
    pick.select(i);
    clearTimers();
    plucked = -1;
    player.stop(); // a run still sounding (and its reverb) would otherwise play on under the new field's
    player.play(rippleRun(field, freshSeed()), { boost: true, wet: HOME.ripple.wet });
    if (reducedMotion()) lit = RIPPLE_NOTES; // the end state at once, no sequence
    else {
      lit = 0;
      for (let k = 0; k < RIPPLE_NOTES; k++) timers.push(window.setTimeout(() => { lit = k + 1; plot.redraw(); }, k * RIPPLE_STEP * 1000));
    }
    update();
  });

  const plot = canvasBox('', (w) => (w < 480 ? 240 : 260), draw, options, cleanups);
  plot.canvas.classList.add('snd-ladder');
  const readout = el('p', 'snd-note');
  readout.setAttribute('aria-live', 'polite');
  // The single notes again as two buttons: for a keyboard, a screen reader, or a thumb wider than a column.
  const step = el('div', 'snd-row');
  const previous = button('previous note');
  const next = button('next note');
  step.append(previous, next);
  body.append(pick.bar, plot.wrap, step, readout);

  // Layout shared by drawing and hit-testing.
  const LO = 240;
  const HI = 2600;
  const geometry = (W: number, H: number) => {
    const l = 34;
    const r = 10;
    const top = 10;
    const bottom = H - 22;
    const col = (W - l - r) / RIPPLE_NOTES;
    return {
      x: (k: number) => l + col * (k + 0.5),
      y: (hz: number) => bottom - ((Math.log2(hz) - Math.log2(LO)) / (Math.log2(HI) - Math.log2(LO))) * (bottom - top),
      l, r, col, bottom,
    };
  };

  const pluck = (k: number) => {
    plucked = k;
    player.play(tinkle(runs[field][k], freshSeed()), { boost: true, wet: HOME.ripple.wet });
    update();
  };
  // A click on the ladder plucks the selected field's note in the nearest column. A click, not a press: a swipe
  // that starts on the ladder is a scroll and must stay silent.
  const onClick = (e: MouseEvent) => {
    const box = plot.canvas.getBoundingClientRect();
    const g = geometry(box.width, box.height);
    const k = Math.round((e.clientX - box.left - g.l) / g.col - 0.5);
    if (k >= 0 && k < RIPPLE_NOTES) pluck(k);
  };
  plot.canvas.addEventListener('click', onClick);
  cleanups.push(() => plot.canvas.removeEventListener('click', onClick));
  // From nothing picked, "next" starts at the first note and "previous" at the last; both wrap round.
  previous.addEventListener('click', () => pluck(plucked <= 0 ? RIPPLE_NOTES - 1 : plucked - 1));
  next.addEventListener('click', () => pluck((plucked + 1) % RIPPLE_NOTES));

  function update() {
    const run = runs[field];
    const ends = `${noteName(run[0])} (${Math.round(run[0])} Hz) up to ${noteName(run[RIPPLE_NOTES - 1])} (${Math.round(run[RIPPLE_NOTES - 1])} Hz)`;
    readout.textContent = plucked >= 0
      ? `Note ${plucked + 1}: ${noteName(run[plucked])}, ${Math.round(run[plucked])} Hz.`
      : `${FIELD_LABELS[field]}: ${ends}. Tap a note on the ladder, or step through them, to hear one alone.`;
    plot.canvas.setAttribute('aria-label', `Pitch ladder of the ${RIPPLE_NOTES} ripple notes of each field; ${FIELD_LABELS[field]} runs from ${ends}.`);
    plot.redraw();
  }

  function draw(ctx: CanvasRenderingContext2D, W: number, H: number) {
    const p = options.palette();
    const accent = p.qla.compoundCurve;
    const g = geometry(W, H);
    ctx.lineWidth = 1;
    for (let octave = 4; octave <= 7; octave++) {
      const yy = Math.round(g.y(261.63 * 2 ** (octave - 4))) + 0.5;
      ctx.strokeStyle = p.ink(0.14);
      ctx.beginPath();
      ctx.moveTo(g.l, yy);
      ctx.lineTo(W - g.r, yy);
      ctx.stroke();
      text(ctx, p, `C${octave}`, g.l - 8, yy + 4, 'right');
    }
    text(ctx, p, 'note 1', g.x(0), H - 4, 'center');
    text(ctx, p, String(RIPPLE_NOTES), g.x(RIPPLE_NOTES - 1), H - 4, 'center');
    const radius = Math.max(3, Math.min(6, g.col * 0.28));
    // the other fields first, faint, then the selected one on top
    const order = runs.map((_, f) => f).filter((f) => f !== field).concat(field);
    for (const f of order) {
      const on = f === field;
      const run = runs[f];
      ctx.strokeStyle = p.ink(on ? 0.45 : 0.12);
      ctx.beginPath();
      run.forEach((hz, k) => (k ? ctx.lineTo(g.x(k), g.y(hz)) : ctx.moveTo(g.x(k), g.y(hz))));
      ctx.stroke();
      run.forEach((hz, k) => {
        ctx.beginPath();
        ctx.arc(g.x(k), g.y(hz), on ? radius : radius * 0.6, 0, 2 * Math.PI);
        if (!on) {
          ctx.fillStyle = p.ink(0.18);
          ctx.fill();
          return;
        }
        // Clear the run's line inside the mark, so an unlit one reads as hollow.
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
        if (k < lit || k === plucked) {
          ctx.fillStyle = accent;
          ctx.fill();
        } else {
          ctx.lineWidth = 1.5;
          ctx.strokeStyle = p.ink(0.9);
          ctx.stroke();
          ctx.lineWidth = 1;
        }
      });
    }
  }

  pick.select(field);
  update();
  plot.measure();
}

// ------------------------------------------------------------ entry

export function initSiteSound(options: SiteSoundOptions): () => void {
  const mounts: Array<[string, typeof mountStrike]> = [['#snd-strike', mountStrike], ['#snd-fold', mountFold], ['#snd-ripple', mountRipple]];
  const found = mounts
    .map(([selector, mount]) => [options.root.querySelector<HTMLElement>(selector), mount] as const)
    .filter(([node]) => node);
  if (!found.length) return () => {};
  const cleanups: Cleanups = [];
  const player = createPlayer();
  cleanups.push(player.stop);
  for (const [node, mount] of found) mount(node!, options, player, cleanups);
  return () => cleanups.splice(0).forEach((c) => c());
}
