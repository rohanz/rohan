// The gallery's interface sound (scripts/gallery/sound.ts, table in data/gallery-sound.ts), without listening.
//
// How a test knows what played: with localStorage `soundfeel-debug` = 1, sound.ts logs what it asked for
// (`[gallery-sound] filter click {"off":false}`) and soundfeel logs every sound it played or skipped and why
// (`[soundfeel] played click, from play()`). An init script keeps both in the page (`window.__heard`, with
// performance.now() times, which survive the router's page changes), and the click's time (`__released`). A step
// does something and compares what was asked for since with what it expects, in order and in full, and wants
// soundfeel's own "played" line for each.
//
// Playwright's locator, expect and evaluate calls give the page about 5 s of user activation, which soundfeel would
// take as the press it needs. Most tests do not care (they press bare ground first: `wake`); the first-press tests
// read every box first, wait ACTIVATION_MS and press with raw page.mouse. Browsers are muted (playwright.config.ts).
import { expect, test, type Page } from '@playwright/test';

const ACTIVATION_MS = 5500;
const DESKTOP = { width: 1440, height: 900 };
const PLAIN = 'hover detent-plastic {"level":0.5}';
const SMALL = 'hover detent-plastic {"pitch":1.3,"level":0.5}';
const STRIKE = 'down notch-go {"intensity":0.5,"level":0.65}';
const FOLD = {
  '/gallery': '["C4","G4","D5","E5","G5"]',
  '/gallery/projects': '["A3","E4","G4","C5","D5"]',
  '/gallery/music': '["F3","C4","E4","G4","A4"]',
  '/gallery/about': '["G3","D4","G4","A4","D5"]',
} as const;
const arrive = (path: keyof typeof FOLD) => `arrive fold {"chord":${FOLD[path]},"level":2}`;
const DEPART = 'depart tick {"level":0.6}';

type Line = { t: number; text: string };
type Probe = { fetched: () => boolean };

/** Sound left on (`sound: 'on'`) or never chosen; soundfeel's debug log kept in the page; and whether soundfeel's
 *  code was fetched (it is the only code with "[soundfeel]" in it). Call before the first goto. */
async function setUp(page: Page, { sound }: { sound?: 'on' } = {}): Promise<Probe> {
  let fetched = false;
  page.on('response', async (r) => {
    if (!/\.js(\?|$)/.test(new URL(r.url()).pathname + new URL(r.url()).search)) return;
    if ((await r.text().catch(() => '')).includes('[soundfeel]')) fetched = true;
  });
  // nothing leaves this machine: a link that opens another site is pressed here, and goes nowhere
  await page.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (route) => route.abort());
  await page.addInitScript((stored) => {
    localStorage.setItem('soundfeel-debug', '1');
    if (stored && localStorage.getItem('sw-sound') === null) localStorage.setItem('sw-sound', stored);
    const w = window as unknown as { __heard: Line[]; __released: number };
    w.__heard = [];
    const info = console.info.bind(console);
    console.info = (...parts: unknown[]) => {
      const text = parts.map(String).join(' ');
      if (/^\[(gallery-sound|soundfeel)\]/.test(text)) w.__heard.push({ t: performance.now(), text });
      info(...parts);
    };
    addEventListener('click', () => { w.__released = performance.now(); }, true);
  }, sound ?? null);
  await page.setViewportSize(DESKTOP);
  return { fetched: () => fetched };
}

const heard = (page: Page) => page.evaluate(() => (window as unknown as { __heard: Line[] }).__heard);
const mark = async (page: Page) => (await heard(page)).length;
/** What sound.ts asked for since `from`, as "event name {options}". */
const askedIn = (lines: Line[], from = 0, { hovers = true } = {}) =>
  lines.slice(from).filter((l) => l.text.startsWith('[gallery-sound]')).map((l) => l.text.slice(16).trim()).filter((t) => hovers || !t.startsWith('hover '));
const playedIn = (lines: Line[], from = 0) =>
  lines.slice(from).filter((l) => l.text.startsWith('[soundfeel] played')).map((l) => l.text.split(' ')[2].replace(',', ''));
const asked = async (page: Page, from = 0, options?: { hovers?: boolean }) => askedIn(await heard(page), from, options);

/** Does `act`, then wants exactly `want` asked for (hovers are counted only when one is wanted, or nothing at all
 *  is, unless `presses`), each also played by soundfeel. */
async function step(page: Page, what: string, act: () => Promise<unknown>, want: string[], { wait = 250, presses = false } = {}) {
  const from = await mark(page);
  await act();
  await page.waitForTimeout(wait);
  const lines = await heard(page);
  const hovers = !presses && (!want.length || want.some((w) => w.startsWith('hover ')));
  const got = askedIn(lines, from, { hovers });
  expect(got, what).toEqual(want);
  const played = playedIn(lines, from);
  for (const g of got) expect(played, `${what}: ${g} played`).toContain(g.split(' ')[1]);
}

