import { existsSync, readFileSync } from 'node:fs';
import { devices, expect, test, type Page } from '@playwright/test';
import { HOME_SECTIONS } from '../src/data/home';
import { HOME_DESCRIPTION } from '../src/data/page-meta';

// The classic home page (src/pages/index.astro): its content comes from
// src/data/home.ts, it has no site header, and its motion is driven by the
// scroll position (src/scripts/swiss/home.ts). Reduced motion and no-JS must
// show everything.

const rows = HOME_SECTIONS.flatMap((section) => section.rows);
const isListed = (slug: string) => {
  const file = `src/content/projects/${slug}.md`;
  return existsSync(file) && !/^unlisted:\s*true\s*$/m.test(readFileSync(file, 'utf8'));
};

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  return errors;
}

test.use({ viewport: { width: 1440, height: 900 } });

test('home renders every section and project card from the content file @smoke', async ({ page, request }) => {
  await page.goto('/');
  const sections = page.locator('.sw-home-sec');
  await expect(sections).toHaveCount(HOME_SECTIONS.length);
  for (const [n, section] of HOME_SECTIONS.entries()) {
    await expect(sections.nth(n).getByRole('heading', { level: 2 })).toHaveText(section.statement);
    const links = sections.nth(n).locator('.sw-home-row-name a');
    await expect(links).toHaveCount(section.rows.length);
    for (const [r, row] of section.rows.entries()) {
      await expect(links.nth(r)).toHaveAttribute('href', `/projects/${row.slug}`);
      await expect(sections.nth(n).locator('.sw-home-row-desc').nth(r)).toHaveText(row.text);
      await expect(sections.nth(n).locator('.sw-home-art svg').nth(r)).toBeAttached();
    }
  }
  // Every card opens a project that exists and is listed.
  for (const row of rows) {
    expect(isListed(row.slug), `${row.slug} is listed`).toBe(true);
    expect((await request.get(`/projects/${row.slug}`)).ok(), `/projects/${row.slug}`).toBe(true);
  }
});

test('home chips, end cards and theme switch link to the right places', async ({ page }) => {
  await page.goto('/');
  const places = ['projects', 'music', 'about'];
  for (const [n, place] of places.entries()) {
    await expect(page.locator('.sw-home-ways a').nth(n)).toHaveAttribute('href', `/${place}`);
    await expect(page.locator('.sw-home-ways a').nth(n)).toHaveText(place);
    await expect(page.locator('.sw-home-ends a').nth(n)).toHaveAttribute('href', `/${place}`);
  }
  // The projects card counts the listed projects.
  const listedCount = await page.locator('.sw-home-ends a').first().locator('.sw-home-fact b').first().textContent();
  await page.goto('/projects');
  const cards = await page.locator('.swiss-card').evaluateAll((all) => all.filter((card) => !card.querySelector('.swiss-card-unlisted')).length);
  expect(Number(listedCount)).toBe(cards);

  await page.goto('/');
  const themes = page.locator('.sw-home-switch').getByRole('navigation', { name: 'Site themes' });
  await expect(themes.locator('[aria-current="true"]')).toHaveText('classic');
  await expect(themes.getByRole('link', { name: 'transit', exact: true })).toHaveAttribute('href', '/transit');
  await expect(themes.getByRole('link', { name: 'blueprint', exact: true })).toHaveAttribute('href', '/blueprint/?p=%2Fblueprint');
  await expect(themes.getByRole('link', { name: 'gallery', exact: true })).toHaveAttribute('href', '/gallery/');
  await expect(themes.getByRole('link', { name: 'transit', exact: true })).toHaveAttribute('data-astro-reload', '');
  // Below 900px the switch is left out by design.
  await page.setViewportSize({ width: 800, height: 900 });
  await expect(themes).toBeHidden();
});

test('home has no site header but keeps the skip link, landmark and page metadata', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.sw-nav')).toHaveCount(0);
  await expect(page.locator('.sw-footer')).toHaveCount(0);
  await expect(page.locator('a[href="#sw-main"]')).toHaveText('Skip to content');
  await expect(page.locator('main#sw-main')).toHaveCount(1);
  await expect(page).toHaveTitle('rohan.jk - software & ai');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', HOME_DESCRIPTION);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://www.rohanjk.xyz/');
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', 'https://www.rohanjk.xyz/assets/images/og.png');
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
  expect(JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!)['@type']).toBe('Person');
});

test('home headings run h1, h2, h3 in order and every card is reachable by keyboard', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // everything laid out, nothing waiting on the scroll
  await page.goto('/');
  const levels = await page.locator('main :is(h1, h2, h3, h4, h5, h6)').evaluateAll((all) => all.map((h) => Number(h.tagName[1])));
  expect(levels.filter((level) => level === 1)).toHaveLength(1);
  expect(levels[0]).toBe(1);
  expect(levels.filter((level) => level === 2)).toHaveLength(HOME_SECTIONS.length);
  expect(levels.filter((level) => level === 3)).toHaveLength(rows.length);
  levels.forEach((level, i) => { if (i) expect(level - levels[i - 1], `heading ${i}`).toBeLessThanOrEqual(1); });

  // Tab order: skip link, the sound switch, the three chips, the four socials, the cue, then the cards (one stop each).
  const order: string[] = [];
  for (let i = 0; i < 10 + rows.length; i++) {
    await page.keyboard.press('Tab');
    order.push(await page.evaluate(() => (document.activeElement as HTMLAnchorElement).getAttribute('href') ?? ''));
    // Whatever has focus shows it: its own outline, or (for a card) the outline of its row.
    const shown = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement;
      const row = el.closest<HTMLElement>('.sw-home-row');
      return [el, row].some((box) => box && getComputedStyle(box).outlineStyle !== 'none');
    });
    expect(shown, `focus is visible on ${order[i]}`).toBe(true);
  }
  expect(order.slice(0, 5)).toEqual(['#sw-main', '', '/projects', '/music', '/about']);
  expect(order.slice(10)).toEqual(rows.map((row) => `/projects/${row.slug}`));
  // The last stops on the page are the end cards, the socials and the theme switch.
  for (const link of await page.locator('.sw-home-end a').all()) {
    await link.focus();
    expect(await link.evaluate((el) => {
      const style = getComputedStyle(el);
      return style.outlineStyle !== 'none' || style.borderTopColor === getComputedStyle(document.body).color;
    })).toBe(true);
  }
});

