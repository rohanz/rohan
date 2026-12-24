// The gallery theme's interface sound. What each moment sounds like is in data/gallery-sound.ts (the table); this
// script says when each moment happens. Pages choose no sounds: it reads presses and hovers from the markup, and
// from the page only what only a page knows (AGENTS.md, "Gallery theme", the events table): `gl:stop` (home),
// `gl:error`, `sw-copied`.
//
// soundfeel (npm, pinned) makes every sound, live from code. It is imported dynamically and only when it may be
// needed: sound left on from an earlier visit, or the pointer or focus reaching the switch. soundfeel owns on/off
// (it runs the switch, `data-sound-toggle` in Bar.astro, and sets its aria-pressed); this script keeps no "on" flag
// of its own once soundfeel is here and only mirrors its state into localStorage `sw-sound`, the key classic uses,
// so the choice carries between themes. Nothing at all on touch devices.
//
// When a press sounds (Rohan, on the prototype): the feel of pressing as the button goes down (mouse and pen at
// pointerdown, Enter or Space at keydown, once); a result when the result happens (palette, the switch, a glossary
// note, a picture opening, a copy, an error). A link to another page strikes as the button goes down, and the page's
// chord (a write-up's bloom) starts 100 ms after the release, from soundfeel's own audio context: the router keeps
// the document, so nothing is cut off by the page going.
//
// Unlike the page scripts this one lives for the whole visit (a sound plays through a page change): its listeners
// are added once, on document and window, and nothing is attached per page.
//
// Debugging: localStorage `soundfeel-debug` = 1 and reload. This script then logs what it asked for
// (`[gallery-sound] filter click {"off":true}`) and soundfeel logs every sound it played or skipped, and why
// (e2e/gallery-sound.spec.ts reads both).
import type { PlayOptions } from 'soundfeel/core'; // types only: soundfeel itself is imported below, when needed
import { inGallery } from './here';
import { CHORDS, DEFINED, HOVER_TIERS, KEY, MATERIAL, NO_PRESS, PLAYING, QUIET, TABLE, TIMING, type Go, type Sound } from '../../data/gallery-sound';
import { onPage } from './ready';

type Soundfeel = typeof import('soundfeel/core');

// Every listener here is on document or window and lives for the visit, so each one first asks whether the page
// shown is a gallery page: should the router ever swap in another theme's page, nothing of this follows it there.
function listen<K extends keyof DocumentEventMap>(target: Document | Window, type: K, fn: (e: DocumentEventMap[K]) => void, options?: AddEventListenerOptions | boolean): void;
function listen(target: Document | Window, type: string, fn: (e: Event) => void, options?: AddEventListenerOptions | boolean): void;
function listen(target: Document | Window, type: string, fn: (e: Event) => void, options?: AddEventListenerOptions | boolean) {
  target.addEventListener(type, (e) => { if (inGallery()) fn(e); }, options);
}

const STORE = 'sw-sound';
const root = document.documentElement;
// No sound on touch devices (Rohan's call, as on classic): most of it answers a hovering pointer. shell.css hides
// the switch on the same query.
const capable = !matchMedia('(hover: none), (pointer: coarse)').matches;
const read = (key: string) => { try { return localStorage.getItem(key); } catch { return null; } };
const remember = (value: string) => { try { localStorage.setItem(STORE, value); } catch { /* lasts for the visit */ } };
const debug = read('soundfeel-debug') === '1';

// Whether sound is on: before soundfeel is here, the visitor's choice (stored, or a press on the switch since);
// once it is here, soundfeel's own (`isEnabled`), and `wanted` is never read again.
let wanted = capable && read(STORE) === 'on';
let lib: Soundfeel | null = null;
let loading: Promise<Soundfeel | null> | undefined;
const isOn = () => (lib ? lib.isEnabled() : wanted);
// Switched on by a press before soundfeel arrived: it greets with the on sound when it does.
let greet = false;
// Whether soundfeel has had a press to start its audio in, while on. Only for the switch's off sound: soundfeel
// treats a press on a switch that is on but not started as "start", and an off sound asked for first would start
// the audio itself and so turn that press into "off".
let started = false;

