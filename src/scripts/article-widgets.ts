// Interactive project-detail widgets for the transit, Swiss (classic) and
// gallery article pages. Every widget lives in `src/lib/visuals/`, shared with
// the blueprint theme; this file only picks the palette for the page's theme and
// hands each widget its mount root, canvas policy and asset URLs. A family's
// module is imported only when one of its mounts is on the page (FAMILIES).
//
// `transitPalette` / `swissPalette` / `galleryPalette` map the role tokens
// documented in `src/lib/visuals/palette.ts`. Classic and transit start from
// this module's own `astro:page-load` listener; gallery's write-up script calls
// `initGalleryWidgets` itself, because it owns the page's clean-up.
import { sizeCanvasWithDpr, deviceDpr } from '../lib/visuals/canvas';
import { galleryPalette, swissPalette, transitPalette } from '../lib/visuals/themes';
import type { VisualPalette, VisualTones } from '../lib/visuals/palette';
import { lcmDetectChord } from '../lib/chord-engine';
import { createFontRedraw } from '../lib/visuals/font-redraw';

// The chord engine lives in `src/lib/chord-engine.ts`, shared by every
// theme. `chord-forks-parity.test.ts` holds this re-export to it; the engine's
// own corpus is pinned once, in `chord-engine-corpus.test.ts`.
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
  /** The BQST player's failure message, in the theme's casing (the widget's default otherwise). */
  bqstErrorText?: string;
  /** The palette can change under the mounted widgets (gallery's dawn/dusk switch): the families that
   *  otherwise draw once and never again subscribe to `onThemeChange` too. Off for classic and transit,
   *  which keep their behaviour exactly. */
  paletteSwitches?: boolean;
}

type Start = (o: Mount) => Promise<() => void>;

/** Each family: the mounts it fills (the `<div id>`s the write-ups' Markdown carries) and its module, fetched
 *  only when one of those is on the page, so a write-up downloads the code of its own widgets and no other.
 *  `article-widget-families.test.ts` checks every mount id in src/content/projects is listed here. */
export const FAMILIES: Array<{ mounts: string[]; start: Start }> = [
  { mounts: ['ss-ladder', 'ss-bins'], start: async ({ root, palette, onThemeChange }) => (await import('../lib/visuals/clickstream-engine')).initClickstreamEngine({ root, palette, onThemeChange }) },
  { mounts: ['snd-strike', 'snd-fold'], start: async ({ root, palette, onThemeChange }) => (await import('../lib/visuals/soundfeel')).initSoundfeelDemos({ root, palette, onThemeChange, sizeCanvas }) },
  {
    mounts: ['bqst-eq-visual', 'bqst-transfer-visual', 'bqst-harmonics-visual', 'bqst-oversampling-visual', 'bqst-match-visual'],
    start: async ({ root, palette, onThemeChange }) => (await import('../lib/visuals/bqst-widgets')).initBqstDspLab({ root, palette, sizeCanvas, onThemeChange }),
  },
  {
    mounts: ['bqst-audio-demo'],
    start: async (o) => (await import('../lib/visuals/bqst-widgets')).initBqstAudioDemo({ root: o.root, palette: o.palette, dpr: deviceDpr, playhead: true, onLoadError: o.onLoadError, errorText: o.bqstErrorText, ...(o.paletteSwitches ? { onThemeChange: o.onThemeChange } : {}) }),
  },
  { mounts: ['mpst-why-bands', 'mpst-parallel', 'mpst-flow'], start: async ({ root, palette, onThemeChange }) => (await import('../lib/visuals/mpst')).initMpstWidgets({ root, palette, onThemeChange, sizeCanvas }) },
  { mounts: ['lcm-demo'], start: async ({ root }) => (await import('../lib/visuals/lcm-demo')).initLcmDemo({ root }) },
  {
    mounts: ['qla-compound-visual', 'qla-gate-visual', 'qla-judge-visual', 'qla-roster-visual', 'qla-quant-visual'],
    start: async (o) => (await import('../lib/visuals/qla-widgets')).initQlaWidgets({ root: o.root, palette: o.palette, sizeCanvas, dataUrl: '/assets/data/quantlab-visual-data.json', ...(o.paletteSwitches ? { onThemeChange: o.onThemeChange } : {}) }),
  },
  {
    mounts: ['qlf-lookahead-visual', 'qlf-kalman-visual', 'qlf-survivorship-visual', 'qlf-risk-visual'],
    start: async ({ root, palette, onThemeChange }) => (await import('../lib/visuals/qlf-widgets')).initQlfWidgets({ root, palette, sizeCanvas, onThemeChange, dataUrl: '/assets/data/quantlab-fin-data.json' }),
  },
  {
    mounts: ['qla2-episode', 'qla2-ladder', 'qla2-ratchet', 'qla2-bench', 'qla2-costs'],
    start: async ({ root, palette, onThemeChange }) => (await import('../lib/visuals/qla2-widgets')).initQla2Widgets({ root, palette, onThemeChange, sizeCanvas, canvasWidth, dataUrl: '/assets/data/agentic-analyst-data.json' }),
  },
  {
    mounts: ['qls-book', 'qls-audit', 'qls-books'],
    start: async ({ root, palette, onThemeChange }) => (await import('../lib/visuals/qls-widgets')).initQlsWidgets({ root, palette, onThemeChange, sizeCanvas, canvasWidth, dataUrl: '/assets/data/quantlab-systems-data.json' }),
  },
  { mounts: ['mle-replay', 'mle-gate'], start: async ({ root, palette, onThemeChange }) => (await import('../lib/visuals/mle-replay')).initMleReplay({ root, palette, onThemeChange, dataUrl: '/assets/data/mle-agent-run.json' }) },
  { mounts: ['room-arch', 'room-contract', 'room-lifecycle'], start: async ({ root, palette, onThemeChange }) => (await import('../lib/visuals/room-run')).initRoomRun({ root, palette, onThemeChange }) },
];