const middle = async (page: Page, selector: string, nth = 0) => {
  const b = await page.locator(selector).nth(nth).boundingBox();
  if (!b) throw new Error(`not on the page: ${selector} [${nth}]`);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
/** The mouse put on the middle of something in one movement, after a pause longer than the hover limit. */
const hover = async (page: Page, selector: string, nth = 0) => {
  const at = await middle(page, selector, nth);
  await page.waitForTimeout(110);
  await page.mouse.move(at.x, at.y);
};
/** A point on bare ground: nothing there can be pressed or hovered. */
const bare = (page: Page) => page.evaluate(() => {
  for (let y = 120; y < innerHeight - 60; y += 37) {
    for (let x = 5; x < innerWidth; x += 53) {
      const el = document.elementFromPoint(x, y);
      if (el && !el.closest('a, button, input, summary, label, [role="button"], [tabindex]:not([tabindex="-1"]), .dish, .gloss-term, .pp-zoom')) return { x, y };
    }
  }
  throw new Error('no bare ground');
});
/** A press on bare ground, so soundfeel's audio has started; the mouse is left there. */
const wake = async (page: Page) => {
  const at = await bare(page);
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(150);
};
/** Button down on a thing and held: what is asked for (hovers left out) while it is down, and after the release. */
async function hold(page: Page, selector: string, nth = 0) {
  const at = await middle(page, selector, nth);
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(300);
  let from = await mark(page);
  await page.mouse.down();
  await page.waitForTimeout(150);
  const down = await asked(page, from, { hovers: false });
  from = await mark(page);
  await page.mouse.up();
  await page.waitForTimeout(300);
  return { down, up: await asked(page, from, { hovers: false }) };
}
const soundOn = async (page: Page) => {
  await page.locator('.bar-sound').click();
  await expect(page.locator('.bar-sound')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(300);
};

// ---------------------------------------------------------------- off
test('sound off: nothing is asked for and soundfeel is not fetched; on and off again, nothing more', async ({ page }) => {
  const probe = await setUp(page);
  await page.goto('/gallery/projects');
  await wake(page);
  for (const s of ['.bar nav a', '.pj-filters a', '.pj-card']) await hover(page, s, 1);
  await page.locator('.pj-filters a').nth(2).click();
  await page.locator('.themes [data-palette="dusk"]').click();
  await page.mouse.wheel(0, 30000);
  await page.waitForTimeout(600);
  await page.locator('.bar nav a').nth(2).click();
  await expect(page).toHaveURL(/\/gallery\/about\/$/);
  await page.waitForTimeout(600);
  expect(await heard(page)).toEqual([]);
  expect(probe.fetched()).toBe(false);
  await expect(page.locator('.bar-sound')).toHaveAttribute('aria-pressed', 'false');
  // on, then off again: silent again
  await soundOn(page);
  await page.locator('.bar-sound').click();
  await expect(page.locator('.bar-sound')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => localStorage.getItem('sw-sound'))).toBe('off'); // classic's key
  await page.waitForTimeout(300);
  const from = await mark(page);
  await hover(page, '.bar nav a', 0);
  await page.locator('.themes [data-palette="dawn"]').click();
  await page.waitForTimeout(200);
  expect(await asked(page, from)).toEqual([]);
});

test('sound code that cannot be fetched: the switch goes back to off, and a later press tries again', async ({ page }) => {
  await setUp(page);
  let down = true;
  // soundfeel's code is the only script with "[soundfeel]" in it (setUp)
  await page.route('**/_astro/*.js', async (route) => {
    if (!down) return route.continue();
    const response = await route.fetch();
    const body = await response.text();
    return body.includes('[soundfeel]') ? route.abort() : route.fulfill({ response, body });
  });
  await page.goto('/gallery/projects/');
  await wake(page);
  const sound = page.locator('.bar-sound');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  down = false;
  await soundOn(page);
});

// ---------------------------------------------------------------- one page's controls
test('the table on the projects page: the switch, hover, filters, palette, the end, the bottom bar, the theme picker', async ({ page }) => {
  await setUp(page);
  await page.goto('/gallery/projects');
  await step(page, 'the switch, turned on: a chord', () => page.locator('.bar-sound').click(), ['soundOn bloom {"note":1,"level":0.8}'], { wait: 700 });
  expect(await page.evaluate(() => localStorage.getItem('sw-sound'))).toBe('on');
  for (const i of [0, 1]) await step(page, `hover, menu link ${i}`, () => hover(page, '.bar nav a', i), [PLAIN]);
  await step(page, 'hover, the wordmark', () => hover(page, '.bar > a'), [PLAIN]);
  await step(page, 'hover, the sound switch: the small detent', () => hover(page, '.bar-sound'), [SMALL]);
  for (const i of [0, 2]) await step(page, `hover, filter ${i}: the small detent`, () => hover(page, '.pj-filters a', i), [SMALL]);
  await step(page, 'hover, a project card', () => hover(page, '.pj-card', 0), [PLAIN]);
  await step(page, 'moving about inside the card: nothing more', async () => {
    const at = await middle(page, '.pj-card', 0);
    await page.mouse.move(at.x + 20, at.y + 20, { steps: 3 });
  }, []);
  await step(page, 'from its picture to its title and back: nothing more', async () => {
    await hover(page, '.pj-card .painting', 0);
    await hover(page, '.pj-card .pj-name', 0);
    await hover(page, '.pj-card .painting', 0);
  }, []);
  await step(page, 'the next card, come in by its picture', () => hover(page, '.pj-card .painting', 1), [PLAIN]);
  await step(page, 'a filter', () => page.locator('.pj-filters a').nth(2).click(), ['filter click {"off":false}']);
  await step(page, 'the filter already chosen: nothing', () => page.locator('.pj-filters a').nth(2).click(), []);
  await step(page, 'back to all: the click off', () => page.locator('.pj-filters a[href="#all"]').click(), ['filter click {"off":true}']);
  await step(page, 'hover, a palette cell: the small detent', () => hover(page, '.themes button', 1), [SMALL]);
  await step(page, 'palette, dusk: the toggle off', () => page.locator('.themes [data-palette="dusk"]').click(), ['palette toggle {"off":true}']);
  await step(page, 'palette, the one already on: nothing', () => page.locator('.themes [data-palette="dusk"]').click(), []);
  await step(page, 'palette, dawn: the toggle', () => page.locator('.themes [data-palette="dawn"]').click(), ['palette toggle {"off":false}']);
  const ground = await bare(page);
  await step(page, 'the end of the page: one soft knock', async () => { await page.mouse.move(ground.x, ground.y); await page.mouse.wheel(0, 30000); }, ['end knock {"intensity":0.35}'], { wait: 900 });
  await step(page, 'the end again without leaving it: nothing', () => page.mouse.wheel(0, 300), [], { wait: 500 });
  await step(page, 'up and back to the end: the knock again', async () => {
    await page.mouse.wheel(0, -1500);
    await page.waitForTimeout(500);
    await page.mouse.wheel(0, 30000);
  }, ['end knock {"intensity":0.35}'], { wait: 900 });
  await page.waitForTimeout(400);
  await step(page, 'hover, a bottom-bar link: the small detent', () => hover(page, '.sitefoot nav a', 1), [SMALL]);
  // pressed and dragged off, so no tab opens: a link that leaves the site sounds as the button goes down
  const out = await hold(page, '.sitefoot nav a[target="_blank"]');
  expect(out.down, 'a link that leaves the site: send at button-down').toEqual(['out send {}']);
  await step(page, 'hover, the theme box: the small detent', () => hover(page, '.theme-box'), [SMALL]);
  await step(page, 'the theme box pressed: the plain press', () => page.locator('.theme-box').click(), ['press tap-glass {"level":1.42}']);
  await step(page, 'hover, a theme link: the small detent', () => hover(page, '.theme-menu a', 0), [SMALL]);
  await step(page, 'a theme link, pressed and dragged off: nothing', async () => {
    await page.mouse.down();
    await page.waitForTimeout(150);
    await page.mouse.move(ground.x, ground.y, { steps: 3 });
    await page.mouse.up();
  }, [], { presses: true });
  await step(page, 'a theme link clicked: nothing', () => page.evaluate(() => {
    const a = document.querySelector<HTMLAnchorElement>('.theme-menu a')!;
    a.addEventListener('click', (e) => e.preventDefault(), { once: true });
    a.click();
  }), [], { presses: true });
  await page.keyboard.press('Escape');
  await step(page, 'the switch, turned off: a last soft toggle', () => page.locator('.bar-sound').click(), ['soundOff toggle {"off":true}']);
});

// ---------------------------------------------------------------- a page that must be fetched
test('a page that is slow to come: its chord waits for it, not sounding long before anything moves', async ({ page }) => {
  await setUp(page, { sound: 'on' });
  await page.goto('/gallery/projects');
  await wake(page);
  await page.waitForTimeout(500); // the prefetches are done; from here the about page takes 700 ms to answer
  await page.route(/\/gallery\/about\/?$/, async (route) => { await new Promise((r) => setTimeout(r, 700)); await route.continue(); });
  const at = await middle(page, '.bar nav a', 2);
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(350);
  const from = await mark(page);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(400);
  expect(await asked(page, from, { hovers: false }), 'still fetching: the strike only').toEqual([STRIKE]);
  await expect(page).toHaveURL(/\/gallery\/about\/$/);
  await page.waitForTimeout(400);
  expect(await asked(page, from, { hovers: false })).toEqual([STRIKE, arrive('/gallery/about')]);
});

// ---------------------------------------------------------------- going to a page
test('a page link strikes on button-down and the chord or bloom starts 100ms after the release', async ({ page }) => {
  await setUp(page, { sound: 'on' });
  await page.goto('/gallery/projects');
  await wake(page);
  const press = async (selector: string, nth = 0) => {
    const at = await middle(page, selector, nth);
    await page.mouse.move(at.x, at.y);
    await page.waitForTimeout(350);
    const from = await mark(page);
    await page.mouse.down();
    await page.waitForTimeout(250); // held: well past the 100 ms, so a chord at the press would show
    return from;
  };
  /** Releases, waits for the page, and returns how long after the release the arrival sound was asked for. */
  const release = async (url: RegExp, want: string) => {
    const from = await mark(page);
    await page.mouse.up();
    await expect(page).toHaveURL(url);
    await page.waitForTimeout(600);
    const lines = (await heard(page)).slice(from);
    const got = askedIn(lines, 0, { hovers: false });
    expect(got).toEqual([want]);
    expect(playedIn(lines)).toContain(want.split(' ')[1]);
    const released = await page.evaluate(() => (window as unknown as { __released: number }).__released);
    return lines.find((l) => l.text.includes(` ${want.split(' ')[0]} `))!.t - released;
  };
  const gaps: number[] = [];
  for (const [nth, path] of [[2, '/gallery/about'], [1, '/gallery/music'], [0, '/gallery/projects']] as const) {
    const from = await press('.bar nav a', nth);
    expect(await asked(page, from, { hovers: false }), `${path}, held: the strike only`).toEqual([STRIKE]);
    expect(playedIn(await heard(page), from)).toContain('notch-go');
    gaps.push(await release(new RegExp(`${path}/$`), arrive(path)));
  }
  // a card: the write-up's note on the press, the bloom after the release
  let from = await press('.pj-card', 0);
  expect(await asked(page, from, { hovers: false })).toEqual(['down tine {"note":3,"ring":0.6,"level":0.7}']);
  gaps.push(await release(/\/gallery\/projects\/[^/]+\/$/, 'arrive bloom {"note":6,"level":0.7}'));
  // each arrival starts 100 ms after the release (a timer: allow its lateness)
  for (const gap of gaps) expect(gap, `gaps ${gaps.map(Math.round).join()}`).toBeGreaterThanOrEqual(99);
  for (const gap of gaps) expect(gap, `gaps ${gaps.map(Math.round).join()}`).toBeLessThan(140);
  // from a write-up: next is a third up, previous a third down
  for (const [which, note] of [['next', 5], ['previous', 1]] as const) {
    const end = page.locator('.pp-ends .pp-end', { hasText: which });
    if (!(await end.count())) continue;
    await end.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    from = await press(`.pp-ends .pp-end:has-text("${which}")`);
    expect(await asked(page, from, { hovers: false }), which).toEqual([`down tine {"note":${note},"ring":0.6,"level":0.7}`]);
    await release(/\/gallery\/projects\/[^/]+\/$/, 'arrive bloom {"note":6,"level":0.7}');
    await wake(page);
  }
  // pressed and dragged off: the strike has sounded; no page change, no chord
  const here = page.url();
  from = await press('.bar nav a', 1);
  const ground = await bare(page);
  await page.mouse.move(ground.x, ground.y, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(400);
  expect(page.url()).toBe(here);
  expect(await asked(page, from, { hovers: false }), 'dragged off').toEqual([STRIKE]);
  // the wordmark by the keyboard: the strike at the key, the chord 100 ms after it
  await page.locator('.bar > a').focus();
  from = await mark(page);
  await page.keyboard.down('Enter');
  await page.waitForTimeout(30);
  expect(await asked(page, from, { hovers: false }), 'Enter: the strike at the key').toEqual([STRIKE]);
  await page.keyboard.up('Enter');
  await expect(page).toHaveURL(/\/gallery\/$/);
  await page.waitForTimeout(500);
  expect(await asked(page, from, { hovers: false })).toEqual([STRIKE, arrive('/gallery')]);
  // Back is not a press on a link: no sound
  from = await mark(page);
  await page.goBack();
  await page.waitForTimeout(600);
  expect(await asked(page, from, { hovers: false }), 'Back').toEqual([]);
});

test('a modified or middle click on a page link is silent', async ({ page, context }) => {
  await setUp(page, { sound: 'on' });
  await page.goto('/gallery/projects');
  await wake(page);
  const music = await middle(page, '.bar nav a', 1);
  await page.mouse.move(music.x, music.y, { steps: 3 });
  await page.waitForTimeout(400);
  const from = await mark(page);
  const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
  const opened = context.waitForEvent('page');
  await page.keyboard.down(modifier);
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.up(modifier);
  await (await opened).close();
  const opened2 = context.waitForEvent('page');
  await page.mouse.down({ button: 'middle' });
  await page.mouse.up({ button: 'middle' });
  await (await opened2).close();
  await page.waitForTimeout(600);
  expect(page.url()).toMatch(/\/gallery\/projects$/);
  expect(await asked(page, from, { hovers: false })).toEqual([]);
});

// Gallery links nothing on this site outside gallery except by full page loads (gallery-site.spec.ts), but its
// scripts live for the visit: should the router ever swap in another theme's page, none of them may act there.
test('swapped by the router into classic, gallery\'s scripts do nothing there', async ({ page }) => {
  await setUp(page, { sound: 'on' });
  await page.goto('/gallery/projects');
  await wake(page);
  await page.evaluate(() => {
    (window as unknown as { kept: boolean }).kept = true;
    const a = Object.assign(document.createElement('a'), { id: 'out', href: '/projects', textContent: 'out' });
    document.querySelector('main')!.prepend(a);
  });
  await page.locator('#out').focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/projects\/?$/);
  expect(await page.evaluate(() => (window as unknown as { kept?: boolean }).kept), 'the same document: a router swap').toBe(true);
  await expect(page.locator('html')).not.toHaveClass(/theme-gallery/);
  await page.waitForTimeout(600);
  const from = await mark(page);
  // a hover, presses on a link and on bare ground, a key, a scroll to the end
  await hover(page, 'a.swiss-card');
  await page.mouse.down();
  await page.mouse.up({ button: 'left' }).catch(() => {});
  await page.waitForTimeout(400);
  if (!/\/projects\/?$/.test(page.url())) await page.goBack();
  const ground = await bare(page);
  await page.mouse.click(ground.x, ground.y);
  await page.keyboard.press('PageDown');
  await page.mouse.wheel(0, 20000);
  await page.waitForTimeout(800);
  expect(await asked(page, from), 'nothing asked for by gallery').toEqual([]);
  // and the shell did not dress the page as gallery's (its arrival class)
  await expect(page.locator('html')).not.toHaveClass(/\barrive\b/);
});

// ---------------------------------------------------------------- presses on button-down
test('the feel of a press plays as the button goes down; a result waits for the change', async ({ page }) => {
  await setUp(page, { sound: 'on' });
  await page.goto('/gallery/projects');
  await wake(page);
  expect(await hold(page, '.pj-filters a', 2)).toEqual({ down: ['filter click {"off":false}'], up: [] });
  const off = await page.locator('.themes [aria-pressed="false"]').getAttribute('data-palette');
  expect(await hold(page, '.themes [aria-pressed="false"]')).toEqual({ down: [], up: [`palette toggle {"off":${off === 'dusk'}}`] });
  // dragged off before the release: it has sounded, and nothing follows
  const tag = await middle(page, '.pj-filters a[href="#all"]');
  await page.mouse.move(tag.x, tag.y);
  await page.waitForTimeout(300);
  let from = await mark(page);
  await page.mouse.down();
  await page.waitForTimeout(100);
  const ground = await bare(page);
  await page.mouse.move(ground.x, ground.y, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect(await asked(page, from, { hovers: false })).toEqual(['filter click {"off":true}']);
  // the keyboard: at keydown of Enter or Space, once (not on auto-repeat, not again at the click)
  await page.goto('/gallery/about');
  await wake(page);
  expect(await hold(page, '.ab-quote-nav [data-step="1"]')).toEqual({ down: ['step notch {"intensity":0.5,"pitch":1.1}'], up: [] });
  for (const key of ['Enter', 'Space']) {
    await page.locator('.ab-quote-nav [data-step="-1"]').focus();
    from = await mark(page);
    await page.keyboard.down(key);
    await page.waitForTimeout(120);
    const down = await asked(page, from, { hovers: false });
    await page.keyboard.down(key);
    await page.keyboard.down(key);
    await page.keyboard.up(key);
    await page.waitForTimeout(300);
    expect(down, key).toEqual(['step notch {"intensity":0.5,"pitch":0.9}']);
    expect(await asked(page, from, { hovers: false }), key).toEqual(down);
  }
  // the plain press: the theme box
  expect((await hold(page, '.theme-box')).down).toEqual(['press tap-glass {"level":1.42}']);
});

// ---------------------------------------------------------------- a write-up
test('a write-up: contents, glossary, pictures, widgets, the BQST player', async ({ page }) => {
  await setUp(page, { sound: 'on' });
  await page.goto('/gallery/projects/bqst');
  await page.locator('.pp-toc a').first().waitFor();
  await wake(page);
  await page.locator('.pp-toc').scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await step(page, 'hover, a contents row: the small detent', () => hover(page, '.pp-toc a', 1), [SMALL]);
  expect((await hold(page, '.pp-toc a', 2)).down, 'a contents row: the small notch at button-down').toEqual(['toc notch {"intensity":0.5,"pitch":1.25}']);
  await page.waitForTimeout(1500);
  // a glossary term: the pointer opens its note (the hover is its sound); by the keyboard, shown and put away
  const term = page.locator('[data-prose] .gloss-term').first();
  await term.scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await step(page, 'hover, a glossary term: the small detent', async () => {
    const b = (await term.boundingBox())!;
    await page.waitForTimeout(110);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  }, [SMALL]);
  await page.mouse.move((await bare(page)).x, (await bare(page)).y);
  await page.waitForTimeout(300);
  await term.evaluate((el) => {
    // focus the element just before the term, so Tab lands on it as the keyboard would
    const before = document.createElement('button');
    before.className = 'probe-before';
    el.before(before);
    before.focus();
  });
  await step(page, 'Tab onto a term: its note shown, pickup', () => page.keyboard.press('Tab'), ['gloss pickup {"level":0.7}']);
  await step(page, 'Escape: the note put away, dismiss', () => page.keyboard.press('Escape'), ['gloss dismiss {}']);
  await page.evaluate(() => document.querySelector('.probe-before')?.remove());
  // a picture: a glide up as it opens over the page, down as it closes
  const zoom = page.locator('.pp-zoom').first();
  await zoom.scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await step(page, 'hover, a picture that opens: silent', async () => {
    const b = (await zoom.boundingBox())!;
    await page.waitForTimeout(110);
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  }, []);
  await step(page, 'the picture opened: lift (and no press sound)', () => zoom.click(), ['zoom lift {"seconds":0.22,"level":0.8}'], { wait: 500, presses: true });
  await step(page, 'the picture closed by a key: settle', () => page.keyboard.press('Escape'), ['zoom settle {"seconds":0.22,"level":0.8}'], { wait: 500 });
  // a widget's buttons and slider
  const buttons = page.locator('#bqst-oversampling-visual button');
  await buttons.first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await step(page, 'hover, a widget button: the small detent', () => hover(page, '#bqst-oversampling-visual button', 1), [SMALL]);
  await step(page, 'a widget button, second in its row: the press, a step higher', () => buttons.nth(1).click(), ['control tap-glass {"level":1.42,"pitch":1.05}'], { presses: true });
  await step(page, 'first in its row: the press', () => buttons.nth(0).click(), ['control tap-glass {"level":1.42,"pitch":1}'], { presses: true });
  const slider = page.locator('[data-prose] input[type="range"]').first();
  await slider.scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await slider.focus();
  await step(page, 'a slider at its top: the tick at its highest', () => page.keyboard.press('End'), ['slide tick {"pitch":1.6}'], { presses: true });
  await page.waitForTimeout(150);
  await step(page, 'at its bottom: at its lowest', () => page.keyboard.press('Home'), ['slide tick {"pitch":0.8}'], { presses: true });
  await page.waitForTimeout(150);
  await step(page, 'moved fast (ten steps at once): one tick, not ten', async () => {
    for (let i = 0; i < 10; i++) await page.keyboard.press('ArrowRight');
  }, ['slide tick {"pitch":0.8}'], { presses: true });
  // the BQST player makes sound itself: its play button and takes answer the pointer but not the press, and while
  // it plays nothing else sounds
  const play = page.locator('#bqst-audio-demo .bqst-audio-play');
  const take = '#bqst-audio-demo button:not(.bqst-audio-play)';
  await play.scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await step(page, 'the BQST player: hover on a take and on play', async () => { await hover(page, take, 1); await hover(page, '#bqst-audio-demo .bqst-audio-play'); }, [SMALL, SMALL]);
  await step(page, 'a take pressed, then play: silent', async () => {
    await page.locator(take).nth(1).click();
    await play.click();
    await expect(play).toHaveAttribute('aria-pressed', 'true', { timeout: 8000 });
  }, [], { presses: true });
  await step(page, 'while it plays: a contents row pointed at and pressed is silent', async () => {
    await hover(page, '.pp-toc a', 1);
    await page.locator('.pp-toc a').nth(1).click();
  }, [], { wait: 900 });
  await play.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await step(page, 'pause: silent', () => play.click(), [], { presses: true });
});

test('a write-up: a copied command, and the BQST player failing to load', async ({ page }) => {
  await setUp(page, { sound: 'on' });
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/gallery/projects/room');
  await wake(page);
  const copy = page.locator('.copy-line-btn').first();
  await copy.scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  await step(page, 'hover, a copy button: the small detent', () => hover(page, '.copy-line-btn'), [SMALL]);
  await step(page, 'a command copied: copy, and no press sound', () => copy.click(), ['copied copy {}'], { wait: 500, presses: true });
  await page.route('**/assets/audio/bqst/**', (route) => route.abort());
  await page.goto('/gallery/projects/bqst');
  await wake(page);
  const play = page.locator('#bqst-audio-demo .bqst-audio-play');
  const box = page.locator('#bqst-audio-demo .bqst-audio-demo');
  // the player fetches nothing as it nears the screen: no failure, nothing heard
  await step(page, 'the player comes into view: silent, nothing fetched', async () => {
    await play.scrollIntoViewIfNeeded();
    await expect(box).not.toHaveClass(/is-error/);
  }, [], { presses: true, wait: 1000 });
  // a press fetches, and that failure is heard exactly once (initGalleryWidgets sends gl:error; nothing echoes it)
  await step(page, 'the player cannot load after a press: the error, once (the press itself is silent)', async () => {
    await play.click();
  }, ['error error {}'], { presses: true, wait: 1500 });
});

// ---------------------------------------------------------------- music
test('music: songs and play answer the pointer only; while a song plays nothing sounds; no knock at the end', async ({ page }) => {
  await setUp(page, { sound: 'on' });
  await page.goto('/gallery/music');
  await wake(page);
  await step(page, 'hover: two songs and the play button', async () => {
    await hover(page, '.m-list button', 0);
    await hover(page, '.m-list button', 2);
    await hover(page, '[data-play]');
  }, [PLAIN, PLAIN, PLAIN]);
  const ground = await bare(page);
  await step(page, 'the last song reached by scrolling: silent', async () => { await page.mouse.move(ground.x, ground.y); await page.mouse.wheel(0, 20000); }, [], { wait: 1500 });
  expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight - scrollY)).toBeLessThan(2);
  await step(page, 'a song chosen: silent', () => page.locator('[data-go]').nth(1).click(), [], { wait: 1500, presses: true });
  await step(page, 'play: silent', async () => {
    await page.locator('[data-play]').click();
    await expect(page.locator('[data-play]')).toHaveAttribute('aria-pressed', 'true', { timeout: 8000 });
  }, [], { presses: true });
  await step(page, 'while the song plays: hover on the menu, a palette press: nothing', async () => {
    await hover(page, '.bar nav a', 0);
    await page.locator('.themes [aria-pressed="false"]').click();
  }, [], { wait: 600 });
  await expect(page.locator('[data-play]')).toHaveAttribute('aria-pressed', 'true');
  await step(page, 'pause: silent', async () => {
    await page.locator('[data-play]').click();
    await expect(page.locator('[data-play]')).toHaveAttribute('aria-pressed', 'false');
  }, []);
  const store = page.locator('.m-song[data-at="0"] .m-pill').first();
  await store.waitFor();
  await page.waitForTimeout(500);
  const out = await hold(page, '.m-song[data-at="0"] .m-pill');
  expect(out.down, 'paused: the interface sounds again (a store link: send)').toEqual(['out send {}']);
});