const load = () => (loading ??= import('soundfeel/core').then((m) => {
  m.init({ enabled: wanted, remember: false, key: KEY, material: MATERIAL, allow: () => capable && inGallery(), debug });
  for (const [name, { from, ...over }] of Object.entries(DEFINED)) {
    const { recipe, defaults } = m.recipeOf(from)!;
    m.define(name, { ...recipe, ...over }, defaults);
  }
  lib = m;
  // Fetched because of a press on the switch: the browser still counts that press, so audio starts now.
  if (wanted) m.setEnabled(true);
  if (greet) {
    greet = false;
    // Only while the browser still counts the press that switched sound on can audio start (a slow fetch can
    // outlast it). If it could not, the next press on the switch starts it (soundfeel takes a press on a switch
    // that is on but not started as "start"), and that press greets instead.
    if (navigator.userActivation?.isActive ?? true) {
      started = true;
      play('soundOn', TABLE.soundOn());
    }
  }
  return m;
}, () => {
  loading = undefined; // no sound code, no sound: a later press tries again
  // and the switch says so: shown on (a press, or on from an earlier visit), it goes back to off. The stored
  // choice is kept, so a failed fetch (offline for a moment) does not undo it for later visits.
  wanted = false;
  greet = false;
  show();
  return null;
}));
if (wanted) void load();
// Otherwise it is fetched as the pointer or focus reaches the switch: soundfeel can start audio only while the
// browser still counts the press that switched sound on (about 5 s in Chromium), so it should be here by then.
const intent = (e: Event) => {
  if (!lib && !loading && capable && e.target instanceof Element && e.target.closest('[data-sound-toggle]')) void load();
};
for (const type of ['pointerover', 'focusin']) listen(document, type, intent, { passive: true });

/** Plays one entry of the table, unless sound is off or a song or the BQST player is playing (`always`: even then).
 *  False when it was not asked for. soundfeel can still skip it (audio not started, the visitor away) and logs so. */
function play(event: string, sound: Sound | null, { always = false } = {}): boolean {
  if (!sound || !lib || !lib.isEnabled() || !inGallery() || (!always && root.querySelector(PLAYING))) return false;
  const [name, options] = sound;
  if (debug) console.info('[gallery-sound]', event, name, JSON.stringify(options));
  lib.play(name, options as PlayOptions);
  return true;
}

