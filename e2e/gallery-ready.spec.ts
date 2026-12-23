// Gallery's scripts start once the HTML is parsed (scripts/gallery/ready.ts), not at Astro's first
// astro:page-load, which waits for the window's `load` and so for every eager painting. And the paintings'
// reveal (GalleryLayout.astro) works in a browser without checkVisibility (Safari before 17.4).
import { expect, test, type Page, type Route } from '@playwright/test';
import { VIEWPORTS } from './gallery-helpers';

/** Holds every painting and cover (AVIF, WebP) until released, so the window's `load` cannot happen. */
async function holdPictures(page: Page) {
  const held: Route[] = [];
  await page.route(/\.(avif|webp)(\?|$)/, (route) => { held.push(route); });
  return {
    count: () => held.length,
    release: async () => {
      await page.unroute(/\.(avif|webp)(\?|$)/);
      for (const r of held.splice(0)) await r.continue().catch(() => {});
    },
  };
}

test('with the paintings held back, the theme menu opens and home\'s stage follows the scroll @core', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);
  const pictures = await holdPictures(page);
  await page.goto('/gallery/', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => pictures.count()).toBeGreaterThan(0);
  expect(await page.evaluate(() => document.readyState)).not.toBe('complete');
  const menu = page.locator('button[aria-controls="theme-menu"]');
  await menu.click();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await page.keyboard.press('PageDown');
  await expect.poll(() => page.evaluate(() =>
    [...document.querySelector('.stage [data-frame="centre"]')!.children].findIndex((s) => (s as HTMLElement).dataset.at === '0'))).toBe(1);
  expect(await page.evaluate(() => document.readyState), 'still before load').not.toBe('complete');
  await pictures.release();
});

test('the late load event does not set a page up a second time @core', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);
  const pictures = await holdPictures(page);
  await page.goto('/gallery/projects/', { waitUntil: 'domcontentloaded' });
  await expect.poll(() => pictures.count()).toBeGreaterThan(0);
  await pictures.release();
  await page.waitForLoadState('load');
  await page.waitForTimeout(300);
  // a filter press changes the count once: a second set-up would answer every press twice and toggle back
  const filter = page.locator('.pj-filters a').nth(1);
  await filter.click();
  await expect(filter).toHaveAttribute('aria-current', 'true');
  await expect(page).toHaveURL(new RegExp(`${await filter.getAttribute('href')}$`));
});

test('without checkVisibility (Safari before 17.4) a painting still appears, without the fade, and nothing throws @core', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { delete (Element.prototype as { checkVisibility?: unknown }).checkVisibility; });
  await page.setViewportSize(VIEWPORTS.desktop);
  const pictures = await holdPictures(page);
  await page.goto('/gallery/projects/room/', { waitUntil: 'domcontentloaded' });
  const img = page.locator('.pg-pic img[data-art]');
  await expect(img).toHaveClass(/ph-wait/);
  await page.waitForTimeout(200); // past the 100 ms in which a picture is shown at once anyway
  await pictures.release();
  await expect(img).not.toHaveClass(/ph-wait/);
  await expect(img).not.toHaveClass(/ph-fade/);
  await expect.poll(() => img.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  expect(errors).toEqual([]);
});
