import { readdirSync, readFileSync } from 'node:fs';
import { parseFrontmatter } from '@astrojs/markdown-remark';
import { expect, test, devices } from '@playwright/test';

const pref = (page: import('@playwright/test').Page) =>
  page.evaluate(() => localStorage.getItem('site:themePref'));

/** Opens transit's theme menu (TransitThemeSwitch.astro) and returns its link to `theme`'s pref. */
async function transitMenu(page: import('@playwright/test').Page, preference: string) {
  await page.locator('.tt-theme-box').click();
  await expect(page.locator('.tt-theme-menu')).toBeVisible();
  return page.locator(`.tt-theme-menu a[data-theme-pref="${preference}"]`);
}

test('default to transit preserves the current article path and stores preference @smoke', async ({ page }) => {
  await page.goto('/projects/careersphere');
  const switchLink = page.locator('.sw-footer [data-theme-pref="transit"]');
  await expect(switchLink).toHaveAttribute('href', '/transit/projects/careersphere');
  await expect(switchLink).toHaveAttribute('data-astro-reload', '');
  const before = await page.evaluate(() => performance.timeOrigin);
  await switchLink.click();
  await expect(page).toHaveURL(/\/transit\/projects\/careersphere\/?$/);
  expect(await page.evaluate(() => performance.timeOrigin)).not.toBe(before);
  await page.screenshot({ timeout: 5000 });
  await expect.poll(() => pref(page)).toBe('transit');
});

test('transit to default preserves the current path and is never captured by the ride engine @smoke', async ({ page }) => {
  await page.goto('/transit/projects');
  await expect(page.locator('[data-theme-pref="default"]')).toHaveCount(1);
  const switchLink = await transitMenu(page, 'default');
  await expect(page.locator('.top-bar .tt-theme-menu')).toBeVisible();
  await expect(switchLink).toHaveAccessibleName('Classic Mode');
  await expect(switchLink).toHaveAttribute('href', '/projects');
  await expect(switchLink).toHaveAttribute('data-astro-reload', '');
  const before = await page.evaluate(() => performance.timeOrigin);
  await switchLink.click();
  await expect(page).toHaveURL(/\/projects\/?$/);
  expect(await page.evaluate(() => performance.timeOrigin)).not.toBe(before);
  await expect.poll(() => pref(page)).toBe('default');
});

test('transit detail header: the back pill, then one theme menu listing the four themes', async ({ page }) => {
  await page.goto('/transit/projects/careersphere');
  const actions = page.locator('.sign-header-actions');
  for (const preference of ['default', 'blueprint', 'gallery']) await expect(page.locator(`[data-theme-pref="${preference}"]`)).toHaveCount(1);
  await expect(actions.locator(':scope > *')).toHaveCount(2);
  await expect(actions.locator(':scope > a')).toHaveAccessibleName('‹ back');
  const box = actions.locator('.tt-theme-box');
  await expect(box).toHaveAccessibleName('Theme: Transit');
  await expect(box).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.tt-theme-menu')).toBeHidden();
  await box.click();
  await expect(box).toHaveAttribute('aria-expanded', 'true');
  const rows = page.locator('.tt-theme-menu li > *');
  await expect(rows).toHaveText(['Classic Mode', 'Transit Mode', 'Blueprint Mode', 'Gallery Mode']);
  // the current theme is marked and is not a link
  await expect(rows.nth(1)).toHaveAttribute('aria-current', 'true');
  expect(await rows.nth(1).evaluate((el) => el.tagName)).toBe('SPAN');
  await expect(actions.locator('.transit-theme-switch')).toHaveAttribute('href', '/projects/careersphere');
  await expect(actions.locator('.blueprint-theme-switch')).toHaveAttribute('href', '/blueprint/?p=' + encodeURIComponent('/blueprint/projects/careersphere'));
  await expect(actions.locator('.blueprint-theme-switch')).toHaveAttribute('data-astro-prefetch', 'false');
  await expect(actions.locator('.gallery-theme-switch')).toHaveAttribute('href', '/gallery/projects/careersphere/');
  for (const link of await page.locator('.tt-theme-menu a').all()) {
    await expect(link).toHaveAttribute('data-astro-reload', '');
    await expect(link).toHaveAttribute('data-ride-ignore', '');
  }
});

