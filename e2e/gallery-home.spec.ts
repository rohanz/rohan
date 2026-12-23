// The gallery home page (pages/gallery/index.astro, components/gallery/Home*.astro, styles/gallery/home.css,
// scripts/gallery/home.ts): the ten stops, jumps to a stop, focus, inert rows, the stage's fit, arrival, the
// rail, the drawings, the first screen's bottom bar and chip, contrast in both palettes, the stacked layout.
// Ported from the design prototype's tools/check-home.mjs; each check there guards something that was once
// broken. Chromium is muted by playwright.config.ts.
import { expect, test, type Page } from '@playwright/test';
import { PHONE, PHONE_LANDSCAPE, VIEWPORTS, usePalette, setPalette, type Palette, contrastAudit } from './gallery-helpers';

const HOME = '/gallery/';
const LAPTOP = VIEWPORTS.laptop;
const DESKTOP = VIEWPORTS.desktop;
const STOPS = 10;
/** Tab as a keyboard user presses it. Safari leaves links out of Tab by default (Option-Tab reaches them), and so
 *  does Playwright's WebKit, so a WebKit run of these specs presses Alt+Tab; Chromium presses Tab. */
const tab = (browserName: string) => (browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
/** Known engine difference, not a page bug (AGENTS.md, gallery "WebKit"): there a single wheel event snaps on to
 *  the next stop instead of being pulled back, and End moves one stop under `scroll-snap-stop: always`. Only
 *  WebKit runs expect these tests to fail; Chromium's expectations are unchanged. */
const WEBKIT_SNAP = 'WebKit snaps a single wheel event and End differently (scroll-snap-stop: always)';

/** The stop the stage shows, and where the page is scrolled to, in stops. */
const at = (page: Page) => page.evaluate(() => ({
  // -1 while there is no stage (a page arriving by the router may not be swapped in yet)
  shown: [...(document.querySelector('.stage [data-frame="centre"]')?.children ?? [])].findIndex((s) => (s as HTMLElement).dataset.at === '0'),
  page: +(scrollY / innerHeight).toFixed(2),
  path: location.pathname,
}));

/** Every gl:stop the page sends, in window.__stops (call before goto). */
async function recordStops(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __stops: unknown[] };
    w.__stops = [];
    document.addEventListener('gl:stop', (e) => w.__stops.push((e as CustomEvent).detail));
  });
}
const stopsSent = (page: Page) => page.evaluate(() => (window as unknown as { __stops: { forward: boolean; opens: boolean; group: number }[] }).__stops);

/** Resolves once every finite CSS animation and transition running on the page has ended (arrival, a stop's
 *  entrances, a colour fade), and two frames more; at most 3s, as a paused one never ends. For page.evaluate. */
const still = () => Promise.race([
  Promise.all(document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished.catch(() => {}))),
  new Promise((r) => setTimeout(r, 3000)),
]).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

async function open(page: Page, url = HOME) {
  await page.goto(url, { waitUntil: 'load' });
  await page.evaluate(still);
}

/** Waits for the page to rest on stop `n`: the stage shows it and the page is scrolled to it, its motion over. */
async function restOn(page: Page, n: number) {
  await expect.poll(async () => { const s = await at(page); return [s.shown, s.page]; }, { timeout: 6000 }).toEqual([n, n]);
  await page.evaluate(still);
}

/** Puts stop `n` in the window at once (no smooth scroll), and waits for the stage to follow. */
async function jumpTo(page: Page, n: number) {
  await page.evaluate((n) => document.querySelectorAll('.stop')[n].scrollIntoView({ behavior: 'instant' }), n);
  await restOn(page, n);
}

/** The rail's ink line, 0 to 1. */
const railNow = () => {
  const sc = getComputedStyle(document.querySelector('.stage .rail i')!, '::after').scale.split(' ');
  return +(sc[1] ?? sc[0]);
};


test('home loads and moves one stop @smoke', async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await open(page);
  await expect(page.locator('.stage')).toBeVisible();
  await expect(page.locator('.stage [data-frame="centre"] > [data-at="0"] h1')).toHaveText(/rohan\s*kulshrestha/);
  await page.keyboard.press('PageDown');
  await expect.poll(async () => (await at(page)).shown).toBe(1);
  await expect.poll(async () => (await at(page)).page).toBe(1);
});

