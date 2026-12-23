// Shared DOM and interactions for the BQST article: the DSP lab (EQ, transfer,
// harmonics and aliasing charts with their drive knobs) and the drum-loop A/B
// demo. Each theme supplies its palette, canvas sizing policy and DPR; chart
// drawing stays in `bqst-render.ts` and playback in `../audio/bqst-engine.ts`.

import type { VisualPalette } from './palette';
import { withAlpha } from './color';
import {
  drawEq, drawTransfer, drawHarmonics, drawAliasing, drawMatch, bqstKnobTicks, legendForBqstVisual,
  BQST_EQ_HEIGHT, BQST_TRANSFER_HEIGHT, BQST_HARMONICS_HEIGHT, BQST_ALIASING_HEIGHT, BQST_MATCH_HEIGHT,
} from './bqst-render';
import matchData from '../../data/bqst-match.json';
import type { SizeCanvas } from './quantlab-dom';
import { BqstEngine } from '../audio/bqst-engine';
import { hasWebAudio, sharedAudioContext } from '../audio/shared-context';
import type { BqstVersion } from '../audio/bqst-transport';
import type { WavWaveform } from '../audio/bqst-wav';
import { createVuStrip, VuChannel } from './bqst-vu';

export interface BqstLabOptions {
  root: ParentNode;
  palette: () => VisualPalette;
  sizeCanvas: SizeCanvas;
  onThemeChange?: (redraw: () => void) => () => void;
}

export interface BqstAudioDemoOptions {
  root: ParentNode;
  palette: () => VisualPalette;
  /** Backing-store scale for the waveform canvas (blueprint floors it at 2). */
  dpr: () => number;
  /** Slide a separate playhead line over the progress fill (transit, classic). */
  playhead?: boolean;
  /** Called when the takes fail to load (gallery sounds its error from it). */
  onLoadError?: () => void;
  /** Shown and announced (role=status) when the takes fail to load; each theme's own casing. */
  errorText?: string;
  /** Optional: subscribe a redraw to palette changes (the waveform is a canvas). Absent: drawn once per paint/resize as before. */
  onThemeChange?: (redraw: () => void) => () => void;
}

type LabType = 'eq' | 'transfer' | 'harmonics' | 'aliasing' | 'match';
type DriveType = 'transfer' | 'harmonics';

const LAB_SLOTS: Array<{ id: string; type: LabType; title: string; meta: string; label: string }> = [
  { id: 'bqst-eq-visual', type: 'eq', title: 'baxandall-style eq curves', meta: 'q 0.38 · all stepped shelf positions · +/-6 db', label: 'BQST low and high shelf frequency response' },
  { id: 'bqst-transfer-visual', type: 'transfer', title: 'saturation transfer curve', meta: '1 khz tone · follows the drive control', label: 'BQST Cream, Grit and Bloom saturation transfer curves, each traced from a 1 kHz sine at 1.5 peak' },
  { id: 'bqst-harmonics-visual', type: 'harmonics', title: 'harmonic fingerprint', meta: 'sine at the test tone · follows the drive control', label: 'BQST Cream, Grit and Bloom harmonic profile' },
  { id: 'bqst-match-visual', type: 'match', title: 'cream against the hardware', meta: 'held-out audio · drive 14.2 db', label: 'BQST Cream compared with the hardware it was fitted to, across the spectrum, at 14.2 dB of drive' },
  { id: 'bqst-oversampling-visual', type: 'aliasing', title: 'why oversampling matters', meta: '6 khz tone · saturated · 44.1 khz session', label: 'BQST oversampling and aliasing visualization' },
];

// The caption under the aliasing chart, per oversampling setting.
const OS_NOTES: Record<1 | 4, string> = {
  1: 'Harmonics 4× to 7× fold back into the audible band (the brackets under the axis), landing between the real ones: pitches the tone never had.',
  4: 'At 4× the harmonics fit below 88.2 kHz, and the filter removes them before the audio returns to 44.1 kHz. Nothing folds back.',
};

const HEIGHTS: Record<LabType, number> = {
  eq: BQST_EQ_HEIGHT,
  transfer: BQST_TRANSFER_HEIGHT,
  harmonics: BQST_HARMONICS_HEIGHT,
  aliasing: BQST_ALIASING_HEIGHT,
  match: BQST_MATCH_HEIGHT,
};

// Test-tone slider: 0..1000 maps logarithmically onto 40 Hz..5 kHz.
const TONE_MIN_HZ = 40;
const TONE_MAX_HZ = 5000;
const toneHzFor = (v: number) => TONE_MIN_HZ * Math.pow(TONE_MAX_HZ / TONE_MIN_HZ, v / 1000);
const toneSliderFor = (hz: number) => Math.round((1000 * Math.log(hz / TONE_MIN_HZ)) / Math.log(TONE_MAX_HZ / TONE_MIN_HZ));
const toneLabel = (hz: number) => (hz < 1000 ? `${Math.round(hz)} Hz` : `${(hz / 1000).toFixed(hz < 2000 ? 2 : 1)} kHz`);

const MATCH_NOTE = 'Measured on the last third of the recording, which the fit never saw. Same input, the plugin at the same drive, autogain off.';

