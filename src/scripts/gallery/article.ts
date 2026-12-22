// gallery write-up page (src/pages/gallery/projects/[slug].astro): the cover's drawing, the contents with its
// band and scrollspy, glossary notes, pictures that open large, copy buttons, tables that scroll in their own box,
// and the article's widgets. Everything starts on astro:page-load and is taken off on astro:before-swap
// (AGENTS.md, "Gallery theme"); the copy buttons' one delegated listener is the shared module's and lives for the
// visit (src/lib/chrome/copy-lines.ts, idempotent).
import { createGlossaryTooltip } from '../../lib/chrome/glossary';
import { sizeDashes } from './motif';
import { createLightbox, wrapZoomableImages } from '../../lib/chrome/lightbox';
import { installCopyLines } from '../../lib/chrome/copy-lines';
import { computeActiveHeadingId } from '../../lib/chrome/toc-scrollspy';
import { sizeCanvasWithDpr, deviceDpr } from '../../lib/visuals/canvas';
import { swissPalette } from '../../lib/visuals/themes';
import type { VisualPalette } from '../../lib/visuals/palette';
import { createFontRedraw } from '../../lib/visuals/font-redraw';
import { initBqstDspLab, initBqstAudioDemo } from '../../lib/visuals/bqst-widgets';
import { initLcmDemo } from '../../lib/visuals/lcm-demo';
import { initQlaWidgets } from '../../lib/visuals/qla-widgets';
import { initQlfWidgets } from '../../lib/visuals/qlf-widgets';
import { initQla2Widgets } from '../../lib/visuals/qla2-widgets';
import { initQlsWidgets } from '../../lib/visuals/qls-widgets';
import { initMleReplay } from '../../lib/visuals/mle-replay';
import { initRoomRun } from '../../lib/visuals/room-run';
import { initClickstreamEngine } from '../../lib/visuals/clickstream-engine';
import { initSoundfeelDemos } from '../../lib/visuals/soundfeel';

type Cleanup = () => void;
let cleanups: Cleanup[] = [];

/** addEventListener, with its removal queued for astro:before-swap. */
function listen(target: EventTarget, type: string, fn: EventListener, opts?: AddEventListenerOptions) {
  target.addEventListener(type, fn, opts);
  cleanups.push(() => target.removeEventListener(type, fn, opts));
}

/** The cover's drawing is centred by its ink, not by its 400 box (the stacked circles do not fill theirs), at
 *  the same scale for every drawing; and its dash (shared.css, .motif) is its size on screen over 400. */
function drawing(page: HTMLElement) {
  const mark = page.querySelector<SVGSVGElement>('.pg-cover .motif');
  if (!mark) return;
  const ink = mark.getBBox();
  mark.setAttribute('viewBox', `${(ink.x + ink.width / 2 - 200).toFixed(1)} ${(ink.y + ink.height / 2 - 200).toFixed(1)} 400 400`);
  cleanups.push(sizeDashes([mark]));
}

/** The contents: every h2 and h3 (rendered on the server). The row being read is on an ink band that slides
 *  from row to row (article.css, .pp-toc-band): the last heading past the top third of the window, or the last
 *  one once the page is at its end. A click marks its row at once and holds the mark until the reader next
 *  scrolls by hand, so the band does not step through every section on the way. The glide is the browser's
 *  (scroll-behavior: smooth, scroll-margin-top on the headings). */