test.describe('desktop', () => {
  test.use({ viewport: DESKTOP });

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`ten stops down and back by key (motion: ${reducedMotion})`, async ({ page }) => {
      await page.emulateMedia({ reducedMotion });
      await open(page);
      // each press moves exactly one stop: the page comes to rest on the next one before the next press
      const want = [1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0];
      for (const [i, key] of [...Array(9).fill('PageDown'), ...Array(9).fill('PageUp')].entries()) {
        await page.keyboard.press(key);
        await restOn(page, want[i]);
      }
    });
  }

  test('a change of stop sends gl:stop as it begins; a placing without animation sends nothing', async ({ page }) => {
    await recordStops(page);
    await open(page);
    expect(await stopsSent(page), 'nothing on load').toEqual([]);
    for (const [key, n] of [['PageDown', 1], ['PageDown', 2], ['PageDown', 3], ['PageUp', 2]] as const) {
      await page.keyboard.press(key);
      await restOn(page, n);
    }
    expect(await stopsSent(page)).toEqual([
      { forward: true, opens: true, group: 1 }, // the first screen to agents' first project
      { forward: true, opens: false, group: 1 }, // its second
      { forward: true, opens: true, group: 2 }, // products
      { forward: false, opens: true, group: 1 }, // back to agents
    ]);
    // a resize places the stop without animation: nothing
    await page.setViewportSize({ width: 1300, height: 800 });
    await page.waitForTimeout(500);
    expect((await stopsSent(page)).length).toBe(4);
    // a page opened at a stop's address starts there, placed: nothing, and the rail is already there
    const other = await page.context().newPage();
    await recordStops(other);
    await other.goto(`${HOME}#home-systems-2`, { waitUntil: 'load' });
    await other.evaluate(still);
    expect((await at(other)).shown).toBe(6);
    expect(await stopsSent(other)).toEqual([]);
    expect(Math.abs((await other.evaluate(railNow)) - 6 / 9)).toBeLessThan(1e-3);
  });

  test('a far jump (a rail tick, a first-screen drawing) is one change, both ways, ending on its stop @core', async ({ page }) => {
    await recordStops(page);
    await open(page);
    await page.locator('.stage .rail a').nth(8).click({ force: true });
    await restOn(page, 8);
    expect(await stopsSent(page)).toEqual([{ forward: true, opens: true, group: 4 }]);
    await page.locator('.stage .rail a').nth(1).click({ force: true });
    await restOn(page, 1);
    expect((await stopsSent(page)).length).toBe(2);
    // from the first screen, the fourth drawing goes to audio's first project; every stroke ends drawn
    await jumpTo(page, 0);
    await page.locator('.stage .cover-drawings a').nth(3).click();
    await restOn(page, 7);
    const undrawn = await page.evaluate(() => [...document.querySelectorAll('.stage [data-frame="left"] > [data-at="0"] .motif > *')]
      .filter((s) => parseFloat(getComputedStyle(s).strokeDashoffset) > 0.001).length);
    expect(undrawn).toBe(0);
  });

  test('a closed menu row opens its stop on this page; an open row goes to its project @core', async ({ page }) => {
    await open(page);
    await page.keyboard.press('PageDown');
    await restOn(page, 1);
    for (const want of [2, 1]) {
      await page.locator('.stage .layer[data-at="0"] .dish:not(.is-open) .dish-name a').click();
      await restOn(page, want);
      expect((await at(page)).path).toBe(HOME);
    }
    const href = await page.locator('.stage .layer[data-at="0"] .dish.is-open .dish-name a').getAttribute('href');
    expect(href).toMatch(/^\/gallery\/projects\/[a-z-]+\/$/); // with its slash: Pages redirects the bare address
    await page.locator('.stage .layer[data-at="0"] .dish.is-open .dish-name a').click();
    await page.waitForURL((u) => u.pathname === href);
  });

  test('a jump cut short by a resize into the stacked layout, a key, and back: the stage is where the page is', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page);
    await page.locator('.stage .rail a').nth(8).click({ force: true });
    await page.waitForTimeout(120);
    await page.setViewportSize({ width: 900, height: 900 });
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(300);
    await page.setViewportSize(DESKTOP);
    await page.waitForTimeout(1500);
    const s = await at(page);
    expect(s.shown).toBe(Math.round(s.page));
    expect(errors).toEqual([]);
  });

  test('a jump stopped short where no scrollend is heard still ends, and the page follows the scroll again', async ({ page }) => {
    await page.addInitScript(() => addEventListener('scrollend', (e) => e.stopImmediatePropagation(), true));
    await open(page);
    await page.locator('.stage .rail a').nth(8).click({ force: true });
    await page.waitForTimeout(150);
    await page.evaluate(() => scrollTo({ top: innerHeight * 3, behavior: 'instant' }));
    await page.waitForTimeout(3600);
    const t = await at(page);
    expect(t.shown).toBe(Math.round(t.page));
    expect(t.shown).toBeLessThan(8);
    await page.evaluate(() => scrollTo({ top: innerHeight * 5, behavior: 'instant' }));
    await page.waitForTimeout(900);
    expect((await at(page)).shown).toBe(5);
  });

  test('focus on something that leaves with its stop goes to the stage, and Tab goes on into the stop shown', async ({ page, browserName }) => {
    await open(page);
    await page.keyboard.press('PageDown');
    await restOn(page, 1);
    await page.focus('.stage .layer[data-at="0"] .dish.is-open .more');
    await page.keyboard.press('PageDown');
    await restOn(page, 2);
    expect(await page.evaluate(() => document.activeElement!.classList.contains('stage'))).toBe(true);
    await page.keyboard.press(tab(browserName));
    expect(await page.evaluate(() => !!document.activeElement!.closest('.stage') && !document.activeElement!.closest('[inert]'))).toBe(true);
  });

  test('hovering the filled chip leaves its words the ground colour, and its focus ring can be seen, in both palettes', async ({ page }) => {
    for (const palette of ['dawn', 'dusk'] as Palette[]) {
      await usePalette(page, palette);
      await open(page);
      const chip = page.locator('.stage .chip:not(.hint)');
      const colour = () => chip.evaluate((el) => getComputedStyle(el).color);
      const before = await colour();
      await chip.hover();
      await page.waitForTimeout(300); // past any colour transition
      expect(await colour()).toBe(before);
      await page.mouse.move(1, 1);
      await page.keyboard.press('Tab'); // keyboard modality, so :focus-visible applies
      await page.focus('.stage .chip:not(.hint)');
      const c = await page.evaluate(() => {
        const chip = document.querySelector('.stage .chip:not(.hint)')!;
        return { ring: getComputedStyle(chip).outlineColor, ground: getComputedStyle(document.body).backgroundColor, on: chip.matches(':focus-visible') };
      });
      expect(c.on).toBe(true);
      expect(c.ring).not.toBe(c.ground);
    }
  });

  test('the skip link is the first Tab stop, seen, and takes the keyboard past the bars into the page', async ({ page, browserName }) => {
    await open(page);
    await page.keyboard.press(tab(browserName));
    const skip = await page.evaluate(() => ({ cls: document.activeElement!.className, top: document.activeElement!.getBoundingClientRect().top }));
    expect(skip.cls).toBe('gl-skip');
    expect(skip.top).toBeGreaterThanOrEqual(0);
    const before = page.url();
    await page.keyboard.press('Enter');
    await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('gl-main');
    expect(page.url(), 'the address keeps its own hash').toBe(before);
    await page.keyboard.press(tab(browserName));
    expect(await page.evaluate(() => !!document.activeElement!.closest('main') && !document.activeElement!.closest('[inert]'))).toBe(true);
  });

  test('closed rows: only the name is exposed; open rows: everything', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    const wrong: string[] = [];
    for (let stop = 1; stop < 9; stop++) {
      await jumpTo(page, stop);
      wrong.push(...await page.evaluate((stop) => [...document.querySelectorAll<HTMLElement>('.stage [data-frame="right"] > [data-at="0"] .dish[data-row]')].flatMap((row) => {
        const isOpen = row.classList.contains('is-open'), name = row.querySelector('.dish-name a')!, parts = [...row.querySelectorAll<HTMLElement>('.dish-more')];
        const out: string[] = [];
        if (name.closest('[inert]')) out.push(`stop ${stop}: the name "${name.textContent}" is out of reach`);
        if (parts.some((part) => part.inert === isOpen)) out.push(`stop ${stop}: "${name.textContent}" is ${isOpen ? 'open but has inert parts' : 'closed but its folded parts can be read'}`);
        return out;
      }), stop));
    }
    expect(wrong).toEqual([]);
    expect(await page.locator('.stage .dish[data-row] .place').count()).toBeGreaterThan(0);
  });

  test('every link and button has a name, and the visible navigation landmarks are told apart', async ({ page }) => {
    await open(page);
    for (const stop of [0, 1, 9]) {
      await jumpTo(page, stop);
      const res = await page.evaluate(() => {
        const name = (el: Element) => (el.getAttribute('aria-label') || el.textContent || (el as HTMLElement).title || '').trim();
        const navs = [...document.querySelectorAll('nav')].filter((n) => !n.closest('[inert]') && n.getClientRects().length).map((n) => n.getAttribute('aria-label') || '');
        return { unnamed: [...document.querySelectorAll('a[href], button')].filter((el) => !name(el)).map((el) => el.outerHTML.slice(0, 80)), navs };
      });
      expect(res.unnamed).toEqual([]);
      expect(new Set(res.navs).size, res.navs.join()).toBe(res.navs.length);
      expect(res.navs).not.toContain('');
    }
  });

  test('rail: it follows the stop shown, not the scroll', async ({ page, browserName }) => {
    test.fail(browserName === 'webkit', WEBKIT_SNAP);
    await open(page);
    await page.mouse.move(700, 450);
    const record = (ms: number) => page.evaluate(([ms, f]) => new Promise<number[][]>((done) => {
      const fill = new Function(`return (${f})()`) as () => number, out: number[][] = [], t0 = performance.now();
      const tick = (t: number) => { out.push([fill(), scrollY]); if (t - t0 < ms) requestAnimationFrame(tick); else done(out); };
      requestAnimationFrame(tick);
    }), [ms, railNow.toString()] as const);
    // one notch of a wheel: the page moves and the snap pulls it back; the panels stay, and so does the line
    let rec = record(900);
    await page.mouse.wheel(0, 100);
    let frames = await rec;
    expect(Math.max(...frames.map((f) => f[1])), 'the page moved').toBeGreaterThan(20);
    expect(frames.every((f) => f[0] === 0), 'the rail did not').toBe(true);
    expect((await at(page)).shown).toBe(0);
    // a stop change: the line grows from 0 to 1/9 without a step back or a jump, and rests there
    rec = record(1300);
    await page.keyboard.press('PageDown');
    frames = await rec;
    const v = frames.map((f) => f[0]), steps = v.slice(1).map((x, i) => x - v[i]);
    expect(steps.every((d) => d >= -1e-6)).toBe(true);
    expect(Math.max(...steps)).toBeLessThan(0.03);
    expect(Math.abs(v.at(-1)! - 1 / 9)).toBeLessThan(1e-3);
    expect(steps.filter((d) => d > 0).length).toBeGreaterThan(10);
    // at every stop the line is at stop / 9
    const lens: number[] = [];
    for (let i = 2; i <= 9; i++) {
      await page.keyboard.press('PageDown');
      await restOn(page, i);
      lens.push(Math.round((await page.evaluate(railNow)) * 9));
    }
    expect(lens.join()).toBe('2,3,4,5,6,7,8,9');
  });

  test('rail ticks: faint (the track\'s colour) until the line reaches them, then the ink', async ({ browser }) => {
    for (const palette of ['dawn', 'dusk'] as Palette[]) {
      const context = await browser.newContext({ viewport: DESKTOP });
      const page = await context.newPage();
      await usePalette(page, palette);
      await open(page);
      // each tick's colour by its alpha: the track's (.22) or the ink's (1); it is the ink mixed with transparent
      const ticks = () => page.evaluate(() => {
        const alpha = (c: string) => +(c.match(/\/\s*([\d.]+)\)$/)?.[1] ?? 1);
        const rail = document.querySelector('.stage .rail')!;
        const track = alpha(getComputedStyle(rail.querySelector('i')!).backgroundColor);
        return [...rail.querySelectorAll('a')].map((a) => {
          const k = alpha(getComputedStyle(a, '::before').backgroundColor);
          return Math.abs(k - track) < .01 ? 'faint' : k > .99 ? 'ink' : String(k);
        });
      });
      expect((await ticks()).join(), `${palette}, first stop`).toBe(['ink', ...Array(9).fill('faint')].join());
      await jumpTo(page, 3);
      expect((await ticks()).join(), `${palette}, stop 3`).toBe([...Array(4).fill('ink'), ...Array(6).fill('faint')].join());
      await context.close();
    }
  });

  test('rail ticks turn as the line\'s moving edge passes them, not before, during a jump of three stops and back', async ({ page }) => {
    await open(page);
    // every frame for 800ms: where the line's edge is, and which ticks are dark, each by its own top (px)
    const sample = () => page.evaluate(() => new Promise<{ edge: number; ticks: [number, boolean][] }[]>((done) => {
      const rail = document.querySelector('.stage .rail')!;
      const track = rail.querySelector('i')!;
      const alpha = (c: string) => +(c.match(/\/\s*([\d.]+)\)$/)?.[1] ?? 1);
      const frames: { edge: number; ticks: [number, boolean][] }[] = [];
      const t0 = performance.now();
      const tick = () => {
        const box = track.getBoundingClientRect();
        const edge = box.height * +getComputedStyle(track, '::after').scale.split(' ')[1];
        frames.push({ edge, ticks: [...rail.querySelectorAll('a')].map((a) => [
          a.getBoundingClientRect().top + 6 - box.top, alpha(getComputedStyle(a, '::before').backgroundColor) > .99,
        ]) });
        if (performance.now() - t0 < 800) requestAnimationFrame(tick); else done(frames);
      };
      requestAnimationFrame(tick);
    }));
    const check = (frames: Awaited<ReturnType<typeof sample>>, way: string) => {
      const moving = frames.filter((f, k) => k && Math.abs(f.edge - frames[k - 1].edge) > .5);
      expect(moving.length, `${way}: the line was seen moving`).toBeGreaterThan(5);
      for (const f of frames) for (const [top, dark] of f.ticks) {
        if (top > f.edge + 2) expect(dark, `${way}: a tick ahead of the edge (${top.toFixed(1)} > ${f.edge.toFixed(1)}) is faint`).toBe(false);
        if (top + 2 < f.edge - 2) expect(dark, `${way}: a tick behind the edge (${top.toFixed(1)} < ${f.edge.toFixed(1)}) is dark`).toBe(true);
      }
    };
    const down = sample();
    await page.locator('.stage .rail a').nth(3).click({ force: true });
    check(await down, 'down');
    await page.waitForTimeout(400);
    const up = sample();
    await page.locator('.stage .rail a').nth(0).click({ force: true });
    check(await up, 'up');
  });

  test('rail under reduced motion: at the new stop at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    await page.keyboard.press('PageDown');
    await page.waitForFunction(() => (document.querySelector('.stage [data-frame="centre"]')!.children[1] as HTMLElement).dataset.at === '0');
    expect(Math.abs((await page.evaluate(railNow)) - 1 / 9)).toBeLessThan(1e-3);
  });

  test('a reduced-motion preference changed while the page is open takes effect at once, both ways', async ({ page }) => {
    await open(page);
    const slideAt = (n: number) => page.evaluate((n) => {
      const s = document.querySelector('.stage [data-frame="centre"]')!.children[n] as HTMLElement;
      return { at: s.dataset.at, translate: getComputedStyle(s).translate };
    }, n);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForTimeout(100); // the change event comes a frame later
    await page.keyboard.press('PageDown');
    await page.waitForFunction(() => (document.querySelector('.stage [data-frame="centre"]')!.children[1] as HTMLElement).dataset.at === '0');
    expect((await slideAt(1)).translate, 'in place in the frame it was shown').toMatch(/^(none|0px( 0px)?)$/);
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('.stage .chip svg')!).animationName)).toBe('none');
    // and motion back: the next change is seen moving (the first key's scroll left to come to rest first)
    await page.waitForTimeout(800);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForTimeout(100);
    await page.keyboard.press('PageDown');
    await page.waitForFunction(() => (document.querySelector('.stage [data-frame="centre"]')!.children[2] as HTMLElement).dataset.at === '0');
    await page.waitForTimeout(150);
    expect((await slideAt(2)).translate, 'still travelling').not.toMatch(/^(none|0px( 0px)?)$/);
  });

  test('the last stop\'s drawings are drawn as the first screen\'s: same place, duration, delay and easing per stroke', async ({ page }) => {
    await open(page);
    const marks = await page.evaluate(() => {
      const read = (root: Element) => [...root.querySelectorAll('.motif > *')].map((e) => {
        const s = getComputedStyle(e);
        return `${s.getPropertyValue('--k').trim()}/${s.getPropertyValue('--n').trim()} ${s.transitionDuration} ${s.transitionDelay} ${s.transitionTimingFunction}`;
      });
      const stage = document.querySelector('.stage')!;
      stage.querySelectorAll<HTMLElement>('.layer').forEach((l) => { l.dataset.at = '0'; }); // the arriving state on both, to read its timing
      return { first: read(stage.querySelector('.cover-drawings')!), end: read(stage.querySelector('.cover-end')!) };
    });
    expect(marks.first.length).toBeGreaterThan(8);
    expect(marks.end).toEqual(marks.first);
  });

  test('each drawing\'s dash is its size on screen over 400, kept current on resize', async ({ page }) => {
    const wrong = () => page.evaluate(() => [...document.querySelectorAll<SVGSVGElement>('.home .motif')].flatMap((el) => {
      const box = el.getBoundingClientRect();
      if (!box.width) return []; // in the layout that is hidden
      const want = (Math.min(box.width, box.height) / 400) * 1.01, got = parseFloat(el.style.getPropertyValue('--dash'));
      return Math.abs(got - want) > 0.002 ? [`${Math.round(box.width)}px drawing has --dash ${got}, wants ${want.toFixed(3)}`] : [];
    }));
    await page.setViewportSize(VIEWPORTS.wide);
    await open(page);
    expect(await wrong()).toEqual([]);
    for (const vp of [LAPTOP, { width: 900, height: 800 }]) {
      await page.setViewportSize(vp);
      await page.waitForTimeout(300);
      expect(await wrong()).toEqual([]);
    }
  });

  test('the paintings either side of the stop shown are fetched before they slide in', async ({ page }) => {
    await open(page);
    const loaded = () => page.evaluate(() => [...document.querySelectorAll<HTMLImageElement>('.stage [data-frame="centre"] img')].map((i) => i.complete && i.naturalWidth > 0));
    await expect.poll(async () => (await loaded())[1]).toBe(true);
    await page.keyboard.press('PageDown');
    await expect.poll(async () => (await loaded())[2]).toBe(true);
  });
});

