// Why split into bands: a slow bass wave with a small fast high note on it,
// through one saturator versus one each, as a waveform (demo-dsp.ts).
// Visual only.

import { WAVE_POINTS, squash, waveLanes, type Mode } from './demo-dsp';
import { bindToggle, fitCanvas, toggleGroup, type MpstOptions } from './common';

const MAX_DRIVE = 24;

const CAPTIONS: Record<Mode, string> = {
  whole: 'Whole mix: every time the bass swings high or low, it squashes the high note with it.',
  bands: 'Per band: the high note is saturated on its own, so the bass can’t touch it.',
};

export function initMpstWhyBands(node: HTMLElement, o: MpstOptions): () => void {
  let mode: Mode = 'whole';
  let driveDb = 12;

  node.innerHTML = `
    <div class="bqst-lab mpst-widget mpst-why">
      <div class="bqst-lab-header">
        <span class="bqst-lab-kicker">why split into bands</span>
        <span class="bqst-lab-meta">a simple saturation curve, not the plugin's own</span>
      </div>
      <div class="mpst-controls">
        ${toggleGroup('Saturate', [['whole', 'whole mix'], ['bands', 'per band']], mode, 'mpst-why-mode')}
      </div>
      <div class="bqst-tone-control">
        <label for="mpst-why-drive">drive</label>
        <input id="mpst-why-drive" class="bqst-tone-slider" type="range" min="0" max="${MAX_DRIVE}" step="1" value="${driveDb}">
        <output for="mpst-why-drive"></output>
      </div>
      <div class="mpst-why-plot"><canvas role="img" aria-label="Waveform of a slow bass wave with a fast high note on it, after saturation, and the high note on its own"></canvas></div>
      <p class="bqst-os-note" aria-live="polite"></p>
    </div>`;

  const root = node.querySelector<HTMLElement>('.mpst-why')!;
  const canvas = root.querySelector('canvas')!;
  const slider = root.querySelector<HTMLInputElement>('input')!;
  const output = root.querySelector('output')!;
  const note = root.querySelector<HTMLElement>('.bqst-os-note')!;
  let ctx: CanvasRenderingContext2D | null = null;
  let W = 0;

  const pad = { l: 4, r: 4 };
  const MAIN = { y: 22, h: 150 }, HIGH = { y: 22 + 150 + 30, h: 70 };
  const H = HIGH.y + HIGH.h + 24;

  function draw() {
    if (!ctx) return;
    const palette = o.palette(), c = ctx, ink = palette.ink, font = palette.fonts.ui;
    const plotW = W - pad.l - pad.r;
    const xFor = (i: number) => pad.l + (i / (WAVE_POINTS - 1)) * plotW;
    const lanes = waveLanes(mode, driveDb);
    c.clearRect(0, 0, W, H);
    const lane = (p: { y: number; h: number }, title: string, data: Float64Array, colour: string) => {
      c.font = `700 12px ${font}`;
      c.textAlign = 'left';
      c.fillStyle = ink(0.72);
      c.fillText(title, pad.l, p.y - 8);
      const mid = p.y + p.h / 2, amp = p.h / 2 - 3;
      c.strokeStyle = ink(0.14);
      c.lineWidth = 1;
      c.beginPath(); c.moveTo(pad.l, Math.round(mid) + 0.5); c.lineTo(pad.l + plotW, Math.round(mid) + 0.5); c.stroke();
      c.strokeStyle = colour;
      c.lineWidth = 1.4;
      c.lineJoin = 'round';
      c.beginPath();
      data.forEach((v, i) => (i ? c.lineTo(xFor(i), mid - v * amp) : c.moveTo(xFor(i), mid - v * amp)));
      c.stroke();
    };
    lane(MAIN, 'bass and high note, after saturation', lanes.output, ink(0.85));
    lane(HIGH, 'the high note on its own', lanes.high, palette.bqst.seriesPrimary);
    c.textAlign = 'center';
    c.fillStyle = ink(0.55);
    c.font = `600 12px ${font}`;
    c.fillText('time →', pad.l + plotW / 2, H - 4);
    // For the tests: the high note's size at the bass peak over its size at the crossing.
    root.dataset.squash = squash(lanes.high).toFixed(3);
  }

  function update() {
    output.textContent = `${driveDb} dB`;
    slider.style.setProperty('--fill', `${(driveDb / MAX_DRIVE) * 100}%`);
    note.textContent = CAPTIONS[mode];
    root.dataset.mode = mode;
    draw();
  }

  const onSlide = () => { driveDb = Number(slider.value); update(); };
  slider.addEventListener('input', onSlide);
  const offToggle = bindToggle(root.querySelector('.mpst-why-mode')!, (v) => { mode = v as Mode; update(); });

  function resize() {
    ({ ctx, w: W } = fitCanvas(o, canvas, H));
    draw();
  }
  const ro = new ResizeObserver(() => resize());
  ro.observe(root.querySelector('.mpst-why-plot')!);
  const offTheme = o.onThemeChange?.(draw);
  update();
  resize();

  return () => { ro.disconnect(); offToggle(); offTheme?.(); slider.removeEventListener('input', onSlide); };
}
