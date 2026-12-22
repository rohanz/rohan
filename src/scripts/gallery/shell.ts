// The gallery's shell: the menu bar (Bar.astro), the bottom bar's palette switch and theme menu (Foot.astro,
// ThemeMenu.astro), and arrival after a router swap. Styles: styles/gallery/shell.css.
//
// Lifecycle (AGENTS.md, "Gallery theme"): what belongs to a page is attached on astro:page-load and taken off
// on astro:before-swap. The few router listeners below are registered once, for the visit (this module runs
// once). Imported by Bar.astro, which is on every gallery page.
import '../../lib/theme-switch'; // stores the theme preference when a theme link (data-theme-pref) is chosen
import { inGallery } from './here';

const PALETTE_KEY = 'site:galleryPalette';
const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)');

// ---------- the menu bar ----------

const bar = () => document.querySelector<HTMLElement>('.bar');

/** Home's first screen has no menu bar: its own panels are the menu there. */
const barOff = () => root.dataset.page === 'home' && scrollY < innerHeight * 0.5;

function placeBar() {
  const el = bar();
  if (!el) return;
  const off = barOff();
  el.classList.toggle('is-off', off);
  el.inert = off;
}

const trim = (path: string) => path.replace(/\/+$/, '') || '/';

/** The current-page mark: the wordmark on home, a section link on its page, projects on a write-up. The bar
 *  persists across swaps, so this is redone after each. */
function markCurrent() {
  const el = bar();
  if (!el) return;
  const here = trim(location.pathname);
  for (const a of el.querySelectorAll<HTMLAnchorElement>('a[href]')) {
    const to = trim(new URL(a.href).pathname);
    const mark = here === to ? 'page' : to !== '/gallery' && here.startsWith(`${to}/`) ? 'true' : null;
    if (mark) a.setAttribute('aria-current', mark);
    else a.removeAttribute('aria-current');
  }
}

// ---------- the palette switch ----------

/** aria-pressed follows <html data-palette> (the dot already does, in CSS). */
function showPalette() {
  for (const b of document.querySelectorAll<HTMLButtonElement>('.themes button')) {
    b.setAttribute('aria-pressed', String(b.dataset.palette === root.dataset.palette));
  }
}

// ---------- the theme menu ----------

/** Layout.astro's phone test: there transit and blueprint send the visitor to classic, so only classic is offered. */
const phone = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, innerWidth) < 1024;

// ---------- per page ----------

let teardown: Array<() => void> = [];
function on<T extends EventTarget>(target: T, type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions) {
  target.addEventListener(type, fn, opts);
  teardown.push(() => target.removeEventListener(type, fn, opts));
}

/** The skip link moves the focus to <main> without changing the address: a plain #gl-main would replace a hash
 *  the page keeps state in (a projects filter, a home stop) and, on the router, count as a navigation. */
function skipToMain(e: Event) {
  const main = document.getElementById('gl-main');
  if (!main) return;
  e.preventDefault();
  main.tabIndex = -1;
  main.focus({ preventScroll: true });
  main.scrollIntoView();
}

