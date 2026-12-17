// Sound on the classic theme's pages. Off until the visitor turns it on with
// the small switch on every page (markup in SwissLayout) or by pressing an
// element marked `data-sound-on`; the choice is remembered.
// The sound code itself (lib/sound/player) is only downloaded then, and every
// sound is made live from code: there are no audio files.
//
// This script owns the switch and the sounds every page shares: a ratchet
// detent as the pointer arrives on a marked link or button, a click on
// pressing a marked control, and a short sound on going to another page
// (HOVER, PRESS and NAV in data/sound.ts). The home page adds
// its own sounds on top in home-sound.ts, through `sound()` below.
//
// Unlike the page scripts, this one lives for the whole visit: the router
// keeps the window across pages, and a sound must be able to play through a
// page change. So its listeners are added once and never removed.
import { HOVER, NAV, PRESS } from '../../data/sound';

type Player = typeof import('../../lib/sound/player');

const STORE = 'sw-sound';
// No sound at all on touch devices (Rohan's call): most of it answers a hovering pointer, which a phone does not
// have (the home page's ball now runs on phones too, and stays silent there). The switch is hidden there by the same query in swiss-sound.css, and the home cue reads
// "tap to explore work" instead of "click to explore work".
const capable = !window.matchMedia('(hover: none), (pointer: coarse)').matches;
// Storage can be refused (some privacy settings throw): the choice then just lasts for the visit.
let chose = false; // the switch was pressed this visit (kept here too, in case storage is refused)
const remembered = () => { try { return localStorage.getItem(STORE); } catch { return null; } };
const remember = (value: string) => { try { localStorage.setItem(STORE, value); } catch { /* not kept */ } };
let on = capable && remembered() === 'on';
let player: Player | null = null;
let context: AudioContext | null = null;

// Is the visitor away? A hidden tab always is. A window that has lost focus is only away once nothing has moved
// in it for a few seconds: on a Mac you can scroll and point at a window without focusing it, and treating that as
// away left the page silent until a click (Rohan had to switch sound off and on to get it back).
const IDLE_MS = 4000;
let active = -1e9; // when the pointer last moved, or the page was scrolled or typed in
const away = () => document.hidden || (!document.hasFocus() && performance.now() - active > IDLE_MS);
/** The player, if sound is on, loaded and the visitor is here; otherwise null, so `sound()?.play(...)` is silent. */
export const sound = (): Player | null => (on && !away() ? player : null);
/** Called whenever sound may have become available or unavailable, so a page can start or stop what it holds. */
export const onSoundChange = new Set<() => void>();
// Switching off or leaving also fades what is already ringing (a ripple's reverb lasts two seconds).
let wasAway = away();
const changed = () => {
  wasAway = away();
  if (player) player.setAudible(on && !wasAway);
  // The player is still on its way (or never arrived): nothing can be sounding, so the context just sleeps.
  else if (context && !(on && !wasAway)) void context.suspend();
  onSoundChange.forEach((tell) => tell());
};
document.addEventListener('visibilitychange', changed);
window.addEventListener('focus', changed);
// Without focus, presence is re-checked a little after the last activity (one timer at a time, not one per move).
let idle: ReturnType<typeof setTimeout> | undefined;
const watchIdle = () => {
  // Due just after the last activity turns IDLE_MS old.
  idle ??= setTimeout(() => {
    idle = undefined;
    if (away() !== wasAway) changed();
    if (!document.hasFocus() && !wasAway) watchIdle();
  }, Math.max(0, IDLE_MS - (performance.now() - active)) + 50);
};
// Focus lost: if nothing has moved here lately the visitor is away at once; otherwise once the activity is stale.
window.addEventListener('blur', () => {
  if (away() !== wasAway) changed();
  watchIdle();
});
for (const type of ['pointermove', 'wheel', 'scroll', 'keydown']) {
  window.addEventListener(type, () => {
    active = performance.now();
    if (wasAway && !document.hidden) changed(); // back, by moving in the window
    if (!document.hasFocus()) watchIdle();
  }, { passive: true });
}

// Called from a press or key. The AudioContext is made right here, inside the gesture: browsers only start audio
// from one, and the player arrives by import a moment after it.
const unlock = new AbortController(); // ends the wait for a first press, below
const load = async () => {
  if (!on) return; // switched off since: nothing to start, and the context must stay asleep
  context ??= new AudioContext();
  // Asked for here, still inside the gesture, in case the browser made the context suspended. Later resumes (after
  // a mute) need no gesture once this one has been allowed.
  void context.resume().then(() => { if (context?.state === 'running') unlock.abort(); }, () => {});
  if (!player) {
    let loaded: Player;
    try { loaded = await import('../../lib/sound/player'); }
    catch { void context.suspend(); return; } // no player, no sound: a later press tries again
    loaded.useContext(context);
    player = loaded;
  }
  // The visitor may have switched off, left or come back while the player was loading (see `changed`).
  if (on && !away()) void context.resume();
  changed();
};
// Sound left on from an earlier visit cannot start by itself: browsers keep a page silent until the visitor first
// presses, taps or types (scrolling does not count). So the sound code is fetched straight away, to be ready, and
// each of these tries to start it until one succeeds (then they are all dropped). 'click' and 'touchend' are
// there because on a touch screen a touch only counts once it ends.
if (on) {
  void import('../../lib/sound/player');
  const start = (e: Event) => {
    // Not a press on the switch: its own click handler starts the sound then (see wireSwitch). Were this to start
    // it first, that handler could not tell the press that woke the sound from one meant to switch it off.
    if (e.target instanceof Element && e.target.closest('.sw-sound')) return;
    void load();
  };
  for (const type of ['pointerdown', 'touchend', 'click', 'keydown']) window.addEventListener(type, start, { signal: unlock.signal });
}

