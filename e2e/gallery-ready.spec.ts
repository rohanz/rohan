// The paintings' reveal (GalleryLayout.astro) works in a browser without checkVisibility (Safari before 17.4).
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

test('without checkVisibility (Safari before 17.4) a painting still appears, without the fade, and nothing throws', async ({ page }) => {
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
