// Parallel saturation: the original, what saturation adds, and the original
// plus mix × that addition, on one time axis (demo-dsp.ts). Visual only.

import { parallelLanes, parallelSignal } from './demo-dsp';
import { fitCanvas, type MpstOptions } from './common';

const POINTS = 600;
const LANE_H = 84, LABEL_H = 18;

function caption(mix: number): string {
  if (mix === 0) return 'At 0 % nothing is added, so the output is the original, exactly.';
  if (mix === 100) return 'At 100 % all of the difference is added back, so the output is the fully saturated signal. The original lane still has not changed.';
  return `At ${mix} %, that share of the difference is added back. Only the middle lane changes size. The original stays as it is, and the output is the original plus the middle lane.`;
}

export function initMpstParallel(node: HTMLElement, o: MpstOptions): () => void {
  let mix = 50;
  const original = parallelSignal(POINTS);
  const peak = original.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

  node.innerHTML = `
    <div class="bqst-lab mpst-widget mpst-parallel">
      <div class="bqst-lab-header">
        <span class="bqst-lab-kicker">dry plus what was added</span>
        <span class="bqst-lab-meta">a simple saturation curve, not the plugin's own</span>
      </div>
      <div class="mpst-parallel-plot"><canvas role="img" aria-label="Three waveforms: the original, what saturation adds, and the output"></canvas></div>
      <div class="bqst-tone-control">
        <label for="mpst-parallel-mix">mix</label>
        <input id="mpst-parallel-mix" class="bqst-tone-slider" type="range" min="0" max="100" step="1" value="${mix}">
        <output for="mpst-parallel-mix"></output>
      </div>
      <p class="bqst-os-note" aria-live="polite"></p>
    </div>`;

  const root = node.querySelector<HTMLElement>('.mpst-parallel')!;
  const canvas = root.querySelector('canvas')!;
  const slider = root.querySelector<HTMLInputElement>('input')!;
  const output = root.querySelector('output')!;
  const note = root.querySelector<HTMLElement>('.bqst-os-note')!;
  let ctx: CanvasRenderingContext2D | null = null;
  let W = 0;
  const pad = { l: 4, r: 4, t: 4, b: 22 };
  const H = pad.t + 3 * (LABEL_H + LANE_H) + pad.b;

  function draw() {
    if (!ctx) return;
    const palette = o.palette(), c = ctx, ink = palette.ink, font = palette.fonts.ui;
    // The theme's primary series (gallery: ink); the lanes' labels tell them apart, so the words stay ink.
    const addedColour = palette.bqst.seriesPrimary;
    const lanes = parallelLanes(original, mix / 100);
    const plotW = W - pad.l - pad.r;
    const xFor = (i: number) => pad.l + (i / (POINTS - 1)) * plotW;
    const amp = (LANE_H / 2 - 4) / peak; // one vertical scale for all three lanes
    c.clearRect(0, 0, W, H);

    const trace = (data: Float64Array, mid: number, colour: string, width: number) => {
      c.strokeStyle = colour;
      c.lineWidth = width;
      c.lineJoin = 'round';
      c.beginPath();
      data.forEach((v, i) => (i ? c.lineTo(xFor(i), mid - v * amp) : c.moveTo(xFor(i), mid - v * amp)));
      c.stroke();
    };

    const rows: Array<[string, Float64Array, string]> = [
      ['original', lanes.original, ink(0.85)],
      ['what saturation adds', lanes.added, addedColour],
      ['output', lanes.output, ink(0.85)],
    ];
    rows.forEach(([label, data, colour], r) => {
      const top = pad.t + r * (LABEL_H + LANE_H);
      const mid = top + LABEL_H + LANE_H / 2;
      c.font = `700 12px ${font}`;
      c.textAlign = 'left';
      c.fillStyle = ink(0.72);
      c.fillText(label, pad.l, top + 13);
      const y0 = Math.round(mid) + 0.5;
      c.strokeStyle = ink(0.14);
      c.lineWidth = 1;
      c.beginPath(); c.moveTo(pad.l, y0); c.lineTo(pad.l + plotW, y0); c.stroke();
      // The output lane keeps a faint copy of the original behind it.
      if (r === 2) trace(lanes.original, mid, ink(0.22), 3);
      trace(data, mid, colour, 1.6);
    });
    c.textAlign = 'center';
    c.fillStyle = ink(0.55);
    c.font = `600 12px ${font}`;
    c.fillText('time →', pad.l + plotW / 2, H - 6);

    // For the tests.
    let added = 0, moved = 0;
    for (let i = 0; i < POINTS; i++) {
      added = Math.max(added, Math.abs(lanes.added[i]));
      moved = Math.max(moved, Math.abs(lanes.output[i] - original[i]));
    }
    root.dataset.addedPeak = added.toFixed(4);
    root.dataset.outputMoved = moved.toFixed(4);
    root.dataset.originalSum = original.reduce((s, v) => s + v, 0).toFixed(6);
  }

  function update() {
    output.textContent = `${mix} %`;
    slider.style.setProperty('--fill', `${mix}%`);
    note.textContent = caption(mix);
    draw();
  }
  const onSlide = () => { mix = Number(slider.value); update(); };
  slider.addEventListener('input', onSlide);

  function resize() {
    ({ ctx, w: W } = fitCanvas(o, canvas, H));
    draw();
  }
  const ro = new ResizeObserver(() => resize());
  ro.observe(root.querySelector('.mpst-parallel-plot')!);
  const offTheme = o.onThemeChange?.(draw);
  update();
  resize();

  return () => { ro.disconnect(); offTheme?.(); slider.removeEventListener('input', onSlide); };
}
