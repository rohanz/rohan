// The gallery's shell (Bar.astro, Foot.astro, ThemeMenu.astro, scripts/gallery/shell.ts, styles/gallery/shell.css):
// going between pages by the menu bar, arrival, the palette switch, the theme menu and where the bars sit.
// Presses are real mouse presses at the links' coordinates, timed from the router's astro:after-swap.
// Ported from the prototype's tools/check-nav.mjs (soon, rapid, reduced) and the foot/fit groups of check-home.mjs.
import { expect, test, type Page } from '@playwright/test';
import { PALETTE_KEY, PHONE, VIEWPORTS, projectSlugs, usePalette } from './gallery-helpers';

type Section = 'home' | 'projects' | 'music' | 'about';
const PATH: Record<Section, string> = { home: '/gallery', projects: '/gallery/projects', music: '/gallery/music', about: '/gallery/about' };
const LINK: Record<Section, string> = {
  home: '.bar > a',
  projects: '.bar nav a[href="/gallery/projects/"]',
  music: '.bar nav a[href="/gallery/music/"]',
  about: '.bar nav a[href="/gallery/about/"]',
};
const trim = (path: string) => path.replace(/\/+$/, '') || '/';
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Entry { k: 'swap' | 'down'; path: string; target?: string; at: number }
type Logged = Page & { log: Entry[] };

/** Records, in node time, each router swap (astro:after-swap, with the path arrived at) and each pointerdown's target. */
async function logged(page: Page): Promise<Logged> {
  const p = page as Logged;
  p.log = [];
  await page.exposeBinding('__nav', (_, e: Omit<Entry, 'at'>) => { p.log.push({ ...e, at: Date.now() }); });
  await page.addInitScript(() => {
    const send = (window as unknown as { __nav: (e: object) => void }).__nav;
    document.addEventListener('astro:after-swap', () => send({ k: 'swap', path: location.pathname }));
    addEventListener('pointerdown', (e) => {
      const a = (e.target as Element).closest?.('a');
      send({ k: 'down', path: location.pathname, target: a?.getAttribute('href') ?? (e.target as Element).tagName });
    }, true);
  });
  return p;
}

/** Waits for a swap to `to` after `since`; its entry, or null after `ms`. */
async function arrived(page: Logged, to: Section, since: number, ms = 3000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(2)) {
    const e = page.log.find((x) => x.k === 'swap' && trim(x.path) === PATH[to] && x.at >= since);
    if (e) return e;
  }
  return null;
}