test('transit theme menu opens and closes by mouse and keyboard, as gallery\'s does', async ({ page }) => {
  for (const path of ['/transit/', '/transit/projects/bqst']) {
    await page.goto(path);
    const box = page.locator('.tt-theme-box');
    const list = page.locator('.tt-theme-menu');
    const focus = () => page.evaluate(() => document.activeElement?.textContent?.trim());
    await box.click();
    await expect(list).toBeVisible();
    await box.click();
    await expect(list, `${path}: the pill closes it again`).toBeHidden();
    await box.click();
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
    await expect(box).toHaveAttribute('aria-expanded', 'false');
    expect(await focus(), 'Escape gives the focus back to the pill').toBe('Theme: Transit');
    await box.click();
    await page.mouse.click(640, 37); // the middle of the header bar: nothing there navigates
    await expect(list, 'a press elsewhere closes it').toBeHidden();
    await box.focus();
    const keys: string[] = [];
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp']) {
      await page.keyboard.press(key);
      keys.push(String(await focus()));
    }
    expect(keys, 'down from the pill into the list, along it and round').toEqual(['Classic Mode', 'Blueprint Mode', 'Gallery Mode', 'Classic Mode', 'Gallery Mode']);
    await page.keyboard.press('Tab');
    await expect(list, 'the focus leaving it closes it').toBeHidden();
    await box.focus();
    await page.keyboard.press('Enter');
    await expect(list, 'Enter on the pill opens it').toBeVisible();
  }
});

test('classic rail switch is two by two like the social links above it; footer and home keep a row', async ({ page }) => {
  for (const width of [1100, 1280, 1440, 1920, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ['/projects', '/music']) {
      await page.goto(path);
      const r = await page.evaluate(() => {
        const box = (el: Element) => el.getBoundingClientRect();
        const cells = [...document.querySelectorAll('.sw-rail-links nav.sw-themes > *')];
        const socials = [...document.querySelectorAll('.sw-rail-socials a')];
        return {
          order: cells.map((c) => c.textContent!.trim()),
          cells: cells.map((c) => { const b = box(c); return [Math.round(b.left), Math.round(b.top), b.width, b.height]; }),
          socials: socials.map((c) => { const b = box(c); return [Math.round(b.left), b.width, b.height]; }),
          clipped: [...cells, ...socials].some((c) => c.scrollWidth > c.clientWidth),
        };
      });
      const at = `${path} at ${width}`;
      expect(r.order, at).toEqual(['classic', 'transit', 'blueprint', 'gallery']);
      const [c, t, b, g] = r.cells;
      expect([c[1] === t[1], b[1] === g[1], b[1] > c[1]], `${at}: classic, transit / blueprint, gallery`).toEqual([true, true, true]);
      expect([c[0] === b[0], t[0] === g[0]], `${at}: two columns`).toEqual([true, true]);
      for (const cell of r.cells) {
        for (const social of r.socials) expect(Math.abs(cell[2] - social[1]), `${at}: as wide as every social cell`).toBeLessThanOrEqual(1);
        expect(Math.abs(cell[3] - r.socials[0][2]), `${at}: as tall as a social cell`).toBeLessThanOrEqual(1);
      }
      expect([c[0], t[0]], `${at}: on the social links' columns`).toEqual([r.socials[0][0], r.socials[1][0]]);
      expect(r.clipped, at).toBe(false);
    }
  }
  await page.setViewportSize({ width: 1100, height: 900 });
  for (const [path, where] of [['/projects/bqst', '.sw-footer'], ['/', '.sw-home-switch']]) {
    await page.goto(path);
    const tops = await page.locator(`${where} nav.sw-themes > *`).evaluateAll((els) => new Set(els.map((e) => Math.round(e.getBoundingClientRect().top))).size);
    expect(tops, `${where}: four in a row`).toBe(1);
  }
});

