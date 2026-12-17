import { expect, test, type Page } from '@playwright/test';

// Touch behaviour on a phone: hover styles must not stick after a tap, a
// scroll that starts on the article drawing must not replay it, and the home
// page must keep the browser's pull-to-refresh.
test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });

// A page with each kind of classic content: home, cards, music, an article
// with widgets and one with copy lines.
const classicRoutes = ['/', '/projects', '/music', '/about', '/projects/bqst', '/projects/room'];

test('every :hover rule the classic theme loads is gated on a hover-capable pointer', async ({ page }) => {
  const ungated = new Set<string>();
  for (const route of classicRoutes) {
    await page.goto(route);
    expect(await page.evaluate(() => matchMedia('(hover: hover)').matches)).toBe(false);
    for (const selector of await findUngatedHover(page)) ungated.add(`${route}: ${selector}`);
  }
  expect([...ungated]).toEqual([]);
});

async function findUngatedHover(page: Page) {
  const selectors = await page.evaluate(() => {
    const found: string[] = [];
    const walk = (rules: CSSRuleList, gated: boolean) => {
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSMediaRule) walk(rule.cssRules, gated || /hover:\s*hover/.test(rule.conditionText));
        else if (rule instanceof CSSStyleRule && !gated && rule.selectorText.includes(':hover')) found.push(rule.selectorText);
      }
    };
    for (const sheet of Array.from(document.styleSheets)) {
      try { walk(sheet.cssRules, false); } catch { /* cross-origin sheet */ }
    }
    return found;
  });
  // Rules for the other themes never match here, and the article header's
  // neutralisers only switch hover styles off.
  return selectors.filter((selector) =>
    !/theme-(transit|blueprint)/.test(selector) && !selector.includes('sw-article-art'));
}

test('a tapped home chip does not stay inverted', async ({ page }) => {
  await page.goto('/');
  const chip = page.locator('.sw-home-ways a').nth(1);
  const before = await chip.evaluate((el) => getComputedStyle(el).backgroundColor);
  // Tap without following the link, so the page stays to be inspected.
  await chip.evaluate((el) => el.addEventListener('click', (e) => e.preventDefault(), { once: true }));
  await chip.tap();
  await chip.evaluate((el) => (el as HTMLElement).blur()); // focus fills it too; this is about hover
  await page.waitForTimeout(400); // past the background transition
  expect(await chip.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe(before);
});

test('the phone home keeps pull-to-refresh', async ({ page }) => {
  await page.goto('/');
  const root = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return { overflowY: style.overflowY, overscroll: style.overscrollBehaviorY };
  });
  expect(root.overflowY).not.toBe('hidden');
  expect(root.overscroll).toBe('auto');
});

test('the article drawing replays on a tap but not on a touch that scrolls', async ({ page }) => {
  await page.goto('/projects/bqst');
  const art = page.locator('.sw-article-art');
  // Let the arrival play start and finish, so its timers can't stand in for
  // the replay below.
  await expect(art).toHaveClass(/is-hover/, { timeout: 2000 });
  await expect(art).not.toHaveClass(/is-hover/, { timeout: 5000 });
  // A touch press with no click, as when the finger starts a scroll.
  await art.dispatchEvent('pointerdown', { pointerType: 'touch', isPrimary: true });
  await page.waitForTimeout(100);
  await expect(art).not.toHaveClass(/is-hover/);
  await art.tap();
  await expect(art).toHaveClass(/is-hover/);
});

test('a touch device has no sound: no switch, and the home cue ("tap to explore work") does not turn it on', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.sw-sound')).toBeHidden();
  // The cue says tap, not click, and only one wording is read out.
  await expect(page.locator('[data-home-cue]')).toHaveText(/^tap\s+to explore work\s+↓$/, { useInnerText: true });
  await expect(page.getByRole('link', { name: /^tap\s+to explore work/ })).toBeVisible();
  await page.locator('[data-home-cue]').click({ force: true });
  // The tap glides down to the first field, as a click does on desktop, but leaves no sound choice behind.
  await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 4000 }).toBeGreaterThan(300);
  expect(await page.evaluate(() => localStorage.getItem('sw-sound'))).toBeNull();
  await page.goto('/projects');
  await expect(page.locator('.sw-sound')).toBeHidden();
});