/** A press on a bar link `delay` ms after `at`: down, 50ms, up, as a hand does. Returns when it went down. */
async function press(page: Page, to: Section, at: number, delay: number) {
  const box = (await page.locator(LINK[to]).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await wait(at + delay - Date.now());
  const down = Date.now();
  await page.mouse.down();
  await wait(50);
  await page.mouse.up();
  return down;
}

/** Loads a page, then arrives on `on` by a press on its bar link (a router swap, as after a menu click). */
async function arriveOn(page: Logged, on: Section) {
  const start: Section = on === 'music' ? 'about' : 'music';
  await page.goto(PATH[start], { waitUntil: 'load' });
  await page.waitForTimeout(300);
  const since = Date.now();
  await page.click(LINK[on]);
  const e = await arrived(page, on, since);
  expect(e, `arrived on ${on}`).not.toBeNull();
  return e!;
}

test.describe('menu bar', () => {
  test.use({ viewport: VIEWPORTS.desktop });

  test('navigation keeps the bar and moves the current-page mark @core', async ({ page }) => {
    await page.goto(PATH.projects);
    await page.evaluate(() => { (document.querySelector('.bar') as HTMLElement & { kept?: boolean }).kept = true; });
    const current = () => page.evaluate(() => [...document.querySelectorAll('.bar a')].map((a) => `${a.textContent}:${a.getAttribute('aria-current') ?? '-'}`).join(' '));
    expect(await current()).toBe('rohan.jk:- projects:page music:- about:-');
    for (const [to, want] of [
      ['music', 'rohan.jk:- projects:- music:page about:-'],
      ['about', 'rohan.jk:- projects:- music:- about:page'],
      ['projects', 'rohan.jk:- projects:page music:- about:-'],
    ] as const) {
      await page.click(LINK[to]);
      await page.waitForURL(new RegExp(`${PATH[to]}/?$`));
      await expect.poll(current).toBe(want);
    }
    // a write-up belongs to projects
    const slug = projectSlugs().listed[0];
    await page.evaluate((href) => {
      const a = Object.assign(document.createElement('a'), { href, textContent: 'go' });
      a.id = 'go';
      document.querySelector('main')!.append(a);
    }, `/gallery/projects/${slug}`);
    // by keyboard: the fixed bar can lie over the top of <main>, so a click could land on it
    await page.focus('#go');
    await page.keyboard.press('Enter');
    await page.waitForURL(new RegExp(`/gallery/projects/${slug}/?$`));
    await expect.poll(current).toBe('rohan.jk:- projects:true music:- about:-');
    // home: the wordmark is current, and the bar is hidden on its first screen
    await page.click(LINK.home);
    await page.waitForURL(/\/gallery\/?$/);
    await expect.poll(current).toBe('rohan.jk:page projects:- music:- about:-');
    const kept = await page.evaluate(() => (document.querySelector('.bar') as HTMLElement & { kept?: boolean }).kept);
    expect(kept, 'the same bar element across every swap').toBe(true);
    // no view-transition-name on the bar: nothing of it is captured
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.bar')!).viewTransitionName)).toBe('none');
  });

  test("home's first screen hides the bar, past half a window shows it, and arriving at home never shows it", async ({ page }) => {
    await page.goto(PATH.home);
    const bar = page.locator('.bar');
    await expect(bar).toHaveClass(/\bis-off\b/);
    expect(await bar.evaluate((el) => (el as HTMLElement).inert)).toBe(true);
    await expect(page.locator('.sitefoot')).toBeVisible(); // the bottom bar is shown there
    // the stub home is one screen: give it room to scroll
    await page.evaluate(() => { document.body.style.minHeight = '300vh'; });
    await page.evaluate(() => scrollTo({ top: innerHeight * 0.6, behavior: 'instant' }));
    await expect(bar).not.toHaveClass(/\bis-off\b/);
    expect(await bar.evaluate((el) => (el as HTMLElement).inert)).toBe(false);
    await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    await expect(bar).toHaveClass(/\bis-off\b/);

    // From projects to home: the bar's opacity in every frame from the swap on is 0 (it is not seen fading out).
    await page.goto(PATH.projects);
    await page.evaluate(() => {
      const w = window as unknown as { frames: number[] };
      w.frames = [];
      document.addEventListener('astro:after-swap', () => {
        const t0 = performance.now();
        const tick = () => {
          w.frames.push(+getComputedStyle(document.querySelector('.bar')!).opacity);
          if (performance.now() - t0 < 400) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }, { once: true });
    });
    await page.click(LINK.home);
    await page.waitForTimeout(600);
    const frames = await page.evaluate(() => (window as unknown as { frames: number[] }).frames);
    expect(frames.length).toBeGreaterThan(5);
    expect(frames.every((o) => o === 0), frames.join(',')).toBe(true);
    // and leaving home for another page, it is there at once
    await page.evaluate(() => {
      const a = Object.assign(document.createElement('a'), { href: '/gallery/about', textContent: 'about', id: 'go' });
      document.querySelector('main')!.append(a);
      document.addEventListener('astro:after-swap', () => requestAnimationFrame(() => {
        (window as unknown as { first: string }).first = getComputedStyle(document.querySelector('.bar')!).opacity;
      }), { once: true });
    });
    // by keyboard: the fixed bar can lie over the top of <main>, so a click could land on it
    await page.focus('#go');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/gallery\/about\/?$/);
    await expect.poll(() => page.evaluate(() => (window as unknown as { first?: string }).first)).toBe('1');
  });

  test('a press on a bar link 50 to 300ms after arriving navigates (no dead window)', async ({ page: p }) => {
    const page = await logged(p);
    const misses: string[] = [];
    for (const to of ['projects', 'music', 'about', 'home'] as const) {
      for (const delay of [50, 120, 200, 300]) {
        const from: Section = to === 'projects' ? 'music' : 'projects';
        const on = await arriveOn(page, from);
        const at = await press(page, to, on.at, delay);
        const got = await arrived(page, to, at, 2000);
        const down = page.log.find((e) => e.k === 'down' && e.at >= at - 5);
        if (!got || trim(down?.target ?? '') !== PATH[to]) {
          misses.push(`${from} -> ${to} at ${delay}ms (pressed at ${at - on.at}ms): navigated ${!!got}, pointerdown on ${down?.target}`);
        }
      }
    }
    expect(misses, misses.join('\n')).toEqual([]);
  });

  test('rapid presses: music, about, projects, home, each 80ms after the last arrived', async ({ page: p }) => {
    const page = await logged(p);
    let on = await arriveOn(page, 'projects');
    const seq = ['music', 'about', 'projects', 'home'] as const;
    const reached: string[] = [];
    for (const to of seq) {
      const at = await press(page, to, on.at, 80);
      const next = await arrived(page, to, at, 2000);
      if (!next) break;
      reached.push(to);
      on = next;
    }
    expect(reached).toEqual([...seq]);
    expect(trim(new URL(page.url()).pathname)).toBe(PATH.home);
  });

  test('arrival: a real load fades in (plain), a swap only raises the blocks, 55ms apart by --i', async ({ page }) => {
    await page.goto(PATH.projects);
    expect(await page.evaluate(() => [...document.documentElement.classList].sort().join(' '))).toBe('arrive plain theme-gallery');
    await page.click(LINK.music);
    await page.waitForURL(/\/gallery\/music\/?$/);
    await expect.poll(() => page.evaluate(() => [...document.documentElement.classList].sort().join(' '))).toBe('arrive theme-gallery');
    // the selector contract: [data-arrive] blocks rise over --t-page, delayed --i * --t-step
    const timing = await page.evaluate(() => [0, 1, 2].map((i) => {
      const el = document.createElement('div');
      el.dataset.arrive = '';
      el.style.setProperty('--i', String(i));
      el.textContent = 'block';
      document.querySelector('main')!.append(el);
      const a = el.getAnimations()[0];
      const t = a?.effect?.getTiming();
      return t ? `${(a as CSSAnimation).animationName} ${t.duration} ${t.delay}` : 'none';
    }));
    expect(timing).toEqual(['gl-page-in 300 0', 'gl-page-in 300 55', 'gl-page-in 300 110']);
    // the router's transition captures nothing and is over at once
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).viewTransitionName)).toBe('none');
  });
});

