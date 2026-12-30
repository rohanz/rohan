// Pure maths for the two explainer demos (why-bands.ts, parallel.ts). No DOM.
// The saturator is a plain tanh soft clipper, an illustration of the
// principle, not the plugin's own curves.

/** Soft clip with unity gain for small signals: quiet input passes unchanged. */
export function saturate(x: number, drive: number): number {
  return Math.tanh(drive * x) / drive;
}

export const dbToGain = (db: number) => Math.pow(10, db / 20);

// ---- demo 1: why split into bands -------------------------------------
export type Mode = 'whole' | 'bands';

function note(cycles: number, amp: number, n: number): Float64Array {
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = amp * Math.sin((2 * Math.PI * cycles * i) / n);
  return out;
}

/** "whole": the sum goes through one saturator. "bands": each note through its own, then summed. */
export function processNotes(mode: Mode, driveDb: number, low: Float64Array, high: Float64Array): Float64Array {
  const g = dbToGain(driveDb);
  const out = new Float64Array(low.length);
  for (let i = 0; i < low.length; i++) {
    out[i] = mode === 'whole' ? saturate(low[i] + high[i], g) : saturate(low[i], g) + saturate(high[i], g);
  }
  return out;
}

// The picture: two slow bass cycles with a small fast wiggle riding on them,
// the wiggle at 20 times the bass's frequency so both are legible.
export const WAVE_POINTS = 1600;
export const WAVE_CYCLES = 2, WIGGLE_PER_CYCLE = 20;
const WAVE_LOW = note(WAVE_CYCLES, 0.3, WAVE_POINTS);
const WAVE_HIGH = note(WAVE_CYCLES * WIGGLE_PER_CYCLE, 0.05, WAVE_POINTS);

/**
 * The output and its high-note part (output minus the bass saturated on its
 * own), both scaled for drawing: the output so its peak is 1, the high-note
 * part so that the high note saturated on its own peaks at 1.
 */
export function waveLanes(mode: Mode, driveDb: number) {
  const g = dbToGain(driveDb);
  const output = processNotes(mode, driveDb, WAVE_LOW, WAVE_HIGH);
  const high = new Float64Array(WAVE_POINTS);
  let outPeak = 0, highRef = 0;
  for (let i = 0; i < WAVE_POINTS; i++) {
    high[i] = output[i] - saturate(WAVE_LOW[i], g);
    outPeak = Math.max(outPeak, Math.abs(output[i]));
    highRef = Math.max(highRef, Math.abs(saturate(WAVE_HIGH[i], g)));
  }
  for (let i = 0; i < WAVE_POINTS; i++) { output[i] /= outPeak; high[i] /= highRef; }
  return { output, high };
}

/** How big the wiggle is where the bass peaks, as a fraction of its size where the bass crosses the middle. */
export function squash(high: Float64Array): number {
  const size = (centre: number) => {
    const half = WAVE_POINTS / (WAVE_CYCLES * WIGGLE_PER_CYCLE); // one wiggle cycle either side
    let m = 0;
    for (let i = Math.round(centre - half); i <= centre + half; i++) m = Math.max(m, Math.abs(high[i]));
    return m;
  };
  const cycle = WAVE_POINTS / WAVE_CYCLES;
  return size(cycle / 4) / size(cycle / 2); // first bass peak vs the zero crossing after it
}

// ---- demo 2: parallel ----------------------------------------------------
export const PARALLEL_DRIVE = 3;

/** A decaying chord-like wiggle: three sines under an exponential envelope. */
export function parallelSignal(points: number): Float64Array {
  const out = new Float64Array(points);
  for (let i = 0; i < points; i++) {
    const t = i / points;
    const env = Math.exp(-1.6 * t) * Math.min(1, t * 40);
    out[i] = env * (0.7 * Math.sin(2 * Math.PI * 4 * t) + 0.3 * Math.sin(2 * Math.PI * 11 * t + 0.7) + 0.12 * Math.sin(2 * Math.PI * 23 * t + 1.9));
  }
  return out;
}

/** original, what saturation adds (saturated minus original) and original + mix × added. */
export function parallelLanes(original: Float64Array, mix: number) {
  const added = new Float64Array(original.length), output = new Float64Array(original.length);
  for (let i = 0; i < original.length; i++) {
    const diff = saturate(original[i], PARALLEL_DRIVE) - original[i];
    added[i] = mix * diff;
    output[i] = original[i] + added[i];
  }
  return { original, added, output };
}
