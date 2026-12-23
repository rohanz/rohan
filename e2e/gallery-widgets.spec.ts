// The gallery write-up's article widgets (src/lib/visuals/*, started by scripts/article-widgets.ts,
// initGalleryWidgets; look: styles/gallery/widgets/*.css). For every article with widgets: each mount is filled,
// in both palettes; switching the palette repaints every drawn canvas; all text in the widgets reaches WCAG AA, as
// loaded and in the state every button pressed once in turn leaves (one audit at the end, not one per press: a
// state a later press undoes is not audited); nothing overflows sideways at 1280x640, 2560x1300 and on an
// iPhone 13. And the BQST player's failed load is told to the sound script (`gl:error`, AGENTS.md "Events").
// Not checked here: that a widget keeps its height while its data loads (gallery reserves none yet).
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { PALETTES, PHONE, VIEWPORTS, contrastAudit, setPalette, usePalette } from './gallery-helpers';

const url = (slug: string) => `/gallery/projects/${slug}/`;

/** Every article with a widget mount, and its mount ids, read from the markdown (`<div id="...">`). */
const ARTICLES: [string, string[]][] = readdirSync('src/content/projects')
  .filter((file) => file.endsWith('.md'))
  .map((file): [string, string[]] => [file.slice(0, -3), [...readFileSync(`src/content/projects/${file}`, 'utf8').matchAll(/<div id="([a-z0-9-]+)"/g)].map((m) => m[1])])
  .filter(([, ids]) => ids.length > 0);

/** Loads an article and waits until every mount has content and the canvases have been drawn. */
async function open(page: Page, slug: string, ids: string[]) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url(slug), { waitUntil: 'networkidle' });
  for (const id of ids) {
    const mount = page.locator(`[data-prose] #${id}`);
    await expect.poll(() => mount.evaluate((el) => el.childElementCount), `#${id} mounted`).toBeGreaterThan(0);
    // some families paint a chart only once it comes near the window (BQST's lab)
    await mount.scrollIntoViewIfNeeded();
  }
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  return errors;
}

/** Each canvas in the article that has been drawn, as a picture, keyed by its mount and index. */
const pictures = (page: Page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLCanvasElement>('[data-prose] canvas')]
  .map((c, i) => [`#${c.closest('[data-prose] > [id]')?.id} canvas ${i}`, c.width > 1 && c.height > 1 ? c.toDataURL() : null])));

/** Text in the mounts below AA, as readable lines. */
async function lowText(page: Page, ids: string[]) {
  const found: string[] = [];
  for (const id of ids) {
    for (const f of await page.evaluate(contrastAudit, { within: `[data-prose] #${id}` })) found.push(`#${id} "${f.text}" ${f.ratio}:1 (needs ${f.need})`);
  }
  return found;
}

/** Presses every enabled, visible button in the mounts once (buttons a press replaces are found again). */
async function pressEverything(page: Page, ids: string[]) {
  for (const id of ids) {
    const mount = page.locator(`[data-prose] #${id}`);
    const done = new Set<string>();
    for (let n = 0; n < 60; n++) {
      const next = await mount.evaluate((el, seen) => {
        const b = [...el.querySelectorAll<HTMLElement | SVGElement>('button, [role="button"]')].find((x) => !(x as HTMLButtonElement).disabled
          && !x.closest('[inert], [hidden]') && x.getClientRects().length && !seen.includes(`${x.textContent}|${x.getAttribute('aria-label') ?? ''}`));
        if (!b) return null;
        b.dispatchEvent(new MouseEvent('click', { bubbles: true })); // an SVG point (mle) has no .click()
        return `${b.textContent}|${b.getAttribute('aria-label') ?? ''}`;
      }, [...done]);
      if (next === null) break;
      done.add(next);
    }
  }
  await page.waitForTimeout(200);
}

/** What sticks out sideways: the page wider than the window, a widget part outside its mount, or a box that
 *  scrolls sideways. A tooltip or a visually hidden part (1px, clipped) is not counted. */