test.describe('fit', () => {
  // The panels keep a usable height in tall narrow windows (the side margins give way first, shell.css); on every
  // stop nothing in a panel is outside it, a closed row's name is clear of the "1 / 2" under it, the plate is one
  // line, and the menu bar's ends are on the panels' outer edges (the wordmark's box on the left one; the sound
  // switch a padding in from the right one). The sizes the prototype's check used.
  for (const [w, h] of [[1180, 1640], [1200, 1920], [1101, 800], [1101, 600], [1280, 640], [1440, 900], [1920, 1080], [2560, 1300]]) {
    test(`the stage fits its panels at ${w}x${h}${w === 1280 ? ' @core' : ''}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page);
      const wrong = new Set<string>();
      for (let stop = 0; stop < STOPS; stop++) {
        await jumpTo(page, stop);
        for (const line of await page.evaluate((stop) => {
          const out: string[] = [], stage = document.querySelector('.stage')!, box = (el: Element) => el.getBoundingClientRect();
          const frames = ['left', 'centre', 'right'].map((name) => stage.querySelector(`[data-frame="${name}"]`)!), panel = box(frames[2]);
          if (panel.height < 395) out.push(`panels ${Math.round(panel.height)}px tall`);
          for (const frame of frames) for (const el of frame.querySelectorAll(':scope > [data-at="0"] :is(h1, h2, h3, p, a, li, svg)')) {
            const b = box(el);
            if (b.height && !el.closest('.dish:not(.is-open) .dish-more') && (b.top < panel.top - 1 || b.bottom > panel.bottom + 1)) out.push(`stop ${stop}: <${el.tagName.toLowerCase()} class="${el.getAttribute('class') || ''}"> is outside its panel`);
          }
          const menu = frames[2].querySelector(':scope > [data-at="0"]')!, tally = menu.querySelector('.tally');
          if (tally) for (const name of menu.querySelectorAll('.dish-name a')) if (box(name).bottom > box(tally).top - 4) out.push(`stop ${stop}: "${name.textContent}" touches the count under it`);
          const plate = frames[1].querySelector(':scope > [data-at="0"] .plate');
          if (plate) {
            const words = document.createRange();
            words.selectNodeContents(plate);
            if (new Set([...words.getClientRects()].map((line) => Math.round(line.top))).size > 1) out.push(`stop ${stop}: the plate wraps`);
          }
          // the ways in: each block's line is one line
          for (const line of menu.querySelectorAll('.ways .dish-line')) {
            const words = document.createRange();
            words.selectNodeContents(line);
            if (new Set([...words.getClientRects()].map((r) => Math.round(r.top))).size > 1) out.push(`stop ${stop}: "${line.textContent}" wraps`);
          }
          const bar = document.querySelector('.bar')!, pad = parseFloat(getComputedStyle(bar).paddingLeft);
          if (stop && Math.abs(box(bar).left + pad - box(frames[0]).left) > 1) out.push(`the menu bar starts ${Math.round(box(bar).left + pad)}px in, the panels ${Math.round(box(frames[0]).left)}px`);
          const word = box(bar.querySelector(':scope > a')!), sound = bar.querySelector('.bar-sound')!, inset = parseFloat(getComputedStyle(sound).marginRight);
          if (stop && Math.abs(word.left - box(frames[0]).left) > 1) out.push(`the wordmark's box starts ${Math.round(word.left)}px in, the panels ${Math.round(box(frames[0]).left)}px`);
          if (stop && Math.abs(box(sound).right + inset - box(frames[2]).right) > 1) out.push(`the sound switch's inset ends ${Math.round(box(sound).right + inset)}px, the panels ${Math.round(box(frames[2]).right)}px`);
          return out;
        }, stop)) wrong.add(line);
      }
      expect([...wrong]).toEqual([]);
    });
  }
});

