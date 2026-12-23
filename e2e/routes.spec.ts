// The core tier's floor for transit, gallery and blueprint: every kind of page loads without a script error and
// with nothing past the window's edge, and every widget mount in every write-up is filled, in each theme that draws
// them. Classic's own route smoke is in swiss.spec.ts (every route, desktop and phone). AGENTS.md, "Tests".
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { GALLERY_SECTIONS, PHONE } from './gallery-helpers';

/** Whatever in <main> reaches past the window's right edge, once the fonts are in, other than inside a scroll box (a
 *  code block, a table). Not scrollWidth: gallery's body is `overflow-x: clip`, so a paragraph wider than a phone is cut
 *  off without widening the page; and not innerWidth, which on a phone grows to fit the paragraph. clientWidth stays
 *  the device's width. (A mutation check found both blind spots, Dec 2026.) */
const pastTheEdge = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  const edge = document.documentElement.clientWidth;
  const scrolls = (el: Element) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return true;
    }
    return false;
  };
  return [...document.querySelectorAll('main *')]
    .filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.right > edge + 1 && getComputedStyle(el).position !== 'fixed' && !scrolls(el); })
    .slice(0, 5).map((el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`);
});

/** How far the page itself scrolls sideways. Transit lays some boxes past the window's edge on purpose (the map, a
 *  chart's bleed) and clips them, so it is held to what a reader can scroll, not to scrollWidth. */
const sideways = (page: Page) => page.evaluate(async () => {
  await document.fonts.ready;
  scrollTo(99_999, scrollY);
  const x = scrollX;
  scrollTo(0, scrollY);
  return x;
});

/** Errors a page throws or logs, from now on. */
function errorsOf(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}

const TRANSIT = ['/transit', '/transit/projects', '/transit/music', '/transit/about', '/transit/projects/bqst'];
const GALLERY = [...GALLERY_SECTIONS, '/gallery/projects/bqst/'];

for (const path of TRANSIT) {
  test(`transit ${path} renders without errors @core`, async ({ page }) => {
    const errors = errorsOf(page);
    expect((await page.goto(path))?.ok(), path).toBe(true);
    await expect(page.locator('html')).toHaveClass(/theme-transit/);
    await expect(path.includes('/projects/') ? page.locator('.article') : page.locator('.map-wrap')).toBeVisible();
    expect(await sideways(page), path).toBe(0);
    expect(errors).toEqual([]);
  });
}

for (const path of GALLERY) {
  test(`gallery ${path} renders without errors, and nothing is wider than the window, on a desktop or a phone @core`, async ({ page, browser }) => {
    const errors = errorsOf(page);
    expect((await page.goto(path))?.ok(), path).toBe(true);
    await expect(page.locator('html')).toHaveClass(/\btheme-gallery\b/);
    await expect(page.locator('main h1').first()).toBeAttached();
    expect(await pastTheEdge(page), path).toEqual([]);
    expect(errors).toEqual([]);
    const { defaultBrowserType: _, ...phone } = PHONE;
    const context = await browser.newContext(phone);
    const small = await context.newPage();
    const phoneErrors = errorsOf(small);
    await small.goto(path, { waitUntil: 'load' });
    expect(await pastTheEdge(small), `${path} on a phone`).toEqual([]);
    expect(phoneErrors).toEqual([]);
    await context.close();
  });
}

/** Every write-up with a widget mount, and its mount ids, read from the markdown (as gallery-widgets.spec.ts does). */
const ARTICLES: [string, string[]][] = readdirSync('src/content/projects')
  .filter((file) => file.endsWith('.md'))
  .map((file): [string, string[]] => [file.slice(0, -3), [...readFileSync(`src/content/projects/${file}`, 'utf8').matchAll(/<div id="([a-z0-9-]+)"/g)].map((m) => m[1])])
  .filter(([, ids]) => ids.length > 0);
test('the write-ups hold widget mounts to check @core', () => expect(ARTICLES.flatMap(([, ids]) => ids).length).toBeGreaterThanOrEqual(30));

// One test per theme, each write-up in turn: a family that fails to load or to start leaves its mounts empty.
for (const [theme, prefix, prose] of [['classic', '', '.article'], ['transit', '/transit', '.article'], ['gallery', '/gallery', '[data-prose]']] as const) {
  test(`${theme}: every widget mount in every write-up is filled @core`, async ({ page }) => {
    test.setTimeout(120_000);
    const errors = errorsOf(page);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const empty: string[] = [];
    for (const [slug, ids] of ARTICLES) {
      await page.goto(`${prefix}/projects/${slug}${theme === 'gallery' ? '/' : ''}`);
      for (const id of ids) {
        const mount = page.locator(`${prose} #${id}`);
        await mount.scrollIntoViewIfNeeded(); // some families start only near the window
        await expect.poll(() => mount.evaluate((el) => el.childElementCount), { timeout: 5000 }).toBeGreaterThan(0).catch(() => empty.push(`${slug} #${id}`));
      }
    }
    expect(empty, 'mounts left empty').toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('blueprint boots and draws its scene @core', async ({ page }) => {
  const errors = errorsOf(page);
  await page.goto('/blueprint/');
  await page.waitForFunction(() => Boolean((window as unknown as { __proto?: unknown }).__proto));
  await expect(page.locator('#app canvas')).toBeVisible();
  expect(errors).toEqual([]);
});
