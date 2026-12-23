// The gallery projects page (pages/gallery/projects/index.astro, scripts/gallery/projects.ts,
// styles/gallery/projects.css): the listed set, the filters and Back, the cards' arrival order, the tilt, and the
// fit at the theme's window sizes in both palettes.
import { readFileSync } from 'node:fs';
import { parseFrontmatter } from '@astrojs/markdown-remark';
import { expect, test, type Page } from '@playwright/test';
import { PALETTES, PHONE, PHONE_LANDSCAPE, VIEWPORTS, projectSlugs, usePalette } from './gallery-helpers';
import { matchesFilter, visibleProjectFilters } from '../src/data/project-filters';

const PATH = '/gallery/projects/';

/** Each listed project's technologies, read from its content file as the site reads it. */
function listedTech(): Record<string, string[]> {
  const { listed } = projectSlugs();
  return Object.fromEntries(listed.map((slug) => {
    const fm = parseFrontmatter(readFileSync(`src/content/projects/${slug}.md`, 'utf8')).frontmatter as { technologies?: string[] };
    return [slug, fm.technologies ?? []];
  }));
}

const shown = (page: Page) => page.$$eval('.pj-item:not([hidden])', (els) => els.map((el) => (el as HTMLElement).dataset.slug));

async function open(page: Page, hash = '') {
  await page.goto(PATH + hash);
  // the script has run once it has measured the filter row (--row-h on the page)
  await page.waitForFunction(() => !!document.querySelector<HTMLElement>('.pj')?.style.getPropertyValue('--row-h'));
}

test('every listed project has a card, in the collection order, and no unlisted one does', async ({ page }) => {
  const { all, listed } = projectSlugs();
  await open(page);
  const slugs = await page.$$eval('.pj-item', (els) => els.map((el) => (el as HTMLElement).dataset.slug));
  expect([...slugs].sort()).toEqual([...listed].sort());
  for (const slug of all.filter((s) => !listed.includes(s))) {
    await expect(page.locator(`main a[href^="/gallery/projects/${slug}"]`), slug).toHaveCount(0);
  }
  const order = (slug: string) => (parseFrontmatter(readFileSync(`src/content/projects/${slug}.md`, 'utf8')).frontmatter as { order: number }).order;
  expect(slugs).toEqual([...listed].sort((a, b) => order(a) - order(b)));
  // each card links its write-up; paintings below the first row are lazy
  for (const slug of slugs) await expect(page.locator(`.pj-item[data-slug="${slug}"] .pj-card`)).toHaveAttribute('href', `/gallery/projects/${slug}/`);
  // as served: the look-ahead (projects.ts) asks for the next cards once the page runs
  const served = await (await page.request.get(PATH)).text();
  const loading = await page.evaluate((html) => [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('.pj-item img')].map((img) => img.getAttribute('loading')), served);
  expect(loading.slice(0, 3).every((l) => l === 'eager')).toBe(true);
  expect(loading.slice(3).every((l) => l === 'lazy')).toBe(true);
  // the first card's painting is the page's largest first-screen picture (its LCP): it alone has high priority
  const priority = await page.$$eval('.pj-item img', (imgs) => imgs.map((img) => img.getAttribute('fetchpriority')));
  expect(priority.map((p) => p === 'high')).toEqual(priority.map((_, k) => k === 0));
});

test('the filters are the site\'s, and each shows exactly the projects it matches', async ({ page }) => {
  const tech = listedTech();
  const filters = visibleProjectFilters(Object.values(tech).flat());
  await open(page);
  await expect(page.locator('.pj-filters a')).toHaveText(['all', ...filters.map((f) => f.label)]);
  for (const f of filters) {
    await page.locator('.pj-filters a', { hasText: new RegExp(`^${f.label}$`) }).click();
    const want = Object.keys(tech).filter((slug) => matchesFilter(tech[slug], f.match));
    await expect.poll(() => shown(page), f.label).toEqual((await page.$$eval('.pj-item', (els) => els.map((el) => (el as HTMLElement).dataset.slug))).filter((s) => want.includes(s!)));
    await expect(page.locator('.pj-filters [aria-current]')).toHaveText(f.label);
    await expect(page.locator('.pj-count')).toHaveText(`${want.length} ${want.length === 1 ? 'project' : 'projects'}: ${f.label}`);
  }
  await page.locator('.pj-filters a', { hasText: /^all$/ }).click();
  await expect.poll(() => shown(page).then((s) => s.length)).toBe(Object.keys(tech).length);
});