test.describe('reduced motion', () => {
  // reducedMotion is a context option, not a fixture of its own
  test.use({ viewport: VIEWPORTS.desktop, contextOptions: { reducedMotion: 'reduce' } });

  test('no arrival classes, and a press 50ms after arriving navigates', async ({ page: p }) => {
    const page = await logged(p);
    const on = await arriveOn(page, 'projects');
    expect(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.className)).toBe('theme-gallery');
    const at = await press(page, 'about', on.at, 50);
    expect(await arrived(page, 'about', at, 2000)).not.toBeNull();
    expect(await page.evaluate(() => document.documentElement.className)).toBe('theme-gallery');
  });
});

test.describe('palette switch', () => {
  test.use({ viewport: VIEWPORTS.laptop });

  test('dawn/dusk: sets <html>, is stored, and holds across swaps and a reload @core', async ({ page }) => {
    await page.goto(PATH.about);
    const pressed = () => page.evaluate(() => [...document.querySelectorAll('.themes button')].map((b) => `${b.textContent}:${b.getAttribute('aria-pressed')}`).join(' '));
    // the cells read light and dark (their words); the stored and attribute names stay dawn and dusk
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'dawn');
    expect(await pressed()).toBe('light:true dark:false');
    await page.click('.themes [data-palette="dusk"]');
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'dusk');
    expect(await page.evaluate((k) => localStorage.getItem(k), PALETTE_KEY)).toBe('dusk');
    expect(await pressed()).toBe('light:false dark:true');
    // the ground follows (tokens.css)
    expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(23, 23, 26)');
    await page.click(LINK.projects);
    await page.waitForURL(/\/gallery\/projects\/?$/);
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'dusk');
    await expect.poll(pressed).toBe('light:false dark:true');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'dusk');
    expect(await pressed()).toBe('light:false dark:true');
    await page.click('.themes [data-palette="dawn"]');
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'dawn');
    expect(await page.evaluate((k) => localStorage.getItem(k), PALETTE_KEY)).toBe('dawn');
  });

  test('the current cell has the filled dot without waiting for the script (and with no script at all)', async ({ browser }) => {
    const dots = (page: Page) => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.themes button')]
      .map((b) => `${b.dataset.palette}:${getComputedStyle(b, '::before').backgroundColor !== 'rgba(0, 0, 0, 0)'}`).join(' '));
    // no script at all: <html> has no palette, which is dawn's look, and dawn's dot is filled
    const off = await browser.newContext({ viewport: VIEWPORTS.laptop, javaScriptEnabled: false });
    const page = await off.newPage();
    await page.goto(PATH.about);
    expect(await dots(page)).toBe('dawn:true dusk:false');
    await off.close();
    // the stored palette: the dot keys on <html data-palette>, which the head script sets before the first paint
    const on = await browser.newContext({ viewport: VIEWPORTS.laptop });
    const page2 = await on.newPage();
    await usePalette(page2, 'dusk');
    await page2.goto(PATH.about, { waitUntil: 'commit' });
    await page2.waitForSelector('.themes button');
    expect(await dots(page2)).toBe('dawn:false dusk:true');
    await on.close();
  });
});