// ---------------------------------------------------------------- home: the scroll pair
test('home: each stop change is a tick at once and the stop\'s strike 160ms later, one pair per 250ms at most', async ({ page }) => {
  await setUp(page, { sound: 'on' });
  await page.goto('/gallery');
  await wake(page);
  await step(page, 'hover, the painting: silent', () => hover(page, '.stage .painting'), []);
  const strike = (opens: boolean, level: number) => `stop notch {"intensity":${opens ? 0.5 : 0.35},"level":${level}}`;
  // one stop down by the keyboard: the pair, 160 ms apart
  let from = await mark(page);
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(900);
  let lines = (await heard(page)).slice(from).filter((l) => l.text.startsWith('[gallery-sound]') && !l.text.includes(' hover '));
  expect(lines.map((l) => l.text.slice(16).trim())).toEqual([DEPART, strike(true, 1)]);
  expect(Math.abs(lines[1].t - lines[0].t - 160), `gap ${lines[1].t - lines[0].t}`).toBeLessThan(30);
  expect(playedIn(await heard(page), from)).toEqual(['tick', 'notch']);
  // down several stops, then back up: within a group the softer strike; going back, softer still
  const stops = async (key: string, times: number) => {
    const f = await mark(page);
    for (let i = 0; i < times; i++) { await page.keyboard.press(key); await page.waitForTimeout(800); }
    return asked(page, f, { hovers: false });
  };
  const down = await stops('PageDown', 4);
  expect(down.length).toBe(8);
  down.forEach((t, i) => expect(t).toMatch(i % 2 ? /^stop notch \{"intensity":0\.(35|5),"level":1\}$/ : /^depart tick/));
  const up = await stops('PageUp', 4);
  expect(up.length).toBe(8);
  up.forEach((t, i) => expect(t).toMatch(i % 2 ? /^stop notch \{"intensity":0\.(35|5),"level":0\.7\}$/ : /^depart tick/));
  expect([...down, ...up].some((t) => /tine|note/.test(t)), 'no stop plays a note').toBe(false);
  // a press on a link to a stop says nothing itself: the change it causes does
  await step(page, '"next": no press sound, the stop\'s pair', () => page.locator('.stage .chip.hint').click(), [DEPART, strike(false, 1)], { wait: 1700, presses: true });
  // stops passed in a hurry: whole pairs only, at most one in 250 ms
  const ground = await bare(page);
  await page.mouse.move(ground.x, ground.y);
  from = await mark(page);
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 900); await page.waitForTimeout(120); }
  await page.waitForTimeout(1300);
  lines = (await heard(page)).slice(from).filter((l) => l.text.startsWith('[gallery-sound]') && !l.text.includes(' hover '));
  const begun = lines.filter((l) => l.text.includes(DEPART)).map((l) => l.t);
  expect(begun.length).toBeGreaterThanOrEqual(1);
  expect(lines.length).toBe(2 * begun.length);
  lines.forEach((l, i) => expect(l.text).toContain(i % 2 ? ' stop notch ' : DEPART));
  begun.forEach((t, i) => { if (i) expect(t - begun[i - 1]).toBeGreaterThanOrEqual(250); });
  // Back to home from another page: the scroll is put back at once (shell.ts), so no stop is passed on the way
  // and nothing sounds (it used to glide from the top, a pair at every stop)
  await page.locator('.bar nav a[href="/gallery/about/"]').click();
  await page.waitForURL(/\/gallery\/about/);
  await page.waitForTimeout(600);
  await step(page, 'Back to home, a few stops down: silent', async () => {
    await page.goBack();
    await page.waitForURL((u) => /\/gallery\/?$/.test(u.pathname));
  }, [], { wait: 1500, presses: true });
});

