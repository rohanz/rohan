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