test.describe('theme menu', () => {
  test.use({ viewport: VIEWPORTS.laptop });
  const slug = projectSlugs().listed[0];
  const enc = (p: string) => `/blueprint/?p=${encodeURIComponent(p)}`;
  const cases: Array<[string, string, string, string]> = [
    ['/gallery/', '/', '/transit/', enc('/blueprint')],
    ['/gallery/projects/', '/projects/', '/transit/projects/', enc('/blueprint/projects')],
    [`/gallery/projects/${slug}/`, `/projects/${slug}/`, `/transit/projects/${slug}/`, enc(`/blueprint/projects/${slug}`)],
    ['/gallery/music/', '/music/', '/transit/music/', enc('/blueprint/music')],
    ['/gallery/about/', '/about/', '/transit/about/', enc('/blueprint/about')],
  ];

  for (const [path, classic, transit, blueprint] of cases) {
    test(`links to this page in the other themes: ${path} @core`, async ({ page }) => {
      await page.goto(path);
      await page.click('.theme-box');
      const items = await page.evaluate(() => [...document.querySelectorAll('.theme-menu li:not([hidden]) > *')].map((x) => [
        x.tagName.toLowerCase(), x.textContent, x.getAttribute('aria-current') ?? x.getAttribute('href'),
        x.getAttribute('data-theme-pref'), x.hasAttribute('data-astro-reload'), x.getAttribute('data-astro-prefetch'),
      ].map(String).join(' ')));
      expect(items).toEqual([
        'span gallery true null false null',
        `a classic ${classic} default true null`,
        `a transit ${transit} transit true null`,
        `a blueprint ${blueprint} blueprint true false`,
      ]);
    });
  }

  test('opens and closes by mouse and keyboard @core', async ({ page }) => {
    await page.goto('/gallery/about/');
    const state = () => page.evaluate(() => ({
      expanded: document.querySelector('.theme-box')!.getAttribute('aria-expanded'),
      hidden: (document.querySelector('.theme-menu') as HTMLElement).hidden,
      focus: document.activeElement?.className || document.activeElement?.textContent,
    }));
    await page.click('.theme-box');
    expect(await state()).toMatchObject({ expanded: 'true', hidden: false });
    // the list opens upward from the box, right-aligned to it
    const [box, list] = await Promise.all([page.locator('.theme-box').boundingBox(), page.locator('.theme-menu').boundingBox()]);
    expect(list!.y + list!.height).toBeLessThanOrEqual(box!.y);
    expect(Math.abs(list!.x + list!.width - (box!.x + box!.width))).toBeLessThanOrEqual(1);
    await page.click('.theme-box');
    expect(await state()).toMatchObject({ expanded: 'false', hidden: true });
    await page.click('.theme-box');
    await page.keyboard.press('Escape');
    expect(await state()).toEqual({ expanded: 'false', hidden: true, focus: 'theme-box' });
    await page.click('.theme-box');
    await page.mouse.click(640, 200);
    expect((await state()).hidden, 'a press elsewhere closes it').toBe(true);
    await page.focus('.theme-box');
    const keys: string[] = [];
    for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp']) {
      await page.keyboard.press(key);
      keys.push(String((await state()).focus));
    }
    expect(keys, 'down from the box into the list, then along it, round at the ends').toEqual(['classic', 'transit', 'classic', 'blueprint']);
    await page.keyboard.press('Tab');
    expect((await state()).hidden, 'the focus leaving it closes it').toBe(true);
    // Enter and Space on the box open it, as a button
    await page.focus('.theme-box');
    await page.keyboard.press('Enter');
    expect((await state()).hidden).toBe(false);
  });
});

