// Sound on the classic theme's pages. Off until the visitor turns it on with the small switch on every page (markup
// in SwissLayout) or by pressing an element marked `data-sound-on`; the choice is remembered. Every sound is made
// live from code by soundfeel (npm), and soundfeel is only downloaded when sound is on or the visitor reaches for
// the switch, so it costs nobody else anything. What plays, and how, is in data/soundfeel.ts; this script says when.
//
// The site loads `soundfeel/core` (plus the one catalogue family it uses) and not `soundfeel/auto`, so there is no
// automatic mode and none of its code is downloaded: what sounds is marked in the site's markup, and this script
// keeps the site's own restraint (no hover while scrolling or over a playing song, none for a page drawn under a
// still pointer, nothing on touch devices). soundfeel owns the rest, and the state that goes with it: whether sound
// is on and started (it runs the switch once it is here), waiting for the first press, going quiet while the
// visitor is away, the limiter, turning down fast repeats. The site keeps no copy of that state; the variables
// below are its own bookkeeping of the visitor's input, each with a reason.
//
// - hover: one detent as a mouse pointer arrives on an element marked `data-detent` (`"small"`: higher).
// - press: `data-press="notch"` (article contents) and `data-press="rocker"` (project filters); the menu and the
//   contents disclosure opening and closing; a copied command; the résumé download.
// - page change: a fold on the section's chord, a bloom opening an article, a lift or settle for next/previous,
//   with a tap struck as the press goes down on a section link or project card (see "The strike" below).
// The home page adds its own sounds in home-sound.ts, through `playRole` and `soundfeel()`.
//
// Unlike the page scripts, this one lives for the whole visit: the router keeps the window across pages, and a
// sound must be able to play through a page change. So its listeners are added once and never removed.
import type { PlayOptions } from 'soundfeel/core'; // types only: soundfeel itself is imported below, once sound is on
import { KEY, MATERIAL, ROLES, SECTIONS, SMALL_PITCH, type RoleName } from '../../data/soundfeel';

type Soundfeel = typeof import('soundfeel/core');

const STORE = 'sw-sound';
// No sound at all on touch devices (Rohan's call): most of it answers a hovering pointer, which a phone does not
// have. The switch is hidden there by the same query in swiss-sound.css, and the home cue reads "tap to explore
// work" instead of "click to explore work".
const capable = !window.matchMedia('(hover: none), (pointer: coarse)').matches;
// Storage can be refused (some privacy settings throw): the choice then just lasts for the visit.
// `chose`: the visitor pressed the switch this visit, so the cue must not switch sound on for them. The site's own
// rule about the visitor, not soundfeel state; kept here too in case storage is refused.
let chose = false;
const remembered = () => { try { return localStorage.getItem(STORE); } catch { return null; } };
const remember = (value: string) => { try { localStorage.setItem(STORE, value); } catch { /* not kept */ } };
// soundfeel's debug log names every sound played or skipped in the console (the e2e sound tests read it).
const debug = (() => { try { return localStorage.getItem('soundfeel-debug') === '1'; } catch { return false; } })();
// Whether sound is on. Before soundfeel is here that is the visitor's choice (stored, or a press since); once it is
// here soundfeel owns it (`isEnabled`) and `wanted` is never read again.
let wanted = capable && remembered() === 'on';
const isOn = () => (lib ? lib.isEnabled() : wanted);

let lib: Soundfeel | null = null;
let loading: Promise<Soundfeel | null> | undefined;
/** soundfeel, once sound has been switched on and it has arrived; null before. */
export const soundfeel = (): Soundfeel | null => lib;
/** Called once soundfeel arrives, so a page can start what it holds (the home page's pads). */
export const onLoaded = new Set<() => void>();
const load = () => loading ??= Promise.all([import('soundfeel/core'), import('soundfeel/more/system')]).then(([m]) => {
  m.init({ enabled: wanted, remember: false, key: KEY, material: MATERIAL, allow: () => capable, debug });
  lib = m;
  // Started from a press (the switch, the cue), the import arrives while the browser still counts that press, so
  // switching on here starts the audio at once; otherwise soundfeel starts it at the visitor's next press.
  if (wanted) m.setEnabled(true);
  playPending();
  onLoaded.forEach((tell) => tell());
  return m;
}, () => {
  loading = undefined; // no sound code, no sound: a later press tries again
  return null;
});
// Sound left on from an earlier visit is fetched straight away, to be ready for the first press.
if (wanted) void load();
// Otherwise it is fetched on a clear sign of intent, as the pointer or focus reaches the switch (or, for a visitor
// who has never chosen, the cue that switches sound on): soundfeel can only start its audio while the browser still
// counts the press that switched sound on (about five seconds in Chromium), so the import should already be done by
// the time of the press. On a connection slow enough to miss that window, the visitor's next press starts it.
const intent = (e: Event) => {
  if (lib || loading || !capable || !(e.target instanceof Element)) return;
  if (e.target.closest('.sw-sound') || (e.target.closest('[data-sound-on]') && !chose && remembered() === null)) void load();
};
for (const type of ['pointerover', 'focusin', 'touchstart']) document.addEventListener(type, intent, { passive: true });

