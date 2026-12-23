import { expect, test, type Page } from '@playwright/test';

const routes = ['/', '/projects', '/music', '/about'];
// The home page has no top bar at any width (its own chips link every section).
const barRoutes = routes.filter((route) => route !== '/');
const phones = [
  { name: 'iPhone 13', viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 },
  { name: 'small phone', viewport: { width: 375, height: 667 }, deviceScaleFactor: 2 },
  { name: 'wide phone', viewport: { width: 430, height: 932 }, deviceScaleFactor: 3 },
] as const;

async function expectNoHorizontalOverflow(page: Page, route: string) {
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, `${route} horizontal overflow`).toBeLessThanOrEqual(0);
}

for (const phone of phones) {
  test.describe(phone.name, () => {
    test.use({
      viewport: phone.viewport,
      deviceScaleFactor: phone.deviceScaleFactor,
      hasTouch: true,
      isMobile: true,
    });

    test('home is a phone-first poster with no top bar @smoke', async ({ page }, testInfo) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

      await page.goto('/');
      await expect(page.locator('.sw-nav')).toHaveCount(0);
      // The hero is one screen: name, sentence, the three chips and the scroll cue all on it.
      const hero = (await page.locator('.sw-home-hero').boundingBox())!;
      expect(hero.height).toBeCloseTo(phone.viewport.height, 0);
      expect(await page.locator('.sw-home-name').evaluate((heading) => heading.getBoundingClientRect().right <= innerWidth)).toBe(true);
      const chips = page.locator('.sw-home-ways a');
      await expect(chips).toHaveCount(3);
      for (const chip of await chips.all()) {
        const box = (await chip.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.y + box.height).toBeLessThanOrEqual(phone.viewport.height);
      }
      const cue = (await page.locator('.sw-home-cue').boundingBox())!;
      expect(cue.height).toBeGreaterThanOrEqual(44);
      expect(cue.y + cue.height).toBeLessThanOrEqual(phone.viewport.height);
      // Phones get the line and ball down the left margin, and no theme switch. The hero's copy keeps the poster's
      // own margin (the ball's left edge is on it too) and lies over the line: the line has a gap from the top of the
      // name to the foot of the chips. (Below the hero the content sits beside the line: swiss-mobile-touch.spec.ts.)
      const ball = (await page.locator('.sw-home-hero > .sw-home-path i').boundingBox())!;
      expect(ball.x).toBeGreaterThanOrEqual(8);
      for (const copy of ['.sw-home-name', '.sw-home-hero-line', '.sw-home-ways']) {
        expect((await page.locator(copy).boundingBox())!.x, `${copy} at the hero's margin`).toBeCloseTo(ball.x, 0);
      }
      const line = page.locator('.sw-home-hero > .sw-home-path');
      const gap = await line.evaluate((el) => ['--cover-top', '--cover-end'].map((n) => parseFloat(el.style.getPropertyValue(n)) + el.getBoundingClientRect().top));
      expect(gap[0]).toBeLessThanOrEqual((await page.locator('.sw-home-name').boundingBox())!.y);
      const ways = (await page.locator('.sw-home-ways').boundingBox())!;
      expect(gap[1]).toBeGreaterThanOrEqual(ways.y + ways.height);
      expect(await line.evaluate((el) => getComputedStyle(el).backgroundImage)).toMatch(/^linear-gradient/);
      await expect(page.getByRole('navigation', { name: 'Site themes' })).toBeHidden();
      // The page scrolls, with no sideways overflow from top to bottom.
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      expect(height).toBeGreaterThan(phone.viewport.height * 3);
      for (let y = 0; y < height; y += phone.viewport.height) {
        await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' }), y);
        await expectNoHorizontalOverflow(page, `/ at ${y}px`);
      }
      // At the end, every card to another section is a full-width tap target.
      for (const card of await page.locator('.sw-home-ends a').all()) await expect(card).toBeVisible();
      await testInfo.attach(`swiss-home-${phone.viewport.width}`, {
        body: await page.screenshot(),
        contentType: 'image/png',
      });
      expect(errors).toEqual([]);
    });

    test('compact navigation is tappable on every main route and hides themes @core', async ({ page }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });

      for (const route of barRoutes) {
        await page.goto(route);
        await expect(page.locator('.sw-nav')).toBeVisible();
        const menu = page.getByRole('button', { name: 'menu', exact: true });
        await expect(menu).toBeVisible();
        expect((await menu.boundingBox())?.height).toBeGreaterThanOrEqual(44);
        await menu.click();
        await expect(menu).toHaveAttribute('aria-expanded', 'true');
        const mobileNav = page.getByRole('navigation', { name: 'Mobile primary' });
        await expect(mobileNav.getByRole('link', { name: 'projects', exact: true })).toBeVisible();
        expect((await mobileNav.getByRole('link', { name: 'projects', exact: true }).boundingBox())?.height).toBeGreaterThanOrEqual(44);
        // Phones carry no theme switcher (design decision): it must not be visible in the menu.
        await expect(page.locator('#sw-mobile-menu').getByRole('navigation', { name: 'Site themes' })).toBeHidden();
        await expectNoHorizontalOverflow(page, route);
        await menu.click();
      }
      expect(errors).toEqual([]);
    });
  });
}

test.describe('compact fine-pointer navigation', () => {
  test.use({ viewport: { width: 540, height: 720 }, hasTouch: false, isMobile: false });

  test('keeps the 16px primary links in one tappable row when they fit', async ({ page }) => {
    await page.goto('/projects'); // the home page has no bar
    const primary = page.getByRole('navigation', { name: 'Primary' });
    await expect(primary).toBeVisible();
    await expect(page.getByRole('button', { name: 'menu', exact: true })).toBeHidden();
    const links = primary.getByRole('link');
    await expect(links).toHaveCount(4);
    for (const link of await links.all()) {
      await expect(link).toHaveCSS('font-size', '16px');
      expect((await link.boundingBox())?.height).toBeGreaterThanOrEqual(44);
    }
    await expectNoHorizontalOverflow(page, '/projects at 540px');
  });
});

for (const viewport of [{ width: 844, height: 390 }, { width: 915, height: 412 }]) {
  test.describe(`touch landscape chrome ${viewport.width}`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });
    test('keeps phone navigation and hides desktop chrome on every route', async ({ page }) => {
      for (const route of barRoutes) {
        await page.goto(route);
        await expect(page.locator('.sw-nav')).toHaveCSS('opacity', '1');
        await expect(page.locator('.sw-nav-links')).toBeHidden();
        const menu = page.locator('.sw-menu-toggle');
        await menu.tap();
        await expect(menu).toHaveAttribute('aria-expanded', 'true');
        await expect(page.locator('.sw-mobile-primary')).toBeVisible();
        for (const target of await page.locator('.sw-wordmark, .sw-menu-toggle, .sw-mobile-primary a').all()) {
          const box = (await target.boundingBox())!;
          expect(box.width).toBeGreaterThanOrEqual(44);
          expect(box.height).toBeGreaterThanOrEqual(44);
        }
        for (const hidden of await page.locator('.sw-themes, .sw-rail-links').all()) await expect(hidden).toBeHidden();
        await expectNoHorizontalOverflow(page, route);
        await menu.tap();
      }
    });
  });
}

test('fine-pointer landscape retains desktop navigation', async ({ page }) => {
  await page.setViewportSize({ width: 915, height: 412 });
  await page.goto('/projects');
  await expect(page.locator('.sw-nav-links')).toBeVisible();
  await expect(page.locator('.sw-menu-toggle')).toBeHidden();
  await expect(page.locator('.sw-rail-links')).toBeVisible();
});