function contents() {
  const toc = document.getElementById('toc');
  if (!toc) return;
  const side = toc.parentElement as HTMLElement;
  const band = toc.querySelector<HTMLElement>('.pp-toc-band');
  const pairs = [...toc.querySelectorAll<HTMLAnchorElement>('a')]
    .map((a) => ({ a, h: document.getElementById(decodeURIComponent(a.hash.slice(1))) }))
    .filter((p): p is { a: HTMLAnchorElement; h: HTMLElement } => !!p.h);
  if (!pairs.length || !band) return;
  const marks = pairs.map((p) => p.a);
  const heads = pairs.map((p) => p.h);

  // `held`: the row clicked, or -1. `arrived`: its glide is over (scrollend at the heading, or a timeout where
  // that event is missing), so the next scroll is the reader's and lets the mark go.
  let held = -1;
  let arrived = false;
  let release = 0;
  let shown = -1;
  let frame = 0;

  const spy = () => {
    frame = 0;
    const root = document.documentElement;
    const id = computeActiveHeadingId(heads, () => innerHeight / 3, () => innerHeight + scrollY >= root.scrollHeight - 4);
    const on = held >= 0 ? held : Math.max(0, heads.findIndex((h) => h.id === id));
    const parent = heads.findLastIndex((h, i) => i <= on && h.tagName === 'H2');
    marks.forEach((a, i) => {
      a.classList.toggle('is-on', i === on);
      a.classList.toggle('is-parent', i === parent && i !== on);
      if (i === on) a.setAttribute('aria-current', 'location');
      else a.removeAttribute('aria-current');
    });
    band.style.setProperty('--y', `${marks[on].offsetTop}px`);
    band.style.setProperty('--b', `${marks[on].offsetHeight}px`);
    if (on === shown) return;
    shown = on;
    // A long list scrolls in its own column (article.css, .pp-side): keep the marked row inside it.
    const row = marks[on].getBoundingClientRect();
    const box = side.getBoundingClientRect();
    if (row.top < box.top) side.scrollTop -= box.top - row.top;
    else if (row.bottom > box.bottom) side.scrollTop += row.bottom - box.bottom;
  };
  const soon = () => { if (!frame) frame = requestAnimationFrame(spy); };
  const letGo = () => {
    if (held < 0) return;
    held = -1;
    clearTimeout(release);
    spy();
  };

  listen(toc, 'click', ((e: MouseEvent) => {
    const i = marks.indexOf((e.target as Element).closest('a') as HTMLAnchorElement);
    if (i < 0) return;
    held = i;
    arrived = false;
    spy();
    clearTimeout(release);
    release = window.setTimeout(() => { arrived = true; }, 1500);
  }) as EventListener);
  // only once the row's heading is in place: a glide can report an end part-way and carry on
  listen(window, 'scrollend', () => {
    if (held < 0) return;
    const h = heads[held];
    if (Math.abs(h.getBoundingClientRect().top - parseFloat(getComputedStyle(h).scrollMarginTop)) < 8) arrived = true;
  });
  // The reader took over mid-glide, by wheel, finger or a key that scrolls: the mark follows the page again.
  listen(window, 'wheel', letGo, { passive: true });
  listen(window, 'touchstart', letGo, { passive: true });
  listen(window, 'keydown', ((e: KeyboardEvent) => {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) letGo();
  }) as EventListener);
  listen(window, 'scroll', () => { if (held >= 0 && arrived) letGo(); else soon(); }, { passive: true });
  listen(window, 'resize', soon);
  // the rows move when a font arrives or the list wraps anew; also the first call
  const rows = new ResizeObserver(soon);
  rows.observe(toc);
  cleanups.push(() => {
    rows.disconnect();
    clearTimeout(release);
    cancelAnimationFrame(frame);
  });
}

/** Glossary notes: the site's tooltip, kept inside the term's own text column (the block of the write-up it
 *  sits in, each the measure wide), and never wider than that column (a phone). */
function glossary(prose: HTMLElement) {
  if (!prose.querySelector('.gloss-term[data-gloss]')) return;
  const handle = createGlossaryTooltip({ container: prose, columnSelector: '[data-prose] > *' });
  cleanups.push(() => handle.destroy());
  const tip = document.getElementById('gloss-tooltip');
  const column = prose.querySelector<HTMLElement>(':scope > p') ?? prose;
  if (!tip) return;
  const fit = new ResizeObserver(() => tip.style.setProperty('--col', `${column.getBoundingClientRect().width}px`));
  fit.observe(prose);
  cleanups.push(() => fit.disconnect());
}

/** Pictures open large over the page (the site's lightbox). A picture is never shown wider than its file, and a
 *  tall phone screenshot no wider than 360px (the live site's rule; 1.3 is its test for a portrait picture). */
function pictures(prose: HTMLElement) {
  const box = createLightbox({ overlayClassName: 'gl-lightbox', hintText: 'close' });
  const unwrap = wrapZoomableImages(prose, box, { wrapperClassName: 'pp-zoom', hintAttr: 'click to expand' });
  prose.querySelectorAll<HTMLElement>('.pp-zoom').forEach((zoom) => {
    const img = zoom.querySelector('img');
    const w = Number(img?.getAttribute('width'));
    const h = Number(img?.getAttribute('height'));
    if (w) zoom.style.setProperty('--own', `${h > w * 1.3 ? Math.min(360, w) : w}px`);
  });
  cleanups.push(() => { unwrap(); box.destroy(); });
}

/** A table scrolls sideways in its own box where it cannot fit (a phone), not the page; and a box that scrolls
 *  can be reached from the keyboard while it does. (Shiki's code boxes carry their own tabindex.) */