test.describe('arrival', () => {
  test.use({ viewport: DESKTOP });

  test('arriving at home by the router, its three panels rise at once, 55ms apart', async ({ page }) => {
    await open(page, '/gallery/about');
    await page.click('.bar > a');
    await page.waitForURL((u) => u.pathname === '/gallery' || u.pathname === HOME);
    await page.waitForTimeout(120); // the entrances are running: their timing can be read
    const delays = await page.evaluate(() => document.getAnimations()
      .filter((a) => (a as CSSAnimation).animationName === 'gl-page-in' && ((a.effect as KeyframeEffect).target as Element).closest('.stage'))
      .map((a) => a.effect!.getTiming().delay).sort((x, y) => Number(x) - Number(y)));
    expect(delays).toEqual([0, 55, 110]);
    // and the stage is placed at the first stop, the bar hidden
    expect((await at(page)).shown).toBe(0);
    await expect(page.locator('.bar')).toHaveClass(/\bis-off\b/);
  });

  test('leaving home and coming back by the router: listeners are not doubled, the stage follows once', async ({ page }) => {
    await recordStops(page);
    await open(page);
    for (let i = 0; i < 2; i++) {
      await page.click('.sitefoot .themes button[data-palette="dawn"]'); // a press, so nothing below is the first
      await page.evaluate(() => document.querySelectorAll('.stop')[2].scrollIntoView({ behavior: 'instant' }));
      await page.waitForTimeout(600);
      await page.click('.bar nav a[href="/gallery/music/"]');
      await page.waitForURL(/\/gallery\/music/);
      await page.click('.bar > a');
      await page.waitForURL((u) => u.pathname === '/gallery' || u.pathname === HOME);
      await page.waitForTimeout(900);
    }
    await page.evaluate(() => { (window as unknown as { __stops: unknown[] }).__stops = []; });
    await page.keyboard.press('PageDown');
    await restOn(page, 1);
    expect(await stopsSent(page)).toEqual([{ forward: true, opens: true, group: 1 }]);
  });

  // Was broken in WebKit: home measured its stops before the router's newly added stylesheet applied, and the
  // stage then followed the scroll at a seventh of its pace; and in both engines the restored scroll glided from
  // the top through every stop, each one announced.
  test('back to home by the router: the page jumps to where it was, and the stage shows that stop and follows on @core', async ({ page }) => {
    await recordStops(page);
    await open(page);
    await jumpTo(page, 3);
    await page.click('.bar nav a[href="/gallery/about/"]');
    await page.waitForURL(/\/gallery\/about/);
    await page.waitForTimeout(600);
    await page.evaluate(() => { (window as unknown as { __stops: unknown[] }).__stops = []; });
    await page.goBack();
    await page.waitForURL((u) => u.pathname === '/gallery' || u.pathname === HOME);
    await restOn(page, 3);
    expect(await stopsSent(page), 'no stop passed on the way').toEqual([]);
    await page.keyboard.press('PageDown');
    await restOn(page, 4);
  });
});