test('reduced motion: the same pair, the same press; a stored choice stands and none is made', async ({ browser }) => {
  for (const stored of [undefined, 'on'] as const) {
    const context = await browser.newContext({ reducedMotion: 'reduce', viewport: DESKTOP });
    const page = await context.newPage();
    await setUp(page, { sound: stored });
    await page.goto('/gallery');
    await expect(page.locator('.bar-sound')).toHaveAttribute('aria-pressed', stored ? 'true' : 'false');
    if (stored) {
      await wake(page);
      await step(page, 'a stop down', () => page.keyboard.press('PageDown'), [DEPART, 'stop notch {"intensity":0.5,"level":1}'], { wait: 900 });
      await page.waitForTimeout(500);
      await step(page, 'the theme box', () => page.locator('.theme-box').click(), ['press tap-glass {"level":1.42}'], { presses: true });
    }
    await context.close();
  }
});

// ---------------------------------------------------------------- hover rules
test('hover: mouse only, not while scrolling, not under a still pointer, at most one in 90ms', async ({ page }) => {
  await setUp(page, { sound: 'on' });
  await page.goto('/gallery/projects/bqst');
  await page.locator('.pp-toc a').first().waitFor();
  await wake(page);
  await page.locator('.pp-toc').scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
  const hovers = async (from: number) => (await asked(page, from)).filter((t) => t.startsWith('hover ')).length;
  const rows = page.locator('.pp-toc a');
  expect(await rows.count()).toBeGreaterThanOrEqual(8);
  const first = await middle(page, '.pp-toc a', 0);
  const last = await middle(page, '.pp-toc a', 7);
  // slowly down eight rows: each sounds; one quick sweep: no more than one per 90 ms
  await page.mouse.move(first.x + 300, first.y);
  let from = await mark(page);
  for (let i = 0; i < 8; i++) { await hover(page, '.pp-toc a', i); await page.waitForTimeout(130); }
  expect(await hovers(from)).toBe(8);
  await page.mouse.move(first.x + 300, first.y);
  await page.waitForTimeout(200);
  from = await mark(page);
  const t0 = Date.now();
  await page.mouse.move(last.x, last.y, { steps: 40 });
  const took = Date.now() - t0;
  const got = await hovers(from);
  expect(got).toBeGreaterThanOrEqual(1);
  expect(got).toBeLessThanOrEqual(1 + Math.floor(took / 90));
  // while the page scrolls and for 300 ms after: silent
  await page.mouse.move(first.x + 300, first.y);
  await page.waitForTimeout(400);
  from = await mark(page);
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(80);
  for (let i = 0; i < 4; i++) {
    const at = await middle(page, '.pp-toc a', i * 2);
    await page.mouse.move(at.x, at.y);
    await page.waitForTimeout(30);
  }
  expect(await hovers(from), 'while scrolling').toBe(0);
  await page.waitForTimeout(500);
  from = await mark(page);
  await hover(page, '.pp-toc a', 5);
  await page.waitForTimeout(150);
  expect(await hovers(from), 'still again').toBe(1);
  // cards scrolled under a still pointer are silent, however long it waits; moving again is heard
  await page.goto('/gallery/projects');
  await wake(page);
  const card = await middle(page, '.pj-card', 0);
  await page.mouse.move(card.x, card.y + 200, { steps: 3 });
  await page.waitForTimeout(500);
  from = await mark(page);
  for (let i = 0; i < 5; i++) { await page.mouse.wheel(0, 200); await page.waitForTimeout(600); }
  expect(await hovers(from), 'scrolled under a still pointer').toBe(0);
  from = await mark(page);
  await hover(page, '.bar nav a', 1);
  await page.waitForTimeout(150);
  expect(await hovers(from), 'the mouse moving again').toBe(1);
});

