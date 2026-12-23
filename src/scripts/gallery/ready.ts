// When a gallery script sets up its page. Astro's router fires the first astro:page-load on the window's `load`,
// which waits for every eager image: on a slow connection the menus, home's stage and music did nothing until the
// paintings had arrived. So a page's set-up runs once its HTML is parsed (DOMContentLoaded) on the first load, and
// on astro:page-load after each router swap, and only once per page: the first load's own late astro:page-load
// (and a `load` that comes after a router move made before it) is skipped.

// Gallery's scripts are static modules: they run before DOMContentLoaded, so this one (imported by each) sees it.
let parsed = document.readyState === 'complete';
document.addEventListener('DOMContentLoaded', () => { parsed = true; }, { once: true });

/** Runs `init` for the first page once it is parsed, then for each page the router swaps in. */
export function onPage(init: () => void): void {
  let swaps = 0; // router swaps seen by this module
  let done = -1; // the swap whose page `init` has run for
  const run = () => {
    if (done === swaps) return;
    done = swaps;
    init();
  };
  document.addEventListener('astro:after-swap', () => { swaps++; });
  document.addEventListener('astro:page-load', run);
  // The first load: once every script has run (DOMContentLoaded), so the others' listeners are there. A module
  // evaluated during a router swap (a page's own script, first needed now) waits for astro:page-load instead: by
  // then the router has put the new page's styles in.
  if (!parsed) document.addEventListener('DOMContentLoaded', run, { once: true });
}