test('transit sign title shows in full beside the back pill and the theme menu', async ({ page }) => {
  // the title is centred and capped (global.css, .sign-title); every sign name must fit from 1024px
  const slugs = readdirSync('src/content/projects').filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3));
  for (const width of [1024, 1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 700 });
    for (const slug of slugs) {
      await page.goto(`/transit/projects/${slug}`);
      const r = await page.evaluate(() => {
        const title = document.querySelector<HTMLElement>('.sign-title')!;
        const t = title.getBoundingClientRect();
        const actions = document.querySelector('.sign-header-actions')!.getBoundingClientRect();
        const logo = document.querySelector('.sign-header .logo')!.getBoundingClientRect();
        return { cut: title.scrollWidth > title.clientWidth, right: t.right, left: t.left, actions: actions.left, actionsEnd: actions.right, logo: logo.right };
      });
      const at = `${slug} at ${width}`;
      expect(r.cut, `${at}: not truncated`).toBe(false);
      expect(r.right, at).toBeLessThanOrEqual(r.actions);
      expect(r.left, at).toBeGreaterThanOrEqual(r.logo);
      expect(r.actionsEnd, at).toBeLessThanOrEqual(width);
    }
  }
});

test('stored transit preference never auto-redirects a default entry', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('site:themePref', 'transit'));
  await page.goto('/');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('html')).toHaveClass(/theme-swiss/);
});

test('stored gallery preference never auto-redirects a default entry, on desktop or a phone', async ({ browser }) => {
  for (const options of [{}, devices['iPhone 13']]) {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    await page.addInitScript(() => localStorage.setItem('site:themePref', 'gallery'));
    for (const path of ['/', '/projects/bqst']) {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`${path === '/' ? '' : path}/?$`));
      await expect(page.locator('html')).toHaveClass(/theme-swiss/);
    }
    await context.close();
  }
});

// Gallery is a full theme: every other theme's switch offers it with the page kept, and gallery's menu leads
// back. The five kinds of page every theme has (blueprint's are SPA routes reached through its entry).
const PAGES = ['/', '/projects', '/projects/bqst', '/music', '/about'];
const galleryOf = (path: string) => (path === '/' ? '/gallery/' : `/gallery${path}/`);
// the address's path, either side of the trailing slash Pages adds (a blueprint home keeps its ?p= entry)
const landed = (page: import('@playwright/test').Page, path: string) =>
  expect.poll(() => new URL(page.url()).pathname.replace(/(.)\/$/, '$1')).toBe(path.replace(/(.)\/$/, '$1'));
const documentId = (page: import('@playwright/test').Page) => page.evaluate(() => performance.timeOrigin);

