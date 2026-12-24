// The gallery theme keeps the next page fresh (scripts/gallery/fresh.ts): a link pointed at or focused is fetched
// again once its prefetched copy may be stale, so a tab left open still changes page at once.
import { expect, test } from '@playwright/test';

test('a link pointed at is fetched again only once its copy may be stale @core', async ({ page }) => {
  await page.clock.install();
  const asked: string[] = [];
  page.on('request', (r) => { if (/\/gallery\/about\/?$/.test(new URL(r.url()).pathname)) asked.push(r.resourceType()); });
  await page.goto('/gallery/projects');
  const about = page.locator('.bar nav a[href$="/gallery/about/"], .bar nav a[href$="/gallery/about"]').first();
  await expect(about).toBeVisible();
  await page.waitForLoadState('networkidle'); // Astro's own prefetch of the visible links
  const before = asked.length;

  await about.hover();
  await page.waitForTimeout(300);
  expect(asked.length, 'fresh: not fetched again').toBe(before);

  await page.mouse.move(600, 500);
  await page.clock.fastForward(9 * 60_000 + 1000);
  await about.hover();
  await expect.poll(() => asked.length, { message: 'stale: fetched again on the pointer' }).toBe(before + 1);

  // and not on every pass of the pointer after that
  await page.mouse.move(600, 500);
  await about.hover();
  await page.waitForTimeout(300);
  expect(asked.length).toBe(before + 1);

  // the keyboard's focus counts as the pointer does
  await page.clock.fastForward(9 * 60_000 + 1000);
  await about.focus();
  await expect.poll(() => asked.length).toBe(before + 2);
});
