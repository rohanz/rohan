// Interactive project-detail widgets for the transit, Swiss (classic) and
// gallery article pages. Every widget lives in `src/lib/visuals/`, shared with
// the blueprint theme; this file only picks the palette for the page's theme and
// hands each widget its mount root, canvas policy and asset URLs. Each init
// no-ops when its mount point is absent.
//
// `transitPalette` / `swissPalette` / `galleryPalette` map the role tokens
// documented in `src/lib/visuals/palette.ts`. Classic and transit start from
// this module's own `astro:page-load` listener; gallery's write-up script calls
// `initGalleryWidgets` itself, because it owns the page's clean-up.
import { sizeCanvasWithDpr, deviceDpr } from '../lib/visuals/canvas';
import { galleryPalette, swissPalette, transitPalette } from '../lib/visuals/themes';
import type { VisualPalette, VisualTones } from '../lib/visuals/palette';
import { lcmDetectChord } from '../lib/chord-engine';
import { initBqstDspLab, initBqstAudioDemo } from '../lib/visuals/bqst-widgets';
import { initLcmDemo } from '../lib/visuals/lcm-demo';
import { initQlaWidgets } from '../lib/visuals/qla-widgets';
import { initQlfWidgets } from '../lib/visuals/qlf-widgets';
import { initQla2Widgets } from '../lib/visuals/qla2-widgets';
import { initQlsWidgets } from '../lib/visuals/qls-widgets';
import { initMleReplay } from '../lib/visuals/mle-replay';
import { initRoomRun } from '../lib/visuals/room-run';
import { createFontRedraw } from '../lib/visuals/font-redraw';
import { initClickstreamEngine } from '../lib/visuals/clickstream-engine';
import { initSoundfeelDemos } from '../lib/visuals/soundfeel';

// The chord engine lives in `src/lib/chord-engine.ts`, shared by all three
// themes. The colocated `article-widgets.test.ts` is the corpus guard: it pins
// the shared engine's output against the app's own corpus expectations for
// this theme's import path.
export { lcmDetectChord };

let PALETTE: VisualPalette = transitPalette;
const palette = () => PALETTE;

// transit, Swiss and gallery track the real device ratio (blueprint floors its own at 2)
const sizeCanvas = (canvas: HTMLCanvasElement, w: number, h: number) => sizeCanvasWithDpr(canvas, w, h, deviceDpr());
const canvasWidth = (canvas: HTMLCanvasElement) =>
  canvas.parentElement?.getBoundingClientRect().width || canvas.getBoundingClientRect().width;

const cleanups: Array<() => void> = [];

interface Mount {
  root: ParentNode;
  palette: () => VisualPalette;
  onThemeChange: (cb: () => void) => () => void;
  /** The BQST player's takes failed to load. */
  onLoadError?: () => void;
  /** The palette can change under the mounted widgets (gallery's dawn/dusk switch): the families that
   *  otherwise draw once and never again subscribe to `onThemeChange` too. Off for classic and transit,
   *  which keep their behaviour exactly. */
  paletteSwitches?: boolean;
}

/** Starts every family on `o.root`; returns their clean-ups. One family that
 *  throws takes neither the page nor the others with it. */
function startFamilies(o: Mount): Array<() => void> {
  const { root, palette, onThemeChange } = o;
  const offs: Array<() => void> = [];
  for (const start of [
    () => initClickstreamEngine({ root, palette, onThemeChange }),
    () => initSoundfeelDemos({ root, palette, onThemeChange, sizeCanvas }),
    () => initBqstDspLab({ root, palette, sizeCanvas, onThemeChange }),
    () => initBqstAudioDemo({ root, palette, dpr: deviceDpr, playhead: true, onLoadError: o.onLoadError, ...(o.paletteSwitches ? { onThemeChange } : {}) }),
    () => initLcmDemo({ root }),
    () => initQlaWidgets({ root, palette, sizeCanvas, dataUrl: '/assets/data/quantlab-visual-data.json', ...(o.paletteSwitches ? { onThemeChange } : {}) }),
    () => initQlfWidgets({ root, palette, sizeCanvas, onThemeChange, dataUrl: '/assets/data/quantlab-fin-data.json' }),
    () => initQla2Widgets({ root, palette, onThemeChange, sizeCanvas, canvasWidth, dataUrl: '/assets/data/agentic-analyst-data.json' }),
    () => initQlsWidgets({ root, palette, onThemeChange, sizeCanvas, canvasWidth, dataUrl: '/assets/data/quantlab-systems-data.json' }),
    () => initMleReplay({ root, palette, onThemeChange, dataUrl: '/assets/data/mle-agent-run.json' }),
    () => initRoomRun({ root, palette, onThemeChange }),
  ]) {
    try { offs.push(start()); } catch (e) { console.error(e); }
  }
  return offs;
}

