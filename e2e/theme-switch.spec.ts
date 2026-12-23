import { readdirSync, readFileSync } from 'node:fs';
import { parseFrontmatter } from '@astrojs/markdown-remark';
import { expect, test, devices } from '@playwright/test';

const pref = (page: import('@playwright/test').Page) =>
  page.evaluate(() => localStorage.getItem('site:themePref'));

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
  const switchLink = page.locator('.top-bar .transit-theme-switch');
  await expect(page.locator('[data-theme-pref="default"]')).toHaveCount(1);
  await expect(switchLink).toHaveAccessibleName('Classic Mode');
  await expect(switchLink).toHaveAttribute('href', '/projects');
  await expect(switchLink).toHaveAttribute('data-astro-reload', '');
  const before = await page.evaluate(() => performance.timeOrigin);
  await switchLink.click();
  await expect(page).toHaveURL(/\/projects\/?$/);
  expect(await page.evaluate(() => performance.timeOrigin)).not.toBe(before);
  await expect.poll(() => pref(page)).toBe('default');
});

test('transit detail header has every theme switch after the back control', async ({ page }) => {
  await page.goto('/transit/projects/careersphere');
  const actions = page.locator('.sign-header-actions');
  await expect(page.locator('[data-theme-pref="default"]')).toHaveCount(1);
  await expect(page.locator('[data-theme-pref="blueprint"]')).toHaveCount(1);
  await expect(page.locator('[data-theme-pref="gallery"]')).toHaveCount(1);
  await expect(actions.locator('.transit-theme-switch')).toHaveAttribute('href', '/projects/careersphere');
  await expect(actions.locator('.blueprint-theme-switch')).toHaveAttribute('href', '/blueprint/?p=' + encodeURIComponent('/blueprint/projects/careersphere'));
  await expect(actions.locator('.gallery-theme-switch')).toHaveAttribute('href', '/gallery/projects/careersphere/');
  await expect(actions.locator('a')).toHaveCount(4);
  await expect(actions.locator('a').nth(0)).toHaveAccessibleName('‹ back');
  await expect(actions.locator('a').nth(1)).toHaveAccessibleName('Classic Mode');
  await expect(actions.locator('a').nth(2)).toHaveAccessibleName('Blueprint Mode');
  await expect(actions.locator('a').nth(3)).toHaveAccessibleName('Gallery Mode');
});

test('transit sign title never runs under the four header pills', async ({ page }) => {
  // the longest sign names; the title is centred and capped (global.css, .sign-title), and gives way below 1160px
  for (const width of [1024, 1100, 1180, 1280, 1440]) {
    await page.setViewportSize({ width, height: 700 });
    for (const slug of ['tesla-feed', 'quantlab-systems', 'clickstream-engine']) {
      await page.goto(`/transit/projects/${slug}`);
      const [title, actions] = await Promise.all(['.sign-title', '.sign-header-actions'].map((s) => page.locator(s).boundingBox()));
      if (title!.width > 0) expect(title!.x + title!.width, `${slug} at ${width}`).toBeLessThanOrEqual(actions!.x);
      expect(actions!.x + actions!.width, `${slug} at ${width}`).toBeLessThanOrEqual(width);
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
    const pill = page.locator('.gallery-theme-switch');
    await expect(pill).toHaveCount(1);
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