test('iPhone 13: the theme menu offers only classic; both bars are there, the sound switch is not @core', async ({ browser }) => {
  const context = await browser.newContext({ ...PHONE });
  const page = await context.newPage();
  await page.goto('/gallery/projects/');
  // The page's start-up hides the other themes and wires the box in one step, and under load it can come after
  // goto returns: tap until the menu is open, so the list is never read before that step.
  await expect(async () => {
    await page.locator('.theme-box').tap();
    await expect(page.locator('.theme-menu')).toBeVisible({ timeout: 1000 });
  }).toPass();
  const items = await page.evaluate(() => [...document.querySelectorAll('.theme-menu li:not([hidden]) > *')].map((x) => x.textContent));
  expect(items).toEqual(['gallery', 'classic']);
  await expect(page.locator('.bar')).toBeVisible();
  await expect(page.locator('.bar-sound')).toBeHidden();
  await page.goto('/gallery/');
  await expect(page.locator('.sitefoot .themes')).toBeVisible();
  await context.close();
});

test.describe('a finger on a phone', () => {
  for (const width of [320, 360, 390]) {
    test(`${width} wide: the menu bar's boxes do not touch, and every bar link and bottom-bar control takes a 44px press`, async ({ browser }) => {
      const context = await browser.newContext({ ...PHONE, viewport: { width, height: 700 } });
      const page = await context.newPage();
      await page.goto('/gallery/projects/');
      await page.waitForTimeout(600);
      const r = await page.evaluate(() => {
        const bar = document.querySelector('.bar')!.getBoundingClientRect();
        const links = [...document.querySelectorAll<HTMLElement>('.bar > a, .bar nav a')];
        const boxes = links.map((a) => a.getBoundingClientRect());
        // a press 2px inside the bar's top and bottom edges, over the middle of each link, reaches that link
        const reach = links.map((a, k) => {
          const x = (boxes[k].left + boxes[k].right) / 2;
          return [bar.top + 2, bar.bottom - 2].every((y) => document.elementFromPoint(x, y)?.closest('a') === a);
        });
        const gaps = boxes.slice(1).map((b, k) => b.left - boxes[k].right);
        return { bar: bar.height, reach, gaps, right: Math.max(...boxes.map((b) => b.right)) };
      });
      expect(r.bar).toBeGreaterThanOrEqual(44);
      expect(r.reach.every(Boolean), 'each link is pressable over the bar\'s height').toBe(true);
      expect(Math.min(...r.gaps), 'no box overlaps the next').toBeGreaterThan(0);
      expect(r.right).toBeLessThanOrEqual(width);
      await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
      await expect(async () => {
        await page.locator('.theme-box').tap();
        await expect(page.locator('.theme-menu')).toBeVisible({ timeout: 1000 });
      }).toPass();
      const heights = await page.evaluate(() => [...document.querySelectorAll('.themes button, .theme-box, .theme-menu li:not([hidden]) > *')]
        .map((e) => Math.round(e.getBoundingClientRect().height)));
      expect(heights.length).toBe(5);
      for (const h of heights) expect(h).toBeGreaterThanOrEqual(44);
      await context.close();
    });
  }

  test('the menu bar spreads its items margin to margin, evenly, on one line @core', async ({ browser }) => {
    for (const [width, height] of [[320, 640], [360, 740], [390, 844], [430, 932]]) {
      const context = await browser.newContext({ ...PHONE, viewport: { width, height } });
      const page = await context.newPage();
      for (const path of ['/gallery/projects/', '/gallery/music/']) {
        await page.goto(path);
        await page.waitForTimeout(400);
        const r = await page.evaluate(() => {
          const boxes = [...document.querySelectorAll('.bar > a, .bar nav a')].map((a) => a.getBoundingClientRect());
          return {
            left: boxes[0].left, right: innerWidth - boxes[boxes.length - 1].right,
            gaps: boxes.slice(1).map((b, k) => b.left - boxes[k].right),
            tops: new Set(boxes.map((b) => Math.round(b.top))).size,
            overflow: document.documentElement.scrollWidth - innerWidth,
          };
        });
        const at = `${path} at ${width}px`;
        expect(Math.abs(r.left - r.right), `${at}: the first box's left inset equals the last box's right inset`).toBeLessThanOrEqual(1);
        expect(Math.min(...r.gaps), at).toBeGreaterThanOrEqual(8);
        expect(Math.max(...r.gaps) - Math.min(...r.gaps), `${at}: even gaps`).toBeLessThanOrEqual(1);
        expect(r.tops, `${at}: one line`).toBe(1);
        expect(r.overflow, at).toBeLessThanOrEqual(0);
      }
      await context.close();
    }
  });

  test("the browser's bar colour (theme-color) is the palette's ground, after the switch, a swap and a reload", async ({ browser }) => {
    const context = await browser.newContext({ ...PHONE });
    const page = await context.newPage();
    const tint = () => page.evaluate(() => [
      document.querySelector('meta[name="theme-color"]')!.getAttribute('content'),
      getComputedStyle(document.documentElement).getPropertyValue('--ground').trim(),
    ]);
    await page.goto('/gallery/');
    await page.waitForTimeout(400);
    expect(await tint()).toEqual(['#f4f3f1', '#f4f3f1']);
    await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
    await page.locator('.themes button[data-palette="dusk"]').tap();
    await expect.poll(tint).toEqual(['#17171a', '#17171a']);
    await page.locator('.bar nav a[href="/gallery/music/"]').tap();
    await expect(page).toHaveURL(/\/gallery\/music\/$/);
    await expect.poll(tint).toEqual(['#17171a', '#17171a']);
    await page.reload();
    await expect.poll(tint).toEqual(['#17171a', '#17171a']);
    await context.close();
  });
});