test.describe("first screen's bottom bar and chip", () => {
  for (const vp of [LAPTOP, { width: 1440, height: 800 }]) {
    test(`${vp.width}x${vp.height}: the bottom bar shown, the menu bar hidden, the chip clear of the links and pressable`, async ({ page }) => {
      await page.setViewportSize(vp);
      await open(page);
      const r = await page.evaluate(() => {
        const box = (e: Element) => e.getBoundingClientRect(), foot = document.querySelector<HTMLElement>('.sitefoot')!;
        const chipEl = document.querySelector('.stage .chip:not(.hint)')!, chip = box(chipEl);
        const links = [...foot.querySelectorAll('nav a')], first = links.map(box).filter((b) => b.top < chip.bottom && chip.top < b.bottom).sort((a, b) => a.left - b.left)[0];
        const hit = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
        const takes = (el: Element) => { const b = box(el); return el.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)); };
        return {
          label: chipEl.textContent!.trim(),
          shown: !foot.inert && getComputedStyle(foot).visibility === 'visible' && +getComputedStyle(foot).opacity === 1,
          barHidden: document.querySelector('.bar')!.classList.contains('is-off'),
          gap: first ? Math.round(first.left - chip.right) : null,
          over: [...foot.querySelectorAll('a, button')].some((el) => hit(box(el), chip)),
          press: { switch: takes(foot.querySelector('.themes button')!), link: takes(links[0]), chip: takes(chipEl) },
        };
      });
      expect(r).toMatchObject({ label: 'see work', shown: true, barHidden: true, over: false, press: { switch: true, link: true, chip: true } });
      expect(r.gap).toBeGreaterThanOrEqual(30);
    });
  }

  test('the palette switch and theme box sit on the left panel\'s edges', async ({ page }) => {
    for (const vp of [LAPTOP, { width: 1440, height: 800 }, VIEWPORTS.wide]) {
      await page.setViewportSize(vp);
      await open(page);
      const e = await page.evaluate(() => {
        const b = (s: string) => document.querySelector(s)!.getBoundingClientRect(), p = b('.stage [data-frame="left"]');
        return { right: +(b('.theme-box').right - p.right).toFixed(1), left: +(b('.themes').left - p.left).toFixed(1) };
      });
      expect(Math.abs(e.right), `${vp.width}x${vp.height} ${JSON.stringify(e)}`).toBeLessThanOrEqual(1);
      expect(Math.abs(e.left), `${vp.width}x${vp.height} ${JSON.stringify(e)}`).toBeLessThanOrEqual(1);
    }
  });

  test('from 1101 wide up, nothing of the switch or the theme box overlaps the chip', async ({ page }) => {
    await open(page);
    const near: string[] = [];
    for (const w of [1101, 1150, 1200, 1280, 1440, 1920, 2560]) for (const h of [640, 900, 1300]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(150);
      if (await page.evaluate(() => {
        const c = document.querySelector('.stage .chip:not(.hint)')!.getBoundingClientRect();
        return [...document.querySelectorAll('.foot-ctl > *')].some((el) => { const r = el.getBoundingClientRect(); return r.left < c.right && c.left < r.right && r.top < c.bottom && c.top < r.bottom; });
      })) near.push(`${w}x${h}`);
    }
    expect(near).toEqual([]);
  });

  test('"see work" goes one stop; then "next" shows once the visitor is still, and walks a stop a press', async ({ page, browserName }) => {
    test.fail(browserName === 'webkit', WEBKIT_SNAP);
    await page.setViewportSize(DESKTOP);
    await open(page);
    await page.click('.stage .chip:not(.hint)');
    await restOn(page, 1);
    const hint = page.locator('.stage .chip.hint');
    await expect(hint).toBeVisible(); // held: at once after the first screen's chip
    await hint.click();
    await restOn(page, 2);
    await hint.click();
    await restOn(page, 3);
    // scrolling hides it until the visitor is still again
    await page.mouse.move(700, 400);
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(300);
    await expect(hint).toBeHidden();
    await expect(hint).toBeVisible({ timeout: 4000 });
    // never on the last stop
    await page.keyboard.press('End');
    await restOn(page, 9);
    await expect(hint).toBeHidden();
  });
});