test('a pressed filter brings the wall\'s top back; Back shows all again at the old place', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);
  await open(page);
  await page.evaluate(() => scrollTo({ top: 1500, behavior: 'instant' }));
  await page.waitForTimeout(300); // the router records the place on scrollend
  await page.locator('.pj-filters a[href="#machine-learning"]').click();
  await expect(page).toHaveURL(/#machine-learning$/);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeLessThan(200);
  const all = await page.locator('.pj-item').count();
  expect((await shown(page)).length).toBeLessThan(all);
  await page.goBack();
  await expect.poll(() => shown(page).then((s) => s.length)).toBe(all);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(1200);
  await page.goForward();
  await expect.poll(() => shown(page).then((s) => s.length)).toBeLessThan(all);
});

test('an address with a filter opens filtered, and its first row is fetched at once', async ({ page }) => {
  await open(page, '#audio');
  await expect(page.locator('.pj-filters [aria-current]')).toHaveText('audio');
  const items = await page.$$eval('.pj-item', (els) => els.map((el) => ({ hidden: (el as HTMLElement).hidden, eager: el.querySelector('img')?.loading === 'eager' })));
  expect(items.filter((i) => !i.hidden).length).toBeLessThan(items.length);
  expect(items.filter((i) => !i.hidden).slice(0, 3).every((i) => i.eager)).toBe(true);
  // a hash that names no filter (the skip link's) keeps the filter shown
  await page.evaluate(() => { location.hash = 'gl-main'; });
  await page.waitForTimeout(100);
  await expect(page.locator('.pj-filters [aria-current]')).toHaveText('audio');
});

test('cards arrive column by column, counted among the cards shown', async ({ page }) => {
  for (const [size, cols] of [[VIEWPORTS.desktop, 3], [{ width: 390, height: 844 }, 2]] as const) {
    await page.setViewportSize(size);
    await open(page);
    await page.locator('.pj-filters a[href="#finance"]').click();
    await expect(page).toHaveURL(/#finance$/);
    const cards = await page.$$eval('.pj-item:not([hidden])', (els) => els.map((el) => ({
      k: getComputedStyle(el).getPropertyValue('--k').trim(),
      delay: getComputedStyle(el).animationDelay,
      cols: getComputedStyle(el).getPropertyValue('--cols').trim(),
    })));
    expect(cards.length).toBeGreaterThan(cols);
    cards.forEach((c, k) => {
      expect(c.k).toBe(String(k));
      expect(c.cols).toBe(String(cols));
      expect(parseFloat(c.delay)).toBeCloseTo((2 + (k % cols)) * 0.055, 3);
    });
  }
});

test('a card leans to the pointer, and not under reduced motion', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);
  await open(page);
  const card = page.locator('.pj-item').nth(1);
  const over = async () => {
    await page.mouse.move(5, 5);
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.3, { steps: 3 });
    return page.evaluate(() => ({ on: document.querySelector('.pj')!.hasAttribute('data-tilt'), hover: !!document.querySelector('.pj-item.is-hover') }));
  };
  expect(await over()).toEqual({ on: true, hover: true });
  await page.mouse.move(5, 5);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.waitForTimeout(100);
  expect(await over()).toEqual({ on: false, hover: false });
});

/** What must hold at any size: nothing wider than the window, the slips inside their paintings. On desktop also:
 *  each name on one line (a phone's two columns wrap the longest), the cover pinned under the bar through the whole wall, the last cards ending on the
 *  cover's foot and the bottom bar's links in the band under it. */