test('reduced motion shows the whole home page, built, with nothing clipped', async ({ page }) => {
  const errors = collectErrors(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  for (const field of await page.locator('[data-home-wipe]').all()) {
    expect(await field.evaluate((el) => getComputedStyle(el).clipPath)).toMatch(/^(none|inset\(0px\))$/);
  }
  for (const text of await page.locator('.sw-home-row-text').all()) await expect(text).toHaveCSS('opacity', '1');
  await expect(page.locator('.sw-home-hero-disc')).toBeVisible();
  await expect(page.locator('.sw-home-hero .sw-home-fig')).toBeVisible();
  await expect(page.locator('.sw-home-dome').first()).toBeVisible();
  // A drawn graphic is a plain stroke, not a dash waiting for the scroll.
  await expect(page.locator('.sw-home-motif .sw-home-draw').first()).toHaveCSS('stroke-dasharray', 'none');
  expect(errors).toEqual([]);
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });
  test('home shows everything', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('html')).not.toHaveClass(/\bjs\b/);
    for (const field of await page.locator('[data-home-wipe]').all()) {
      expect(await field.evaluate((el) => getComputedStyle(el).clipPath)).toBe('none');
    }
    for (const text of await page.locator('.sw-home-row-text').all()) await expect(text).toHaveCSS('opacity', '1');
    await expect(page.locator('.sw-home-ways a')).toHaveCount(3);
    await expect(page.locator('.sw-home-bar').first()).toBeHidden(); // the native scrollbar stays
    // The scroll cue is a plain anchor to the first section.
    await expect(page.locator('.sw-home-cue')).toHaveAttribute('href', `#home-${HOME_SECTIONS[0].id}`);
    await expect(page.locator(`#home-${HOME_SECTIONS[0].id}`)).toHaveCount(1);
  });
});

// Where the line runs, in px from the left of the screen.
const lineX = (page: Page) => page.locator('.sw-home-hero > .sw-home-path').evaluate((el) => { const b = el.getBoundingClientRect(); return b.left + b.width / 2; });

test('home motion: fields open with the scroll, from a line down the middle at 900px and wider', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  await expect(page.locator('.sw-home-hero > .sw-home-path')).toBeVisible();
  expect(await lineX(page)).toBeCloseTo(720, 0);
  const first = page.locator('[data-home-wipe]').first();
  // At rest the first field is the hero disc: clipped to a circle.
  expect(await first.evaluate((el) => getComputedStyle(el).clipPath)).toMatch(/^circle\(/);
  await expect(first).not.toHaveClass(/is-open/);
  await page.evaluate(() => window.scrollTo({ top: innerHeight, behavior: 'instant' }));
  await expect(first).toHaveClass(/is-open/);
  // Scrolling back undoes it.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(first).not.toHaveClass(/is-open/);
  // A row's text shows once its field is open and the row is in view.
  const row = page.locator('[data-home-row]').first();
  await row.evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 200, behavior: 'instant' }));
  await expect(row.locator('.sw-home-row-text')).toHaveCSS('opacity', '1');

  // Resizing below 900px moves the line to the left margin, and back.
  await page.setViewportSize({ width: 800, height: 900 });
  await expect.poll(() => lineX(page)).toBeLessThan(60);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(() => lineX(page)).toBeCloseTo(720, 0);
  // The fields still open where the ball meets them after the resize.
  await page.evaluate(() => window.scrollTo({ top: innerHeight, behavior: 'instant' }));
  await expect(first).toHaveClass(/is-open/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('client-side navigation away from home and back starts and stops its script cleanly', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  const loaded = await page.evaluate(() => performance.timeOrigin);
  await page.locator('.sw-home-ways a', { hasText: 'projects' }).click();
  await expect(page).toHaveURL(/\/projects\/?$/);
  await expect(page.locator('.sw-nav')).toBeVisible();
  await expect(page.locator('html')).toHaveClass(/\bjs\b/); // kept across the swap
  await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'home', exact: true }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator('.sw-nav')).toHaveCount(0);
  await expect(page.locator('.sw-home-hero > .sw-home-path')).toBeVisible();
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(loaded); // no full reload either way
  expect(await page.evaluate(() => scrollY)).toBe(0);
  const first = page.locator('[data-home-wipe]').first();
  await page.evaluate(() => window.scrollTo({ top: innerHeight, behavior: 'instant' }));
  await expect(first).toHaveClass(/is-open/);
  expect(errors).toEqual([]);
});

// True when the focused link is on screen, not covered or clipped away (a field's closed disc hides whatever is
// outside it, and hidden parts cannot be hit), and its card's text has faded in.
const focusedLinkIsShown = (page: Page) => page.evaluate(() => {
  const link = document.activeElement as HTMLElement;
  const box = link.getBoundingClientRect();
  const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
  const row = link.closest('.sw-home-row');
  const text = row?.querySelector('.sw-home-row-text');
  return box.top >= 0 && box.bottom <= innerHeight
    && !!hit && (link.contains(hit) || !!row?.contains(hit))
    && (!text || getComputedStyle(text).opacity === '1');
});

test('with motion on, a card focused by keyboard is brought into its opened field', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  // Skip link, the sound switch, three chips, four socials, the cue: then the cards, section after section.
  for (let i = 0; i < 10; i++) await page.keyboard.press('Tab');
  for (const row of rows) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => (document.activeElement as HTMLAnchorElement).getAttribute('href'))).toBe(`/projects/${row.slug}`);
    await expect.poll(() => focusedLinkIsShown(page), { message: `${row.slug} is shown when focused` }).toBe(true);
  }
  // On into the end of the page: its three cards.
  for (const place of ['projects', 'music', 'about']) {
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => (document.activeElement as HTMLAnchorElement).getAttribute('href'))).toBe(`/${place}`);
    await expect.poll(() => focusedLinkIsShown(page), { message: `end card ${place} is shown when focused` }).toBe(true);
  }
  // And back up through every card.
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  for (const row of [...rows].reverse()) {
    await page.keyboard.press('Shift+Tab');
    expect(await page.evaluate(() => (document.activeElement as HTMLAnchorElement).getAttribute('href'))).toBe(`/projects/${row.slug}`);
    await expect.poll(() => focusedLinkIsShown(page), { message: `${row.slug} is shown going back` }).toBe(true);
  }
  expect(errors).toEqual([]);
});