// ---- the switch ----
// Before soundfeel is here, a press on the switch can only mean "on": stored, shown, and soundfeel fetched (it starts
// on arrival, inside the same press). Once here soundfeel decides; this only adds the on and off sounds (the switch
// itself is silent in soundfeel) and mirrors soundfeel's state into `sw-sound`.
const show = () => {
  for (const b of document.querySelectorAll('[data-sound-toggle]')) {
    // only when it differs: an unchanged write is still a mutation, and the observer below would answer it
    if (b.getAttribute('aria-pressed') !== String(wanted)) b.setAttribute('aria-pressed', String(wanted));
  }
};
if (wanted) show();
let written = wanted; // what was last stored: only a real change is written, so an untouched choice stays unset
new MutationObserver((records) => {
  if (!lib || !inGallery() || !records.some((r) => (r.target as Element).matches('[data-sound-toggle]'))) return;
  const now = lib.isEnabled();
  if (now === written) return;
  written = now;
  remember(now ? 'on' : 'off');
}).observe(root, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
// Window, capture: before soundfeel's own handler (on document) turns sound off, while the off sound can still play.
listen(window, 'click', (e) => {
  if (!capable || !(e.target instanceof Element) || !e.target.closest('[data-sound-toggle]')) return;
  if (!lib) {
    if (!wanted) greet = true;
    wanted = true;
    remember('on');
    written = true;
    show();
    void load();
    return;
  }
  const was = lib.isEnabled();
  if (was && started) play('soundOff', TABLE.soundOff());
  // After soundfeel's own handler: sound now on means this press switched it on, or started audio that was on
  // but could not start before (was && !started); either way it is greeted.
  setTimeout(() => {
    if (!lib?.isEnabled() || (was && started)) return;
    started = true;
    play('soundOn', TABLE.soundOn());
  });
}, true);
for (const type of ['pointerdown', 'keydown', 'click']) {
  listen(window, type, (e) => {
    if (lib?.isEnabled() && !(e.target instanceof Element && e.target.closest('[data-sound-toggle]'))) started = true;
  }, true);
}

// ---- hover: one detent as a mouse arrives on something that can be pressed ----
// Mouse only. Never while the page scrolls or for 300 ms after; never for an element that came under a still
// pointer (only a pointerover that itself came with the mouse moving counts, and the mouse's first event only says
// where it is); at most one in 90 ms; on entering only (coming off a pill onto the row it lies in is leaving).
let over: Element | null = null;
let scrolled = -1e9;
let hovered = -1e9;
let at = { x: NaN, y: NaN };
const moved = (e: PointerEvent) => {
  if (e.pointerType !== 'mouse' || (e.screenX === at.x && e.screenY === at.y)) return false;
  at = { x: e.screenX, y: e.screenY };
  return true;
};
const hoverOf = (target: Element): [Element | null, boolean | null] => {
  if (target.closest(QUIET)) return [null, null];
  for (const [selector, small] of HOVER_TIERS) {
    const el = target.closest(selector);
    if (el) return [el, small];
  }
  return [null, null];
};
if (capable) {
  listen(document, 'pointermove', moved, { capture: true, passive: true });
  listen(document, 'pointerover', (e) => {
    const known = !Number.isNaN(at.x);
    const fresh = moved(e) && known; // boundary events come before the pointermove of the same movement
    const [now, small] = e.target instanceof Element ? hoverOf(e.target) : [null, null];
    const leaving = !!over && !!now?.contains(over);
    if (now && small !== null && now !== over && !leaving && fresh && e.pointerType === 'mouse'
      && e.timeStamp - scrolled > TIMING.scrollQuiet && e.timeStamp - hovered >= TIMING.hoverEvery
      && play('hover', TABLE.hover(small))) hovered = e.timeStamp;
    over = now;
  });
}

// ---- scrolling: the end of a page that scrolls ----
// Once each time the end is reached; not on home or music, whose scroll steps through stops (home's have their own
// sound; music's last stop is a song chosen, not an end).
let ended = false;
const left = () => root.scrollHeight - innerHeight - scrollY;
listen(window, 'scroll', (e) => {
  scrolled = e.timeStamp;
  if (e.target !== document || root.dataset.page === 'home' || root.dataset.page === 'music') return;
  const rest = left();
  if (rest > 200) ended = false;
  else if (rest < 2 && !ended) {
    ended = true;
    play('end', TABLE.end());
  }
}, { passive: true, capture: true });

// ---- presses ----
const trim = (path: string) => path.replace(/\/+$/, '') || '/';
/** Where a link the router will follow leads, if to another gallery page. */
function leads(a: HTMLAnchorElement): Go | null {
  if ((a.target && a.target !== '_self') || a.hasAttribute('download') || a.hasAttribute('data-astro-reload')) return null;
  const to = new URL(a.href, location.href);
  const path = trim(to.pathname);
  if (to.origin !== location.origin || path === trim(location.pathname)) return null;
  if (CHORDS[path]) return { section: path };
  return path.startsWith('/gallery/projects/') ? { article: true, turn: turnOf(path) } : null;
}
/** From a write-up, a link to its previous or next one: the blocks at its end say which (previous first, next
 *  last; the small links under the contents go to the same two). */
function turnOf(path: string): 'next' | 'prev' | undefined {
  if (root.dataset.page !== 'article') return undefined;
  for (const end of document.querySelectorAll<HTMLAnchorElement>('.pp-ends .pp-end')) {
    if (trim(new URL(end.href).pathname) === path) return end === end.parentElement?.lastElementChild ? 'next' : 'prev';
  }
  return undefined;
}

type Hit = { event: string; sound: Sound | null; feel: boolean };
const CONTROL = 'a[href], button, [role="button"], [data-step]';
/** What pressing `t` is, or null for what is silent or sounds elsewhere: the switch (above), a copy button and a
 *  picture that opens (their results sound), the silent list. `feel`: the feel of pressing, at button-down. */
function pressOf(t: Element | null): Hit | null {
  if (!t || t.closest(':disabled') || t.closest(QUIET) || t.matches(`[data-sound-toggle], .copy-line-btn, .pp-zoom, ${NO_PRESS}`)) return null;
  if (t.matches('.themes button')) {
    const b = t as HTMLElement;
    return { event: 'palette', sound: TABLE.palette(b.dataset.palette ?? '', b.getAttribute('aria-pressed') === 'true'), feel: false };
  }
  if (t.matches('.pj-filters a')) {
    return { event: 'filter', sound: TABLE.filter(t.getAttribute('href') === '#all', t.hasAttribute('aria-current')), feel: true };
  }
  if (t.matches('.pp-toc a')) return { event: 'toc', sound: TABLE.toc(), feel: true };
  if (t.matches('[data-step]')) return { event: 'step', sound: TABLE.step(Number((t as HTMLElement).dataset.step) > 0), feel: true };
  if (t instanceof HTMLAnchorElement) {
    const go = leads(t);
    if (go) return { event: 'down', sound: TABLE.down(go), feel: true };
    if (t.target === '_blank' || new URL(t.href, location.href).origin !== location.origin) return { event: 'out', sound: TABLE.out(), feel: true };
  }
  if (t.matches('.pp-prose button')) {
    const i = [...(t.parentElement?.children ?? [])].filter((b): b is Element => b.matches('button')).indexOf(t);
    return { event: 'control', sound: TABLE.control(i), feel: true };
  }
  return { event: 'press', sound: TABLE.press(), feel: true };
}
// The control that sounded as its button went down, so its click (or a held key's repeated clicks) does not sound
// again; forgotten at the next press or key. A press dragged off before the release has made its sound, as a real
// button does.
let felt: Element | null = null;
const feel = (t: Element | null) => {
  const hit = pressOf(t);
  if (hit?.feel && play(hit.event, hit.sound)) felt = t;
};
const modified = (e: MouseEvent | KeyboardEvent) => e.ctrlKey || e.metaKey || e.shiftKey || e.altKey;
if (capable) {
  // Touch is left to the click: a finger going down is also how a scroll begins (and touch devices have no sound).
  listen(document, 'pointerdown', (e) => {
    felt = null;
    if (e.button !== 0 || e.pointerType === 'touch' || modified(e) || !(e.target instanceof Element)) return;
    feel(e.target.closest(CONTROL));
  }, true);
  listen(document, 'keydown', (e) => {
    if (e.repeat) return;
    felt = null;
    if ((e.key !== 'Enter' && e.key !== ' ') || modified(e) || !(e.target instanceof Element)) return;
    const t = e.target.closest(CONTROL);
    if (t && !(e.key === ' ' && t.matches('a'))) feel(t); // Space does not follow a link
  }, true);
  // In the capture phase, so a control still shows the state it had before this press (the palette's pressed cell).
  listen(document, 'click', (e) => {
    if (modified(e) || !(e.target instanceof Element)) return;
    const t = e.target.closest(CONTROL);
    const hit = pressOf(t);
    if (hit && t !== felt) play(hit.event, hit.sound);
  }, true);
}

// ---- going to another page: the chord or bloom, 100 ms after the release, and not before the page has come ----
// The router sends before-preparation inside the link's click (the release; for Enter, the key), and
// after-preparation once it holds the new page, just before it starts the change. A prefetched page is held at
// once, so the chord comes at 100 ms. One that must be fetched (a tab left open until the prefetch went stale, a
// slow link) would otherwise sound long before anything moved, so the chord waits for it. Only for a link
// pressed: not Back or Forward, and not a modified or middle click (the router leaves those to the browser). It
// plays even if a song was playing on the page left (the song stops with that page).
let going: { go: Go; from: number } | null = null;
listen(document, 'astro:before-preparation', (e) => {
  const { sourceElement, navigationType } = e as Event & { sourceElement?: Element; navigationType?: string };
  const a = sourceElement?.closest<HTMLAnchorElement>('a[href]');
  const go = navigationType !== 'traverse' && a ? leads(a) : null;
  going = go && isOn() ? { go, from: performance.now() } : null;
});
listen(document, 'astro:after-preparation', () => {
  if (!going) return;
  const { go, from } = going;
  going = null;
  setTimeout(() => play('arrive', TABLE.arrive(go), { always: true }), Math.max(0, TIMING.arrive - (performance.now() - from)));
});

// ---- home: a change of stop is a pair, a tick at once and the stop's strike 160 ms later ----
// A pair once begun always finishes, and there is one in 250 ms at most (held keys, a long flick). The gap is a
// timer: soundfeel's play() takes no start time.
let paired = -1e9;
listen(document, 'gl:stop', (e) => {
  const { forward, opens } = (e as CustomEvent<{ forward: boolean; opens: boolean }>).detail;
  const now = performance.now();
  if (!isOn() || now - paired < TIMING.pairEvery) return;
  paired = now;
  play('depart', TABLE.depart());
  setTimeout(() => play('stop', TABLE.stop(forward, opens)), TIMING.pair);
});

// ---- results ----
listen(document, 'sw-copied', (e) => play('copied', TABLE.copied((e as CustomEvent<{ ok: boolean }>).detail.ok)));
// gl:error comes from the page: the write-up's widgets send it when the BQST player's takes fail to load
// (scripts/article-widgets.ts, initGalleryWidgets), once per failure.
listen(document, 'gl:error', () => play('error', TABLE.error()));
// A widget's slider: one tick in 90 ms at most, however fast it is dragged.
let slid = -1e9;
listen(document, 'input', (e) => {
  const r = e.target;
  if (!(r instanceof HTMLInputElement) || !r.matches('.pp-prose input[type="range"]') || r.closest(QUIET) || e.timeStamp - slid < TIMING.slideEvery) return;
  const low = Number(r.min) || 0;
  const high = r.max === '' ? 100 : Number(r.max);
  if (play('slide', TABLE.slide((Number(r.value) - low) / (high - low || 1)))) slid = e.timeStamp;
}, true);
// A picture opening large or closing, and a glossary note shown or put away by a key, are read off the page around
// the press or key that may have changed them (the shared lightbox and glossary say nothing themselves). With the
// mouse a note follows the pointer (its hover is the sound), and a press on a term changes nothing.
const zoomed = () => !!document.querySelector('.gl-lightbox.is-visible');
const noted = () => !!document.querySelector('#gloss-tooltip.is-visible');
for (const type of ['click', 'keydown']) {
  listen(window, type, (e) => {
    const picture = zoomed();
    const note = noted();
    const escape = (e as KeyboardEvent).key === 'Escape';
    setTimeout(() => {
      if (zoomed() !== picture) play('zoom', TABLE.zoom(!picture));
      else if (type === 'keydown' && noted() !== note && (note ? escape : true)) play('gloss', TABLE.gloss(!note));
    });
  }, true);
}

// ---- per page: a fresh page has not reached its end yet (or already has, if it is short) ----
onPage(() => { ended = left() < 2; });