test.describe('palettes', () => {
  for (const palette of ['dawn', 'dusk'] as Palette[]) {
    for (const vp of [LAPTOP, DESKTOP]) {
      test(`text contrast, ${palette} ${vp.width}x${vp.height}, ten stops`, async ({ page }) => {
        await page.setViewportSize(vp);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await usePalette(page, palette);
        await open(page);
        const low = new Map<string, string>();
        for (let stop = 0; stop < STOPS; stop++) {
          await jumpTo(page, stop);
          for (const f of await page.evaluate(contrastAudit, {})) low.set(`${f.text} ${f.ratio}`, `"${f.text}" ${f.ratio}:1 (needs ${f.need}, ${f.size}px)`);
        }
        expect([...low.values()]).toEqual([]);
      });
    }
  }

  test('switching palette on a stop: the ground and the chip change, the category panels keep their colours @core', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await open(page);
    await jumpTo(page, 3);
    const read = () => page.evaluate(() => ({
      ground: getComputedStyle(document.body).backgroundColor,
      chip: getComputedStyle(document.querySelector('.stage .chip')!).backgroundColor,
      cover: getComputedStyle(document.querySelector('.stage [data-frame="left"] > [data-at="0"]')!).backgroundColor,
      menu: getComputedStyle(document.querySelector('.stage [data-frame="right"] > [data-at="0"]')!).backgroundColor,
      // -1 while there is no stage (a page arriving by the router may not be swapped in yet)
  shown: [...(document.querySelector('.stage [data-frame="centre"]')?.children ?? [])].findIndex((s) => (s as HTMLElement).dataset.at === '0'),
    }));
    const dawn = await read();
    await setPalette(page, 'dusk');
    const dusk = await read();
    expect(dusk.ground).not.toBe(dawn.ground);
    expect(dusk.chip).not.toBe(dawn.chip);
    expect(dusk).toMatchObject({ cover: dawn.cover, menu: dawn.menu, shown: 3 });
  });
});

test.describe('stacked', () => {
  for (const [name, vp] of [['iPhone 13', PHONE.viewport], ['900x800', { width: 900, height: 800 }], ['1280x560 (short)', { width: 1280, height: 560 }]] as const) {
    test(`${name}: each stop's own panels, plain scrolling, no stage`, async ({ page }) => {
      await page.setViewportSize(vp);
      await open(page);
      const r = await page.evaluate(() => ({
        stage: getComputedStyle(document.querySelector('.stage')!).display,
        snap: getComputedStyle(document.documentElement).scrollSnapType,
        wide: document.documentElement.scrollWidth > innerWidth,
        endDrawing: document.querySelector('.stop:last-of-type .cover-end .motif')!.getBoundingClientRect().height,
        stops: [...document.querySelectorAll('.stop')].map((s) => ({
          panels: s.querySelectorAll(':scope > .trio > .frame').length,
          plate: !!s.querySelector('.plate')?.textContent?.trim(),
          count: s.querySelector('.tally')?.textContent?.trim() ?? null,
        })),
      }));
      expect(r.stage).toBe('none');
      expect(r.snap).toMatch(/^none/);
      expect(r.wide, 'nothing wider than the window').toBe(false);
      expect(r.endDrawing, 'the closing screen\'s drawings are not a strip of empty colour').toBeGreaterThan(100);
      // a category's first stop has its cover too; every project stop its plate and "k / 2"
      expect(r.stops.map((s) => s.panels).join()).toBe('3,3,2,3,2,3,2,3,2,3');
      expect(r.stops.slice(1, 9).every((s, k) => s.plate && s.count === `${(k % 2) + 1} / 2`)).toBe(true);
      // the drawings are drawn as their stop reaches the middle of the window
      await page.evaluate(() => document.querySelectorAll('.stop')[3].scrollIntoView({ behavior: 'instant', block: 'center' }));
      await expect(page.locator('.stop').nth(3)).toHaveClass(/\bin\b/);
    });
  }
});

