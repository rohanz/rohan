import { test, expect } from '@playwright/test';

// GitHub Pages serves one 404 file, classic's (pages/404.astro). A missing /gallery/... address is sent from it,
// before it paints, to gallery's own (pages/gallery/404.astro), which puts the address asked for back in the bar.
// astro preview and the Pages-like server both serve dist/404.html for a missing address.

test('a missing gallery address shows gallery\'s 404, links home to /gallery/, and keeps the address @core', async ({ page }) => {
  // no flash of classic's page: the served file hides the page and leaves before <html>, so before any style or body
  const served = await (await page.request.get('/gallery/projects/no-such-page/')).text();
  const branch = served.indexOf("location.replace('/gallery/404/?'");
  expect(branch).toBeGreaterThan(-1);
  expect(served.indexOf("visibility = 'hidden'")).toBeLessThan(branch);
  expect(branch).toBeLessThan(served.indexOf('<html lang'));
  const painted: string[] = [];
  page.on('framenavigated', (f) => { if (f === page.mainFrame()) painted.push(new URL(f.url()).pathname); });
  const response = await page.goto('/gallery/projects/no-such-page/?x=1#top');
  expect(response?.status()).toBe(404);
  await expect(page.locator('html')).toHaveClass(/theme-gallery/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('page not found');
  await expect(page.getByRole('link', { name: 'back home' })).toHaveAttribute('href', '/gallery/');
  await expect.poll(() => page.evaluate(() => location.pathname + location.search + location.hash)).toBe('/gallery/projects/no-such-page/?x=1#top');
  expect(painted).toContain('/gallery/404/');
});

test('classic keeps its own 404 for every other missing address @core', async ({ page }) => {
  const response = await page.goto('/projects/no-such-page/');
  expect(response?.status()).toBe(404);
  await expect(page.locator('html')).toHaveClass(/theme-swiss/);
  await expect(page.locator('html')).not.toHaveAttribute('style', /visibility/);
  await expect(page.getByRole('link', { name: 'back home' })).toHaveAttribute('href', '/');
});