async function checkFit(page: Page, desktop: boolean) {
  const facts = await page.evaluate(() => {
    const box = (el: Element | null) => el ? el.getBoundingClientRect().toJSON() as DOMRect : null;
    const names = [...document.querySelectorAll('.pj-name')].map((el) => {
      const lh = parseFloat(getComputedStyle(el).fontSize);
      return { text: el.textContent, lines: Math.round(el.getBoundingClientRect().height / lh) };
    });
    const slips = [...document.querySelectorAll('.pg-art .pl')].map((el) => {
      const s = el.getBoundingClientRect(), p = el.parentElement!.getBoundingClientRect();
      return s.left >= p.left && s.right <= p.right && s.top >= p.top;
    });
    return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, names, slips };
  });
  expect(facts.overflow).toBeLessThanOrEqual(0);
  expect(facts.slips.every(Boolean)).toBe(true);
  if (!desktop) return;
  for (const n of facts.names) expect(n.lines, n.text!).toBe(1);
  const at = (y: number | 'end') => page.evaluate(async (y) => {
    scrollTo({ top: y === 'end' ? document.documentElement.scrollHeight : y, behavior: 'instant' });
    // the cards rise in on arrival (8px, staggered): measure where they come to rest
    await Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const r = (s: string) => document.querySelector(s)!.getBoundingClientRect();
    const items = [...document.querySelectorAll('.pj-item:not([hidden])')];
    return {
      bar: r('.bar').bottom, cover: r('.pj-aside'), last: Math.max(...items.map((el) => el.getBoundingClientRect().bottom)),
      links: r('.sitefoot nav'), ctl: r('.foot-ctl'), h: innerHeight,
    };
  }, y);
  const top = await at(0);
  const end = await at('end');
  expect(Math.abs(end.cover.top - top.cover.top), 'the cover does not move').toBeLessThanOrEqual(1);
  expect(Math.abs(end.cover.top - end.bar)).toBeLessThanOrEqual(1);
  expect(Math.abs(end.last - end.cover.bottom), 'the wall ends on the cover\'s foot').toBeLessThanOrEqual(2);
  expect(end.links.top).toBeGreaterThan(end.cover.bottom);
  expect(end.links.bottom).toBeLessThanOrEqual(end.h);
  expect(end.ctl.top).toBeGreaterThan(end.cover.bottom);
  expect(Math.abs(end.ctl.left - end.cover.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(end.ctl.right - end.cover.right)).toBeLessThanOrEqual(1);
}

for (const palette of PALETTES) {
  for (const [name, size] of Object.entries(VIEWPORTS)) {
    test(`fits at ${name} ${size.width}x${size.height} in ${palette}`, async ({ page }) => {
      await usePalette(page, palette);
      await page.setViewportSize(size);
      await open(page);
      await checkFit(page, true);
    });
  }
  for (const [name, device] of [['portrait', PHONE], ['landscape', PHONE_LANDSCAPE]] as const) {
    test(`fits on an iPhone 13 ${name} in ${palette}`, async ({ browser }) => {
      const { defaultBrowserType: _, ...options } = device;
      const context = await browser.newContext(options);
      const page = await context.newPage();
      await usePalette(page, palette);
      await open(page);
      await checkFit(page, false);
      // the filters are one line, scrolled sideways
      const row = await page.locator('.pj-filters').evaluate((el) => ({ wide: el.scrollWidth > el.clientWidth }));
      if (name === 'portrait') expect(row.wide).toBe(true);
      await context.close();
    });
  }
}

for (const [name, device] of [['portrait', PHONE], ['landscape', PHONE_LANDSCAPE]] as const) {
  test(`on an iPhone 13 ${name} the filters are one line, and the chosen one is scrolled into it`, async ({ browser }) => {
    const { defaultBrowserType: _, ...options } = device;
    const context = await browser.newContext(options);
    const page = await context.newPage();
    const row = page.locator('.pj-filters');
    const check = async (at: string) => {
      const seen = await row.evaluate((el) => {
        const box = el.getBoundingClientRect(), word = el.querySelector('[aria-current]')!.getBoundingClientRect();
        return { height: box.height, inside: word.left >= box.left && word.right <= box.right };
      });
      expect(seen.inside, at).toBe(true);
      expect(seen.height, 'one line').toBeLessThan(50);
    };
    // opened with a filter in the address, then the last filter chosen on the open page (a hash change)
    await open(page, '#finance');
    await check('#finance');
    await page.evaluate(() => { location.hash = document.querySelector<HTMLAnchorElement>('.pj-filters a:last-child')!.hash; });
    await expect(row.locator('a').last()).toHaveAttribute('aria-current', 'true');
    await check('the last filter');
    await context.close();
  });
}