// Swiss exposes the chart roles as CSS custom properties for its widget CSS.
function publishSwissTokens() {
  const root = document.documentElement;
  root.style.setProperty('--widget-primary', PALETTE.qla.compoundCurve);
  root.style.setProperty('--widget-comparison', PALETTE.qla.agentComparison);
  root.style.setProperty('--widget-reference', PALETTE.bqst.seriesReference);
  root.style.setProperty('--widget-good', PALETTE.bqst.aliasAudible);
  root.style.setProperty('--widget-wedge', PALETTE.qlf.wedgeFill);
}

export function initWidgets() {
  cleanupWidgets();
  // gallery starts its own (initGalleryWidgets, from scripts/gallery/article.ts)
  if (document.documentElement.classList.contains('theme-gallery')) return;
  // ClientRouter can reuse this module across theme hops; select on every load.
  const swiss = document.documentElement.classList.contains('theme-swiss');
  PALETTE = swiss
    ? swissPalette(getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#5f66c2')
    : transitPalette;
  if (swiss) publishSwissTokens();
  if (!document.querySelector('.article')) return;

  const fonts = createFontRedraw();
  cleanups.push(fonts.cleanup);
  cleanups.push(...startFamilies({ root: document, palette, onThemeChange: fonts.onThemeChange }));
}

export function cleanupWidgets() {
  while (cleanups.length) {
    try {
      cleanups.pop()!();
    } catch {
      /* ignore */
    }
  }
}

// ------------------------------------------------------------
// gallery
// ------------------------------------------------------------

/** Any CSS colour as #rrggbb (the renderers build alpha ramps from hex). */
function hex(color: string): string {
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!ctx) return '#1a1a1a';
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** The reading sheet's tones and the page's two faces, as `sheet` is styled now
 *  (styles/gallery/article.css, .pp-sheet: --sheet-ink, --soft, --sheet, --c,
 *  --w-line; tokens.css: --grot, --mono). */
function readGalleryPalette(sheet: HTMLElement): VisualPalette {
  const probe = document.createElement('i');
  // no transition: a colour read part-way through a palette fade came back as
  // the wrong tone
  probe.style.transition = 'none';
  sheet.append(probe);
  const read = (name: string) => { probe.style.color = `var(${name})`; return hex(getComputedStyle(probe).color); };
  const tones: VisualTones = { ink: read('--sheet-ink'), soft: read('--soft'), sheet: read('--sheet'), fill: read('--c'), line: read('--w-line') };
  const style = getComputedStyle(probe);
  const faces = { ui: style.getPropertyValue('--grot').trim() || 'sans-serif', figures: style.getPropertyValue('--mono').trim() || 'monospace' };
  probe.remove();
  return galleryPalette(tones, faces);
}

/** Gallery's write-up: the widgets in `prose`, drawn in the colours of `sheet`
 *  (the .pp-sheet), and drawn again whenever the palette switch changes
 *  <html data-palette> or a late web font arrives. A BQST player whose takes do
 *  not load after a press tells the sound script (`gl:error`, AGENTS.md "Events"). Returns
 *  the clean-up for everything it started. */
export function initGalleryWidgets(sheet: HTMLElement, prose: HTMLElement): () => void {
  let current = readGalleryPalette(sheet);
  const fonts = createFontRedraw();
  const redraws = new Set<() => void>();
  const onThemeChange = (cb: () => void) => {
    const off = fonts.onThemeChange(cb);
    redraws.add(cb);
    return () => { off(); redraws.delete(cb); };
  };
  const swapped = new MutationObserver(() => { current = readGalleryPalette(sheet); redraws.forEach((cb) => cb()); });
  swapped.observe(document.documentElement, { attributes: true, attributeFilter: ['data-palette'] });
  // The BQST player fetches its takes by itself as it nears the screen, and a press on play after a failure
  // retries: each failure calls onLoadError. Only a failure the visitor asked for is heard (once per press); one
  // while it loaded unasked shows only the player's badge.
  let pressed = false;
  const onPress = (e: Event) => { if (e.target instanceof Element && e.target.closest('.bqst-audio-demo button')) pressed = true; };
  prose.addEventListener('click', onPress, true);
  const offs = startFamilies({
    root: prose,
    palette: () => current,
    onThemeChange,
    paletteSwitches: true,
    onLoadError: () => {
      if (!pressed) return;
      pressed = false;
      document.dispatchEvent(new CustomEvent('gl:error', { detail: { source: 'bqst' } }));
    },
  });
  return () => {
    for (const off of offs.reverse()) {
      // the page is going: one family's failed clean-up must not stop the rest
      try { off(); } catch (e) { console.error(e); }
    }
    swapped.disconnect();
    prose.removeEventListener('click', onPress, true);
    redraws.clear();
    fonts.cleanup();
  };
}

// Guarded so the module can be imported outside a browser — the colocated
// chord-engine test loads this file under Node, where `document` does not exist.
if (typeof document !== 'undefined') {
  document.addEventListener('astro:page-load', initWidgets);
  document.addEventListener('astro:before-swap', cleanupWidgets);
}