test('changing the reduced-motion setting while the page is open leaves the content visible both ways', async ({ page }) => {
  const errors = collectErrors(page);
  const fields = page.locator('[data-home-wipe]');
  const lastRow = page.locator('[data-home-row]').last();
  const scrollToRow = () => lastRow.evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 200, behavior: 'instant' }));
  const rowIsShown = () => lastRow.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + 40);
    return !!hit && el.contains(hit) && getComputedStyle(el.querySelector('.sw-home-row-text')!).opacity === '1';
  });

  // Motion on, part way through a field's opening: its clip is set inline by the script.
  await page.goto('/');
  await page.evaluate(() => window.scrollTo({ top: innerHeight * 0.3, behavior: 'instant' }));
  await expect.poll(() => fields.first().evaluate((el) => el.style.clipPath)).toMatch(/^circle\(/);
  // Motion off, no reload: the script lets go and the static page is whole.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const field of await fields.all()) {
    await expect.poll(() => field.evaluate((el) => `${el.style.clipPath}|${getComputedStyle(el).clipPath}`)).toMatch(/^\|(none|inset\(0px\))$/);
    await expect(field).not.toHaveClass(/is-open/);
  }
  for (const text of await page.locator('.sw-home-row-text').all()) await expect(text).toHaveCSS('opacity', '1');
  await scrollToRow();
  await expect.poll(rowIsShown).toBe(true);

  // Motion back on, no reload: the script drives the fields again, so one scrolled to is open, not left as a closed disc.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect.poll(() => fields.first().evaluate((el) => getComputedStyle(el).clipPath)).toMatch(/^circle\(/);
  await scrollToRow();
  await expect(fields.nth(HOME_SECTIONS.length - 1)).toHaveClass(/is-open/);
  await expect.poll(rowIsShown).toBe(true);
  expect(errors).toEqual([]);
});

test('a page loaded with reduced motion works when motion is then turned on', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const row = page.locator('[data-home-row]').nth(3);
  await row.evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 200, behavior: 'instant' }));
  await expect(page.locator('[data-home-wipe]').nth(1)).toHaveClass(/is-open/);
  await expect(row.locator('.sw-home-row-text')).toHaveCSS('opacity', '1');
});

test('later fields carry a ripple whose rings start fainter outward, and the first field has none', async ({ page }) => {
  await page.goto('/');
  // One per field after the first (the first field's is the hero figure's own continuation).
  const ripples = page.locator('[data-home-ripple]');
  await expect(ripples).toHaveCount(HOME_SECTIONS.length);
  await expect(page.locator('.sw-home-first [data-home-ripple]')).toHaveCount(0);
  const opacities = await ripples.first().locator('circle').evaluateAll((rings) => rings.map((ring) => +(ring as SVGElement).style.opacity));
  expect(opacities.length).toBeGreaterThan(6);
  // Each ring out starts fainter than the one before.
  for (let k = 1; k < opacities.length; k += 1) expect(opacities[k]).toBeLessThan(opacities[k - 1]);
  // Below 900px the checkpoints are on the line in the margin, and keep their ripples.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(ripples.first()).toBeAttached();
  expect(await ripples.first().evaluate((el) => getComputedStyle(el).display)).toBe('block');
});

test('the ball lights a project card as it reaches the card\'s node, and scrolling back unlights it', async ({ page }) => {
  const errors = collectErrors(page);
  await page.goto('/');
  const card = page.locator('[data-home-row]').first();
  await expect(card).not.toHaveClass(/is-lit/);
  // Scroll until the ball has reached the first card's node.
  for (let i = 0; i < 120 && !(await card.evaluate((el) => el.classList.contains('is-lit'))); i += 1) {
    await page.mouse.wheel(0, 40);
    await page.waitForTimeout(20);
  }
  await expect(card).toHaveClass(/is-lit/);
  // The outline is traced by the ball's travel through the card: part-way in, it is part-way round, from the node in
  // the middle of the top edge (--from 0) the same way each side.
  await page.mouse.wheel(0, 120);
  const surge = () => card.evaluate((el) => parseFloat(el.style.getPropertyValue('--surge')));
  await expect.poll(surge).toBeGreaterThan(0);
  expect(await surge()).toBeLessThan(180); // 180 degrees is all the way round
  expect(await card.evaluate((el) => Math.abs(parseFloat(el.style.getPropertyValue('--from'))))).toBeLessThan(1);
  // Both strokes read in one go: the ball is still moving, and two reads apart can land on different frames.
  const [cw, ccw] = await card.evaluate((el) => ['--surge', '--surge-back'].map((p) => parseFloat(el.style.getPropertyValue(p))));
  expect(ccw).toBeCloseTo(cw, 0);
  // The pointer does not complete the outline: the card keeps its faint edge under it.
  await card.hover({ position: { x: 20, y: 20 } });
  const edge = await card.evaluate((el) => getComputedStyle(el).borderTopColor);
  expect(edge).toMatch(/\/ 0\.3\)|, 0\.3\)/);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(card).not.toHaveClass(/is-lit/);
  expect(errors).toEqual([]);
});