test('on a phone the filter row is shaded at an edge only while more words are hidden past it', async ({ browser }) => {
  const { defaultBrowserType: _, ...options } = PHONE;
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await open(page, '');
  const row = page.locator('.pj-filters');
  // brought into view at once: the page glides by default (scroll-behavior: smooth), and a strip taken while the
  // row still moves up the screen would hold a different slice of it
  await row.evaluate((el) => el.scrollIntoView({ block: 'nearest', behavior: 'instant' }));
  await page.evaluate(() => document.fonts.ready);
  // a strip 6px wide at each edge of the row, inset from its top and bottom: the shade is drawn under the words,
  // so these strips are ground and shade only (the row's padding is wider than them)
  const strip = async (side: 'left' | 'right') => {
    const box = (await row.boundingBox())!;
    const y = Math.ceil(box.y) + 4;
    return page.screenshot({ clip: { x: side === 'left' ? box.x : box.x + box.width - 6, y, width: 6, height: Math.floor(box.y + box.height) - 4 - y } });
  };
  // scrolled to a place, and still there two frames on, the row and the page both at rest
  const to = async (f: number) => {
    await row.evaluate((el, f) => { el.scrollTo({ left: (el.scrollWidth - el.clientWidth) * f, behavior: 'instant' }); }, f);
    await expect.poll(() => row.evaluate((el, f) => new Promise<boolean>((done) => {
      const at = () => [el.scrollLeft, el.getBoundingClientRect().top, scrollY].join();
      const was = at();
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const end = (el.scrollWidth - el.clientWidth) * f;
        done(at() === was && Math.abs(el.scrollLeft - end) < 1);
      }));
    }), f)).toBe(true);
  };
  await to(0);
  const startLeft = await strip('left'), startRight = await strip('right');
  await to(1);
  const endLeft = await strip('left'), endRight = await strip('right');
  expect(startLeft.equals(endRight), 'no shade at an end that is in view').toBe(true);
  expect(startRight.equals(startLeft), 'a shade where words are hidden (at the start, on the right)').toBe(false);
  expect(endLeft.equals(endRight), 'a shade where words are hidden (at the end, on the left)').toBe(false);
  await context.close();
});

test('arrived at by the router the page works, and after leaving it a hash change raises no error', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewportSize(VIEWPORTS.desktop);
  await page.goto('/gallery/about/');
  await page.locator('.bar nav a[href="/gallery/projects/"]').click();
  await page.waitForFunction(() => !!document.querySelector<HTMLElement>('.pj')?.style.getPropertyValue('--row-h'));
  await page.locator('.pj-filters a[href="#audio"]').click();
  await expect(page.locator('.pj-filters [aria-current]')).toHaveText('audio');
  await page.locator('.bar nav a[href="/gallery/about/"]').click();
  await expect(page.locator('html')).toHaveAttribute('data-page', 'about');
  await page.evaluate(() => { location.hash = 'audio'; });
  await page.waitForTimeout(100);
  expect(errors).toEqual([]);
});