test.describe('stacked on a phone', () => {
  for (const [name, vp] of [['iPhone 13 landscape', PHONE_LANDSCAPE.viewport], ['667x375 (small, landscape)', { width: 667, height: 375 }], ['1280x560 (short)', { width: 1280, height: 560 }]] as const) {
    test(`${name}: the first screen shows the name and the line under it, beside the painting`, async ({ page }) => {
      await page.setViewportSize(vp);
      await open(page);
      const r = await page.evaluate(() => {
        const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
        const card = box('.stop .card'), view = box('.stop .card .view'), name = box('.stop .card .name'), bio = box('.stop .card .bio');
        return { h: innerHeight, card: card.right, cardBottom: card.bottom, view: view.right, name: [name.left, name.right], bio: bio.bottom };
      });
      expect(r.bio, 'the line ends inside the first screen').toBeLessThanOrEqual(r.h);
      expect(r.cardBottom).toBeLessThanOrEqual(r.h);
      expect(r.name[0], 'the name is beside the painting').toBeGreaterThanOrEqual(r.view);
      expect(r.name[1], 'and inside the card').toBeLessThanOrEqual(r.card);
    });
  }

  // The first screen is a cover with its contents, as on the stage: the three ways in are in the window from the
  // start, each a 44px target, and the name is still the largest type on it. PHONE's own viewport (390x664) is
  // the iPhone 13's window with Safari's bars shown.
  for (const [w, h] of [[390, 844], [375, 667], [360, 740], [430, 932], [844, 390], [768, 1024], [1024, 768], [390, 664], [320, 568]] as const) {
    test(`${w}x${h}: projects, music and about are on the first screen, 44px tall, under a name larger than them${w === 390 && h === 844 ? ' @core' : ''}`, async ({ browser }) => {
      const context = await browser.newContext({ ...PHONE, viewport: { width: w, height: h } });
      const page = await context.newPage();
      await open(page);
      const r = await page.evaluate(() => {
        const links = [...document.querySelectorAll<HTMLElement>('.stop:first-of-type .ways .dish-name a')];
        const size = (e: Element) => parseFloat(getComputedStyle(e).fontSize);
        const name = document.querySelector('.stop:first-of-type .card .name')!;
        return {
          h: innerHeight, w: innerWidth,
          ways: links.map((a) => {
            const b = a.closest('.dish')!.getBoundingClientRect();
            const x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2;
            return { text: a.textContent, top: b.top, bottom: b.bottom, left: b.left, right: b.right, hit: document.elementFromPoint(x, y)?.closest('a') === a, size: size(a) };
          }),
          name: { size: size(name), bottom: name.getBoundingClientRect().bottom },
        };
      });
      expect(r.ways.map((x) => x.text)).toEqual(['projects', 'music', 'about']);
      for (const x of r.ways) {
        expect(x.top, `${x.text} starts in the window`).toBeGreaterThanOrEqual(0);
        expect(x.bottom, `${x.text} ends in the window`).toBeLessThanOrEqual(r.h);
        expect(x.left).toBeGreaterThanOrEqual(0);
        expect(x.right).toBeLessThanOrEqual(r.w);
        expect(x.bottom - x.top, `${x.text} is a 44px target`).toBeGreaterThanOrEqual(44);
        expect(x.hit, `a press on ${x.text}'s block reaches its link`).toBe(true);
        expect(r.name.size, 'the name is the largest type').toBeGreaterThan(x.size);
      }
      expect(r.name.bottom, 'the name is on the first screen').toBeLessThanOrEqual(r.h);
      await context.close();
    });
  }

  for (const [w, h] of [[768, 1024], [820, 1180], [1024, 768]] as const) {
    test(`${w}x${h} (a tablet): the ways in are a row of three tall cards on the first screen, the drawings after`, async ({ browser }) => {
      const context = await browser.newContext({ ...PHONE, viewport: { width: w, height: h } });
      const page = await context.newPage();
      await open(page);
      const r = await page.evaluate(() => ({
        h: innerHeight,
        cards: [...document.querySelectorAll('.stop:first-of-type .ways .dish')].map((d) => {
          const b = d.getBoundingClientRect();
          return { top: Math.round(b.top), height: b.height, bottom: b.bottom, word: parseFloat(getComputedStyle(d.querySelector('.dish-name')!).fontSize) };
        }),
        strip: document.querySelector('.stop:first-of-type .cover-drawings')!.getBoundingClientRect().top,
      }));
      expect(new Set(r.cards.map((c) => c.top)).size, 'one row').toBe(1);
      for (const c of r.cards) {
        expect(c.height).toBeGreaterThanOrEqual(160);
        expect(c.height).toBeLessThanOrEqual(220);
        expect(c.bottom).toBeLessThanOrEqual(r.h);
        expect(c.word, 'the word at card scale').toBeGreaterThanOrEqual(36);
      }
      expect(r.strip, 'the drawings come after the cards').toBeGreaterThan(r.cards[0].bottom);
      await context.close();
    });
  }

  test('phones show no drawings on the first screen (nothing of the strip shown, focusable or read out), and no line under the ways in', async ({ browser }) => {
    for (const viewport of [PHONE.viewport, PHONE_LANDSCAPE.viewport, { width: 768, height: 1024 }]) {
      const context = await browser.newContext({ ...PHONE, viewport });
      const page = await context.newPage();
      await open(page);
      const strip = page.locator('.stop:first-of-type .cover-drawings');
      // on a phone only the word shows in each way in (its line still there for a screen reader); a tablet's show it
      const line = page.locator('.stop:first-of-type .ways .dish-line').first();
      await expect(line).toHaveText(/\d/);
      const box = (await page.locator('.stop:first-of-type .ways .dish-more').first().boundingBox())!;
      const tablet = viewport.width >= 700 && viewport.height >= 600;
      if (tablet) expect(box.height, 'a tablet\'s cards show the line').toBeGreaterThan(10);
      else expect(box.width * box.height, 'its box is clipped to a pixel').toBeLessThanOrEqual(1);
      if (viewport.width >= 700 && viewport.height >= 600) await expect(strip, 'a tablet keeps the drawings').toBeVisible();
      else {
        await expect(strip).toBeHidden();
        // display: none takes it out of the Tab order and the accessibility tree
        expect(await page.evaluate(() => getComputedStyle(document.querySelector('.stop:first-of-type .leaf:has(> .cover-index)')!).display)).toBe('none');
      }
      await context.close();
    }
  });

  test('a tablet: a first-screen drawing scrolls its stop in under the menu bar, not behind it', async ({ browser }) => {
    const context = await browser.newContext({ ...PHONE, viewport: { width: 768, height: 1024 } });
    const page = await context.newPage();
    await open(page);
    await page.locator('.stop .cover-drawings a').first().tap();
    await expect(page).toHaveURL(/#home-agents$/);
    await expect.poll(() => page.evaluate(() => scrollY), { timeout: 3000 }).toBeGreaterThan(0);
    await page.waitForTimeout(1200); // the smooth scroll
    const r = await page.evaluate(() => ({
      bar: document.querySelector('.bar')!.getBoundingClientRect().bottom,
      panel: document.querySelector('#home-agents .leaf')!.getBoundingClientRect().top,
    }));
    expect(r.panel).toBeGreaterThanOrEqual(r.bar);
    expect(r.panel - r.bar, 'about the trio\'s gap under the bar').toBeLessThanOrEqual(16);
    await context.close();
  });
});

test.describe('stacked progress line', () => {
  for (const viewport of [{ width: 360, height: 740 }, { width: 768, height: 1024 }]) {
    test(`${viewport.width}x${viewport.height}: hidden with the menu bar, follows the scroll, a faint tick until reached, clear of the panels, never pressed`, async ({ browser }) => {
      const context = await browser.newContext({ ...PHONE, viewport });
      const page = await context.newPage();
      await open(page);
      const track = page.locator('.home .track');
      await expect(track).toHaveAttribute('aria-hidden', 'true');
      expect(await track.evaluate((t) => getComputedStyle(t).opacity)).toBe('0');
      await page.evaluate(() => document.getElementById('home-agents-2')!.scrollIntoView({ behavior: 'instant' }));
      await page.waitForTimeout(700);
      const r = await track.evaluate((t) => {
        const alpha = (c: string) => +(c.match(/\/\s*([\d.]+)\)$/)?.[1] ?? 1);
        const marks = [...t.querySelectorAll('b')];
        return {
          opacity: getComputedStyle(t).opacity, events: getComputedStyle(t).pointerEvents,
          p: +t.style.getPropertyValue('--reach'), share: scrollY / (document.documentElement.scrollHeight - innerHeight),
          inked: marks.map((b) => (alpha(getComputedStyle(b).backgroundColor) > .99 ? 1 : 0)).join(''),
          right: Math.max(...marks.map((b) => b.getBoundingClientRect().right), t.getBoundingClientRect().right),
          panel: document.querySelector('.stop .leaf')!.getBoundingClientRect().left,
        };
      });
      expect(r.opacity).toBe('1');
      expect(r.events).toBe('none');
      expect(Math.abs(r.p - r.share)).toBeLessThan(.001);
      expect(r.inked, 'the first three stops reached, the rest ahead').toBe('1110000000');
      expect(r.panel - r.right, 'clear of the panels').toBeGreaterThanOrEqual(4);
      await context.close();
    });
  }

  test('not on the stage', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await open(page);
    await expect(page.locator('.home .track')).toBeHidden();
  });
});


