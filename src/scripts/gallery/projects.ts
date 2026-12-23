// The gallery projects page (pages/gallery/projects/index.astro; styles/gallery/projects.css): the technology
// filters, the cards' arrival order, the cards' tilt, and the line drawings' dash.
//
// Lifecycle (AGENTS.md, "Gallery theme"): set up on astro:page-load when the page is projects, everything taken
// off on astro:before-swap.

import { sizeDashes } from './motif';
import { inGallery } from './here';
import { onPage } from './ready';

/** Everything to undo when the page goes. */
let teardown: (() => void)[] = [];

function init() {
  if (!inGallery() || document.documentElement.dataset.page !== 'projects') return;
  const page = document.querySelector<HTMLElement>('.pj');
  const row = page?.querySelector<HTMLElement>('.pj-filters');
  const grid = page?.querySelector<HTMLElement>('.pj-grid');
  const count = page?.querySelector<HTMLElement>('.pj-count');
  if (!page || !row || !grid || !count) return;
  const items = [...grid.querySelectorAll<HTMLLIElement>('.pj-item')];
  const links = [...row.querySelectorAll<HTMLAnchorElement>('a')];
  const ids = new Set(links.map((a) => a.hash.slice(1)));
  const off = new AbortController();
  const { signal } = off;
  teardown.push(() => off.abort());

  // ---------- filters ----------
  // A filter is a plain hash link (#finance, #all), so Back and Forward step through the choices and a write-up's
  // "all projects" link can come back to the whole list. The router changes the address of a same-page hash link
  // itself and then announces it with a popstate (no hashchange: the hash is already set when the browser is told);
  // the browser's own Back between two filters sends hashchange. Both are read the same way, by `sync`.
  // An address whose hash names no filter (the skip link's #gl-main) keeps the filter shown; no hash at all is all.
  let shown: string | undefined;
  const wanted = () => {
    const id = location.hash.slice(1);
    if (!id) return 'all';
    return ids.has(id) ? id : shown ?? 'all';
  };

  /** On a phone the row is one line scrolled sideways (projects.css): the chosen word is scrolled into it, or an
   *  address with #finance, or Back to it, shows a row in which nothing is chosen. The row only, not the page
   *  (scrollIntoView would move the page too). A row that wraps does not scroll, and this does nothing. */
  const reveal = (a: HTMLAnchorElement) => {
    const box = row.getBoundingClientRect(), word = a.getBoundingClientRect();
    const pad = parseFloat(getComputedStyle(row).paddingLeft) || 0;
    if (word.left < box.left + pad) row.scrollLeft -= box.left + pad - word.left;
    else if (word.right > box.right - pad) row.scrollLeft += word.right - (box.right - pad);
  };

  /** Shows the projects the filter matches. Items that come back were display:none, so their entrance
   *  (shell.css, arrival) runs again; --k is an item's place among those shown. `say`: also tell a screen
   *  reader how many (not on the first call: the page has only just been read out). */
  const apply = (id: string, say: boolean) => {
    shown = id;
    let k = 0;
    for (const li of items) {
      li.hidden = id !== 'all' && !(li.dataset.filters ?? '').split(' ').includes(id);
      if (!li.hidden) li.style.setProperty('--k', String(k++));
    }
    for (const a of links) {
      if (a.hash === `#${id}`) { a.setAttribute('aria-current', 'true'); reveal(a); }
      else a.removeAttribute('aria-current');
    }
    if (say) {
      const label = id === 'all' ? '' : `: ${links.find((a) => a.hash === `#${id}`)?.textContent ?? id}`;
      count.textContent = `${k} ${k === 1 ? 'project' : 'projects'}${label}`;
    }
  };

  // A filter chosen part-way down brings the wall's top back to just under the sticky row. Only a press on a
  // tag does that (`pressed`): Back and Forward change the filter too, and there the router puts the page back
  // where it was, which this must not undo. Done after the address has changed, so the place the reader had
  // reached stays with the filter they were on.
  const toWallTop = () => {
    const y = grid.getBoundingClientRect().top + scrollY - row.offsetHeight - parseFloat(getComputedStyle(row).top || '0');
    if (scrollY > y) scrollTo({ top: y, behavior: 'instant' });
  };
  let pressed = false;
  row.addEventListener('click', (e) => {
    const a = (e.target as Element).closest('a');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a tag opened in a new tab
    if (a.hash.slice(1) === shown) toWallTop(); // the tag already chosen changes no address
    else pressed = true;
  }, { signal });
  const sync = (e: Event) => {
    const id = wanted();
    if (id !== shown) {
      apply(id, true);
      // Back or Forward: the router has already scrolled to the place it stored for this entry, against the wall
      // as it was, and a shorter wall clamped it (its listener runs before this one). Go there again now that the
      // wall is as long as it was then. A traversal's popstate always comes before its hashchange.
      const state = history.state as { scrollX?: number; scrollY?: number } | null;
      if (!pressed && e.type === 'popstate' && typeof state?.scrollY === 'number') {
        scrollTo({ left: state.scrollX ?? 0, top: state.scrollY, behavior: 'instant' });
      }
    }
    if (pressed) {
      toWallTop();
      // the router pushed this entry at the top of the page; store where it is now, for Forward back to it
      if (history.state) history.replaceState({ ...history.state, scrollX, scrollY }, '');
    }
    pressed = false;
  };
  addEventListener('popstate', sync, { signal });
  addEventListener('hashchange', sync, { signal });
  apply(wanted(), false);
  // The first row is fetched at once (index.astro); when the address's filter hides some of it, so are the
  // first shown.
  items.filter((li) => !li.hidden).slice(0, 3).forEach((li) => { const img = li.querySelector('img'); if (img) img.loading = 'eager'; });
  // Look-ahead: the cards within two window heights under the window are asked for now, in reading order. The
  // browser's own lazy margin (about 1250px on a fast connection) is under two rows at 2560 wide, so the fourth
  // and fifth rows were only fetched once the scroll had begun and arrived as they came on screen. Two heights
  // is a few cards on a phone, not the whole wall. A hidden (filtered out) card has no box and is not asked for.
  const ahead = new IntersectionObserver((seen) => {
    for (const e of seen) if (e.isIntersecting) { (e.target as HTMLImageElement).loading = 'eager'; ahead.unobserve(e.target); }
  }, { rootMargin: '0px 0px 200% 0px' });
  for (const img of grid.querySelectorAll<HTMLImageElement>('img[loading="lazy"]')) ahead.observe(img);
  teardown.push(() => ahead.disconnect());

  // the row's height, for the cards' scroll margin (projects.css, .pj-card): it wraps in a narrow window
  const rowSize = new ResizeObserver(() => page.style.setProperty('--row-h', `${row.offsetHeight}px`));
  rowSize.observe(row);
  teardown.push(() => rowSize.disconnect());

  // ---------- the drawings' dash ----------
  teardown.push(sizeDashes([...page.querySelectorAll('.motif')]));

  // ---------- tilt ----------
  // A card leans a little towards the pointer and lifts: the short form of classic's scripts/swiss/tilt.ts, with
  // its ways of keeping text sharp. The <li> is the still hit area and the card inside it turns; the turn is two
  // custom properties set once a frame and eased by a CSS transition (projects.css, "tilt"); the card is its own
  // layer only while it moves (.is-tilting) and has no transform at rest. Pointer only: not touch, not reduced
  // motion, not keyboard focus, never on load. `data-tilt` (which the CSS needs for any of it) follows the media
  // query, so a preference changed while the page is open takes effect at once.
  const tilts = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
  const allow = () => page.toggleAttribute('data-tilt', tilts.matches);
  tilts.addEventListener('change', allow, { signal });
  allow();
  const MAX_DEG = 4.5, SETTLE_MS = 160, LEAVE_MS = 450;
  const fresh: (() => void)[] = [];
  for (const li of items) {
    let raf = 0, nx = 0, ny = 0, settle: ReturnType<typeof setTimeout> | undefined;
    let rect: DOMRect | null = null;
    const moving = (ms: number) => {
      li.classList.add('is-tilting');
      clearTimeout(settle);
      settle = setTimeout(() => li.classList.remove('is-tilting'), ms);
    };
    const set = () => {
      raf = 0;
      li.style.setProperty('--rx', (-ny * MAX_DEG).toFixed(2));
      li.style.setProperty('--ry', (nx * MAX_DEG).toFixed(2));
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !tilts.matches) return;
      rect ??= li.getBoundingClientRect(); // the still box, so the tilted card cannot feed back
      li.classList.add('is-hover');
      nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
      ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
      if (!raf) raf = requestAnimationFrame(set);
      moving(SETTLE_MS);
    };
    const reset = () => {
      cancelAnimationFrame(raf);
      li.classList.remove('is-hover');
      nx = 0; ny = 0; rect = null;
      set();
      moving(LEAVE_MS);
    };
    li.addEventListener('pointerenter', move, { signal });
    li.addEventListener('pointermove', move, { signal });
    li.addEventListener('pointerleave', reset, { signal });
    li.addEventListener('pointercancel', reset, { signal });
    fresh.push(() => { rect = null; });
    teardown.push(() => {
      cancelAnimationFrame(raf);
      clearTimeout(settle);
      li.classList.remove('is-hover', 'is-tilting');
      li.style.removeProperty('--rx');
      li.style.removeProperty('--ry');
    });
  }
  // the cached box is stale once the page moves under the pointer
  addEventListener('scroll', () => fresh.forEach((f) => f()), { passive: true, signal });
}

function clean() {
  for (const undo of teardown) undo();
  teardown = [];
}

onPage(init);
document.addEventListener('astro:before-swap', clean);
