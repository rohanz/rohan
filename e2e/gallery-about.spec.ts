// The gallery about page (src/pages/gallery/about.astro, scripts/gallery/about.ts, styles/gallery/about.css):
// the cover and the words panel fit at every checked size, the cover line stays on one line, the testimonies
// turn and step as they should (pointer, focus, a step by hand, reduced motion), the script survives a router
// round trip without doubling up, and the quiet text keeps its contrast in both palettes.
import { expect, test, type BrowserContextOptions, type Page } from '@playwright/test';
import { PALETTES, PHONE, PHONE_LANDSCAPE, VIEWPORTS, usePalette, contrastAudit } from './gallery-helpers';

const URL = '/gallery/about/';

const SIZES: [string, BrowserContextOptions][] = [
  ...Object.entries(VIEWPORTS).map(([name, viewport]) => [name, { viewport }] as [string, BrowserContextOptions]),
  ['iPhone 13', { ...PHONE }],
  ['iPhone 13 landscape', { ...PHONE_LANDSCAPE }],
];

/** The index of the testimony shown (data-at 0). */
const shownQuote = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.ab-quote')].findIndex((q) => q.dataset.at === '0'));

/** The reduced-motion preference changed on an open page; matchMedia's change event comes a frame later. */
async function prefer(page: Page, reducedMotion: 'reduce' | 'no-preference') {
  await page.emulateMedia({ reducedMotion });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

for (const [name, options] of SIZES) {
  test(`${name}: the cover and the words panel fit, the cover line is one line${(name === 'laptop' || name === 'iPhone 13') ? ' @core' : ''}`, async ({ browser }) => {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    await page.goto(URL);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300); // fitWords runs again once the fonts are in
    const got = await page.evaluate(() => {
      const box = (el: Element) => { const r = el.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
      const cover = document.querySelector('.pg-cover')!;
      const words = document.querySelector<HTMLElement>('.ab-words')!;
      const figs = document.querySelector<HTMLElement>('.ab-figs')!;
      const what = cover.querySelector('.ab-what')!;
      const range = document.createRange();
      range.selectNodeContents(what);
      return {
        order: [...cover.children].map((el) => el.tagName.toLowerCase()),
        h1s: document.querySelectorAll('h1').length,
        lines: new Set([...range.getClientRects()].map((x) => Math.round(x.top))).size,
        cover: box(cover), name: box(cover.querySelector('h1')!), drawing: box(cover.querySelector('.motif')!), what: box(what),
        pad: parseFloat(getComputedStyle(cover).paddingLeft),
        figs: figs.scrollWidth - figs.clientWidth,
        words: words.scrollHeight - words.clientHeight,
        sideways: document.documentElement.scrollWidth - innerWidth,
        s: parseFloat(getComputedStyle(words).getPropertyValue('--s')),
        desktop: matchMedia('(min-width: 1101px) and (min-height: 600px)').matches,
      };
    });
    const at = JSON.stringify(got);
    expect(got.order.join(), `the cover is the name, the drawing, the line: ${at}`).toBe('h1,svg,p');
    expect(got.h1s, 'one h1').toBe(1);
    expect(got.lines, `the cover line is one line: ${at}`).toBe(1);
    const { cover, name: n, drawing, what, pad } = got;
    // 8: the name's optical pull to the left (shared.css .pg-big, -.04em)
    const inside = (b: typeof cover) => b.l >= cover.l + pad - 8 && b.r <= cover.r - pad + 1 && b.t >= cover.t + pad - 1 && b.b <= cover.b - pad + 1;
    expect(inside(n) && inside(drawing) && inside(what), `each inside the panel's padding: ${at}`).toBe(true);
    if (got.desktop) {
      expect(n.b <= drawing.t && drawing.b <= what.t && drawing.r - drawing.l >= 120, `name over drawing over line: ${at}`).toBe(true);
      expect(got.s, `fitWords sized the panel: ${at}`).toBeGreaterThan(0.6);
    } else {
      expect(n.r <= drawing.l && Math.max(n.b, drawing.b) <= what.t, `stacked: the drawing beside the name, the line under both: ${at}`).toBe(true);
    }
    expect(got.figs, `the figures stay inside the panel: ${at}`).toBeLessThanOrEqual(0);
    expect(got.words, `the words panel holds its foot: ${at}`).toBeLessThanOrEqual(1);
    expect(got.sideways, 'no sideways scroll').toBeLessThanOrEqual(0);
    await context.close();
  });
}

test('the page reads its data: bio, figures, stack, every testimony @core', async ({ page }) => {
  await page.goto(URL);
  await expect(page.locator('.pg-bio p').first()).toHaveText(/^i build/);
  await expect(page.locator('.ab-figs p')).toHaveCount(3);
  await expect(page.locator('.ab-figs b').first()).toHaveText(/^\d+x$/);
  await expect(page.locator('.ab-stack li').first()).toBeVisible();
  expect(await page.locator('.ab-quote').count()).toBeGreaterThan(1);
  // only the shown testimony can be reached
  expect(await page.locator('.ab-quote[inert]').count()).toBe((await page.locator('.ab-quote').count()) - 1);
});

test('testimonies: turn every 7s, held by pointer or focus apart, stopped for good by a step by hand', async ({ page }) => {
  await page.clock.install();
  await page.goto(URL);
  await page.locator('.ab-quote').first().waitFor();
  expect(await shownQuote(page)).toBe(0);
  await page.clock.runFor(7100);
  expect(await shownQuote(page), 'it turns by itself after seven seconds').toBe(1);

  await page.locator('[data-step="1"]').focus();
  await page.evaluate(() => {
    const box = document.querySelector('[data-quotes]')!;
    box.dispatchEvent(new PointerEvent('pointerenter'));
    box.dispatchEvent(new PointerEvent('pointerleave'));
  });
  await page.clock.runFor(7100);
  expect(await shownQuote(page), 'the pointer leaving does not start it while the focus is inside').toBe(1);

  await page.keyboard.press('Enter');
  expect(await shownQuote(page), 'the next arrow steps').toBe(2);
  await expect(page.locator('.ab-quote-box')).toHaveAttribute('aria-live', 'polite');
  await page.locator('[data-step="-1"]').click();
  expect(await shownQuote(page), 'the previous arrow steps back').toBe(1);
  await page.locator('[data-step="-1"]').click();
  await page.locator('[data-step="-1"]').click();
  expect(await shownQuote(page), 'previous from the first wraps to the last').toBe((await page.locator('.ab-quote').count()) - 1);

  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  const was = await shownQuote(page);
  await page.clock.runFor(30000);
  expect(await shownQuote(page), 'after a step by hand it no longer turns').toBe(was);
  await prefer(page, 'reduce');
  await prefer(page, 'no-preference');
  await page.clock.runFor(30000);
  expect(await shownQuote(page), 'nor after reduced motion has gone on and off').toBe(was);
});

test('testimonies: the pause toggle holds and restarts the turning; a step by hand shows it held', async ({ page }) => {
  await page.clock.install();
  await page.goto(URL);
  const hold = page.getByRole('button', { name: 'Pause testimonies' });
  await expect(hold).toBeVisible();
  await expect(hold).toHaveAttribute('aria-pressed', 'false');
  await hold.click();
  await expect(hold).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.mouse.move(2, 2);
  await page.clock.runFor(30000);
  expect(await shownQuote(page), 'held: it does not turn').toBe(0);
  await hold.click();
  await expect(hold).toHaveAttribute('aria-pressed', 'false');
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.mouse.move(2, 2);
  await page.clock.runFor(7100);
  expect(await shownQuote(page), 'released: it turns again').toBe(1);
  await page.locator('[data-step="1"]').click();
  await expect(hold).toHaveAttribute('aria-pressed', 'true');
});

test('testimonies: a hovered box does not turn', async ({ page }) => {
  await page.clock.install();
  await page.goto(URL);
  await page.locator('.ab-quote').first().hover();
  await page.clock.runFor(15000);
  expect(await shownQuote(page)).toBe(0);
  await page.mouse.move(2, 2);
  await page.clock.runFor(7100);
  expect(await shownQuote(page)).toBe(1);
});

test('reduced motion: no arrival, no turning; turned off during the visit, it turns', async ({ browser }) => {
  const context = await browser.newContext({ viewport: VIEWPORTS.desktop, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.clock.install();
  await page.goto(URL);
  await page.locator('.ab-quote').first().waitFor();
  expect(await page.evaluate(() => document.documentElement.classList.contains('arrive'))).toBe(false);
  await page.clock.runFor(22000);
  expect(await shownQuote(page), 'reduced motion: the testimonies stand still').toBe(0);
  // the drawing is shown whole
  const offset = await page.evaluate(() => getComputedStyle(document.querySelector('.pg-cover .motif circle')!).strokeDashoffset);
  expect(parseFloat(offset)).toBe(0);
  // nothing turns, so there is nothing to pause; the arrows still step
  await expect(page.locator('[data-hold]')).toBeHidden();
  await page.locator('[data-step="1"]').click();
  expect(await shownQuote(page)).toBe(1);
  await context.close();

  const later = await browser.newContext({ viewport: VIEWPORTS.desktop });
  const p = await later.newPage();
  await p.clock.install();
  await p.goto(URL);
  await p.locator('.ab-quote').first().waitFor();
  await prefer(p, 'reduce');
  await p.clock.runFor(22000);
  expect(await shownQuote(p), 'reduced motion turned on: it stops').toBe(0);
  await prefer(p, 'no-preference');
  await p.clock.runFor(7100);
  expect(await shownQuote(p), 'turned off again: it turns').toBe(1);
  await later.close();
});

test('a router round trip leaves one set of listeners and a fitted panel', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);
  await page.goto(URL);
  await page.locator('.bar nav a[href="/gallery/music/"]').click();
  await page.waitForURL('**/gallery/music**');
  await page.locator('.bar nav a[href="/gallery/about/"]').click();
  await page.waitForURL('**/gallery/about**');
  await page.locator('.ab-quote').first().waitFor();
  await page.locator('[data-step="1"]').click();
  expect(await shownQuote(page), 'one press is one step (a second set of listeners would make it two)').toBe(1);
  await expect.poll(() => page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.ab-words')!).getPropertyValue('--s')))).toBeGreaterThan(0.6);
  const over = await page.evaluate(() => { const w = document.querySelector('.ab-words')!; return w.scrollHeight - w.clientHeight; });
  expect(over).toBeLessThanOrEqual(1);
});


for (const palette of PALETTES) {
  test(`${palette}: every text on the page meets WCAG AA`, async ({ page }) => {
    await usePalette(page, palette);
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.goto(URL);
    await expect(page.locator('html')).toHaveAttribute('data-palette', palette);
    await page.waitForTimeout(500); // arrival over
    expect(await page.evaluate(contrastAudit, { within: '#gl-main' })).toEqual([]);
  });
}