// The reveal of the paintings (GalleryLayout's inline script, GalleryPicture, shared.css): no preview of the
// painting while it loads, only its paper; then the painting fades in once decoded, but never when it was
// cached, under reduced motion, or with no script. Checked on the phone's first screen, where the wait is seen.
test.describe('paintings while they load', () => {
  test.use({ viewport: PHONE.viewport });
  const IMAGES = /\.(avif|webp)(\?|$)|\/_image/;
  /** Holds every image response until the returned function is called. */
  async function holdImages(page: Page) {
    const held: { continue: () => Promise<void> }[] = [];
    await page.route(IMAGES, (route) => { held.push(route); });
    return async () => { await page.unroute(IMAGES); for (const r of held) await r.continue().catch(() => {}); };
  }
  const kite = (page: Page) => page.locator('.stop .card img[data-art="kite"]');
  const state = (page: Page) => kite(page).evaluate((img: HTMLImageElement) => {
    const r = img.getBoundingClientRect();
    return { w: r.width, h: r.height, top: r.top, cls: img.className, opacity: getComputedStyle(img).opacity, transition: getComputedStyle(img).transitionDuration, complete: img.complete };
  });
  async function watchShifts(page: Page) {
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: number };
      w.__cls = 0;
      new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
    });
  }

  test('held back: the frame has its final size and shows the blurred wash on its paper; released: the painting comes into focus, nothing shifts', async ({ page }) => {
    await watchShifts(page);
    const release = await holdImages(page);
    await page.goto(HOME, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(900);
    const waiting = await state(page);
    expect(waiting.complete).toBe(false);
    expect(waiting.cls).toBe('ph-wait');
    expect(waiting.opacity, 'nothing of the painting shows (.01: see shared.css)').toBe('0.01');
    // a painting in a .ph box has its blurred wash (an SVG blur of a tiny copy, art.ts samplePreview) on its paper
    const wash = (sel: string) => page.locator(sel).first().evaluate((el, pseudo) => ({ image: getComputedStyle(el, pseudo).backgroundImage, content: getComputedStyle(el, pseudo).content, colour: getComputedStyle(el).backgroundColor, cls: el.className }), sel.includes('.card') ? '::before' : null);
    const box = await wash('.stop .painting .ph');
    expect(box.image).toMatch(/^url\("data:image\/svg\+xml,.*feGaussianBlur.*data:image\/webp;base64,/);
    expect(box.colour).toMatch(/^rgb\(2[0-9]{2}, /);
    // the kite's box is display: contents: its wash is the box's ::before, in the painting's cell
    expect((await wash('.stop .card .view .ph')).image).toMatch(/^url\("data:image\/svg\+xml,/);
    await release();
    await expect(kite(page)).toHaveClass('ph-fade');
    await expect.poll(async () => (await state(page)).opacity).toBe('1');
    // once the fade is over the wash is dropped, so it is no longer painted
    await expect.poll(async () => (await wash('.stop .card .view .ph')).cls).toContain('ph-done');
    expect((await wash('.stop .card .view .ph')).content, 'the kite\'s wash is gone').toBe('none');
    const shown = await state(page);
    // the same box before and after (a derivative's whole-pixel size rounds the ratio: under half a pixel)
    for (const k of ['w', 'h', 'top'] as const) expect(Math.abs(shown[k] - waiting[k]), k).toBeLessThan(0.5);
    expect(shown.transition).not.toBe('0s');
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBeLessThan(0.001);
  });

  test('a cached second visit, and a move by the router back to home: the painting is there at once, no fade', async ({ page }) => {
    await page.goto(HOME, { waitUntil: 'load' });
    await expect.poll(async () => (await state(page)).opacity).toBe('1');
    await page.goto(HOME, { waitUntil: 'load' });
    expect((await state(page)).cls).toBe('');
    await page.locator('a[href="/gallery/projects/"]:visible').first().click();
    await page.waitForURL(/\/gallery\/projects\/?$/);
    await page.goBack();
    await page.waitForURL(/\/gallery\/?$/);
    expect((await state(page)).cls).toBe('');
  });

  test('reduced motion: shown when decoded, with no transition', async ({ browser }) => {
    const context = await browser.newContext({ viewport: PHONE.viewport, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const release = await holdImages(page);
    await page.goto(HOME, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);
    expect((await state(page)).cls).toBe('ph-wait');
    await release();
    await expect.poll(async () => (await state(page)).opacity).toBe('1');
    const shown = await state(page);
    // no .ph-fade, so no opacity transition (the theme's reduced-motion rule leaves every duration at .01s)
    expect(shown.cls).toBe('');
    await context.close();
  });

  test('with no script the painting simply appears over its wash; a failed one leaves its paper, not a hidden picture', async ({ browser }) => {
    const off = await browser.newContext({ viewport: PHONE.viewport, javaScriptEnabled: false });
    const page = await off.newPage();
    await page.goto(HOME, { waitUntil: 'load' });
    const r = await state(page);
    expect([r.cls, r.opacity, r.complete]).toEqual(['', '1', true]);
    await off.close();
    const on = await browser.newContext({ viewport: PHONE.viewport });
    const broken = await on.newPage();
    await broken.route(IMAGES, (route) => route.abort());
    await broken.goto(HOME, { waitUntil: 'load' });
    await expect.poll(async () => (await state(broken)).cls).toBe('');
    // the wash is dropped from a failed one too: paper and nothing pretending to load
    await expect(broken.locator('.stop .card .view .ph').first()).toHaveClass(/ph-done/);
    await on.close();
  });
});

// White, not the panel's colour: mid-scroll the panel is a blend of two and the words went muddy.
test('a hovered "more" pill fills with dark ink and its words are white, in both palettes', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const palette of ['dawn', 'dusk']) {
    await page.addInitScript((p) => localStorage.setItem('site:galleryPalette', p), palette);
    await open(page);
    await jumpTo(page, 1);
    const more = page.locator('.stage .dish.is-open .more:visible').first();
    await more.hover();
    await expect(more, palette).toHaveCSS('color', 'rgb(255, 255, 255)');
    const [r, g, b] = (await more.evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.map(Number);
    expect(Math.max(r, g, b), `${palette}: the fill is dark`).toBeLessThan(90);
  }
});
