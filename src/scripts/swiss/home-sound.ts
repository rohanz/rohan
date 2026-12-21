// The home page's own sounds, on top of the hover detent every page has (sound.ts, which also owns the switch).
// What plays, and how, is recorded in src/data/soundfeel.ts; this script only says when.
//
// Plain scrolling is silent. Sound belongs to things that happen:
// - each field of colour has a chord. As its disc opens, a quiet pad of that
//   chord comes in with the disc (its level is the disc's progress, so it
//   follows the scroll both ways) and each ripple ring plucks a rising note
//   of the same chord.
// - a notch when the ball meets a checkpoint.
// - a rocker when the ball lights a project card, which is also when that
//   card's drawing starts; the same rocker, lower and softer, when the ball
//   goes back above it.
// - the music box on the chord monitor's keys, as its drawing presses them.
//
// The pads are soundfeel's `pad()`, which keeps itself silent while sound is off or the visitor is away. soundfeel
// turns down any sound repeated within 90 ms of itself, so in a very fast scroll the ripple notes come out softer.
//
// home.ts tells this script what happens, by events on the page: 'sw-home-field'
// (how far a field is open and its ripple drawn), 'sw-home-hit' (a field starts
// to open) and 'sw-home-tick' (a card is lit or unlit) and 'sw-home-play' (a card's drawing starts); this script asks for the
// fields' current state once, with 'sw-home-ask'. No drawn state is read off the
// page, and neither script depends on which of them starts first.
import type { PadHandle } from 'soundfeel/core';
import { FIELDS, MONITOR_DEGREES, PAD_THRESHOLD, rippleDegree } from '../../data/soundfeel';
import type { HomeField, HomeHit, HomePlay, HomeTick } from './home';
import { onLoaded, playRole, soundfeel } from './sound';

const RINGS = 14; // ripple rings per field, and their spacing in the drawing's units (RIPPLES in index.astro)
const RING_SPACING = 47;

function init(): () => void {
  const off = new AbortController();
  const on = { signal: off.signal };
  // Each field as home.ts last reported it. `rings` is null until its first report, which only sets the baseline.
  const fields = Array.from(document.querySelectorAll<HTMLElement>('[data-home-wipe]'), (el, i) => ({
    el,
    field: FIELDS[Math.min(i, FIELDS.length - 1)],
    open: 0,
    rings: null as number | null,
    pad: null as PadHandle | null,
  }));

  // The pads. A field's pad is as loud as its disc is open, and gives way as the next field's disc opens over it,
  // so the chords crossfade with the scroll. The last field's chord stays: it is the resolution.
  // soundfeel keeps a pad silent while sound is off or the visitor is away, and brings it back by itself. Before
  // soundfeel has arrived (sound never switched on) there are no pads; `onLoaded` runs this again when it does.
  const pads = () => {
    const sf = soundfeel();
    if (!sf) return;
    fields.forEach((f, i) => {
      const want = f.open * (1 - (fields[i + 1]?.open ?? 0));
      if (want > PAD_THRESHOLD) {
        if (f.pad) f.pad.setLevel(want);
        else f.pad = sf.pad({ chord: f.field.pad, level: want });
      } else if (f.pad) {
        f.pad.stop();
        f.pad = null;
      }
    });
  };
  onLoaded.add(pads);

  document.addEventListener('sw-home-field', (e) => {
    const f = fields.find((field) => field.el === e.target);
    if (!f) return;
    const { open, reach, quiet } = (e as CustomEvent<HomeField>).detail;
    f.open = open;
    // The ripple notes: a ring has just been drawn (or undrawn, scrolling back), so pluck that ring's note.
    // A field with no ripple (the first: its disc is the hero's) has its notes spaced along the disc's own growth.
    const rings = reach === null ? Math.floor(open ** 1.6 * RINGS) : Math.min(RINGS, Math.floor(reach / RING_SPACING));
    // Not for a quiet report (home.ts answering 'sw-home-ask', or shutting down): that only moves the baseline.
    if (!quiet && f.rings !== null && rings !== f.rings) {
      const k = Math.max(rings, f.rings) - 1; // the ring that changed
      playRole('ripple', { note: rippleDegree(f.field, k) });
    }
    f.rings = rings;
    pads();
  }, on);

  // home.ts may have drawn before this script was listening: ask it how the fields stand now. Its answers are
  // quiet, so nothing plays for them, but a field that is already open gets its pad.
  document.dispatchEvent(new Event('sw-home-ask'));

  // The ball meets a checkpoint. Not the first field: that is the hero disc, at the first pixel of scroll.
  document.addEventListener('sw-home-hit', (e) => {
    if ((e as CustomEvent<HomeHit>).detail.quiet || (e.target as Element).classList.contains('sw-home-first')) return;
    playRole('checkpoint');
  }, on);

  // The ball lights a project card, or goes back above it. Not when home.ts unlights cards for its own reasons
  // (shutting down, the window resized): those are quiet.
  document.addEventListener('sw-home-tick', (e) => {
    const { on: lit, quiet } = (e as CustomEvent<HomeTick>).detail;
    if (!quiet) playRole('card', { off: !lit });
  }, on);

  // Chord monitor: each key plucks its note as it starts to press. Listening for the key's own transition keeps
  // the notes in step with the drawing however home.ts has retimed it.
  const keys = Array.from(document.querySelectorAll('.sw-home-art .swiss-chord-key'));
  const plucked = new WeakMap<Element, number>();
  // Drawings that started for a reason other than a scroll (home.ts says so): their keys stay silent for that run.
  const silent = new WeakSet<Element>();
  document.addEventListener('sw-home-play', (e) => {
    if ((e as CustomEvent<HomePlay>).detail.quiet) silent.add(e.target as Element);
    else silent.delete(e.target as Element);
  }, on);
  document.addEventListener('transitionstart', (e) => {
    const key = e.target as Element;
    const i = keys.indexOf(key);
    // Only as the drawing plays (not as it un-plays), and once per press: a key transitions several properties.
    const art = key.closest('.is-hover');
    if (i < 0 || !art || silent.has(art) || e.timeStamp - (plucked.get(key) ?? -1e9) < 500) return;
    plucked.set(key, e.timeStamp);
    playRole('musicBox', { note: MONITOR_DEGREES[i % MONITOR_DEGREES.length] });
  }, on);

  return () => {
    off.abort();
    onLoaded.delete(pads);
    fields.forEach((f) => f.pad?.stop());
  };
}

let cleanup: (() => void) | null = null;
const stop = () => { cleanup?.(); cleanup = null; };
document.addEventListener('astro:page-load', () => {
  stop();
  if (document.body.classList.contains('sw-home')) cleanup = init();
});
document.addEventListener('astro:before-swap', stop);
