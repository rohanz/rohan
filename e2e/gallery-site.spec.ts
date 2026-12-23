// Rules for the whole gallery theme (/gallery/*): its head, and that it publishes exactly what classic does.
// Page behaviour lives in each page's own spec (gallery-home, gallery-nav, ...). AGENTS.md, "Gallery theme".
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { GALLERY_SECTIONS, projectSlugs, usePalette } from './gallery-helpers';

// Gallery is a visible theme under the policy transit follows: indexable (no robots meta), but its canonical and
// og:url are the classic page and the sitemap lists classic only (theme-switch.spec.ts), so it never competes
// with classic. Its own titles and share cards stay.
test('gallery home loads indexable, with the classic canonical @smoke', async ({ page }) => {
  const response = await page.goto('/gallery/');
  expect(response?.status()).toBe(200);
  await expect(page.locator('html')).toHaveClass(/\btheme-gallery\b/);
  await expect(page.locator('html')).toHaveAttribute('data-page', 'home');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /^https:\/\/www\.rohanjk\.xyz\/$/);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute('content', /^https:\/\/www\.rohanjk\.xyz\/$/);
});

test('every gallery page is indexable, with canonical and og:url on its classic page', async ({ page }) => {
  const { all } = projectSlugs();
  for (const path of [...GALLERY_SECTIONS, ...all.map((slug) => `/gallery/projects/${slug}/`)]) {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('meta[name="robots"]'), path).toHaveCount(0);
    const classic = path.replace(/^\/gallery/, '').replace(/\/$/, '') || '/';
    const href = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(new URL(href!).pathname.replace(/(.)\/$/, '$1'), path).toBe(classic);
    expect(await page.locator('meta[property="og:url"]').getAttribute('content'), path).toBe(href);
  }
});

test('gallery\'s page-not-found page stays out of search, as classic\'s does', async ({ page }) => {
  await page.goto('/gallery/404/');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex,nofollow');
});

test('llms.txt names gallery among the themes and lists classic URLs only', async ({ request }) => {
  const text = await (await request.get('/llms.txt')).text();
  expect(text).toContain('four visual themes');
  expect(text).toContain('/gallery/');
  expect(text).not.toMatch(/\]\(https:\/\/www\.rohanjk\.xyz\/gallery/);
});

test('every gallery page has a title, a description and a share card that exists at 1200x630, with its alt', async ({ page }) => {
  const { all } = projectSlugs();
  for (const path of [...GALLERY_SECTIONS, ...all.map((slug) => `/gallery/projects/${slug}/`)]) {
    await page.goto(path, { waitUntil: 'domcontentloaded' });
    expect(await page.title(), path).not.toBe('');
    expect(await page.locator('meta[name="description"]').getAttribute('content'), path).toBeTruthy();
    const image = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(await page.locator('meta[name="twitter:image"]').getAttribute('content'), path).toBe(image);
    expect(await page.locator('meta[property="og:image:alt"]').getAttribute('content'), path).toBeTruthy();
    // the card is a committed PNG in public/: its IHDR holds the size the meta tags claim
    const png = readFileSync(`public${new URL(image!).pathname}`);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)], `${path} ${image}`).toEqual([1200, 630]);
  }
});

test('in forced colours the current page, the chosen palette, the current song and the play icon still show', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/gallery/music/');
  const look = await page.evaluate(() => {
    const bg = (el: Element | null, pseudo?: string) => getComputedStyle(el!, pseudo).backgroundColor;
    const [dawn, dusk] = [...document.querySelectorAll('.themes button')];
    const icon = getComputedStyle(document.querySelector('.m-play i')!);
    return {
      current: bg(document.querySelector('.bar nav a[aria-current]')), other: bg(document.querySelector('.bar nav a:not([aria-current])')),
      chosen: bg(dawn, '::before'), unchosen: bg(dusk, '::before'),
      band: bg(document.querySelector('.m-list'), '::before'), panel: bg(document.querySelector('.m-index')),
      disc: bg(document.querySelector('.m-play')), triangle: [icon.borderLeftColor, icon.borderTopColor],
    };
  });
  expect(look.current).not.toBe(look.other);
  expect(look.chosen).not.toBe(look.unchosen);
  expect(look.band).not.toBe(look.panel);
  expect(look.disc).not.toBe(look.triangle[0]);
  expect(look.triangle[1]).toBe('rgba(0, 0, 0, 0)'); // the triangle's slanted sides stay transparent
});