// The paintings' reveal (GalleryLayout's head script, "Reading order"): a decoded picture on screen waits for the
// ones before it that are on screen and still loading, at most HOLD (250ms), and pictures freed together fade in
// 55ms apart. Images are held at the network, keyed by the painting's name (the file name's first part).
test.describe('paintings: reading order, the deadline, the look-ahead', () => {
  const IMAGES = /\/_astro\/[^/]+\.(avif|webp)(\?|$)/;
  const nameOf = (url: string) => url.split('/').pop()!.split('.')[0];
  async function holdByName(page: Page) {
    const held = new Map<string, { continue: () => Promise<void> }[]>();
    await page.route(IMAGES, (route) => {
      const n = nameOf(route.request().url());
      held.set(n, [...(held.get(n) ?? []), route]);
    });
    return async (name: string) => { for (const r of held.get(name) ?? []) await r.continue().catch(() => {}); held.delete(name); };
  }
  /** Records, per painting, when its picture stopped waiting and with what fade delay; and the layout shift. */
  async function watch(page: Page) {
    await page.addInitScript(() => {
      const w = window as unknown as { __shown: Record<string, { t: number; delay: string }>; __cls: number };
      w.__shown = {}; w.__cls = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
      new MutationObserver((ms) => {
        for (const m of ms) {
          const img = m.target as HTMLImageElement;
          if (m.oldValue?.includes('ph-wait') && !img.classList.contains('ph-wait')) w.__shown[img.dataset.art!] = { t: performance.now(), delay: img.style.transitionDelay };
        }
      }).observe(document, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
    });
  }
  const shownAt = (page: Page) => page.evaluate(() => (window as unknown as { __shown: Record<string, { t: number; delay: string }> }).__shown);
  const firstRow = (page: Page) => page.$$eval('.pj-item img', (els) => els.slice(0, 3).map((el) => (el as HTMLImageElement).dataset.art!));

  test('a row whose pictures arrive out of order is shown in reading order, together; nothing shifts', async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.laptop);
    await watch(page);
    const release = await holdByName(page);
    await page.goto(PATH, { waitUntil: 'domcontentloaded' });
    const [a, b, c] = await firstRow(page);
    await page.waitForTimeout(300);
    await release(c);
    await page.waitForTimeout(60);
    await release(b);
    await page.waitForTimeout(60);
    await release(a);
    await expect.poll(async () => Object.keys(await shownAt(page))).toEqual(expect.arrayContaining([a, b, c]));
    const s = await shownAt(page);
    // c and b were decoded first but waited for a: the three are freed at once, faded in left to right
    expect(Math.max(s[a].t, s[b].t, s[c].t) - Math.min(s[a].t, s[b].t, s[c].t)).toBeLessThan(50);
    expect([s[a].delay, s[b].delay, s[c].delay]).toEqual(['', '55ms', '110ms']);
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.001);
  });

  test('a picture waits for an earlier one at most a quarter of a second', async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.laptop);
    await watch(page);
    const release = await holdByName(page);
    await page.goto(PATH, { waitUntil: 'domcontentloaded' });
    const [a, , c] = await firstRow(page);
    await page.waitForTimeout(300);
    const t0 = await page.evaluate(() => performance.now());
    await release(c);
    await expect.poll(async () => (await shownAt(page))[c]?.t, { timeout: 3000 }).toBeGreaterThan(0);
    const waited = (await shownAt(page))[c].t - t0;
    expect(waited, 'held back for the earlier pictures').toBeGreaterThan(200);
    expect(waited, 'but not for long').toBeLessThan(700);
    expect((await shownAt(page))[a], 'the first is still loading').toBeUndefined();
    await expect(page.locator(`img[data-art="${a}"]`)).toHaveClass(/ph-wait/);
  });

  test('the cards within two window heights below are fetched before any scroll, not the whole wall on a phone', async ({ browser }) => {
    for (const size of [VIEWPORTS.wide, PHONE.viewport]) {
      const context = await browser.newContext({ viewport: size });
      const page = await context.newPage();
      // on a fast-4G-like line the browser's own lazy margin is about 1250px (unthrottled it is wider)
      const cdp = await context.newCDPSession(page);
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 60, downloadThroughput: 1_000_000, uploadThroughput: 200_000 });
      const asked = new Set<string>();
      page.on('request', (r) => { if (IMAGES.test(r.url())) asked.add(nameOf(r.url())); });
      await page.goto(PATH, { waitUntil: 'load' });
      await page.waitForTimeout(500);
      const cards = await page.$$eval('.pj-item img', (els) => els.map((el) => ({ name: (el as HTMLImageElement).dataset.art!, top: el.getBoundingClientRect().top, loading: (el as HTMLImageElement).loading })));
      const h = size.height;
      for (const c of cards.filter((c) => c.top < 2.9 * h)) expect(asked.has(c.name), `${c.name} (${Math.round(c.top)}px) at ${size.width}`).toBe(true);
      if (size === PHONE.viewport) {
        // a phone's wall is about four and a half windows tall: the look-ahead leaves what lies past three to the
        // browser's own lazy loading (whose margin is the browser's, so this reads the attribute, not the requests)
        const far = cards.filter((c) => c.top > 3.1 * h);
        expect(far.length).toBeGreaterThan(0);
        for (const c of far) expect(c.loading, `${c.name} far down on a phone`).toBe('lazy');
      }
      await context.close();
    }
  });
});