test('sound is off until the switch is pressed, and the choice is remembered', async ({ page }) => {
  const errors = collectErrors(page);
  // Count the short sounds the page starts (each is one buffer; pads, which are oscillators, are not counted).
  await page.addInitScript(() => {
    (window as unknown as { started: number }).started = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      (window as unknown as { started: number }).started += 1;
      return start.apply(this, args);
    };
  });
  const started = () => page.evaluate(() => (window as unknown as { started: number }).started);
  await page.goto('/projects');
  const toggle = page.locator('.sw-sound');
  await expect(toggle).toHaveText('sound off');
  await page.locator('a.swiss-card').first().hover();
  await page.waitForTimeout(200);
  expect(await started()).toBe(0);
  await toggle.click();
  await expect(toggle).toHaveText('sound on');
  // Arriving on a card clicks once; moving on to a tag inside it does not click again.
  // The sound code is downloaded on the press, so the first arrivals may come before it is there: try until one sounds.
  // Between tries the pointer rests at the very top edge of the window, on nothing that clicks.
  const tag = page.locator('a.swiss-card').first().locator('.swiss-card-tags > *').first();
  // Bring the whole card on screen, then only move the mouse: hover() may scroll, which carries the pointer across
  // other cards (each a fair click of its own).
  await tag.scrollIntoViewIfNeeded();
  await page.waitForTimeout(400);
  const cardBox = (await page.locator('a.swiss-card').first().boundingBox())!;
  const tagBox = (await tag.boundingBox())!;
  for (let i = 0; i < 20 && (await started()) === 0; i += 1) {
    await page.mouse.move(700, 2);
    await page.waitForTimeout(350);
    await page.mouse.move(cardBox.x + 30, cardBox.y + 30);
    await page.waitForTimeout(150);
  }
  expect(await started()).toBe(1);
  await page.mouse.move(tagBox.x + tagBox.width / 2, tagBox.y + tagBox.height / 2);
  await page.waitForTimeout(200);
  expect(await started()).toBe(1);
  await page.reload();
  await expect(page.locator('.sw-sound')).toHaveText('sound on');
  await expect(page.locator('.sw-sound')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('with sound on, each opening field holds a pad that gives way to the next, and switching off stops them all', async ({ page }) => {
  const errors = collectErrors(page);
  // A pad is a set of oscillators. Track the ones started and the ones that have really ended (not merely been
  // asked to stop: a stop scheduled in a context that is then suspended never happens), and every audio context.
  await page.addInitScript(() => {
    const w = window as unknown as { started: number; ended: number; contexts: AudioContext[] };
    w.started = 0;
    w.ended = 0;
    w.contexts = [];
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      w.started += 1;
      this.addEventListener('ended', () => { w.ended += 1; });
      return start.apply(this, args);
    };
    const Real = window.AudioContext;
    window.AudioContext = class extends Real { constructor(options?: AudioContextOptions) { super(options); w.contexts.push(this); } };
  });
  type Probe = { started: number; ended: number; contexts: AudioContext[] };
  const running = () => page.evaluate(() => { const w = window as unknown as Probe; return w.started - w.ended; });
  const contextState = () => page.evaluate(() => (window as unknown as Probe).contexts.map((c) => c.state).join());
  await page.goto('/');
  await page.locator('.sw-sound').click();
  await expect(page.locator('.sw-sound')).toHaveText('sound on');
  expect(await running()).toBe(0); // nothing is open yet
  // Scroll until the sound code has arrived and the first field's pad is up.
  for (let i = 0; i < 60 && (await running()) === 0; i += 1) {
    await page.mouse.wheel(0, 30);
    await page.waitForTimeout(40);
  }
  const onePad = await running();
  expect(onePad).toBeGreaterThan(0);
  // At the foot of the page every earlier field has given way: only the last field's pad is left.
  const end = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  for (let y = 0; y < end; y += 60) {
    await page.mouse.wheel(0, 60);
    await page.waitForTimeout(16);
  }
  await expect.poll(running).toBe(onePad);
  // Switched off: every oscillator really ends, and the one audio context goes to sleep.
  await page.locator('.sw-sound').click();
  await expect.poll(running).toBe(0);
  await expect.poll(contextState).toBe('suspended');
  // Back on: one fresh pad, with nothing from before coming back to life.
  await page.locator('.sw-sound').click();
  await expect.poll(contextState).toBe('running');
  await expect.poll(running).toBe(onePad);
  await page.waitForTimeout(500);
  expect(await running()).toBe(onePad);
  expect(errors).toEqual([]);
});

test('the cue switches sound on for a visitor who has never chosen, and glides to the first field', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await expect(page.locator('.sw-sound')).toHaveText('sound off');
  // A mouse is told to click (a finger to tap: swiss-mobile-touch.spec.ts), and only one wording is read out.
  await expect(page.locator('[data-home-cue]')).toHaveText(/^click\s+to explore work\s+↓$/, { useInnerText: true });
  await expect(page.getByRole('link', { name: /^click\s+to explore work/ })).toBeVisible();
  // force: the cue's arrow bobs for ever, so the cue never counts as "stable".
  await page.locator('[data-home-cue]').click({ force: true });
  await expect(page.locator('.sw-sound')).toHaveText('sound on');
  await expect(page.locator('.sw-sound')).toHaveAttribute('aria-pressed', 'true');
  // An eased glide, not a jump: part of the way at first, then at rest further down.
  const early = await page.evaluate(() => window.scrollY);
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 4000 }).toBeGreaterThan(Math.max(early, 300));
  // Switched off by hand, it stays off: the cue only scrolls.
  await page.locator('.sw-sound').click();
  await expect(page.locator('.sw-sound')).toHaveText('sound off');
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('[data-home-cue]').click({ force: true });
  await page.waitForTimeout(300);
  await expect(page.locator('.sw-sound')).toHaveText('sound off');
});

test('sound left on: a press elsewhere starts it, and the next press on the switch still switches it off', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('sw-sound', 'on'));
  await page.reload();
  await expect(page.locator('.sw-sound')).toHaveText('sound on');
  await page.mouse.click(700, 300); // empty paper: the press that starts the sound
  await page.locator('.sw-sound').click(); // straight after, a separate press
  await expect(page.locator('.sw-sound')).toHaveText('sound off');
});