test('the phone home has its line in the left margin, and the ball lights the first card from its top left corner', async ({ page }) => {
  await page.goto('/');
  const lineX = await page.locator('.sw-home-hero > .sw-home-path').evaluate((el) => { const b = el.getBoundingClientRect(); return b.left + b.width / 2; });
  expect(lineX).toBeLessThan(40);
  // Nothing to read or press is crossed by the line: every card, statement and end card starts right of the ball.
  const ballRight = await page.locator('.sw-home-hero > .sw-home-path i').evaluate((el) => el.getBoundingClientRect().right);
  for (const box of await page.locator('.sw-home-row, .sw-home-statement, .sw-home-ends a, .sw-home-socials').all()) {
    expect(await box.evaluate((el) => el.getBoundingClientRect().left)).toBeGreaterThan(ballRight);
  }
  const card = page.locator('[data-home-row]').first();
  const art = card.locator('.sw-home-art');
  await expect(card).not.toHaveClass(/is-lit/);
  // Scroll (as a touch would) until the ball reaches the card's top edge: it lights and its drawing plays.
  for (let i = 0; i < 200 && !(await card.evaluate((el) => el.classList.contains('is-lit'))); i += 1) {
    await page.evaluate(() => window.scrollBy({ top: 30, behavior: 'instant' }));
    await page.waitForTimeout(20);
  }
  await expect(card).toHaveClass(/is-lit/);
  await expect(art).toHaveClass(/is-hover/);
  // The outline starts at the corner nearest the line: seen from the card's centre, --from points up and to the
  // left (between -90 and 0 degrees from straight up), not straight up as on desktop.
  await page.evaluate(() => window.scrollBy({ top: 120, behavior: 'instant' }));
  const read = (name: string) => card.evaluate((el, n) => parseFloat(el.style.getPropertyValue(n)), name);
  await expect.poll(() => read('--surge')).toBeGreaterThan(0);
  const from = await read('--from');
  expect(from).toBeGreaterThan(-90);
  expect(from).toBeLessThan(0);
  // Scrolling back above the card un-lights it and un-plays the drawing.
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect(card).not.toHaveClass(/is-lit/);
  await expect(art).not.toHaveClass(/is-hover/);
});

test('on a phone, a lit card scrolled back to from below waits for its drawing to be on screen before playing it', async ({ page }) => {
  await page.goto('/');
  // A card further down, its drawing above its text (the phone stack). Jump well past it without stopping on it: the
  // ball is then below its node (lit) and its field is open, but the drawing has never been on screen.
  const card = page.locator('[data-home-row]').nth(3);
  const art = card.locator('.sw-home-art');
  await card.evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().bottom + scrollY + innerHeight, behavior: 'instant' }));
  await expect(card).toHaveClass(/is-lit/);
  await expect(art).not.toHaveClass(/is-hover/);
  // Back up until the card's text is well in view (past the 30% that counts as on screen) while the drawing is still
  // wholly above the top of the screen.
  await art.evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().bottom + scrollY + 4, behavior: 'instant' }));
  await expect(card).toHaveClass(/is-in/);
  expect(await art.evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(0);
  await page.waitForTimeout(500);
  await expect(art).not.toHaveClass(/is-hover/); // not played unseen
  // The drawing comes on screen: now it plays.
  await card.evaluate((el) => window.scrollTo({ top: el.getBoundingClientRect().top + scrollY - 100, behavior: 'instant' }));
  await expect(art).toHaveClass(/is-hover/);
});