/**
 * Plays a role (data/soundfeel.ts). `context` is what the site knows about this moment (off, a chord, a note, the
 * small pitch); the role's own dials go on top, and pitch multiplies. Returns false when it certainly did not play
 * (soundfeel not arrived yet, or sound off). soundfeel does not say whether it sounded and can still skip it (audio
 * not started, the visitor away), so a true is only trusted where that cannot happen: the strike at a mouse
 * pointerdown, which is itself the press that starts audio.
 */
export function playRole(name: RoleName, context: PlayOptions = {}): boolean {
  if (!lib || !lib.isEnabled()) return false;
  const { sound, options } = ROLES[name] as { sound: string; options: PlayOptions };
  const o: PlayOptions = { ...context, ...options };
  if (context.pitch !== undefined && options.pitch !== undefined) o.pitch = context.pitch * options.pitch;
  lib.play(sound, o);
  return true;
}

// ---- A press made while soundfeel is still on its way. ----
// Its sounds (the tap, then the page change's tonal sound) wait and play when soundfeel arrives, in order, if that is
// within PRESS_LATE_MS of the press: about the fold's own length, so they still land with the page change they
// answer; any later they would sound like a stray, and the press is left silent. One press at most: a newer press,
// switching sound off, or the cutoff drops it. Hover and the home page's scroll sounds are not kept (a late hover
// sound is worse than none).
const PRESS_LATE_MS = 250;
let pending: { at: number; plays: Array<[RoleName, PlayOptions]> } | null = null;
/** Plays a press's sound now, or keeps it for soundfeel's arrival; false if it will not play. */
function playPress(name: RoleName, context: PlayOptions = {}): boolean {
  if (lib) return playRole(name, context);
  if (!wanted || !loading) return false;
  (pending ??= { at: performance.now(), plays: [] }).plays.push([name, context]);
  return true;
}
function playPending(): void {
  const press = pending;
  pending = null;
  if (!press) return;
  if (lib?.isEnabled() && performance.now() - press.at <= PRESS_LATE_MS) press.plays.forEach(([name, context]) => playRole(name, context));
  else struckLink = null; // its tap never played: the page change, if it is still to come, plays one with it
}

// ---- The switch. ----
// Its name stays "sound" with a pressed state (set in the markup), so a screen reader says "sound, toggle button,
// pressed" and not a label that could be read as either the state or the action.
// Once soundfeel is here it owns the switch (`data-sound-toggle` in the markup): a press starts sound that is on but
// not yet started (browsers keep a page silent until a first press; pressing a silent "sound on" switch used to turn
// it off), and otherwise flips it; it sets `aria-pressed` on every switch. The site only mirrors that into its label
// and its stored choice (`sw-sound`; soundfeel runs with `remember: false`). Before soundfeel is here a press on the
// switch can only mean "on": it stores the choice and fetches soundfeel, which starts on arrival.
const show = () => {
  for (const button of document.querySelectorAll('.sw-sound')) {
    button.querySelector('span')!.textContent = isOn() ? 'sound on' : 'sound off';
    // Only when it differs: writing it, even unchanged, is a mutation, and the observer below would answer it.
    if (button.getAttribute('aria-pressed') !== String(isOn())) button.setAttribute('aria-pressed', String(isOn()));
  }
};
let written = wanted; // what was last stored, so only a real change is written (an untouched choice stays unset)
const mirror = () => {
  const now = isOn();
  if (now !== written) {
    written = now;
    remember(now ? 'on' : 'off');
  }
  show();
};
new MutationObserver((records) => {
  if (lib && records.some((r) => (r.target as Element).matches('.sw-sound'))) mirror();
}).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['aria-pressed'] });
document.addEventListener('astro:page-load', show);
const switchOn = () => {
  if (lib) return lib.setEnabled(true); // mirrored from aria-pressed
  wanted = true;
  remember('on');
  written = true;
  show();
  void load();
};
document.addEventListener('click', (e) => {
  if (!(e.target instanceof Element) || !e.target.closest('.sw-sound')) return;
  chose = true;
  if (!lib) switchOn(); // once soundfeel is here, its own handler decides
}, true);