const overflow = (page: Page, ids: string[]) => page.evaluate((ids) => {
  const out: string[] = [];
  if (document.documentElement.scrollWidth > innerWidth) out.push(`page ${document.documentElement.scrollWidth} > ${innerWidth}`);
  for (const id of ids) {
    const mount = document.querySelector<HTMLElement>(`[data-prose] #${id}`)!;
    const edge = mount.getBoundingClientRect();
    for (const el of mount.querySelectorAll<HTMLElement>('*')) {
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || !el.checkVisibility({ visibilityProperty: true })) continue;
      const cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) out.push(`#${id} .${el.className || el.tagName} scrolls sideways (${el.scrollWidth} > ${el.clientWidth})`);
      // inside a box that clips or scrolls, the box is what is measured
      if (el.parentElement && el.parentElement !== mount && [...ancestors(el.parentElement, mount)].some((a) => getComputedStyle(a).overflowX !== 'visible')) continue;
      if (r.left < edge.left - 1 || r.right > edge.right + 1) out.push(`#${id} .${el.className || el.tagName} ${Math.round(r.left)}..${Math.round(r.right)} outside ${Math.round(edge.left)}..${Math.round(edge.right)}`);
    }
    if (edge.right > innerWidth) out.push(`#${id} ends at ${Math.round(edge.right)} past the window ${innerWidth}`);
  }
  function* ancestors(from: HTMLElement, stop: HTMLElement) { for (let a: HTMLElement | null = from; a && a !== stop; a = a.parentElement) yield a; }
  return [...new Set(out)];
}, ids);

test.describe('every family, both palettes', () => {
  test.use({ viewport: VIEWPORTS.desktop });
  for (const [slug, ids] of ARTICLES) {
    for (const palette of PALETTES) {
      test(`${slug} in ${palette}: mounted, AA as loaded and once every button has been pressed`, async ({ page }) => {
        test.setTimeout(120_000);
        await usePalette(page, palette);
        const errors = await open(page, slug, ids);
        for (const id of ids) expect((await page.locator(`[data-prose] #${id}`).boundingBox())!.height, `#${id}`).toBeGreaterThan(40);
        expect(await lowText(page, ids), 'as loaded').toEqual([]);
        await pressEverything(page, ids);
        expect(await lowText(page, ids), 'once every button has been pressed').toEqual([]);
        expect(errors).toEqual([]);
      });
    }

    test(`${slug}: switching the palette repaints every canvas`, async ({ page }) => {
      await usePalette(page, 'dawn');
      await open(page, slug, ids);
      const before = await pictures(page);
      test.skip(!Object.values(before).some(Boolean), 'no canvas drawn in this article');
      await setPalette(page, 'dusk');
      await page.waitForTimeout(400);
      const after = await pictures(page);
      const kept = Object.entries(before).filter(([key, was]) => was && was === after[key]).map(([key]) => key);
      expect(kept, 'canvases still in the dawn palette').toEqual([]);
    });
  }
});

// The phone as a whole device (touch, its pixel ratio), in its own context as the other gallery specs do.
const SIZES = [['1280x640', { viewport: VIEWPORTS.laptop }], ['2560x1300', { viewport: VIEWPORTS.wide }], ['iPhone 13', { ...PHONE }]] as const;
for (const [name, options] of SIZES) {
  test.describe(`no sideways overflow at ${name}`, () => {
    for (const [slug, ids] of ARTICLES) {
      test(slug, async ({ browser }) => {
        const context = await browser.newContext(options);
        const page = await context.newPage();
        await open(page, slug, ids);
        expect(await overflow(page, ids)).toEqual([]);
        await context.close();
      });
    }
  });
}

test('on a phone every text control is set at 16px at least (iOS Safari zooms into a smaller one)', async ({ browser }) => {
  const context = await browser.newContext({ ...PHONE });
  const page = await context.newPage();
  for (const [slug, ids] of ARTICLES) {
    await open(page, slug, ids);
    const small = await page.locator('[data-prose] :is(select, textarea, input:not([type=range], [type=checkbox], [type=radio]))').evaluateAll((els) => els
      .filter((el) => el.getClientRects().length && parseFloat(getComputedStyle(el).fontSize) < 16)
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}: ${getComputedStyle(el).fontSize}`));
    expect(small, slug).toEqual([]);
  }
  await context.close();
});

test('a BQST player whose takes fail to load tells the sound script (gl:error)', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);
  await page.route('**/assets/audio/bqst/**', (route) => route.abort());
  await open(page, 'bqst', ['bqst-audio-demo']);
  await page.evaluate(() => {
    (window as unknown as { heard: unknown[] }).heard = [];
    document.addEventListener('gl:error', (e) => (window as unknown as { heard: unknown[] }).heard.push((e as CustomEvent).detail));
  });
  const play = page.locator('#bqst-audio-demo .bqst-audio-play');
  await play.scrollIntoViewIfNeeded();
  await play.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { heard: unknown[] }).heard)).toEqual([{ source: 'bqst' }]);
  await expect(page.locator('#bqst-audio-demo .bqst-audio-demo')).toHaveClass(/is-error/);
});
