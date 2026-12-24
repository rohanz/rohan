// The gallery about page (pages/gallery/about.astro; styles/gallery/about.css):
//  - the testimonies, one at a time: stepped by hand, or every seven seconds unless the pointer or the focus is
//    on them, the page is hidden, or motion is reduced. The pause toggle beside the arrows stops and restarts
//    the turning (WCAG 2.2.2); a step by hand stops it too (the reader has taken over), and the toggle shows
//    it held. Under reduced motion nothing turns, so the toggle is not shown;
//  - the words panel's size (fitWords): on the three-panel layout the largest --s at which it still fits;
//  - the cover drawing's dash (--dash), from its size on screen.
// Attached on astro:page-load, everything taken off again on astro:before-swap (AGENTS.md, "Gallery theme").

import { sizeDashes } from './motif';
import { inGallery } from './here';
import { onPage } from './ready';

const DESKTOP = '(min-width: 1101px) and (min-height: 600px)';
const TURN_MS = 7000;

let teardown: Array<() => void> = [];

function on<T extends EventTarget>(target: T, type: string, fn: (e: Event) => void, opts?: AddEventListenerOptions) {
  target.addEventListener(type, fn, opts);
  teardown.push(() => target.removeEventListener(type, fn, opts));
}

function testimonies(box: HTMLElement) {
  const list = [...box.querySelectorAll<HTMLElement>('.ab-quote')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let shown = list.findIndex((q) => q.dataset.at === '0');
  let pointed = false;
  let focused = false;
  let byHand = false; // held: by a step or the pause toggle
  const hold = box.querySelector<HTMLButtonElement>('[data-hold]');
  let turning = 0;

  // data-at: 0 shown, -1 gone up, 1 waiting below (about.css moves them). Only the one leaving and the one
  // arriving are seen moving; the rest change sides at once (.still).
  const show = (i: number) => {
    const from = shown;
    shown = (i + list.length) % list.length;
    list.forEach((q, k) => {
      const unseen = k !== shown && k !== from;
      if (unseen) q.classList.add('still');
      q.dataset.at = String(Math.sign(k - shown));
      q.inert = k !== shown;
      if (unseen) {
        void q.offsetWidth;
        q.classList.remove('still');
      }
    });
  };

  // Runs unless the reader has held it (a step by hand, the pause toggle) or asks for reduced motion; the
  // preference is followed while the page is open (turned on, the turning stops; off again, it starts, but
  // never while held).
  const turn = () => {
    clearInterval(turning);
    if (hold) { hold.hidden = calm.matches; hold.setAttribute('aria-pressed', String(byHand)); }
    turning = byHand || calm.matches ? 0 : window.setInterval(() => {
      if (!pointed && !focused && !document.hidden) show(shown + 1);
    }, TURN_MS);
  };

  on(box, 'click', (e) => {
    if ((e.target as Element).closest('[data-hold]')) {
      byHand = !byHand;
      turn();
      return;
    }
    const b = (e.target as Element).closest<HTMLElement>('[data-step]');
    if (!b) return;
    byHand = true;
    turn();
    // from now on a change is the reader's own: announce it
    box.querySelector('.ab-quote-box')?.setAttribute('aria-live', 'polite');
    show(shown + Number(b.dataset.step));
  });
  // pointer and focus are kept apart: either one leaving must not start the turning under the other
  on(box, 'pointerenter', () => { pointed = true; });
  on(box, 'pointerleave', () => { pointed = false; });
  on(box, 'focusin', () => { focused = true; });
  on(box, 'focusout', (e) => { focused = box.contains((e as FocusEvent).relatedTarget as Node | null); });
  on(calm, 'change', turn);
  turn();
  teardown.push(() => clearInterval(turning));
}

// The words panel's type is as large as still fits its height and width (about.css, .ab-words, --s). On the
// three-panel layout the panel's size is the window's, from about 256x500 to 650x950, and no one formula of
// width and height kept it both full and unscrolled. Stacked, the panel is as tall as its words and --s is 1.
function fitter(words: HTMLElement) {
  const figs = words.querySelector<HTMLElement>('.ab-figs')!;
  const wide = matchMedia(DESKTOP);
  const fit = () => {
    words.style.removeProperty('--s');
    if (!wide.matches) return;
    const cs = getComputedStyle(words);
    const room = words.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
    const need = () => [...words.children].reduce((h, el) => h + (el as HTMLElement).offsetHeight, 0) + 16; // 16: the least gap between the two groups
    // no transitions while measuring (under reduced motion everything has a 10ms one, which made them stale)
    words.classList.add('is-fitting');
    let lo = 0.6;
    let hi = Math.max(1, ((words.clientWidth - parseFloat(cs.paddingLeft) * 2) / 256) * 1.08);
    for (let i = 0; i < 9; i++) {
      const s = (lo + hi) / 2;
      words.style.setProperty('--s', String(s));
      // the width too: with room to spare in the height the figures' row grew past the panel's edge
      if (need() <= room && figs.scrollWidth <= figs.clientWidth) lo = s;
      else hi = s;
    }
    // rounded down: rounding up once crossed the size at which a line wraps, and the foot was cut off
    words.style.setProperty('--s', String(Math.floor(lo * 1000) / 1000));
    void words.offsetHeight;
    words.classList.remove('is-fitting');
  };
  // again whenever the panel's box changes and when a font arrives (the words are then wider)
  const sized = new ResizeObserver(fit);
  sized.observe(words);
  on(document.fonts, 'loadingdone', fit);
  document.fonts.ready.then(() => { if (words.isConnected) fit(); });
  teardown.push(() => {
    sized.disconnect();
    words.style.removeProperty('--s');
    words.classList.remove('is-fitting');
  });
}

function init() {
  if (!inGallery()) return;
  const page = document.querySelector<HTMLElement>('.pg.ab');
  if (!page) return;
  const box = page.querySelector<HTMLElement>('[data-quotes]');
  const words = page.querySelector<HTMLElement>('.ab-words');
  const motif = page.querySelector<SVGElement>('.pg-cover .motif');
  if (box) testimonies(box);
  if (words) fitter(words);
  if (motif) teardown.push(sizeDashes([motif]));
}

function clean() {
  for (const off of teardown) off();
  teardown = [];
}

onPage(init);
document.addEventListener('astro:before-swap', clean);