// An element marked `data-sound-on` (the home page's "click to explore work" cue) switches sound on as it is
// pressed: the press is the one a browser needs before it will play anything. Only for a visitor who has never
// chosen: one who switched sound off keeps it off.
document.addEventListener('click', (e) => {
  if (!capable || isOn() || chose || remembered() !== null) return;
  if (!(e.target instanceof Element) || !e.target.closest('[data-sound-on]')) return;
  switchOn();
});

// ---- Hover: one detent as the pointer arrives on an element marked data-detent. ----
let over: Element | null = null;
let scrolled = -1e9; // when the page last scrolled
window.addEventListener('scroll', (e) => { scrolled = e.timeStamp; }, { passive: true });
// A hover needs the visitor to have moved the mouse since the page last changed by itself: after a page change, the
// new page's link drawn under a pointer that has not moved is silent (Rohan: the menu link he had just clicked
// sounded again once the page arrived). Moving is the mouse's coordinates changing; the browser reports the
// pointer over new content with the old ones. A change is any element added to the page (the router's swap,
// anything else drawn in). soundfeel's automatic mode (not loaded here) has the same rule but sounds such an element
// on the first movement; the site counts it as already under the pointer, so it sounds only once the pointer leaves and comes
// back (or moves onto another link).
let movedAt = -1e9; // when the mouse last moved
let changedAt = -1e9; // when an element was last added to the page
let at = { x: NaN, y: NaN };
const moved = (e: PointerEvent) => {
  if (e.pointerType !== 'mouse' || (e.screenX === at.x && e.screenY === at.y)) return;
  at = { x: e.screenX, y: e.screenY };
  movedAt = e.timeStamp;
};
document.addEventListener('pointermove', moved, { capture: true, passive: true });
new MutationObserver((records) => {
  if (records.some((r) => [...r.addedNodes].some((n) => n instanceof Element))) changedAt = performance.now();
}).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('pointerover', (e) => {
  moved(e); // boundary events come before the pointermove of the same movement
  const now = (e.target as Element).closest?.<HTMLElement>('[data-detent]') ?? null;
  // Not while scrolling: the page moving under a still pointer also "arrives" on things, and plain scrolling is silent.
  // And not over a playing song (music.ts marks its row): only going to another page sounds then.
  const songPlaying = !!document.querySelector('.sw-track.is-playing');
  if (now && now !== over && !songPlaying && e.pointerType === 'mouse' && e.timeStamp - scrolled > 300 && movedAt > changedAt) {
    playRole('hover', now.dataset.detent === 'small' ? { pitch: SMALL_PITCH } : {});
  }
  over = now;
});

// ---- Pressing an element marked data-press. ----
// In the capture phase, so a filter still shows the state it had before this press: filters.ts changes it as the
// click bubbles, and the already chosen filter must stay silent.
document.addEventListener('click', (e) => {
  const el = (e.target as Element).closest?.<HTMLElement>('[data-press]');
  if (!el) return;
  if (el.dataset.press === 'notch') playRole('contents');
  else if (el.getAttribute('aria-pressed') !== 'true') playRole('filter', { off: el.dataset.filter === 'all' });
}, true);

// ---- Things opening and closing, a copy, a download. ----
// The narrow-window menu and the article's contents disclosure (both shown only in narrow windows): sounded on the
// visitor's own press (or Escape for the menu), read before the page's handlers change the state. Closing because
// a link inside was followed is left silent: the link's own sound (page change) answers that. A press on the
// download link is heard because a download does not leave the page.
document.addEventListener('click', (e) => {
  const target = e.target as Element;
  const menu = target.closest?.('.sw-menu-toggle');
  if (menu) return playRole('disclosure', { off: menu.getAttribute('aria-expanded') === 'true' });
  const summary = target.closest?.('.sw-mobile-sections > summary');
  if (summary) return playRole('disclosure', { off: (summary.parentElement as HTMLDetailsElement).open });
  if (target.closest?.('a[download]')) playRole('download');
}, true);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.querySelector('.sw-menu-toggle[aria-expanded="true"]')) playRole('disclosure', { off: true });
}, true);
// lib/chrome/copy-lines.ts (shared with transit, which has no sound) reports each copy by an event.
document.addEventListener('sw-copied', (e) => playRole((e as CustomEvent<{ ok: boolean }>).detail.ok ? 'copy' : 'copyError'));