// The strike and the hover rule (AGENTS.md, Sound). soundfeel's debug log names each sound played, in order.
test('a section link strikes as it is pressed, the chord follows on release, and the new page under the still pointer does not hover', async ({ page }) => {
  const errors = collectErrors(page);
  const played: string[] = [];
  page.on('console', (m) => { const t = m.text(); if (t.startsWith('[soundfeel] played')) played.push(t.split(' ')[2].replace(',', '')); });
  await page.addInitScript(() => localStorage.setItem('soundfeel-debug', '1'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/projects');
  await page.locator('.sw-sound').click();
  await expect(page.locator('.sw-sound')).toHaveText('sound on');
  const box = (await page.locator('.sw-nav-links a[href="/music"]').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(300);
  played.length = 0;
  await page.mouse.down();
  await page.waitForTimeout(300);
  expect(played).toEqual(['tap']); // held: the strike only
  await page.mouse.up();
  await expect(page).toHaveURL(/\/music$/);
  await page.waitForTimeout(1000); // the pointer stays where it was, now over the new page's "music"
  expect(played).toEqual(['tap', 'fold']);
  const about = (await page.locator('.sw-nav-links a[href="/about"]').boundingBox())!;
  await page.mouse.move(about.x + about.width / 2, about.y + about.height / 2, { steps: 4 });
  await page.waitForTimeout(300);
  expect(played).toEqual(['tap', 'fold', 'detent']); // a real move onto another link hovers as before
  expect(errors).toEqual([]);
});

// ---- soundfeel's loading, and presses that must not sound (AGENTS.md, Sound). ----
// soundfeel is identified by its own code ("[soundfeel]" appears only in it), not by a chunk name.
// Playwright's locator helpers (boundingBox, click, hover) give the page about 5 s of user activation, which
// soundfeel would take as the press it needs; these tests read every box first, wait that out, then use raw
// page.mouse so the only activation is the press under test.
const ACTIVATION_MS = 5500;
type Probe = {
  played: string[];
  skipped: string[];
  soundfeelFetched: () => boolean;
  /** For `probe(page, 'held')`: sends soundfeel to the page and resolves once it has had time to start. */
  release: () => Promise<void>;
  /** When the page's audio first ran and when its first press went down (performance.now(); null: never). */
  audioStart: () => Promise<{ runningAt: number | null; pressAt: number | null }>;
};
// `delay`: how long soundfeel is held back once fetched, or 'held' to keep it until `release()`. A test of the first
// press with sound left on must hold it until the activation its own box reads granted has run out (ACTIVATION_MS
// after the last read), or it starts audio with no press. Timing that from the fetch instead is a race: the fetch
// starts as the page parses, the box reads only once `goto` has seen the load event, which waits for every
// subresource, the analytics script from gc.zgo.at included; when that took 700 ms or more, soundfeel arrived inside
// the activation and these tests failed (Dec 2026) on every commit, for nothing the site did.
async function probe(page: Page, delay: number | 'held' = 0): Promise<Probe> {
  const out = { played: [] as string[], skipped: [] as string[], fetched: false };
  page.on('console', (m) => {
    const t = m.text();
    if (t.startsWith('[soundfeel] played')) out.played.push(t.split(' ')[2].replace(',', ''));
    if (t.startsWith('[soundfeel] skipped')) out.skipped.push(t);
  });
  await page.addInitScript(() => {
    localStorage.setItem('soundfeel-debug', '1');
    // Records the moment audio first runs, so a first-press test can prove it was the press that started it.
    const w = window as unknown as { sfAudio: { runningAt: number | null; pressAt: number | null } };
    w.sfAudio = { runningAt: null, pressAt: null };
    // On the window and added before any page script, so it hears the press before soundfeel starts audio for it.
    window.addEventListener('pointerdown', () => { w.sfAudio.pressAt ??= performance.now(); }, true);
    const Original = window.AudioContext;
    window.AudioContext = class extends Original {
      constructor(options?: AudioContextOptions) {
        super(options);
        const ran = () => { if (this.state === 'running') w.sfAudio.runningAt ??= performance.now(); };
        ran();
        this.addEventListener('statechange', ran);
      }
    };
  });
  let release = () => {};
  const released = new Promise<void>((r) => { release = r; });
  let arrived = () => {};
  const delivered = new Promise<void>((r) => { arrived = r; });
  await page.route(/\/_astro\/[^/]+\.js$/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    const isSoundfeel = body.includes('[soundfeel]');
    if (isSoundfeel) {
      out.fetched = true;
      if (delay === 'held') await released;
      else if (delay) await new Promise((r) => setTimeout(r, delay));
    }
    await route.fulfill({ response, body });
    if (isSoundfeel) arrived();
  });
  return {
    played: out.played,
    skipped: out.skipped,
    soundfeelFetched: () => out.fetched,
    release: async () => {
      release();
      await delivered;
      await page.waitForTimeout(1000); // its import evaluated and soundfeel set up; nothing here touches the page
    },
    audioStart: () => page.evaluate(() => (window as unknown as { sfAudio: { runningAt: number | null; pressAt: number | null } }).sfAudio),
  };
}
// The precondition of every first-press test, checked so a broken one fails as itself: no audio ran before the press.
const startedByThePress = async (sf: Probe) => {
  await expect.poll(async () => (await sf.audioStart()).runningAt, { message: 'audio never started' }).not.toBeNull();
  const { runningAt, pressAt } = await sf.audioStart();
  expect(pressAt, 'audio ran before the first press: the test granted activation as soundfeel arrived').not.toBeNull();
  expect(runningAt!, 'audio ran before the first press: the test granted activation as soundfeel arrived').toBeGreaterThanOrEqual(pressAt!);
};
const middle = async (page: Page, selector: string) => {
  const b = (await page.locator(selector).first().boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test('nothing of soundfeel is fetched before the visitor shows intent; reaching the switch fetches it', async ({ page }) => {
  const sf = await probe(page);
  await page.goto('/projects');
  const card = await middle(page, 'a.swiss-card');
  const link = await middle(page, '.sw-nav-links a[href="/music"]');
  const toggle = await middle(page, '.sw-sound');
  await page.mouse.move(card.x, card.y, { steps: 4 });
  await page.mouse.move(link.x, link.y, { steps: 4 });
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(800);
  expect(sf.soundfeelFetched()).toBe(false);
  await page.mouse.move(toggle.x, toggle.y, { steps: 3 }); // intent: the import starts before the press
  await expect.poll(sf.soundfeelFetched).toBe(true);
  await expect(page.locator('.sw-sound')).toHaveText('sound off'); // fetched, not switched on
  expect(sf.played).toEqual([]);
});

// A slow import: soundfeel can only start audio while the browser still counts the press that switched sound on.
for (const { delay, hoverFirst, hears } of [
  { delay: 2000, hoverFirst: false, hears: true }, // inside the window even with no warning
  { delay: 7000, hoverFirst: true, hears: true }, // the pointer rested on the switch for 3 s first: warmed in time
  { delay: 9000, hoverFirst: false, hears: false }, // too slow: silent until the next press
]) {
  test(`soundfeel arriving ${delay} ms after it is asked for${hoverFirst ? ', warmed by the pointer' : ''}: ${hears ? 'sound at once' : 'sound from the next press'}`, async ({ page }) => {
    test.setTimeout(60_000);
    const sf = await probe(page, delay);
    await page.goto('/projects');
    const toggle = await middle(page, '.sw-sound');
    const card = await middle(page, 'a.swiss-card');
    const heading = await middle(page, 'h1.sw-display-page'); // plain text: a press there is only a press
    const empty = { x: 700, y: 2 };
    await page.waitForTimeout(ACTIVATION_MS);
    if (hoverFirst) {
      await page.mouse.move(toggle.x, toggle.y, { steps: 3 });
      await page.waitForTimeout(3000);
    } else {
      // Arrive with the press, as a keyboard-fast visitor would: no time to warm.
      await page.mouse.move(toggle.x, toggle.y);
    }
    await page.mouse.down();
    await page.mouse.up();
    await expect(page.locator('.sw-sound')).toHaveText('sound on');
    await page.waitForTimeout(delay + 500);
    // Jumps, not glides, so the pointer arrives on nothing but the card.
    await page.mouse.move(empty.x, empty.y);
    await page.waitForTimeout(400);
    await page.mouse.move(card.x, card.y);
    await page.waitForTimeout(400);
    if (hears) {
      expect(sf.played).toEqual(['detent']);
    } else {
      expect(sf.played).toEqual([]);
      expect(sf.skipped.join()).toContain('audio has not started');
      // The next press anywhere starts it (the page heading here); the hover after it sounds.
      await page.mouse.move(heading.x, heading.y);
      await page.mouse.down();
      await page.mouse.up();
      await page.mouse.move(empty.x, empty.y);
      await page.waitForTimeout(400);
      await page.mouse.move(card.x, card.y);
      await page.waitForTimeout(400);
      expect(sf.played).toEqual(['detent']);
    }
  });
}

test('a card pressed while soundfeel is still arriving gets its tap with the bloom', async ({ page }) => {
  const sf = await probe(page, 1500);
  await page.goto('/projects');
  const toggle = await middle(page, '.sw-sound');
  const card = await middle(page, 'a.swiss-card');
  await page.mouse.move(toggle.x, toggle.y);
  await page.mouse.down();
  await page.mouse.up();
  await page.mouse.move(card.x, card.y, { steps: 3 });
  await page.mouse.down(); // soundfeel not here yet: no tap can play now
  await page.waitForTimeout(2500); // it arrives while the button is held
  await page.mouse.up();
  await expect(page).toHaveURL(/\/projects\/.+/);
  await page.waitForTimeout(800);
  expect(sf.played).toEqual(['tap', 'bloom']);
});

test('right click, a modified click and a link to the page already shown make no sound', async ({ page, context }) => {
  const errors = collectErrors(page);
  const sf = await probe(page);
  await page.goto('/projects');
  await page.locator('.sw-sound').click();
  await expect(page.locator('.sw-sound')).toHaveText('sound on');
  const music = await middle(page, '.sw-nav-links a[href="/music"]');
  const here = await middle(page, '.sw-nav-links a[href="/projects"]');
  await page.mouse.move(music.x, music.y, { steps: 3 });
  await page.waitForTimeout(400);
  sf.played.length = 0;
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await page.keyboard.press('Escape'); // the context menu, if any
  const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
  const opened = context.waitForEvent('page');
  await page.keyboard.down(modifier);
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up(modifier);
  await (await opened).close(); // a new tab, not a page change here
  await page.mouse.move(here.x, here.y, { steps: 3 });
  await page.waitForTimeout(400);
  sf.played.length = 0; // the hover onto "projects" is a detent; only the press matters below
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(800);
  await expect(page).toHaveURL(/\/projects$/);
  expect(sf.played).toEqual([]);
  expect(errors).toEqual([]);
});

test('after five page changes one press still gives exactly one tap and one fold', async ({ page }) => {
  const sf = await probe(page);
  await page.goto('/projects');
  await page.locator('.sw-sound').click();
  await expect(page.locator('.sw-sound')).toHaveText('sound on');
  for (const to of ['/music', '/about', '/projects', '/music', '/about']) {
    await page.locator(`.sw-nav-links a[href="${to}"]`).click();
    await expect(page).toHaveURL(new RegExp(`${to}$`));
  }
  const music = await middle(page, '.sw-nav-links a[href="/music"]');
  await page.mouse.move(music.x, music.y, { steps: 3 });
  await page.waitForTimeout(400);
  sf.played.length = 0;
  await page.mouse.down();
  await page.mouse.up();
  await expect(page).toHaveURL(/\/music$/);
  await page.waitForTimeout(800);
  expect(sf.played).toEqual(['tap', 'fold']);
});

test('the article first published as site-sound redirects in classic and transit, keeping the query and hash', async ({ page, browser }) => {
  for (const theme of ['', '/transit']) {
    await page.goto(`${theme}/projects/site-sound?from=old#materials`);
    await expect(page).toHaveURL(new RegExp(`${theme}/projects/soundfeel/?\\?from=old#materials$`));
    await expect(page.locator('h1').first()).toContainText('soundfeel');
  }
  // On a phone, ?desktop is what keeps transit from sending the visitor to classic: it must survive the redirect.
  const phone = await browser.newContext({ ...devices['iPhone 13'] });
  const p = await phone.newPage();
  await p.goto('/transit/projects/site-sound?desktop');
  await expect(p).toHaveURL(/\/transit\/projects\/soundfeel\/?\?desktop$/);
  await p.waitForTimeout(1000); // the phone gate runs on load; still here after it
  await expect(p).toHaveURL(/\/transit\/projects\/soundfeel/);
  await phone.close();
});

// A press made while soundfeel is still arriving: its sounds wait for it, if it comes within 250 ms of the press
// (PRESS_LATE_MS in sound.ts). Sound was left on, so soundfeel is fetched as the page loads; the test holds it back
// and lets it go when it chooses.
async function heldBack(page: Page) {
  let release!: () => void;
  const arrived = new Promise<void>((r) => { release = r; });
  const played: string[] = [];
  page.on('console', (m) => { const t = m.text(); if (t.startsWith('[soundfeel] played')) played.push(t.split(' ')[2].replace(',', '')); });
  await page.addInitScript(() => { localStorage.setItem('soundfeel-debug', '1'); localStorage.setItem('sw-sound', 'on'); });
  await page.route(/\/_astro\/[^/]+\.js$/, async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes('[soundfeel]')) await arrived;
    await route.fulfill({ response, body });
  });
  return { played, release };
}
const clickAt = async (page: Page, selector: string) => {
  const b = (await page.locator(selector).first().boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.up();
};

test('a click made just before soundfeel arrives plays its tap and bloom when it does, once each, in order', async ({ page }) => {
  const sf = await heldBack(page);
  await page.goto('/projects');
  await clickAt(page, 'a.swiss-card');
  await expect(page).toHaveURL(/\/projects\/.+/);
  sf.release(); // soon enough
  await page.waitForTimeout(1000);
  expect(sf.played).toEqual(['tap', 'bloom']);
});

test('a click left waiting past the cutoff stays silent, and the next press sounds as usual', async ({ page }) => {
  const sf = await heldBack(page);
  await page.goto('/projects');
  await clickAt(page, '.sw-nav-links a[href="/music"]');
  await expect(page).toHaveURL(/\/music$/);
  await page.waitForTimeout(600);
  sf.release(); // too late to read as the answer to that click
  await page.waitForTimeout(800);
  expect(sf.played).toEqual([]);
  const about = (await page.locator('.sw-nav-links a[href="/about"]').boundingBox())!;
  await page.mouse.move(about.x + about.width / 2, about.y + about.height / 2, { steps: 3 });
  await page.waitForTimeout(400);
  sf.played.length = 0; // arriving on the link is a detent; the press is what is checked
  await page.mouse.down();
  await page.mouse.up();
  await expect(page).toHaveURL(/\/about$/);
  await page.waitForTimeout(800);
  expect(sf.played).toEqual(['tap', 'fold']);
});

// Until soundfeel is there, a press on the switch can only mean "on" (the site keeps no state of its own to switch
// off). Once it arrives it owns the switch, and one press mutes.
test('the switch pressed while soundfeel arrives stays on; once it is there one press mutes', async ({ page }) => {
  const sf = await heldBack(page);
  await page.goto('/projects');
  await page.waitForTimeout(500);
  await clickAt(page, '.sw-sound');
  await clickAt(page, '.sw-sound');
  await expect(page.locator('.sw-sound')).toHaveText('sound on');
  sf.release();
  await page.waitForTimeout(800);
  expect(sf.played).toEqual([]);
  await clickAt(page, '.sw-sound');
  await expect(page.locator('.sw-sound')).toHaveText('sound off');
  expect(await page.evaluate(() => localStorage.getItem('sw-sound'))).toBe('off');
});

test('two quick clicks while soundfeel is arriving: only the later one sounds', async ({ page }) => {
  const sf = await heldBack(page);
  await page.goto('/projects');
  await clickAt(page, '.sw-nav-links a[href="/music"]');
  await expect(page).toHaveURL(/\/music$/);
  await page.waitForTimeout(500); // the new page settled; the first click still waits (soundfeel is held back)
  await clickAt(page, '.sw-nav-links a[href="/about"]');
  await expect(page).toHaveURL(/\/about$/);
  sf.release(); // the later click is recent; the earlier one was dropped by it, whatever the time
  await page.waitForTimeout(800);
  expect(sf.played).toEqual(['tap', 'fold']);
});

// A key press clears what an abandoned pointer press left, but never a press still held.
test('a key tapped while a section link is held does not make its release tap again', async ({ page }) => {
  const sf = await probe(page);
  await page.goto('/projects');
  await page.locator('.sw-sound').click();
  await expect(page.locator('.sw-sound')).toHaveText('sound on');
  const music = await middle(page, '.sw-nav-links a[href="/music"]');
  await page.mouse.move(music.x, music.y, { steps: 3 });
  await page.waitForTimeout(400);
  sf.played.length = 0;
  await page.mouse.down();
  await page.waitForTimeout(300); // held (and apart: soundfeel drops a repeat of the same sound within 14 ms)
  await page.keyboard.press('Shift');
  await page.waitForTimeout(300);
  await page.mouse.up();
  await expect(page).toHaveURL(/\/music$/);
  await page.waitForTimeout(800);
  expect(sf.played).toEqual(['tap', 'fold']);
});

test('a press dragged off a link, then Enter on it: the drag is a tap alone, Enter gives tap and fold once', async ({ page }) => {
  const sf = await probe(page);
  await page.goto('/projects');
  await page.locator('.sw-sound').click();
  await expect(page.locator('.sw-sound')).toHaveText('sound on');
  const link = page.locator('.sw-nav-links a[href="/music"]');
  const music = await middle(page, '.sw-nav-links a[href="/music"]');
  await page.mouse.move(music.x, music.y, { steps: 3 });
  await page.waitForTimeout(400);
  sf.played.length = 0;
  const heading = await middle(page, 'h1.sw-display-page'); // plain text, nothing that sounds on hover
  await page.mouse.down();
  await page.waitForTimeout(200);
  await page.mouse.move(heading.x, heading.y); // dragged off, released elsewhere: no page change
  await page.mouse.up();
  await page.waitForTimeout(400);
  expect(sf.played).toEqual(['tap']);
  await expect(page).toHaveURL(/\/projects$/);
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/music$/);
  await page.waitForTimeout(800);
  expect(sf.played).toEqual(['tap', 'tap', 'fold']);
});

// ---- The switch once soundfeel owns it, and first presses of a visit with sound left on. ----
const stored = (page: Page) => page.evaluate(() => localStorage.getItem('sw-sound'));

test('a returning visitor clicks a section while soundfeel arrives, hears it, and one press on the switch mutes', async ({ page }) => {
  const sf = await heldBack(page);
  await page.goto('/projects');
  await clickAt(page, '.sw-nav-links a[href="/music"]');
  await expect(page).toHaveURL(/\/music$/);
  sf.release();
  await expect.poll(() => sf.played.join()).toBe('tap,fold');
  await page.waitForTimeout(300);
  await clickAt(page, '.sw-sound');
  await expect(page.locator('.sw-sound')).toHaveText('sound off');
  await expect(page.locator('.sw-sound')).toHaveAttribute('aria-pressed', 'false');
  expect(await stored(page)).toBe('off');
});

test('the switch on, off and on again holds across page changes and reloads', async ({ page }) => {
  await page.goto('/projects');
  const toggle = page.locator('.sw-sound');
  const state = async (label: string) => {
    await expect(toggle).toHaveText(label);
    await expect(toggle).toHaveAttribute('aria-pressed', String(label === 'sound on'));
    expect(await stored(page)).toBe(label === 'sound on' ? 'on' : 'off');
  };
  await toggle.click();
  await state('sound on');
  await page.locator('.sw-nav-links a[href="/music"]').click();
  await expect(page).toHaveURL(/\/music$/);
  await state('sound on');
  await toggle.click();
  await state('sound off');
  await page.locator('.sw-nav-links a[href="/about"]').click();
  await expect(page).toHaveURL(/\/about$/);
  await state('sound off');
  await page.reload();
  await state('sound off');
  await toggle.click();
  await state('sound on');
  await page.reload();
  await expect(toggle).toHaveText('sound on');
  await page.locator('.sw-nav-links a[href="/projects"]').click(); // the first press of this visit starts the sound
  await expect(page).toHaveURL(/\/projects$/);
  await toggle.click(); // so this one mutes
  await state('sound off');
});

// The first press of a visit with sound left on: a mouse's pointerdown is itself the press browsers wait for, so
// soundfeel starts its audio for it and the tap sounds at once. No locator helper touches the page within 5 s of the
// press (they would count as an earlier press).
test('the first mouse press of a visit with sound left on taps at once, then folds', async ({ page }) => {
  // soundfeel is held back until the activation the box reads below grant has run out: arriving inside it, it would
  // start the sound with no press.
  const sf = await probe(page, 'held');
  await page.addInitScript(() => localStorage.setItem('sw-sound', 'on'));
  await page.goto('/projects');
  const music = await middle(page, '.sw-nav-links a[href="/music"]');
  await expect.poll(sf.soundfeelFetched).toBe(true);
  await page.waitForTimeout(ACTIVATION_MS);
  await sf.release();
  await page.mouse.move(music.x, music.y);
  await page.waitForTimeout(300);
  sf.played.length = 0; // the hover detent, skipped anyway before audio starts
  await page.mouse.down();
  await page.waitForTimeout(300);
  expect(sf.played).toEqual(['tap']);
  await page.mouse.up();
  await expect(page).toHaveURL(/\/music$/);
  await page.waitForTimeout(800);
  expect(sf.played).toEqual(['tap', 'fold']);
  await startedByThePress(sf);
});

// Sound left on cannot start until a first press. If that press is on the switch it starts the sound and leaves it
// on (it used to switch it off, so it took two presses to hear anything); the next press switches it off. A fresh
// page, and no Playwright call within 5 s of the press: Playwright's calls, and page.reload() in Chromium, grant
// activation that would let the sound start before any press, and then the first press rightly mutes it.
test('the first press of a visit on the switch, with sound left on, starts it; the next switches it off', async ({ page }) => {
  // soundfeel is held back until the activation the box reads below grant has run out: arriving inside it, it would
  // start the sound with no press.
  const sf = await probe(page, 'held');
  await page.addInitScript(() => localStorage.setItem('sw-sound', 'on'));
  await page.goto('/projects');
  const toggle = await middle(page, '.sw-sound');
  const card = await middle(page, 'a.swiss-card');
  await expect.poll(sf.soundfeelFetched).toBe(true);
  await page.waitForTimeout(ACTIVATION_MS);
  await sf.release();
  await page.mouse.move(toggle.x, toggle.y);
  await page.mouse.down();
  await page.mouse.up();
  await startedByThePress(sf);
  await expect(page.locator('.sw-sound')).toHaveText('sound on');
  await page.waitForTimeout(1100);
  await page.mouse.down();
  await page.mouse.up();
  await expect(page.locator('.sw-sound')).toHaveText('sound off');
  expect(await stored(page)).toBe('off');
  // Switched off, arriving on a card is silent.
  sf.played.length = 0;
  await page.mouse.move(700, 2);
  await page.waitForTimeout(350);
  await page.mouse.move(card.x, card.y);
  await page.waitForTimeout(200);
  expect(sf.played).toEqual([]);
  // A quick second press is a real one: on, then straight off again.
  await page.locator('.sw-sound').click();
  await page.locator('.sw-sound').click();
  await expect(page.locator('.sw-sound')).toHaveText('sound off');
});

// A pen's pointerdown comes before the browser counts the press (that is its pointerup), so it is not struck at
// pointerdown: tap and fold play together at the click. Dispatched through CDP, which gives a real pointerType "pen".
test('a pen press on a section link plays tap and fold together at release', async ({ page }) => {
  const sf = await probe(page);
  await page.addInitScript(() => localStorage.setItem('sw-sound', 'on'));
  await page.goto('/projects');
  const music = await middle(page, '.sw-nav-links a[href="/music"]');
  await expect.poll(sf.soundfeelFetched).toBe(true);
  const types: string[] = [];
  await page.exposeFunction('reportPointer', (t: string) => types.push(t));
  await page.evaluate(() => document.addEventListener('pointerdown', (e) => (window as unknown as { reportPointer: (t: string) => void }).reportPointer(e.pointerType), true));
  await page.waitForTimeout(ACTIVATION_MS);
  const cdp = await page.context().newCDPSession(page);
  const pen = (type: 'mousePressed' | 'mouseReleased' | 'mouseMoved') =>
    cdp.send('Input.dispatchMouseEvent', { type, x: music.x, y: music.y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1, pointerType: 'pen' });
  await pen('mouseMoved');
  await page.waitForTimeout(300);
  sf.played.length = 0;
  await pen('mousePressed');
  await page.waitForTimeout(300);
  expect(types).toEqual(['pen']);
  expect(sf.played).toEqual([]);
  await pen('mouseReleased');
  await expect(page).toHaveURL(/\/music$/);
  await page.waitForTimeout(800);
  expect(sf.played).toEqual(['tap', 'fold']);
});

// With four themes the switch has a divider at its middle, on the page's centre line: the two must be one line.
test('the home theme switch\'s middle divider sits on the centre line', async ({ page }) => {
  await page.setViewportSize({ width: 1512, height: 800 });
  await page.goto('/');
  const off = await page.evaluate(() => {
    const second = document.querySelector('.sw-home-switch .sw-themes > :nth-child(2)')!.getBoundingClientRect();
    const path = document.querySelector('.sw-home-end .sw-home-path')!.getBoundingClientRect();
    return second.right - 0.5 - (path.left + path.width / 2); // the divider is the cell's 1px right border
  });
  expect(Math.abs(off)).toBeLessThan(0.1);
});