// ============================================================
// BQST DSP LAB
// ============================================================
/** Mount the four DSP charts found under `root`; returns cleanup. */
export function initBqstDspLab({ root, palette, sizeCanvas, onThemeChange }: BqstLabOptions): () => void {
  const slots = LAB_SLOTS
    .map((d) => ({ ...d, node: root.querySelector<HTMLElement>(`#${d.id}`), canvas: null as HTMLCanvasElement | null }))
    .filter((s): s is typeof s & { node: HTMLElement } => !!s.node);
  if (slots.length === 0) return () => {};

  slots.forEach((slot) => {
    slot.node.innerHTML = `
      <div class="bqst-lab" data-bqst-visual="${slot.type}">
        <div class="bqst-lab-header">
          <span class="bqst-lab-kicker">${slot.title}</span>
          <span class="bqst-lab-meta">${slot.meta}</span>
        </div>
        ${
          slot.type === 'transfer' || slot.type === 'harmonics'
            ? `<div class="bqst-interactive-row">
                <div class="bqst-drive-control" data-bqst-drive="${slot.type}">
                  <div class="bqst-drive-module">
                    <div class="bqst-knob-stage" role="slider" tabindex="0" aria-label="BQST saturation drive" aria-valuemin="0" aria-valuemax="18" aria-valuenow="0" aria-valuetext="0.0 dB">
                      <div class="bqst-knob-ticks" aria-hidden="true">${bqstKnobTicks()}</div>
                      <div class="bqst-mini-knob" aria-hidden="true"><span></span></div>
                    </div>
                    <label><span>drive</span><strong>0.0 dB</strong></label>
                  </div>
                  <input type="range" min="0" max="18" value="0" step="0.1" aria-label="BQST saturation drive">
                </div>
                <div class="bqst-chart-cell" style="width:100%;min-width:0"><canvas class="bqst-visual-canvas" aria-label="${slot.label}"></canvas></div>
              </div>${slot.type === 'harmonics'
                ? `<div class="bqst-tone-control">
                    <label for="bqst-tone-input">test tone</label>
                    <input id="bqst-tone-input" class="bqst-tone-slider" type="range" min="0" max="1000" step="1" value="${toneSliderFor(1000)}" aria-valuetext="1.00 kHz">
                    <output for="bqst-tone-input">1.00 kHz</output>
                  </div>`
                : ''}`
            : slot.type === 'match'
              ? `<div class="bqst-match-controls">
                  <div class="bqst-audio-toggle bqst-match-toggle" role="group" aria-label="Measurement">
                    <button type="button" data-match-metric="saturation" aria-pressed="false">saturation</button>
                    <button type="button" data-match-metric="tone" aria-pressed="false">tone</button>
                  </div>
                </div>
                <div class="bqst-chart-cell" style="width:100%;min-width:0"><canvas class="bqst-visual-canvas" aria-label="${slot.label}"></canvas></div>
                <p class="bqst-os-note">${MATCH_NOTE}</p>`
            : slot.type === 'aliasing'
              ? `<div class="bqst-audio-toggle bqst-os-toggle" role="group" aria-label="Oversampling">
                  <button type="button" class="is-active" data-os="1" aria-pressed="true">no oversampling</button>
                  <button type="button" data-os="4" aria-pressed="false">4× oversampling</button>
                </div>
                <div class="bqst-chart-cell" style="width:100%;min-width:0"><canvas class="bqst-visual-canvas" aria-label="${slot.label}"></canvas></div>
                <p class="bqst-os-note" aria-live="polite">${OS_NOTES[1]}</p>`
              : `<div class="bqst-chart-cell" style="width:100%;min-width:0"><canvas class="bqst-visual-canvas" aria-label="${slot.label}"></canvas></div>`
        }
        ${legendForBqstVisual(slot.type, palette()) && `<div class="bqst-legend">${legendForBqstVisual(slot.type, palette())}</div>`}
      </div>`;
    slot.canvas = slot.node.querySelector<HTMLCanvasElement>('.bqst-visual-canvas');
    // Reserve the final chart height before deferring its backing store/paint.
    if (slot.canvas) slot.canvas.style.height = `${HEIGHTS[slot.type]}px`;
  });

  const driveState: Record<DriveType, number> = { transfer: 0, harmonics: 0 };
  let toneHz = 1000;
  let matchMetric: 'tone' | 'saturation' = 'saturation';
  // Aliasing chart: 0 = no oversampling, 1 = 4x; tweened when switched.
  let osMix = 0;
  let osTween: number | null = null;
  const driveControls = Array.from(root.querySelectorAll<HTMLElement>('.bqst-drive-control')).map((node) => ({
    type: node.dataset.bqstDrive as DriveType,
    input: node.querySelector('input') as HTMLInputElement,
    value: node.querySelector('strong') as HTMLElement,
    stage: node.querySelector('.bqst-knob-stage') as HTMLElement,
    knob: node.querySelector('.bqst-mini-knob') as HTMLElement,
  }));
  type DriveControl = (typeof driveControls)[number];

  function resizeCanvas(canvas: HTMLCanvasElement, height: number) {
    // The cell follows the grid, independently of the canvas’s pinned CSS width.
    const rect = canvas.parentElement!.getBoundingClientRect();
    canvas.style.height = `${height}px`;
    // The pinned whole-pixel box may be a fraction wider than the cell; let the cell
    // clip that fraction rather than max-width squeezing (and resampling) the canvas.
    canvas.style.maxWidth = 'none';
    return sizeCanvas(canvas, Math.max(1, rect.width), height);
  }
  const driveDbFor = (type: DriveType) => driveState[type] ?? 0;
  const drive01For = (type: DriveType) => Math.max(0, Math.min(1, driveDbFor(type) / 18));

  function updateDriveControl(control: DriveControl | undefined) {
    if (!control) return;
    const driveDb = driveDbFor(control.type);
    const drive01 = drive01For(control.type);
    if (control.value) control.value.textContent = `${driveDb.toFixed(1)} dB`;
    if (control.knob) control.knob.style.setProperty('--bqst-knob-angle', `${-135 + drive01 * 270}deg`);
    if (control.input) control.input.value = String(driveDb);
    if (control.stage) {
      control.stage.setAttribute('aria-valuenow', driveDb.toFixed(1));
      control.stage.setAttribute('aria-valuetext', `${driveDb.toFixed(1)} dB`);
    }
  }
  // Drive is continuous (display rounds to 0.1 dB). Rounding the state made a
  // drag move in uneven 1- and 2-step jumps. The knob and its canvas update
  // together in the next frame, so the curve never trails the knob.
  const dirtyDrive = new Set<DriveType>();
  function setDriveValue(type: DriveType, value: number) {
    driveState[type] = Math.max(0, Math.min(18, value));
    dirtyDrive.add(type);
    requestBqstDraw();
  }

  // Sized contexts are cached: a drive change redraws its own canvas in place,
  // and only a full pass (first paint, resize, theme) re-measures and re-sizes.
  const sized = new Map<HTMLCanvasElement, { ctx: CanvasRenderingContext2D; w: number }>();
  const paintable = new Set<(typeof slots)[number]>();
  function drawSlot(slot: (typeof slots)[number], resize: boolean) {
    if (!slot.canvas || !paintable.has(slot)) return;
    let entry = sized.get(slot.canvas);
    if (resize || !entry) {
      const ctx = resizeCanvas(slot.canvas, HEIGHTS[slot.type]);
      // Draw in the same whole CSS pixels used by the sizing helper.
      entry = { ctx, w: slot.canvas.getBoundingClientRect().width };
      sized.set(slot.canvas, entry);
    }
    const { ctx } = entry;
    const opts = { w: entry.w, palette: palette() };
    if (!resize) ctx.clearRect(0, 0, slot.canvas.width, slot.canvas.height);
    if (slot.type === 'eq') drawEq(ctx, opts);
    else if (slot.type === 'transfer') drawTransfer(ctx, opts, driveDbFor('transfer'));
    else if (slot.type === 'harmonics') drawHarmonics(ctx, opts, driveDbFor('harmonics'), toneHz);
    else if (slot.type === 'match') drawMatch(ctx, opts, matchData.centresHz, matchData.settings[0], matchMetric);
    else drawAliasing(ctx, opts, osMix);
  }
  const drawAll = () => slots.forEach((slot) => drawSlot(slot, true));

  driveControls.forEach(updateDriveControl);
  const driveListeners: Array<{ control: DriveControl; onInput: () => void; onPointerDown: (e: PointerEvent) => void; onKeyDown: (e: KeyboardEvent) => void }> = [];
  let activeKnobControl: DriveControl | null = null;
  let knobDragStartY = 0;
  let knobDragStartValue = 0;
  const onKnobPointerMove = (event: PointerEvent) => {
    if (!activeKnobControl) return;
    event.preventDefault();
    const pixelsPerDb = event.shiftKey ? 18 : 7;
    setDriveValue(activeKnobControl.type, knobDragStartValue + (knobDragStartY - event.clientY) / pixelsPerDb);
  };
  const onKnobPointerUp = (event: PointerEvent) => {
    if (!activeKnobControl) return;
    activeKnobControl.stage.releasePointerCapture?.(event.pointerId);
    activeKnobControl.stage.classList.remove('is-dragging');
    activeKnobControl = null;
    window.removeEventListener('pointermove', onKnobPointerMove);
    window.removeEventListener('pointerup', onKnobPointerUp);
  };
  const onKnobPointerDown = (event: PointerEvent, control: DriveControl) => {
    if (!control.stage) return;
    activeKnobControl = control;
    knobDragStartY = event.clientY;
    knobDragStartValue = driveDbFor(control.type);
    // Mark this focus as pointer-initiated BEFORE the programmatic focus():
    // .focus() inherits the browser's current input modality, and right after
    // page load that modality is still "keyboard" — so the very first knob grab
    // matched :focus-visible and flashed the red keyboard ring (and never again
    // once pointer modality was established). The class scopes the ring in CSS
    // to true keyboard focus only; it clears on blur so Tab still shows it.
    control.stage.classList.add('pointer-grab');
    control.stage.focus();
    control.stage.setPointerCapture?.(event.pointerId);
    control.stage.classList.add('is-dragging');
    window.addEventListener('pointermove', onKnobPointerMove);
    window.addEventListener('pointerup', onKnobPointerUp);
  };
  const onKnobKeyDown = (event: KeyboardEvent, control: DriveControl) => {
    const fine = event.shiftKey ? 0.1 : 0.5;
    if (event.key === 'ArrowUp' || event.key === 'ArrowRight') { event.preventDefault(); setDriveValue(control.type, driveDbFor(control.type) + fine); }
    else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') { event.preventDefault(); setDriveValue(control.type, driveDbFor(control.type) - fine); }
    else if (event.key === 'Home') { event.preventDefault(); setDriveValue(control.type, 0); }
    else if (event.key === 'End') { event.preventDefault(); setDriveValue(control.type, 18); }
    else if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setDriveValue(control.type, 0); }
  };
  driveControls.forEach((control) => {
    const onInput = () => setDriveValue(control.type, Number(control.input.value));
    const onPointerDown = (event: PointerEvent) => onKnobPointerDown(event, control);
    const onKeyDown = (event: KeyboardEvent) => onKnobKeyDown(event, control);
    if (control.input) control.input.addEventListener('input', onInput);
    if (control.stage) {
      control.stage.addEventListener('pointerdown', onPointerDown);
      control.stage.addEventListener('keydown', onKeyDown);
      // Clear the pointer-focus mark when focus leaves, so a subsequent Tab
      // focus (true keyboard) gets the visible ring again.
      control.stage.addEventListener('blur', () => control.stage.classList.remove('pointer-grab'));
    }
    driveListeners.push({ control, onInput, onPointerDown, onKeyDown });
  });

  let isActive = true;
  // Coalesce redraws: knob drags fire many state changes per frame; queueing a
  // rAF for each would redraw all four canvases several times per frame.
  let bqstDrawId: number | null = null;
  let fullRedraw = true; // first paint, resize, fonts and theme changes re-size every canvas
  function requestBqstDraw() {
    if (!isActive || bqstDrawId !== null) return; // one already queued for this frame
    bqstDrawId = requestAnimationFrame(() => {
      bqstDrawId = null;
      if (!isActive) return;
      if (fullRedraw) { fullRedraw = false; dirtyDrive.clear(); driveControls.forEach(updateDriveControl); drawAll(); return; }
      dirtyDrive.forEach((type) => {
        updateDriveControl(driveControls.find((c) => c.type === type));
        slots.filter((slot) => slot.type === type).forEach((slot) => drawSlot(slot, false));
      });
      dirtyDrive.clear();
    });
  }
  // The article can contain several charts far below the fold. Mount controls
  // now, but size and draw each chart only as it approaches the viewport. Once
  // activated it keeps the existing resize/font/control redraw behaviour.
  const paintObserver = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries) => {
    if (!isActive) return;
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const slot = slots.find((candidate) => candidate.node === entry.target);
      if (slot) paintable.add(slot);
      paintObserver?.unobserve(entry.target);
    }
    fullRedraw = true;
    requestBqstDraw();
  }, { rootMargin: `${window.innerHeight}px 0px` });
  if (paintObserver) slots.forEach((slot) => paintObserver.observe(slot.node));
  else { slots.forEach((slot) => paintable.add(slot)); requestBqstDraw(); }
  // Gallery's legend keys carry palette colours (strokes, legendForBqstVisual), so
  // a palette change rebuilds them; other themes keep the markup built at mount.
  const legends = slots.map((slot) => ({ slot, node: slot.node.querySelector<HTMLElement>('.bqst-legend') }));
  const unsubscribeRedraw = onThemeChange?.(() => {
    if (palette().tones) legends.forEach(({ slot, node }) => { if (node) node.innerHTML = legendForBqstVisual(slot.type, palette()); });
    fullRedraw = true;
    requestBqstDraw();
  });
  let resizeTimer: number | undefined;
  const onResize = () => { clearTimeout(resizeTimer); resizeTimer = window.setTimeout(() => { fullRedraw = true; requestBqstDraw(); }, 150); };
  window.addEventListener('resize', onResize);
  const resizeObserver = new ResizeObserver(() => { fullRedraw = true; requestBqstDraw(); });
  slots.forEach((slot) => resizeObserver.observe(slot.canvas!.parentElement!));

  // Oversampling switch: redraws only the aliasing canvas, cross-fading the
  // fold-backs out (or back in) unless the reader prefers reduced motion.
  const osSlot = slots.find((slot) => slot.type === 'aliasing');
  const osButtons = Array.from(osSlot?.node.querySelectorAll<HTMLButtonElement>('.bqst-os-toggle button') ?? []);
  const osNote = osSlot?.node.querySelector<HTMLElement>('.bqst-os-note');
  const setOversampling = (factor: 1 | 4) => {
    if (!osSlot) return;
    osButtons.forEach((b) => {
      const on = b.dataset.os === String(factor);
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    if (osNote) osNote.textContent = OS_NOTES[factor];
    const target = factor === 4 ? 1 : 0;
    if (osTween !== null) cancelAnimationFrame(osTween);
    osTween = null;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { osMix = target; drawSlot(osSlot, false); return; }
    const from = osMix;
    const start = performance.now();
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / 320);
      osMix = from + (target - from) * (1 - Math.pow(1 - k, 3));
      if (isActive) drawSlot(osSlot, false);
      osTween = k < 1 && isActive ? requestAnimationFrame(step) : null;
    };
    osTween = requestAnimationFrame(step);
  };
  const osListeners = osButtons.map((b) => {
    const onClick = () => setOversampling(b.dataset.os === '4' ? 4 : 1);
    b.addEventListener('click', onClick);
    return () => b.removeEventListener('click', onClick);
  });

  // Test tone: redraws the harmonic chart through the same per-frame coalescing as the knob.
  const toneInput = root.querySelector<HTMLInputElement>('.bqst-tone-slider');
  const toneOutput = toneInput?.parentElement?.querySelector('output');
  const onToneInput = () => {
    if (!toneInput) return;
    toneHz = toneHzFor(Number(toneInput.value));
    const label = toneLabel(toneHz);
    if (toneOutput) toneOutput.textContent = label;
    toneInput.setAttribute('aria-valuetext', label);
    toneInput.style.setProperty('--fill', `${Number(toneInput.value) / 10}%`);
    dirtyDrive.add('harmonics');
    requestBqstDraw();
  };
  toneInput?.addEventListener('input', onToneInput);
  if (toneInput) toneInput.style.setProperty('--fill', `${Number(toneInput.value) / 10}%`);

  // Hardware comparison: a tone/saturation switch.
  const matchSlot = slots.find((slot) => slot.type === 'match');
  const matchButtons = Array.from(matchSlot?.node.querySelectorAll<HTMLButtonElement>('button[data-match-metric]') ?? []);
  const syncMatchButtons = () => matchButtons.forEach((b) => {
    const on = b.dataset.matchMetric === matchMetric;
    b.classList.toggle('is-active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  syncMatchButtons();
  const matchListeners = matchButtons.map((b) => {
    const onClick = () => {
      matchMetric = b.dataset.matchMetric === 'tone' ? 'tone' : 'saturation';
      syncMatchButtons();
      if (matchSlot) drawSlot(matchSlot, false);
    };
    b.addEventListener('click', onClick);
    return () => b.removeEventListener('click', onClick);
  });

  return () => {
    osListeners.forEach((off) => off());
    matchListeners.forEach((off) => off());
    toneInput?.removeEventListener('input', onToneInput);
    if (osTween !== null) cancelAnimationFrame(osTween);
    unsubscribeRedraw?.();
    resizeObserver.disconnect();
    paintObserver?.disconnect();
    isActive = false;
    if (bqstDrawId !== null) cancelAnimationFrame(bqstDrawId);
    clearTimeout(resizeTimer);
    window.removeEventListener('resize', onResize);
    driveListeners.forEach(({ control, onInput, onPointerDown, onKeyDown }) => {
      if (control.input) control.input.removeEventListener('input', onInput);
      if (control.stage) {
        control.stage.removeEventListener('pointerdown', onPointerDown);
        control.stage.removeEventListener('keydown', onKeyDown);
      }
    });
    window.removeEventListener('pointermove', onKnobPointerMove);
    window.removeEventListener('pointerup', onKnobPointerUp);
  };
}

// ============================================================
// BQST A/B AUDIO DEMO
// ============================================================
/** Mount the drum-loop A/B player into `#bqst-audio-demo`; returns cleanup. */
export function initBqstAudioDemo(options: BqstAudioDemoOptions): () => void {
  const placeholder = options.root.querySelector<HTMLElement>('#bqst-audio-demo');
  if (!placeholder) return () => {};
  const abs = (u?: string) => (u && !/^(https?:)?\//.test(u) ? `/${u}` : u);
  // data-processed is the Cream take. data-grit and data-bloom add those
  // takes (clean / cream / grit / bloom); with neither, the player is the
  // original clean / bqst pair.
  const cleanUrl = abs(placeholder.dataset.clean);
  const creamUrl = abs(placeholder.dataset.processed);
  const gritUrl = abs(placeholder.dataset.grit);
  const bloomUrl = abs(placeholder.dataset.bloom);
  const bpm = Number.parseFloat(placeholder.dataset.bpm || '90');
  if (!cleanUrl || !creamUrl || !hasWebAudio()) return () => {};
  const labels: Partial<Record<BqstVersion, string>> = {
    clean: 'clean',
    cream: gritUrl || bloomUrl ? 'cream' : 'bqst',
    ...(gritUrl ? { grit: 'grit' } : {}),
    ...(bloomUrl ? { bloom: 'bloom' } : {}),
  };
  const versions = Object.keys(labels) as BqstVersion[];

  // Meta line: data-settings is the shared EQ part. With data-drive (Cream's
  // drive; data-grit-drive and data-bloom-drive override it for those takes) it is followed by
  // the selected saturation mode's drive (clean is the bypass, so it keeps
  // showing the processed take it is compared against); without data-drive,
  // data-settings is shown as written.
  const plainText = (text: string) => text.replace(/[<>&]/g, '');
  const settings = plainText(placeholder.dataset.settings ?? '');
  const drive = plainText(placeholder.dataset.drive ?? '');
  const drives: Partial<Record<BqstVersion, string>> = {
    cream: drive,
    grit: plainText(placeholder.dataset.gritDrive ?? '') || drive,
    bloom: plainText(placeholder.dataset.bloomDrive ?? '') || drive,
  };
  const modeNames: Partial<Record<BqstVersion, string>> = { cream: 'Cream', grit: 'Grit', bloom: 'Bloom' };
  const settingsFor = (mode: BqstVersion) =>
    drive ? [settings, `${modeNames[mode]} Drive ${drives[mode]}`].filter(Boolean).join(' · ') : settings;

  const PLAY = '<span aria-hidden="true">▶</span>';
  const PAUSE = '<span aria-hidden="true">❚❚</span>';
  // while the takes are fetched after the first press (aria-busy says the same to a screen reader)
  const LOADING = '<span aria-hidden="true">…</span>';
  const errorText = options.errorText ?? "Couldn't load the audio. Try again.";

  placeholder.innerHTML = `
    <div class="bqst-audio-demo">
      <div class="bqst-audio-demo-header">
        <span class="bqst-lab-kicker">drum loop a/b test</span>
        <span class="bqst-audio-status" role="status"></span>
        ${settings || drive ? `<span class="bqst-lab-meta">${settingsFor('cream')}</span>` : ''}
      </div>
      <div class="bqst-audio-demo-body">
        <div class="bqst-audio-main">
          <div class="bqst-audio-controls">
            <button class="bqst-audio-play" type="button" aria-label="Play BQST audio demo" aria-pressed="false">${PLAY}</button>
            <div class="bqst-audio-toggle${versions.length > 2 ? ' bqst-audio-toggle-multi' : ''}" style="--bqst-versions:${versions.length}" role="group" aria-label="Choose audio demo version">
              ${versions.map((version) => `<button type="button"${version === 'clean' ? ' class="is-active"' : ''} data-version="${version}" aria-pressed="${version === 'clean'}">${labels[version]}</button>`).join('')}
            </div>
          </div>
          <div class="bqst-audio-wave" aria-hidden="true"><canvas></canvas><span></span><i></i>${options.playhead ? '<b class="bqst-audio-head"></b>' : ''}</div>
        </div>
        <div class="bqst-audio-meters is-bypassed"></div>
      </div>
    </div>`;

  const root = placeholder.querySelector('.bqst-audio-demo') as HTMLElement;
  const playButton = root.querySelector('.bqst-audio-play') as HTMLButtonElement;
  const versionButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('.bqst-audio-toggle button'));
  const waveCanvas = root.querySelector('.bqst-audio-wave canvas') as HTMLCanvasElement;
  const waveCtx = waveCanvas.getContext('2d')!;
  const progress = root.querySelector('.bqst-audio-wave i') as HTMLElement;
  const playhead = root.querySelector<HTMLElement>('.bqst-audio-head');
  const meta = root.querySelector<HTMLElement>('.bqst-lab-meta');
  // The failure message: a polite live region that is always in the tree. Empty, it is clipped out of the layout
  // (a box there would move the header's other items in every theme); with words it is shown in place.
  const status = root.querySelector('.bqst-audio-status') as HTMLElement;
  const CLIPPED = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
  const say = (text: string) => { status.textContent = text; status.style.cssText = text ? '' : CLIPPED; };
  say('');
  const setLoading = (yes: boolean) => {
    root.classList.toggle('is-loading', yes);
    if (yes) { playButton.setAttribute('aria-busy', 'true'); playButton.innerHTML = LOADING; }
    else { playButton.removeAttribute('aria-busy'); if (!engine.isPlaying) playButton.innerHTML = PLAY; }
  };

  root.classList.add('is-ready');

  // -- waveform drawing (colours from the palette; only the audio engine
  // below knows about playback) --
  const rawWaveforms: Partial<Record<BqstVersion, WavWaveform | null>> = {};
  let previousWaveVersion: BqstVersion | null = null;
  let waveFadeId: number | null = null;
  let waveFadeStart = 0;
  let wavePaintable = typeof IntersectionObserver === 'undefined';

  const waveformForVersion = (version: BqstVersion) => rawWaveforms[version] ?? null;

  // Each processed take in its own colour (grit in the red twin of cream's,
  // bloom in its chart series colour), the clean one in the reference grey.
  function waveColors(version: BqstVersion, alpha: number) {
    const { bqst } = options.palette();
    // gallery's mode colours, where it has them (bqst.modes), as in the charts
    const m = bqst.modes;
    const colors: Record<BqstVersion, string> = { clean: bqst.seriesReference, cream: m?.cream ?? bqst.waveProcessed, grit: m?.grit ?? bqst.waveGrit, bloom: m?.bloom ?? bqst.seriesBloom };
    const tone = withAlpha(colors[version]);
    return version === 'clean'
      ? { line: tone(0.72 * alpha), fill: tone(0.13 * alpha) }
      : { line: tone(0.8 * alpha), fill: tone(0.14 * alpha) };
  }

  // One vertical min/max stroke per device pixel column, then the centre band.
  function strokeColumns(columns: (x: number) => { min: number; max: number }, version: BqstVersion, alpha: number) {
    const width = waveCanvas.width;
    const height = waveCanvas.height;
    const dpr = options.dpr();
    const { line, fill } = waveColors(version, alpha);
    const center = height * 0.5;
    const amp = height * 0.42;
    waveCtx.beginPath();
    for (let x = 0; x < width; x++) {
      const { min, max } = columns(x);
      waveCtx.moveTo(x + 0.5, center - max * amp);
      waveCtx.lineTo(x + 0.5, center - min * amp);
    }
    waveCtx.strokeStyle = line;
    waveCtx.lineWidth = Math.max(1, dpr);
    waveCtx.stroke();
    waveCtx.fillStyle = fill;
    waveCtx.fillRect(0, center - 1 * dpr, width, 2 * dpr);
  }

  // Before decode finishes: the peaks parsed straight from the WAV header pass.
  function drawWaveformData(waveform: WavWaveform | null, version: BqstVersion, alpha = 1) {
    if (!waveform?.peaks?.length) return;
    const { peaks } = waveform;
    const width = waveCanvas.width;
    strokeColumns((x) => peaks[Math.min(peaks.length - 1, Math.floor((x / width) * peaks.length))], version, alpha);
  }

  function drawBufferWaveform(buffer: AudioBuffer, version: BqstVersion, alpha = 1) {
    const dataL = buffer.getChannelData(0);
    const dataR = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : dataL;
    const step = Math.max(1, Math.floor(buffer.length / waveCanvas.width));
    strokeColumns((x) => {
      let min = 1, max = -1;
      const start = x * step;
      const end = Math.min(buffer.length, start + step);
      for (let i = start; i < end; i++) {
        const sample = (dataL[i] + dataR[i]) * 0.5;
        if (sample < min) min = sample;
        if (sample > max) max = sample;
      }
      return { min, max };
    }, version, alpha);
  }

  function drawWaveform(blend = 1) {
    if (!wavePaintable) return;
    const rect = waveCanvas.getBoundingClientRect();
    const dpr = options.dpr();
    const width = Math.max(1, Math.floor(rect.width * dpr));
    const height = Math.max(1, Math.floor(rect.height * dpr));
    if (waveCanvas.width !== width || waveCanvas.height !== height) {
      waveCanvas.width = width;
      waveCanvas.height = height;
    }
    waveCtx.clearRect(0, 0, width, height);
    const activeVersion = engine.version;
    const buffer = engine.getBuffer(activeVersion);
    const waveform = waveformForVersion(activeVersion);
    const duration = buffer?.duration || waveform?.duration || 0;
    const palette = options.palette();
    const gridCol = palette.ink(0.10);
    const subGridCol = palette.ink(0.055);
    const barCol = withAlpha(palette.bqst.seriesPrimary)(0.24);
    const center = height * 0.5;
    if (duration > 0 && Number.isFinite(bpm) && bpm > 0) {
      const beatSeconds = 60 / bpm;
      const divisionSeconds = beatSeconds / 4;
      const divisions = Math.floor(duration / divisionSeconds + 0.001);
      for (let division = 0; division <= divisions; division++) {
        const x = Math.round((division * divisionSeconds / duration) * width) + 0.5;
        const isBar = division % 16 === 0;
        const isBeat = division % 4 === 0;
        waveCtx.strokeStyle = isBar ? barCol : isBeat ? gridCol : subGridCol;
        waveCtx.lineWidth = isBar ? Math.max(1.5, dpr * 1.25) : Math.max(1, dpr * (isBeat ? 0.8 : 0.55));
        waveCtx.beginPath(); waveCtx.moveTo(x, 0); waveCtx.lineTo(x, height); waveCtx.stroke();
      }
    }
    waveCtx.strokeStyle = palette.ink(0.18);
    waveCtx.lineWidth = Math.max(1, dpr);
    waveCtx.beginPath(); waveCtx.moveTo(0, center); waveCtx.lineTo(width, center); waveCtx.stroke();
    if (previousWaveVersion && blend < 1) {
      const previousBuffer = engine.getBuffer(previousWaveVersion);
      if (previousBuffer) drawBufferWaveform(previousBuffer, previousWaveVersion, 1 - blend);
      else drawWaveformData(waveformForVersion(previousWaveVersion), previousWaveVersion, 1 - blend);
    }
    if (buffer) drawBufferWaveform(buffer, activeVersion, blend);
    else drawWaveformData(waveform, activeVersion, blend);
  }

  function animateWaveformChange(fromVersion: BqstVersion) {
    if (waveFadeId) cancelAnimationFrame(waveFadeId);
    previousWaveVersion = fromVersion;
    waveFadeStart = performance.now();
    const duration = 180;
    const step = (now: number) => {
      const t = Math.min(1, (now - waveFadeStart) / duration);
      const eased = t * t * (3 - 2 * t);
      drawWaveform(eased);
      if (t < 1) waveFadeId = requestAnimationFrame(step);
      else { previousWaveVersion = null; waveFadeId = null; drawWaveform(1); }
    };
    waveFadeId = requestAnimationFrame(step);
  }

  function setActiveButton() {
    versionButtons.forEach((button) => {
      const isActive = button.dataset.version === engine.version;
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    });
  }

  // NOTE: the initial drawWaveform() runs AFTER the engine is constructed —
  // drawWaveform reads engine state, and `const engine` is TDZ until its
  // initializer completes. Calling it earlier threw "Cannot access 'engine'
  // before initialization" and killed the whole widget init.

  // -- engine ---------------------------------------------------------
  const engine = new BqstEngine({
    urls: { clean: cleanUrl, cream: creamUrl, ...(gritUrl ? { grit: gritUrl } : {}), ...(bloomUrl ? { bloom: bloomUrl } : {}) },
    autoLoad: false,
    getAudioContext: sharedAudioContext,
    mediaSession: {
      title: 'BQST A/B demo',
      artist: 'rohan.jk',
      album: 'projects',
      artworkSrc: '/assets/images/projects/bqst/banner.webp',
    },
    onRawWaveform(version, waveform) {
      rawWaveforms[version] = waveform;
      drawWaveform();
    },
    onReady() {
      root.classList.remove('is-error'); // a retry succeeded — clear the failure badge
      say('');
      setLoading(false);
      drawWaveform();
    },
    onLoadError() {
      root.classList.add('is-error');
      setLoading(false);
      say(errorText);
      options.onLoadError?.();
    },
    onPlayStateChange(isPlaying) {
      requestMeterFrame();
      playButton.classList.toggle('playing', isPlaying);
      playButton.setAttribute('aria-pressed', String(isPlaying));
      if (isPlaying) setLoading(false);
      playButton.innerHTML = isPlaying ? PAUSE : PLAY;
    },
    onVersionChange(version, previous) {
      metersBox.classList.toggle('is-bypassed', version === 'clean');
      if (meta && version !== 'clean') meta.textContent = settingsFor(version);
      requestMeterFrame();
      setActiveButton();
      animateWaveformChange(previous);
    },
    onProgress(ratio) {
      // Transforms only, no layout: the translucent fill stretches (a flat
      // colour has nothing to distort). Where the theme draws a playhead it is
      // its own fixed-width line that slides: as one element, the line was a
      // border stretched with the fill, so it rendered hairline-thin and
      // shimmered near the start. Its travel is in container-query width units
      // (see the theme CSS).
      progress.style.transform = `scaleX(${ratio})`;
      if (playhead) {
        playhead.style.transform = `translateX(calc(${ratio} * 100cqw))`;
        playhead.style.visibility = ratio > 0 ? 'visible' : 'hidden';
      }
    },
  });

  // -- VU meters on the audio being heard, with the plugin's ballistics;
  // shown as bypassed while the clean take is selected. --
  const meterChannels = [new VuChannel(), new VuChannel()];
  const metersBox = root.querySelector('.bqst-audio-meters') as HTMLElement;
  const strip = createVuStrip();
  metersBox.append(strip.element);
  strip.update(0, 0);
  let meterFrameId: number | null = null;
  let meterLastTime = 0;
  let meterLastPos: number | null = null;
  let metersVisible = typeof IntersectionObserver === 'undefined';

  // Rectified average of `channel` between two loop positions (wrapping at the end).
  function rectifiedAverage(buffer: AudioBuffer, channel: number, from: number, to: number): number {
    const data = buffer.getChannelData(Math.min(channel, buffer.numberOfChannels - 1));
    const a = Math.floor(from * buffer.sampleRate), b = Math.floor(to * buffer.sampleRate);
    const indices = b >= a ? [[a, b]] : [[a, data.length], [0, b]];
    let sum = 0, count = 0;
    for (const [s0, s1] of indices) for (let i = Math.max(0, s0); i < Math.min(data.length, s1); i++) { sum += Math.abs(data[i]); count++; }
    return count ? sum / count : 0;
  }

  function meterFrame(now: number) {
    meterFrameId = null;
    const dt = meterLastTime ? (now - meterLastTime) / 1000 : 0;
    meterLastTime = now;
    const buffer = engine.getBuffer(engine.version);
    let averages = [0, 0];
    if (engine.isPlaying && buffer) {
      const pos = engine.getPlaybackSeconds() % buffer.duration;
      const from = meterLastPos ?? pos;
      if (pos !== from) averages = averages.map((_, i) => rectifiedAverage(buffer, i, from, pos));
      meterLastPos = pos;
    } else {
      meterLastPos = null;
    }
    let moving = false;
    meterChannels.forEach((ch, i) => { if (ch.advance(averages[i], dt)) moving = true; });
    strip.update(meterChannels[0].needle, meterChannels[1].needle);
    if (engine.isPlaying || moving) requestMeterFrame();
    else meterLastTime = 0;
  }
  function requestMeterFrame() {
    if (meterFrameId === null && metersVisible) meterFrameId = requestAnimationFrame(meterFrame);
  }

  const paintObserver = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return;
    paintObserver?.disconnect();
    wavePaintable = true;
    metersVisible = true;
    drawWaveform();
    requestMeterFrame();
  }, { rootMargin: `${window.innerHeight}px 0px` });
  paintObserver?.observe(placeholder);
  drawWaveform();

  // The takes (four WAVs, about 0.9 MB each) are fetched on the first press of play, not as the demo nears the
  // screen: a reader who never plays it downloads none. start() loads (a retry after a failure too) and plays
  // once they are decoded; the button shows the wait. Once loaded the takes stay, so switching stays gapless.
  const onPlayClick = () => {
    paintObserver?.disconnect();
    wavePaintable = true;
    drawWaveform();
    if (engine.isPlaying) engine.pause();
    else {
      say('');
      if (!engine.isReady) setLoading(true);
      void engine.start();
    }
  };
  playButton.addEventListener('click', onPlayClick);
  const onPointerPrime = () => engine.primeUnlock();
  playButton.addEventListener('pointerdown', onPointerPrime, { passive: true });
  playButton.addEventListener('touchstart', onPointerPrime, { passive: true });
  const versionHandlers = versionButtons.map((button) => {
    const handler = () => engine.crossfadeTo(button.dataset.version as BqstVersion);
    button.addEventListener('click', handler);
    return { button, handler };
  });
  const onResize = () => { drawWaveform(); requestMeterFrame(); };
  window.addEventListener('resize', onResize);
  const unsubscribeRedraw = options.onThemeChange?.(() => drawWaveform());

  return () => {
    if (meterFrameId !== null) cancelAnimationFrame(meterFrameId);
    unsubscribeRedraw?.();
    paintObserver?.disconnect();
    if (waveFadeId) cancelAnimationFrame(waveFadeId);
    window.removeEventListener('resize', onResize);
    playButton.removeEventListener('click', onPlayClick);
    playButton.removeEventListener('pointerdown', onPointerPrime);
    playButton.removeEventListener('touchstart', onPointerPrime);
    versionHandlers.forEach(({ button, handler }) => button.removeEventListener('click', handler));
    engine.dispose();
  };
}