async function galleryMenuTo(page: import('@playwright/test').Page, theme: string) {
  // gallery's theme menu is a disclosure in the bottom bar (components/gallery/ThemeMenu.astro)
  await expect(async () => {
    await page.locator('.theme-box').click();
    await expect(page.locator('.theme-menu')).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  const link = page.locator(`.theme-menu a[data-theme-pref="${theme}"]`);
  const before = await documentId(page);
  await link.click();
  await expect.poll(() => documentId(page)).not.toBe(before);
}

// classic's about page carries no theme switch (no rail links, no footer), for any theme
for (const path of PAGES.filter((p) => p !== '/about')) {
  test(`classic ${path} to gallery and back keeps the page and stores each choice`, async ({ page }) => {
    await page.goto(path);
    // home's switch sits at the foot of the page; elsewhere the rail (projects, music) and the footer carry one
    const link = page.locator('nav.sw-themes:visible').first().getByRole('link', { name: 'gallery', exact: true });
    await expect(link).toHaveAttribute('href', galleryOf(path));
    await expect(link).toHaveAttribute('data-theme-pref', 'gallery');
    await expect(link).toHaveAttribute('data-astro-reload', '');
    const before = await documentId(page);
    await link.click();
    await landed(page, galleryOf(path));
    await expect(page.locator('html')).toHaveClass(/\btheme-gallery\b/);
    expect(await documentId(page)).not.toBe(before);
    await expect.poll(() => pref(page)).toBe('gallery');
    await galleryMenuTo(page, 'default');
    await landed(page, path);
    await expect(page.locator('html')).toHaveClass(/theme-swiss/);
    await expect.poll(() => pref(page)).toBe('default');
  });
}

for (const path of PAGES) {
  const transit = path === '/' ? '/transit' : `/transit${path}`;
  test(`transit ${path} to gallery and back keeps the page and stores each choice`, async ({ page }) => {
    await page.goto(transit);
    await expect(page.locator('.gallery-theme-switch')).toHaveCount(1);
    const pill = await transitMenu(page, 'gallery');
    await expect(pill).toHaveAccessibleName('Gallery Mode');
    await expect(pill).toHaveAttribute('href', galleryOf(path));
    await expect(pill).toHaveAttribute('data-astro-reload', '');
    const before = await documentId(page);
    await pill.click();
    await landed(page, galleryOf(path));
    await expect(page.locator('html')).toHaveClass(/\btheme-gallery\b/);
    expect(await documentId(page)).not.toBe(before);
    await expect.poll(() => pref(page)).toBe('gallery');
    await galleryMenuTo(page, 'transit');
    await landed(page, transit);
    await expect(page.locator('html')).toHaveClass(/theme-transit/);
    await expect.poll(() => pref(page)).toBe('transit');
  });
}

test.describe('blueprint and gallery', () => {
  // Blueprint is the built SPA, served with the Pages 404 fallback (tools/preview-ghpages.py).
  const staticBase = process.env.PW_STATIC_BASE_URL;
  test.skip(!staticBase, 'Set PW_STATIC_BASE_URL to tools/preview-ghpages.py serving dist.');
  test.use({ baseURL: staticBase, viewport: { width: 1440, height: 900 } });

  for (const path of PAGES) {
    test(`blueprint ${path} to gallery and back keeps the page and stores each choice`, async ({ page }) => {
      await page.route('**/gc.zgo.at/**', (route) => route.fulfill({ body: '', contentType: 'text/javascript' }));
      const blueprint = path === '/' ? '/blueprint/' : `/blueprint${path}`;
      await page.goto(blueprint);
      await page.waitForFunction(() => Boolean((window as any).__proto));
      await page.locator('#theme-btn').click();
      const items = page.locator('#theme-menu a');
      await expect(items).toHaveText(['classic', 'transit', 'blueprint', 'gallery']);
      const link = page.locator('#theme-menu a[data-theme="gallery"]');
      await expect(link).toHaveAttribute('href', galleryOf(path));
      const before = await documentId(page);
      await link.click();
      await landed(page, galleryOf(path));
      await expect(page.locator('html')).toHaveClass(/\btheme-gallery\b/);
      expect(await documentId(page)).not.toBe(before);
      await expect.poll(() => pref(page)).toBe('gallery');
      // Clicking on the arriving page also proves it draws: with blueprint's shell opting in to cross-document
      // view transitions, Chromium 149 left it frozen mid-transition (themes/blueprint/index.html).
      await galleryMenuTo(page, 'blueprint');
      await landed(page, blueprint);
      await page.waitForFunction(() => Boolean((window as any).__proto));
      await expect.poll(() => pref(page)).toBe('blueprint');
    });
  }
});

test.describe('phones', () => {
  const base = process.env.PW_STATIC_BASE_URL ?? process.env.PW_BASE_URL ?? 'http://localhost:4340';

  for (const path of PAGES) {
    test(`iPhone 13: gallery ${path} stays on gallery and its menu reaches classic with the page kept`, async ({ browser }) => {
      const context = await browser.newContext({ ...devices['iPhone 13'], baseURL: base });
      const page = await context.newPage();
      // even after choosing transit (whose own pages send a phone to classic), a gallery address stays put
      await page.addInitScript(() => localStorage.setItem('site:themePref', 'transit'));
      await page.goto(galleryOf(path));
      await page.waitForTimeout(300);
      await landed(page, galleryOf(path));
      await expect(page.locator('html')).toHaveClass(/\btheme-gallery\b/);
      await expect(async () => {
        await page.locator('.theme-box').tap();
        await expect(page.locator('.theme-menu')).toBeVisible({ timeout: 1000 });
      }).toPass({ timeout: 15_000 });
      const shown = page.locator('.theme-menu li:not([hidden]) a');
      await expect(shown).toHaveText(['classic']);
      await shown.tap();
      await landed(page, path);
      await expect(page.locator('html')).toHaveClass(/theme-swiss/);
      await context.close();
    });
  }

  for (const theme of ['transit', 'blueprint']) {
    test(`iPhone 13 with ?desktop: ${theme}'s switch offers gallery too`, async ({ browser }) => {
      test.skip(theme === 'blueprint' && !process.env.PW_STATIC_BASE_URL, 'blueprint needs the built SPA (PW_STATIC_BASE_URL)');
      const context = await browser.newContext({ ...devices['iPhone 13'], baseURL: base });
      const page = await context.newPage();
      await page.goto(`/${theme}/projects/bqst?desktop`);
      await page.waitForTimeout(300);
      expect(new URL(page.url()).pathname, 'not sent to classic').toMatch(new RegExp(`^/${theme}/projects/bqst/?$`));
      if (theme === 'transit') {
        await expect(page.locator('.gallery-theme-switch')).toHaveAttribute('href', '/gallery/projects/bqst/');
        // one pill for the themes now: the header's controls stay on the bar
        const bar = await page.locator('.sign-header-actions').boundingBox();
        expect(bar!.x + bar!.width).toBeLessThanOrEqual(390);
      } else {
        await page.waitForFunction(() => Boolean((window as any).__proto));
        // blueprint's desktop bar overlaps itself at phone width (its tabs cover the button), so the press is
        // dispatched; the menu's links are what is checked
        await page.locator('#theme-btn').dispatchEvent('click');
        await expect(page.locator('#theme-menu a[data-theme="gallery"]')).toHaveAttribute('href', '/gallery/projects/bqst/');
      }
      await context.close();
    });
  }
});

// The policy for every theme but the default: indexable, canonical and og:url on the classic page, and out of
// the sitemap (below), so a theme never competes with classic as duplicate content.
test('default, transit and gallery pages publish the classic canonical and og:url @smoke', async ({ page }) => {
  for (const path of ['/projects/careersphere', '/transit/projects/careersphere', '/gallery/projects/careersphere/']) {
    await page.goto(path);
    for (const [tag, attr] of [['link[rel="canonical"]', 'href'], ['meta[property="og:url"]', 'content']]) {
      await expect(page.locator(tag), `${path} ${tag}`).toHaveAttribute(attr, /^https:\/\/www\.rohanjk\.xyz\/projects\/careersphere\/?$/);
    }
    await expect(page.locator('meta[name="robots"]'), path).toHaveCount(0);
  }
});

test('sitemap contains canonical routes only', async () => {
  const xml = readFileSync('dist/sitemap-0.xml', 'utf8');
  const projects = readdirSync('src/content/projects').filter((file) => file.endsWith('.md'));
  const listedPaths = projects.filter((file) => {
    const { frontmatter } = parseFrontmatter(readFileSync(`src/content/projects/${file}`, 'utf8'));
    return !frontmatter.unlisted;
  }).map((file) => `/projects/${file.slice(0, -3)}/`);
  const expected = ['/', '/music/', '/projects/', '/about/', ...listedPaths]
    .map((path) => `https://www.rohanjk.xyz${path}`).sort();
  expect([...xml.matchAll(/<loc>(.*?)<\/loc>/g)].map((match) => match[1]).sort()).toEqual(expected);
  for (const excluded of ['/swatches', '/swiss', '/transit', '/blueprint', '/gallery', '/og/']) {
    expect(xml).not.toContain(excluded);
  }
});

for (const theme of ['transit', 'blueprint']) {
  test(`iPhone 13 ${theme} article entry lands on classic`, async ({ browser }) => {
    const context = await browser.newContext({ ...devices['iPhone 13'], baseURL: process.env.PW_STATIC_BASE_URL ?? process.env.PW_BASE_URL ?? 'http://localhost:4340' });
    const page = await context.newPage();
    await page.goto(`/${theme}/projects/bqst`);
    await expect(page).toHaveURL(/\/projects\/bqst\/?$/);
    await expect(page.locator('html')).toHaveClass(/theme-swiss/);
    await expect(page.locator('.sw-article-word')).toBeVisible();
    await context.close();
  });
}

for (const route of ['', '/projects', '/projects/bqst', '/music', '/about', '/swatches']) {
  test(`legacy Swiss ${route || '/'} redirects to classic`, async ({ page }) => {
    await page.goto(`/swiss${route}`);
    await expect.poll(() => new URL(page.url()).pathname.replace(/\/$/, '') || '/').toBe(route || '/');
    await expect(page.locator('html')).toHaveClass(/theme-swiss/);
  });
}