/** Starts every family with a mount on `o.root`, each once its module has arrived; returns one clean-up for
 *  all of them. A module that arrives after the clean-up (the page already left) is not started. One family
 *  that throws or fails to load takes neither the page nor the others with it. */
function startFamilies(o: Mount): () => void {
  const offs: Array<() => void> = [];
  let gone = false;
  for (const family of FAMILIES) {
    if (!family.mounts.some((id) => o.root.querySelector(`#${id}`))) continue;
    family.start(o).then((off) => { if (gone) off(); else offs.push(off); }).catch((e) => console.error(e));
  }
  return () => {
    gone = true;
    for (const off of offs.splice(0).reverse()) {
      // the page is going: one family's failed clean-up must not stop the rest
      try { off(); } catch (e) { console.error(e); }
    }
  };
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
  cleanups.push(startFamilies({ root: document, palette, onThemeChange: fonts.onThemeChange }));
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
 *  --w-line, --series-*; tokens.css: --grot, --mono). */
function readGalleryPalette(sheet: HTMLElement): VisualPalette {
  const probe = document.createElement('i');
  // no transition: a colour read part-way through a palette fade came back as
  // the wrong tone
  probe.style.transition = 'none';
  sheet.append(probe);
  const read = (name: string) => { probe.style.color = `var(${name})`; return hex(getComputedStyle(probe).color); };
  // Forced colours (Windows High Contrast) turn every colour read through `color` into the system's text colour, so
  // the charts follow the system's scheme and series are told apart by their patterns alone; the sheet is then
  // its background (Canvas), or text on a filled block (onFill) would be drawn in the block's own colour.
  const forced = matchMedia('(forced-colors: active)').matches;
  const tones: VisualTones = {
    ink: read('--sheet-ink'), soft: read('--soft'), sheet: forced ? hex(getComputedStyle(sheet).backgroundColor) : read('--sheet'), fill: read('--c'), line: read('--w-line'),
    series: [1, 2, 3, 4, 5].map((i) => read(`--series-${i}`)), good: read('--series-good'), bad: read('--series-bad'),
  };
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
  // The BQST player fetches its takes on a press of play, and a press after a failure retries: each failure calls
  // onLoadError, heard once per press.
  let pressed = false;
  const onPress = (e: Event) => { if (e.target instanceof Element && e.target.closest('.bqst-audio-demo button')) pressed = true; };
  prose.addEventListener('click', onPress, true);
  const stop = startFamilies({
    root: prose,
    palette: () => current,
    onThemeChange,
    paletteSwitches: true,
    bqstErrorText: "couldn't load the audio. try again.",
    onLoadError: () => {
      if (!pressed) return;
      pressed = false;
      document.dispatchEvent(new CustomEvent('gl:error', { detail: { source: 'bqst' } }));
    },
  });
  return () => {
    stop();
    swapped.disconnect();
    prose.removeEventListener('click', onPress, true);
    redraws.clear();
    fonts.cleanup();
  };
}

// Guarded so the module can be imported outside a browser — the chord parity
// test loads this file under Node, where `document` does not exist.
if (typeof document !== 'undefined') {
  document.addEventListener('astro:page-load', initWidgets);
  document.addEventListener('astro:before-swap', cleanupWidgets);
}