function tables(prose: HTMLElement) {
  const wrapped = [...prose.querySelectorAll('table')].map((t) => {
    const box = document.createElement('div');
    box.className = 'pp-table';
    t.replaceWith(box);
    box.append(t);
    return box;
  });
  const boxes = [...wrapped, ...prose.querySelectorAll<HTMLElement>('.copy-line pre')];
  if (!boxes.length) return;
  const label = (box: HTMLElement) => (box.matches('pre') ? 'Command, scrolls sideways' : 'Table, scrolls sideways');
  const check = new ResizeObserver(() => {
    for (const box of boxes) {
      if (box.scrollWidth > box.clientWidth) {
        box.tabIndex = 0;
        box.setAttribute('role', 'region');
        box.setAttribute('aria-label', label(box));
      } else for (const name of ['tabindex', 'role', 'aria-label']) box.removeAttribute(name);
    }
  });
  check.observe(prose);
  cleanups.push(() => check.disconnect());
}

/** Any CSS colour as #rrggbb (the renderers build alpha ramps from hex). */
function hex(color: string): string {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!ctx) return '#1a1a1a';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** The article's demos and charts, in their mounts (src/lib/visuals, shared with the other themes). Interim
 *  colours: classic's palette on the sheet's category line colour (--w-line), rebuilt and redrawn when the
 *  palette switch changes <html data-palette>. The gallery's own widget look reads the sheet's tokens
 *  (article.css, .pp-sheet) and replaces this. */
function widgets(sheet: HTMLElement, prose: HTMLElement) {
  const read = (): VisualPalette => swissPalette(hex(getComputedStyle(sheet).getPropertyValue('--w-line').trim() || '#1a1a1a'));
  let PALETTE = read();
  const palette = () => PALETTE;
  const fonts = createFontRedraw();
  const redraws = new Set<() => void>();
  const onThemeChange = (cb: () => void) => {
    const off = fonts.onThemeChange(cb);
    redraws.add(cb);
    return () => { off(); redraws.delete(cb); };
  };
  const swapped = new MutationObserver(() => { PALETTE = read(); redraws.forEach((cb) => cb()); });
  swapped.observe(document.documentElement, { attributes: true, attributeFilter: ['data-palette'] });
  cleanups.push(() => { swapped.disconnect(); redraws.clear(); fonts.cleanup(); });

  const sizeCanvas = (canvas: HTMLCanvasElement, w: number, h: number) => sizeCanvasWithDpr(canvas, w, h, deviceDpr());
  const canvasWidth = (canvas: HTMLCanvasElement) => canvas.parentElement?.getBoundingClientRect().width || canvas.getBoundingClientRect().width;
  const root = prose;
  for (const start of [
    () => initClickstreamEngine({ root, palette, onThemeChange }),
    () => initSoundfeelDemos({ root, palette, onThemeChange, sizeCanvas }),
    () => initBqstDspLab({ root, palette, sizeCanvas, onThemeChange }),
    () => initBqstAudioDemo({ root, palette, dpr: deviceDpr, playhead: true }),
    () => initLcmDemo({ root }),
    () => initQlaWidgets({ root, palette, sizeCanvas, dataUrl: '/assets/data/quantlab-visual-data.json' }),
    () => initQlfWidgets({ root, palette, sizeCanvas, onThemeChange, dataUrl: '/assets/data/quantlab-fin-data.json' }),
    () => initQla2Widgets({ root, palette, onThemeChange, sizeCanvas, canvasWidth, dataUrl: '/assets/data/agentic-analyst-data.json' }),
    () => initQlsWidgets({ root, palette, onThemeChange, sizeCanvas, canvasWidth, dataUrl: '/assets/data/quantlab-systems-data.json' }),
    () => initMleReplay({ root, palette, onThemeChange, dataUrl: '/assets/data/mle-agent-run.json' }),
    () => initRoomRun({ root, palette, onThemeChange }),
  ]) {
    // one family that throws takes neither the text nor the others with it
    try { cleanups.push(start()); } catch (e) { console.error(e); }
  }
}

function init() {
  cleanup();
  const page = document.querySelector<HTMLElement>('.pg.pp');
  const sheet = page?.querySelector<HTMLElement>('.pp-sheet');
  const prose = sheet?.querySelector<HTMLElement>('[data-prose]');
  if (!page || !sheet || !prose) return;
  installCopyLines();
  for (const start of [() => drawing(page), contents, () => glossary(prose), () => pictures(prose), () => tables(prose), () => widgets(sheet, prose)]) {
    try { start(); } catch (e) { console.error(e); }
  }
}

function cleanup() {
  for (const fn of cleanups.splice(0).reverse()) {
    try { fn(); } catch { /* the page is going */ }
  }
}

document.addEventListener('astro:page-load', init);
document.addEventListener('astro:before-swap', cleanup);
