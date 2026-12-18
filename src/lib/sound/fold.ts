// The fold, the swell the site plays on changing section, at each stage of how
// it was built. A copy of soundfeel's arithmetic for the soundfeel article's
// demo, which needs the stages soundfeel does not expose; the site itself plays
// soundfeel. sound.test.ts checks the copy against the library.

/**
 * Adds one ringing tone that starts at `at` seconds and dies away to -60 dB in
 * `t60` seconds. Computed with a two-multiply recurrence, not Math.sin, so it
 * costs almost nothing.
 */
function ring(out: Float32Array, at: number, f: number, t60: number, g: number, sr: number, attack: number) {
  if (f >= sr * 0.45 || t60 <= 0) return;
  const w = (2 * Math.PI * f) / sr;
  const r = Math.pow(10, -3 / (t60 * sr));
  const a1 = 2 * r * Math.cos(w);
  const a2 = -r * r;
  let y1 = 0;
  let y2 = -Math.sin(w); // makes the output a sine of height about 1 starting from 0
  const start = Math.round(at * sr);
  const end = Math.min(out.length, start + Math.ceil(t60 * sr));
  const ramp = Math.max(1, attack * sr); // a short fade-in so a tone never starts with a tick
  for (let n = start; n < end; n++) {
    const y = a1 * y1 + a2 * y2;
    y2 = y1;
    y1 = y;
    out[n] += y * g * Math.min(1, (n - start) / ramp);
  }
}

/** Scales to a peak of `level` and fades both ends (times in seconds), so the last sample is exactly 0. */
function shape(out: Float32Array, level: number, fadeIn: number, fadeOut: number, sr: number): Float32Array {
  let top = 0;
  for (const s of out) top = Math.max(top, Math.abs(s));
  const scale = level / (top || 1);
  const a = Math.min(out.length, Math.round(fadeIn * sr));
  const b = Math.min(out.length, Math.round(fadeOut * sr));
  for (let i = 0; i < out.length; i++) out[i] *= scale;
  for (let i = 0; i < a; i++) out[i] *= i / a;
  for (let i = 0; i < b; i++) out[out.length - 1 - i] *= i / b;
  return out;
}

/**
 * The fold: the notes of a chord (`notes`, Hz, low to high) struck one after
 * another, then played backwards, so each swells in and they close down to
 * one, landing at the very end.
 * A reversed sound alone starts from nothing, and on a press that felt late
 * (Rohan). A version with no reverse at all (struck notes running downward)
 * lost the character. The fix was a short soft pluck of the landing note laid
 * over the start; since soundfeel 0.3.0 the fold has no pluck and the site
 * strikes a tap on the press instead.
 *
 * `stage` stops the construction early, for the article's demo: 'struck' is
 * the notes before reversing; 'reversed' is without the pluck, which is
 * soundfeel's fold since 0.3.0 and what the site plays; 'full' (the default)
 * is the fold with its pluck, as soundfeel played it before 0.3.0. Each is
 * scaled to `level`.
 */
export function renderFold(
  notes: number[],
  seconds: number,
  level: number,
  sr = 48000,
  stage: 'struck' | 'reversed' | 'full' = 'full',
): Float32Array {
  const out = new Float32Array(Math.round(seconds * sr));
  notes.forEach((f, i) => {
    const at = seconds * 0.07 * i;
    // Each note rings for twice the time it has, so when reversed the swell is already
    // well up at the start instead of rising from nothing (that read as a late start).
    ring(out, at, f, (seconds - at) * 2, 1 - 0.12 * i, sr, 0.004);
  });
  if (stage !== 'struck') out.reverse();
  if (stage === 'full') ring(out, 0, notes[0], seconds * 0.5, 0.4, sr, 0.001); // the pluck on the press
  return shape(out, level, 0.0005, 0.012, sr);
}
