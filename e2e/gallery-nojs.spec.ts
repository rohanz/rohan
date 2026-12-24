import { test, expect } from '@playwright/test';

// Without scripts (music.css and projects.css, "without scripts"): controls that only a script runs are not
// shown, and what they would reveal is. With scripts the same pages show their controls.
test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('music: no song buttons or player, and all four songs with their titles and links @core', async ({ page }) => {
    await page.goto('/gallery/music/');
    await expect(page.locator('[data-go]').first()).toBeHidden();
    await expect(page.locator('[data-play]')).toBeHidden();
    const songs = page.locator('.m-song');
    await expect(songs).toHaveCount(4);
    for (const song of await songs.all()) {
      await expect(song.locator('.m-name')).toBeVisible();
      for (const link of await song.locator('a.m-pill').all()) await expect(link).toBeVisible();
    }
    // every link reachable by Tab: none inside an inert or hidden song
    const reachable = await page.locator('.m-song a.m-pill').evaluateAll((links) => links.every((a) => !a.closest('[inert]') && a.checkVisibility()));
    expect(reachable).toBe(true);
  });

  test('home on a desktop: the stacked page, every stop readable as it scrolls, the foot at its end', async ({ page }) => {
    // the stage cannot change stop without its script, so it would stay on the first screen (home.css)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/gallery/');
    await expect(page.locator('.home .stage')).toBeHidden();
    const stops = page.locator('.home .stop');
    expect(await stops.count()).toBeGreaterThan(2);
    for (const stop of await stops.all()) await expect(stop.locator('> .trio')).toBeVisible();
    const last = page.locator('.home .stop').last().locator('a').first();
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.sitefoot')!).position)).not.toBe('fixed');
  });

  test('projects: no filters, every card @core', async ({ page }) => {
    await page.goto('/gallery/projects/');
    await expect(page.locator('.pj-filters')).toBeHidden();
    const items = page.locator('.pj-item');
    expect(await items.count()).toBeGreaterThan(0);
    for (const item of await items.all()) await expect(item).toBeVisible();
  });
});

test('with scripts: the song buttons, the player and the filters are shown, and one song at a time @core', async ({ page }) => {
  await page.goto('/gallery/music/');
  await expect(page.locator('[data-go]').first()).toBeVisible();
  await expect(page.locator('[data-play]')).toBeVisible();
  await expect(page.locator('.m-name').first()).toBeHidden();
  await expect(page.locator('.m-song[inert]')).toHaveCount(3);
  await page.goto('/gallery/projects/');
  await expect(page.locator('.pj-filters')).toBeVisible();
});
