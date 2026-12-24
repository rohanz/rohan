// Keeps the pages a visitor is about to open fresh. Astro fetches every visible link ahead of time (astro.config:
// prefetch, viewport) but each address only once in a visit, and the host lets the browser keep a page for ten
// minutes (cache-control: max-age=600). So in a tab left open longer, a pressed link had to go back to the server
// before anything moved. Here a link the pointer comes onto, or that takes the focus, is fetched again if its
// copy may be stale: the head start before the press is usually enough, and the router's own fetch then finds it
// in the browser's cache. (The usual "fetch on intent" of instant-navigation libraries, added to the viewport
// strategy rather than replacing it: viewport is what makes the first ten minutes instant on touch too.)
import { inGallery } from './here';

/** Fetched again once a copy is this old, ms: under the host's ten minutes, so a copy is never used stale. */
export const STALE_AFTER = 9 * 60_000;

// When each address was last fetched. One not here was fetched by Astro, at the earliest when this visit began.
const began = performance.now();
const fetched = new Map<string, number>();

function refresh(e: Event) {
  if (!inGallery() || !(e.target instanceof Element)) return;
  const a = e.target.closest<HTMLAnchorElement>('a[href]');
  if (!a || a.origin !== location.origin || a.hasAttribute('download') || a.target === '_blank') return;
  if (a.dataset.astroPrefetch === 'false' || a.hasAttribute('data-astro-reload')) return;
  if (a.pathname === location.pathname && a.search === location.search) return; // this page, or a place on it
  const url = a.origin + a.pathname + a.search;
  const now = performance.now();
  if (now - (fetched.get(url) ?? began) < STALE_AFTER) return;
  fetched.set(url, now);
  // `no-cache` asks the server even while the browser's copy is still fresh (a plain fetch would be answered from
  // that copy and renew nothing); the answer, usually a small 304, makes the copy fresh for another ten minutes,
  // and the router's own plain fetch then finds it. A failure only means no head start.
  fetch(url, { cache: 'no-cache' }).catch(() => fetched.delete(url));
}
// pointerover and focusin bubble; the cheap checks above run for every element crossed.
document.addEventListener('pointerover', refresh, { passive: true });
document.addEventListener('focusin', refresh);