test('every same-site page link gallery builds ends in a slash (GitHub Pages answers the bare address with a 301)', () => {
  const { all } = projectSlugs();
  const bare: string[] = [];
  for (const path of [...GALLERY_SECTIONS, ...all.map((slug) => `/gallery/projects/${slug}/`)]) {
    const html = readFileSync(`dist${path}index.html`, 'utf8');
    for (const [, href] of html.matchAll(/<a\b[^>]*\shref="([^"]+)"/g)) {
      const url = new URL(href, `https://www.rohanjk.xyz${path}`);
      if (url.origin !== 'https://www.rohanjk.xyz' || href.startsWith('#')) continue;
      if (/\.[a-z0-9]+$/i.test(url.pathname) || url.pathname.startsWith('/blueprint/')) continue; // files; blueprint's ?p= entry
      if (!url.pathname.endsWith('/')) bare.push(`${path} -> ${href}`);
    }
  }
  expect(bare).toEqual([]);
});

test('the palette is dawn by default and the stored one otherwise, also after a ClientRouter swap', async ({ page }) => {
  await page.goto('/gallery/');
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'dawn');
  await usePalette(page, 'dusk');
  await page.goto(`/gallery/projects/${projectSlugs().listed[0]}/`);
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'dusk');
  // A swap hands <html> the new page's attributes, which carry no palette: it must be applied again.
  await page.evaluate(() => { (window as unknown as { kept: boolean }).kept = true; });
  const link = page.locator('a[href^="/gallery/projects/"]').first();
  const to = (await link.getAttribute('href'))!;
  // by keyboard: on the stub pages the fixed bar lies over this link (the article slice gives it room)
  await link.focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(new RegExp(`${to}/?$`));
  expect(await page.evaluate(() => (window as unknown as { kept?: boolean }).kept), 'same document').toBe(true);
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'dusk');
});

// Privacy (gallery must never publish or link more than classic does).
const pageDirs = (root: string) => readdirSync(root, { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(`${root}/${d.name}/index.html`))
  // a renamed article's old URL (RenameRedirect) is classic's alone: gallery never published the old name
  .filter((d) => !readFileSync(`${root}/${d.name}/index.html`, 'utf8').includes('<title>Redirecting to:'))
  .map((d) => d.name).sort();

test('gallery builds exactly the write-ups classic builds', () => {
  const gallery = pageDirs('dist/gallery/projects');
  expect(gallery).toEqual(pageDirs('dist/projects'));
  expect(gallery).toEqual([...projectSlugs().all].sort());
});

test('no gallery page links an unlisted write-up, or a page outside gallery other than by its theme menu', async ({ page }) => {
  const { all, listed } = projectSlugs();
  const unlisted = all.filter((slug) => !listed.includes(slug));
  for (const path of [...GALLERY_SECTIONS, ...all.map((slug) => `/gallery/projects/${slug}/`)]) {
    await page.goto(path, { waitUntil: 'load' });
    // A write-up's own text may cross-link any article by URL, as in every theme: links inside [data-prose]
    // (the article slice marks its prose with it) are the author's, not the theme's lists. In-page links (the
    // skip link) are skipped. The theme menu links this same page in the other themes, which is allowed only
    // for the page's own slug. Blueprint's entry links carry their path in ?p=.
    const own = path.match(/\/projects\/([^/]+)\/$/)?.[1];
    const links = await page.locator('a[href]').evaluateAll((as) => as
      .filter((a) => !a.getAttribute('href')!.startsWith('#'))
      .map((a) => {
        const url = new URL((a as HTMLAnchorElement).href);
        return {
          to: url.searchParams.get('p') ?? url.pathname,
          path: url.pathname,
          here: url.origin === location.origin,
          menu: Boolean(a.closest('.theme-menu')),
          prose: Boolean(a.closest('[data-prose]')),
        };
      }));
    for (const { to, path: linked, here, menu, prose } of links) {
      // Every page a gallery page links on this site is a gallery page (the write-ups' own links are rewritten at
      // build time, components/gallery/Prose.astro): only the theme menu leaves, and files are not pages.
      if (here && !menu && !/\.[a-z0-9]+$/i.test(linked)) expect(linked, `${path} links ${linked}`).toMatch(/^\/gallery(\/|$)/);
      if (prose) continue;
      const slug = to.match(/^(?:\/[a-z]+)?\/projects\/([^/]+)\/?$/)?.[1];
      if (menu && slug === own) continue;
      expect(unlisted, `${path} links ${to}`).not.toContain(slug);
    }
  }
});

test('the paintings\' masters are not shipped: dist/_astro holds only their sized variants', () => {
  // art.ts reads a master's size through `clone`; reading a field directly makes astro:assets copy the
  // original (24 JPGs, about 15 MB, none linked). hero.jpg is still copied: no page shows it (it is only the
  // fallback paper colour, sampled by sharp), and astro:assets deletes an unused original only when it made
  // sized variants of it.
  const masters = readdirSync('src/assets/gallery/art').map((f) => f.replace(/\.jpg$/, ''));
  const shipped = readdirSync('dist/_astro').filter((f) => f.endsWith('.jpg')).map((f) => f.split('.')[0]);
  expect(shipped.filter((n) => masters.includes(n) && n !== 'hero')).toEqual([]);
});