// ---------------------------------------------------------------- overlap
test('one sound does not swallow another', async ({ page }) => {
  await setUp(page, { sound: 'on' });
  await page.goto('/gallery');
  await wake(page);
  const deliberate = async (from: number) => asked(page, from, { hovers: false });
  // a hover, and a press on the same thing 50 ms later: both
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(1200);
  const pal = await middle(page, '.themes [aria-pressed="false"]');
  let from = await mark(page);
  await page.mouse.move(pal.x, pal.y);
  await page.waitForTimeout(50);
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(400);
  expect(await asked(page, from)).toEqual([SMALL, expect.stringMatching(/^palette toggle /)]);
  expect(playedIn(await heard(page), from)).toEqual(['detent-plastic', 'toggle']);
  // two palette cells pressed 100 ms apart: both
  const a = await middle(page, '.themes button', 0);
  const b = await middle(page, '.themes button', 1);
  from = await mark(page);
  await page.mouse.click(a.x, a.y);
  await page.waitForTimeout(100);
  await page.mouse.click(b.x, b.y);
  await page.waitForTimeout(400);
  const two = await deliberate(from);
  expect(two.filter((t) => t.startsWith('palette ')).length, two.join(' | ')).toBe(2);
  expect(playedIn(await heard(page), from).filter((n) => n === 'toggle').length).toBe(2);
  // a hover on the menu 30 ms before a stop change: the hover and the pair
  const menu = await middle(page, '.bar nav a', 1);
  from = await mark(page);
  await page.mouse.move(menu.x, menu.y);
  await page.waitForTimeout(30);
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(1200);
  expect(await asked(page, from)).toEqual([PLAIN, DEPART, expect.stringMatching(/^stop notch /)]);
  // a press 40 ms before a stop change: the press and the pair
  from = await mark(page);
  await page.mouse.click(a.x, a.y);
  await page.waitForTimeout(40);
  await page.keyboard.press('PageDown');
  await page.waitForTimeout(1200);
  const got = await deliberate(from);
  expect(got.slice(0, 1)[0]).toMatch(/^palette toggle /);
  expect(got.slice(1)).toEqual([DEPART, expect.stringMatching(/^stop notch /)]);
  // the mouse moving over the menu between a pair's two sounds: the pair is whole
  from = await mark(page);
  await page.keyboard.press('PageUp');
  for (const n of [0, 1, 2]) { await page.waitForTimeout(30); const at = await middle(page, '.bar nav a', n); await page.mouse.move(at.x, at.y); }
  await page.waitForTimeout(1200);
  expect(await deliberate(from)).toEqual([DEPART, expect.stringMatching(/^stop notch /)]);
});