function initPage() {
  if (!inGallery()) return;
  markCurrent();
  const skip = document.querySelector('.gl-skip');
  if (skip) on(skip, 'click', skipToMain);
  placeBar();
  on(window, 'scroll', placeBar, { passive: true });
  on(window, 'resize', placeBar);

  showPalette();
  const cells = document.querySelector<HTMLElement>('.themes');
  if (cells) {
    on(cells, 'click', (e) => {
      const b = (e.target as Element).closest<HTMLButtonElement>('button[data-palette]');
      if (!b) return;
      const name = b.dataset.palette!;
      root.dataset.palette = name;
      try {
        localStorage.setItem(PALETTE_KEY, name);
      } catch {
        // private mode: lasts for this page
      }
      showPalette();
    });
  }

  const pick = document.querySelector<HTMLElement>('.theme-pick');
  if (pick) {
    const box = pick.querySelector<HTMLButtonElement>('.theme-box')!;
    const list = pick.querySelector<HTMLUListElement>('.theme-menu')!;
    if (phone()) for (const li of list.querySelectorAll<HTMLElement>('li[data-theme]:not([data-theme="classic"])')) li.hidden = true;
    const links = [...list.querySelectorAll<HTMLAnchorElement>('li:not([hidden]) a')];
    const open = (yes: boolean) => {
      list.hidden = !yes;
      box.setAttribute('aria-expanded', String(yes));
    };
    on(box, 'click', () => open(box.getAttribute('aria-expanded') !== 'true'));
    // Escape anywhere: Safari does not focus a button on a click, so after opening it with the mouse the focus
    // is not inside the picker (the prototype listened on the picker only, and there Escape did nothing).
    on(document, 'keydown', (e) => {
      if ((e as KeyboardEvent).key !== 'Escape' || list.hidden) return;
      open(false);
      box.focus();
    });
    on(pick, 'keydown', (ev) => {
      const e = ev as KeyboardEvent;
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      open(true);
      // from the box: the first link (down) or the last (up); in the list: the next or previous, round
      const at = links.indexOf(document.activeElement as HTMLAnchorElement);
      const step = e.key === 'ArrowDown' ? 1 : -1;
      links[at < 0 ? (step > 0 ? 0 : links.length - 1) : (at + step + links.length) % links.length]?.focus();
    });
    // closed by a press anywhere else, and when the focus leaves it (Tab out)
    on(document, 'pointerdown', (e) => {
      if (!pick.contains(e.target as Node)) open(false);
    });
    on(pick, 'focusout', (e) => {
      if (!pick.contains((e as FocusEvent).relatedTarget as Node | null)) open(false);
    });
    on(list, 'click', (e) => {
      if ((e.target as Element).closest('a')) open(false);
    });
  }
}

function cleanPage() {
  for (const off of teardown) off();
  teardown = [];
  clearTimeout(turning);
  bar()?.classList.remove('is-turning', 'still');
}

// ---------- router events, for the visit ----------

let turning: ReturnType<typeof setTimeout> | undefined;

document.addEventListener('astro:page-load', initPage);
document.addEventListener('astro:before-swap', cleanPage);

// On Back and Forward the router puts the page's scroll back with a plain scrollTo between the swap and
// astro:after-swap, which shared.css's `scroll-behavior: smooth` turned into a glide from the top: home went
// through every stop on the way (each shown and announced by gl:stop), music through every song. The arriving
// page jumps instead: an inline `auto` on the new <html> (the swap copies its attributes over), taken off once
// the scroll is in place. In-page links (a home stop, a projects filter) are not swaps and still glide.
document.addEventListener('astro:before-swap', (e) => {
  const next = (e as Event & { newDocument: Document }).newDocument.documentElement;
  if (next.classList.contains('theme-gallery')) next.style.scrollBehavior = 'auto';
});

// Runs in the swap, before the new page's first frame: <html> has just been given the new page's attributes
// (which drops arrive and plain) and the scroll is already where the new page starts.
document.addEventListener('astro:after-swap', () => {
  if (!inGallery()) return;
  root.style.removeProperty('scroll-behavior'); // the scroll is restored by now (see astro:before-swap above)
  if (!root.getAttribute('style')) root.removeAttribute('style');
  // Arrival: the new page's blocks rise in (shell.css "page change"). Its elements are new, so their animation
  // starts from their first style; the bars are not blocks.
  if (!reduced.matches) root.classList.add('arrive');
  const el = bar();
  if (!el) return;
  // The bar is shown or hidden at once, with no fade: arriving at home, the bar must not be seen fading out.
  el.classList.add('still');
  placeBar();
  void el.offsetWidth; // apply the placement before the fade comes back
  el.classList.remove('still');
  // The current-page mark crossfades over --t-page (is-turning slows the links' colour transitions to it).
  el.classList.add('is-turning');
  markCurrent();
  turning = setTimeout(() => el.classList.remove('is-turning'), 400);
});

// A page restored from the back/forward cache is as it was left; the palette may have been switched on another
// page since (GalleryLayout's head script, registered first, has just chosen it again).
addEventListener('pageshow', (e) => {
  if (!e.persisted || !inGallery()) return;
  showPalette();
  placeBar();
});