// ---- Going to another page. ----
// The router keeps this window across pages, so a sound started here plays on through the swap.
const CARD = 'a.swiss-card, .sw-home-row-name a';
const trim = (path: string) => path.replace(/(.)\/$/, '$1');
document.addEventListener('astro:before-preparation', (e) => {
  const { from, to, sourceElement } = e as Event & { from: URL; to: URL; sourceElement?: Element };
  if (to.pathname === from.pathname) return;
  const marked = sourceElement?.closest<HTMLElement>('[data-sound]')?.dataset.sound;
  if (marked === 'lift') return void playPress('next');
  if (marked === 'settle') return void playPress('previous');
  const path = trim(to.pathname);
  const link = sourceElement?.closest('a') ?? null;
  if (SECTIONS[path]) {
    strikeUnlessStruck(link);
    playPress('section', { chord: SECTIONS[path] });
  } else if (path.startsWith('/projects/')) {
    strikeUnlessStruck(link?.matches(CARD) ? link : null);
    playPress('article', { chord: SECTIONS['/projects'] });
  }
});

// ---- The strike: a tap as the press goes down on a project card or a section link. ----
// soundfeel's fold starts quiet (since 0.3.0 it has no pluck of its own), so a press answered only by it felt late.
// Rohan compared options by ear and chose a tap struck as the button goes down (pointerdown), so a held press is
// heard at once, with the tonal sound (fold or bloom) following when the router starts the page change, on release.
// Only a press the router will follow to another page strikes there: the primary button of a mouse, no
// modifier key (those open a new tab or window), on a same-origin link without `target`, `download`,
// `data-astro-reload` or `data-sound`, to a page other than this one. A press dragged off the link and released
// elsewhere is a tap alone. Where no pointerdown struck (Enter on a focused link; a touch, which may turn into a
// scroll; a pen, whose pointerdown comes before the browser counts it as a press, so soundfeel could not start audio
// for it), the tap and the tonal sound play together in `astro:before-preparation`, which
// the router dispatches synchronously inside the link's click. Never two taps for one press: the link struck at
// pointerdown is remembered until its page change, the next pointerdown, or any key press.
let struckLink: Element | null = null;
function strikeUnlessStruck(link: Element | null): void {
  const already = link !== null && link === struckLink;
  struckLink = null;
  if (link && !already) playPress('strike');
}
// A press is remembered as struck only if its tap played or is waiting to (playPress); if a waiting tap is dropped,
// playPending forgets the press, so the page change plays a tap with its tonal sound.
function strikes(link: HTMLAnchorElement): boolean {
  if (link.target && link.target !== '_self') return false;
  if (link.hasAttribute('download') || link.hasAttribute('data-astro-reload') || link.closest('[data-sound]')) return false;
  const url = new URL(link.href, location.href);
  const path = trim(url.pathname);
  if (url.origin !== location.origin || path === trim(location.pathname)) return false;
  return (link.matches(CARD) && path.startsWith('/projects/')) || !!SECTIONS[path];
}
// Whether the primary button is held. A key press is its own press (Enter on a link), so it clears what an earlier
// pointer press left (an abandoned press must not silence a later Enter), but not while that press is still held:
// a Shift tapped mid-press would otherwise make its release tap again. Enter and Space clear it even then, since
// they activate something themselves. Released outside the window, leaving it or hiding the tab also counts as up.
let held = false;
window.addEventListener('pointerup', (e) => { if (e.button === 0) held = false; }, true);
window.addEventListener('pointercancel', () => { held = false; }, true);
window.addEventListener('blur', () => { held = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) held = false; });
document.addEventListener('pointerdown', (e) => {
  if (e.button === 0) held = true;
  struckLink = null;
  pending = null; // a newer press: whatever an earlier one left waiting is dropped
  if (e.button !== 0 || e.pointerType !== 'mouse' || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const link = (e.target as Element).closest?.<HTMLAnchorElement>('a[href]');
  if (!link || !strikes(link)) return;
  if (playPress('strike')) struckLink = link;
}, true);
document.addEventListener('keydown', (e) => {
  if (held && e.key !== 'Enter' && e.key !== ' ') return;
  struckLink = null;
  pending = null;
}, true);
