// Shared helpers for the gallery theme's browser tests (e2e/gallery-*.spec.ts). Owned by the gallery
// integrator: ask for a change rather than editing it from a page slice. AGENTS.md, "Gallery theme".
import { readdirSync, readFileSync } from 'node:fs';
import { parseFrontmatter } from '@astrojs/markdown-remark';
import { devices, type Page } from '@playwright/test';

/** The sizes every gallery page is checked at (the prototype's checks used the same). */
export const VIEWPORTS = {
  laptop: { width: 1280, height: 640 }, // the smallest the side-by-side home is laid out for
  desktop: { width: 1440, height: 900 },
  wide: { width: 2560, height: 1300 },
} as const;

/** iPhone 13, portrait and landscape: pass to `test.use(...)` or `browser.newContext(...)`. */
export const PHONE = devices['iPhone 13'];
export const PHONE_LANDSCAPE = devices['iPhone 13 landscape'];

export type Palette = 'dawn' | 'dusk';
export const PALETTES: Palette[] = ['dawn', 'dusk'];
export const PALETTE_KEY = 'site:galleryPalette';

/** The palette for every document this page loads from now on (GalleryLayout reads it before the first
 *  paint). Call before `page.goto`. */
export async function usePalette(page: Page, palette: Palette) {
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [PALETTE_KEY, palette] as const);
}

/** Switches the palette of the page that is open, as the switch does: stored, then applied. */
export async function setPalette(page: Page, palette: Palette) {
  await page.evaluate(([key, value]) => {
    localStorage.setItem(key, value);
    document.documentElement.dataset.palette = value;
  }, [PALETTE_KEY, palette] as const);
}

/**
 * Silences Web Audio for browsers that have no mute flag (WebKit, Firefox). Chromium is muted by
 * `--mute-audio` in playwright.config.ts and needs nothing. Every connection to a context's speakers goes
 * through a zero gain instead, so contexts, their state and soundfeel's debug log are unchanged (AGENTS.md,
 * Sound). It does not reach a plain <audio> element playing on its own; a spec that plays songs in WebKit
 * must route them through Web Audio or set the element's volume itself. Call before `page.goto`.
 */
export async function muteAudio(page: Page) {
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    const silent = new WeakMap<BaseAudioContext, GainNode>();
    AudioNode.prototype.connect = function (this: AudioNode, destination: AudioNode | AudioParam, ...rest: number[]) {
      if (!(destination instanceof AudioDestinationNode)) return (connect as (...a: unknown[]) => AudioNode).call(this, destination, ...rest);
      let zero = silent.get(destination.context);
      if (!zero) {
        zero = destination.context.createGain();
        zero.gain.value = 0;
        (connect as (...a: unknown[]) => AudioNode).call(zero, destination);
        silent.set(destination.context, zero);
      }
      (connect as (...a: unknown[]) => AudioNode).call(this, zero, ...rest);
      return destination;
    } as typeof AudioNode.prototype.connect;
  });
}

/** The gallery's section pages. */
export const GALLERY_SECTIONS = ['/gallery/', '/gallery/projects/', '/gallery/music/', '/gallery/about/'] as const;

/** Every project slug, and the listed ones, read from the content collection as the site reads it. */
export function projectSlugs(): { all: string[]; listed: string[] } {
  const dir = 'src/content/projects';
  const files = readdirSync(dir).filter((file) => file.endsWith('.md'));
  const listed = files.filter((file) => !parseFrontmatter(readFileSync(`${dir}/${file}`, 'utf8')).frontmatter.unlisted);
  const slug = (file: string) => file.slice(0, -3);
  return { all: files.map(slug), listed: listed.map(slug) };
}

/** For page.evaluate (runs IN THE PAGE, so it must stay self-contained): every piece of visible text under `within` (default the body) that falls short of WCAG AA
 *  (4.5:1, or 3:1 from 24px / 18.66px bold) against what is painted behind it. Counted: the text's colour, every
 *  ancestor's background colour and opacity and scale. Skipped (not measurable this way): text over a picture
 *  (.plate) or any background image, and text inside anything inert, hidden or disabled. */
export function contrastAudit({ within }: { within?: string } = {}) {
  const probe = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
  const rgba = (css: string) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = '#000'; probe.fillStyle = css; probe.fillRect(0, 0, 1, 1); const [r, g, b, a] = probe.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const over = (top: number[], under: number[]) => top.slice(0, 3).map((v, k) => v * top[3] + under[k] * (1 - top[3])).concat(1);
  const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const out: { text: string; ratio: number; need: number; size: number }[] = [];
  const walk = document.createTreeWalker(within ? document.querySelector(within)! : document.body, NodeFilter.SHOW_TEXT);
  for (let n: Node | null; (n = walk.nextNode());) {
    const el = n.parentElement!;
    if (!(n as Text).data.trim() || el.closest('[inert], :disabled, script, style, .plate') || !el.checkVisibility({ visibilityProperty: true })) continue;
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    const chain: Element[] = [];
    for (let e: Element | null = el; e; e = e.parentElement) chain.unshift(e);
    const styles = chain.map((e) => getComputedStyle(e)), grounds = [[255, 255, 255, 1]];
    if (styles.some((cs) => cs.backgroundImage !== 'none')) continue;
    for (const cs of styles) grounds.push(over(rgba(cs.backgroundColor), grounds.at(-1)!));
    const own = styles.at(-1)!;
    let ink = over(rgba(own.color), grounds.at(-1)!), ground = grounds.at(-1)!, scale = 1, alpha = 1;
    for (let i = chain.length - 1; i >= 0; i--) {
      const o = +styles[i].opacity;
      alpha *= o;
      ink = over([...ink.slice(0, 3), o], grounds[i]);
      ground = over([...ground.slice(0, 3), o], grounds[i]);
      if (styles[i].scale !== 'none') scale *= parseFloat(styles[i].scale);
    }
    if (alpha < 0.05) continue; // faded out: a closed row's text
    const [hi, lo] = [lum(ink), lum(ground)].sort((x, y) => y - x), ratio = (hi + 0.05) / (lo + 0.05);
    const size = parseFloat(own.fontSize) * scale, need = size >= 24 || (size >= 18.66 && +own.fontWeight >= 700) ? 3 : 4.5;
    if (ratio < need) out.push({ text: (n as Text).data.trim().slice(0, 30), ratio: +ratio.toFixed(2), need, size: +size.toFixed(1) });
  }
  return out;
}