test.describe('where the bars sit', () => {
  // The edges are checked against the panels' measure (shell.css), computed here from the design's formulas
  // independently of the stylesheet, so a change to either one alone fails.
  for (const [name, vp] of Object.entries(VIEWPORTS)) {
    test(`${name} ${vp.width}x${vp.height}: bar ends, and the switch and theme box on the left panel's edges`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: vp });
      const page = await context.newPage();
      for (const path of ['/gallery/', '/gallery/about/', '/gallery/music/', '/gallery/projects/', `/gallery/projects/${projectSlugs().listed[0]}/`]) {
        await page.goto(path);
        const r = await page.evaluate(() => {
          const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
          // cw: the width the page lays out in. Not clientWidth: with a classic scrollbar (macOS "Automatic" with a mouse
          // attached) headless Chromium reports the full 1280 there while scrollbar-gutter: stable keeps 15px of it.
          const W = innerWidth, H = innerHeight, cw = document.documentElement.getBoundingClientRect().width;
          const gap = Math.min(32, Math.max(20, W * 0.022));
          const m = Math.max(28, H * 0.11);
          const ms = Math.max(28, Math.min(m, (W - 2 * gap - 1000) / 2));
          const panelH = Math.min(H - 2 * m, (W - 2 * ms - 2 * gap - 600) * 1.25);
          const row = cw - 2 * ms; // the panels' row: the page's width inside its side margins
          const side = (row - panelH * 0.8 - 2 * gap) / 2;
          const bar = box('.bar'), word = box('.bar > a'), sound = document.querySelector('.bar-sound')!;
          const inset = parseFloat(getComputedStyle(sound).marginRight);
          return {
            page: document.documentElement.dataset.page, ms, side, cw,
            barTop: bar.top, barH: bar.height, m,
            word: word.left, sound: sound.getBoundingClientRect().right + inset,
            sw: box('.themes').left, themeRight: box('.theme-box').right,
            music: Math.min(440, Math.max(280, (W - 2 * ms) * 0.26)),
          };
        });
        const near = (a: number, b: number, what: string) => expect(Math.abs(a - b), `${path} ${what}: ${a} vs ${b}`).toBeLessThanOrEqual(1);
        near(r.barH, r.m, 'bar height is the band over the panels');
        near(r.word, r.ms, "wordmark's box on the panels' left edge");
        near(r.sound, r.cw - r.ms, "sound switch's inset on the panels' right edge");
        if (r.page === 'article') continue; // the box simply follows the switch there
        near(r.sw, r.ms, "switch on the left panel's left edge");
        const width = r.page === 'music' ? r.music : r.side;
        near(r.themeRight, r.ms + width, "theme box on the left panel's right edge");
      }
      await context.close();
    });
  }
});