// ---- The switch: wired again on every page, since the body is replaced on navigation. ----
// Its name stays "sound" with a pressed state (set in the markup), so a screen reader says "sound, toggle button,
// pressed" and not a label that could be read as either the state or the action.
const show = () => {
  const button = document.querySelector('.sw-sound');
  if (!button) return;
  button.querySelector('span')!.textContent = on ? 'sound on' : 'sound off';
  button.setAttribute('aria-pressed', String(on));
};
function wireSwitch() {
  show();
  document.querySelector('.sw-sound')?.addEventListener('click', () => {
    // Sound was left on but has not started yet (browsers wait for a first press, and this is it): start it and
    // leave it on. Without this, pressing the silent "sound on" switch turned it off, and it took a second press
    // to hear anything. No timing involved: once the sound has started, every press toggles.
    if (on && !context) { void load(); return; }
    on = !on;
    remember(on ? 'on' : 'off');
    chose = true;
    show();
    if (on) void load();
    else changed();
  });
}
document.addEventListener('astro:page-load', wireSwitch);

// An element marked `data-sound-on` (the home page's "click to explore work" cue) switches sound on as it is
// pressed: the press is the one a browser needs before it will play anything. Only for a visitor who has never
// chosen: one who switched sound off keeps it off.
document.addEventListener('click', (e) => {
  if (!capable || on || chose || remembered() !== null) return;
  if (!(e.target instanceof Element) || !e.target.closest('[data-sound-on]')) return;
  on = true;
  remember('on');
  show();
  void load();
});

// ---- Hover: one detent as the pointer arrives on an element marked data-detent (see HOVER in data/sound.ts). ----
let over: Element | null = null;
let scrolled = -1e9; // when the page last scrolled
window.addEventListener('scroll', (e) => { scrolled = e.timeStamp; }, { passive: true });
document.addEventListener('pointerover', (e) => {
  const now = (e.target as Element).closest?.<HTMLElement>('[data-detent]') ?? null;
  // Not while scrolling: the page moving under a still pointer also "arrives" on things, and plain scrolling is silent.
  // And not over a playing song (music.ts marks its row): only going to another page sounds then.
  const songPlaying = !!document.querySelector('.sw-track.is-playing');
  if (now && now !== over && !songPlaying && e.pointerType === 'mouse' && e.timeStamp - scrolled > 300) {
    const pitch = now.dataset.detent === 'small' ? HOVER.smallPitch : 1;
    sound()?.playRapid('detent', { ...HOVER.feel, size: HOVER.feel.size * pitch });
  }
  over = now;
});

// ---- Pressing an element marked data-press (see PRESS in data/sound.ts). ----
// In the capture phase, so a filter still shows the state it had before this press: filters.ts changes it as the
// click bubbles, and the already chosen filter must stay silent.
document.addEventListener('click', (e) => {
  const el = (e.target as Element).closest?.<HTMLElement>('[data-press]');
  if (!el) return;
  if (el.dataset.press === 'notch') sound()?.play('notch', PRESS.notch);
  else if (el.getAttribute('aria-pressed') !== 'true') sound()?.play('rocker', el.dataset.filter === 'all' ? PRESS.rockerOff : PRESS.rockerOn);
}, true);

// ---- Going to another page (what plays is NAV in data/sound.ts). ----
// The router keeps this window across pages, so a sound started here plays on through the swap.
document.addEventListener('astro:before-preparation', (e) => {
  const { from, to, sourceElement } = e as Event & { from: URL; to: URL; sourceElement?: Element };
  if (to.pathname === from.pathname) return;
  const marked = sourceElement?.closest<HTMLElement>('[data-sound]')?.dataset.sound;
  const { low, high, seconds, level } = NAV.glide;
  if (marked === 'lift') sound()?.playGlide(low, high, seconds, level);
  else if (marked === 'settle') sound()?.playGlide(high, low, seconds, level);
  else {
    const path = to.pathname.replace(/(.)\/$/, '$1');
    const chord = NAV.sections[path];
    if (chord) sound()?.playFold(chord, NAV.fold.seconds, NAV.fold.level);
    else if (path.startsWith('/projects/')) sound()?.playBloom(NAV.sections['/projects'], NAV.bloom.seconds, NAV.bloom.level);
  }
});