// ---------------------------------------------------------------- touch
test('a touch device with "on" stored: soundfeel is not fetched and nothing is asked for', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  const probe = await setUp(page, { sound: 'on' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/gallery/projects');
  await page.waitForTimeout(600);
  await page.locator('.pj-filters a').nth(2).tap();
  await page.locator('.themes [aria-pressed="false"]').tap();
  await page.waitForTimeout(600);
  expect(probe.fetched()).toBe(false);
  expect(await heard(page)).toEqual([]);
  await context.close();
});

// ---------------------------------------------------------------- loading
test('soundfeel is not fetched until needed: reaching the switch fetches it, and sound stays off', async ({ page }) => {
  const probe = await setUp(page);
  await page.goto('/gallery/projects');
  const card = await middle(page, '.pj-card');
  const link = await middle(page, '.bar nav a', 1);
  const toggle = await middle(page, '.bar-sound');
  await page.mouse.move(card.x, card.y, { steps: 4 });
  await page.mouse.move(link.x, link.y, { steps: 4 });
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(800);
  expect(probe.fetched()).toBe(false);
  await page.mouse.move(toggle.x, toggle.y, { steps: 3 });
  await expect.poll(probe.fetched).toBe(true);
  await expect(page.locator('.bar-sound')).toHaveAttribute('aria-pressed', 'false');
  expect(await heard(page)).toEqual([]);
});

test('sound left on: soundfeel is fetched with the page', async ({ page }) => {
  const probe = await setUp(page, { sound: 'on' });
  await page.goto('/gallery/about');
  await expect.poll(probe.fetched).toBe(true);
  await expect(page.locator('.bar-sound')).toHaveAttribute('aria-pressed', 'true');
});

// ---------------------------------------------------------------- the first press on a page
// No wake() and no evaluate before the press: it is the first thing done to the page.
for (const kind of ['opened', 'reloaded'] as const) {
  test(`the first press on a page ${kind}: a filter's click and a link's strike play at button-down`, async ({ page }) => {
    test.setTimeout(60_000);
    await setUp(page, { sound: 'on' });
    await page.goto('/gallery/projects');
    if (kind === 'reloaded') await page.reload();
    const tag = await middle(page, '.pj-filters a', 2);
    const about = await middle(page, '.bar nav a', 2);
    await page.waitForTimeout(ACTIVATION_MS);
    await page.mouse.move(tag.x, tag.y);
    await page.mouse.down();
    await page.waitForTimeout(150);
    await page.mouse.up();
    await page.waitForTimeout(300);
    await page.mouse.move(about.x, about.y);
    await page.waitForTimeout(300);
    await page.mouse.down();
    await page.waitForTimeout(150);
    await page.mouse.up();
    await expect(page).toHaveURL(/\/gallery\/about\/$/);
    await page.waitForTimeout(600);
    const lines = await heard(page);
    expect(askedIn(lines, 0, { hovers: false })).toEqual(['filter click {"off":false}', STRIKE, arrive('/gallery/about')]);
    expect(playedIn(lines).filter((n) => n !== 'detent-plastic')).toEqual(['click', 'notch-go', 'fold']);
  });
}

// Sound switched on while soundfeel's code is still on its way, and arriving after the browser stopped counting
// that press: soundfeel could not start its audio then, so the next press on the switch must start it (and keep
// sound on), not be taken as "off".
test('on before soundfeel arrives, arriving too late to start: the next press on the switch starts it', async ({ page }) => {
  test.setTimeout(60_000);
  await setUp(page);
  // soundfeel's chunk (the only code with "[soundfeel]" in it) held back past the press's activation
  await page.route('**/_astro/*.js', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    if (body.includes('[soundfeel]')) await new Promise((r) => setTimeout(r, ACTIVATION_MS + 1500));
    await route.fulfill({ response, body });
  });
  await page.goto('/gallery/projects');
  const toggle = await middle(page, '.bar-sound');
  await page.waitForTimeout(ACTIVATION_MS);
  await page.mouse.move(toggle.x, toggle.y, { steps: 3 });
  await page.mouse.down();
  await page.mouse.up();
  // soundfeel arrives, too late for that press: on, but nothing could play
  await page.waitForTimeout(ACTIVATION_MS + 3000);
  await expect(page.locator('.bar-sound')).toHaveAttribute('aria-pressed', 'true');
  const from = (await page.evaluate(() => (window as unknown as { __heard: unknown[] }).__heard.length));
  await page.waitForTimeout(ACTIVATION_MS); // and no Playwright call counts as a press
  await page.mouse.down();
  await page.mouse.up();
  await page.waitForTimeout(500);
  await expect(page.locator('.bar-sound')).toHaveAttribute('aria-pressed', 'true');
  const lines = await heard(page);
  expect(askedIn(lines, from, { hovers: false })).toEqual(['soundOn bloom {"note":1,"level":0.8}']);
  expect(playedIn(lines, from)).toContain('bloom');
});

// soundfeel's own demos make the sounds they are about: the interface adds none over them (QUIET).
test('the soundfeel write-up\'s demos: no hover, press or slider sound from the interface', async ({ page }) => {
  await setUp(page, { sound: 'on' });
  await page.goto('/gallery/projects/soundfeel/');
  await page.locator('.snd-widget button').first().waitFor();
  await wake(page);
  for (const id of ['#snd-strike', '#snd-fold']) {
    await page.locator(id).scrollIntoViewIfNeeded();
    await page.waitForTimeout(700);
    const from = await mark(page);
    const buttons = page.locator(`${id} .snd-widget button:not(:disabled)`);
    await hover(page, `${id} .snd-widget button:not(:disabled)`);
    await buttons.first().click();
    const range = page.locator(`${id} input[type="range"]`).first();
    if (await range.count()) { await range.focus(); await page.keyboard.press('ArrowRight'); }
    await page.waitForTimeout(400);
    expect(await asked(page, from, { hovers: true }), id).toEqual([]);
  }
});
