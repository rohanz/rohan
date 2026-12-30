// The gallery write-up's article widgets (src/lib/visuals/*, started by scripts/article-widgets.ts,
// initGalleryWidgets; look: styles/gallery/widgets/*.css). For every article with widgets: each mount is filled,
// in both palettes; switching the palette repaints every drawn canvas; all text in the widgets reaches WCAG AA, as
// loaded and in the state every button pressed once in turn leaves (one audit at the end, not one per press: a
// state a later press undoes is not audited); nothing overflows sideways at 1280x640, 2560x1300 and on an
// iPhone 13. And the BQST player's failed load is told to the sound script (`gl:error`, AGENTS.md "Events").
// And each widget's space is held while its mount is empty (data/gallery-widget-reserve.json), so the page does not grow.
import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { PALETTES, PHONE, VIEWPORTS, contrastAudit, setPalette, usePalette } from './gallery-helpers';

const url = (slug: string) => `/gallery/projects/${slug}/`;

/** Every article with a widget mount, and its mount ids, read from the markdown (`<div id="...">`). */
const ARTICLES: [string, string[]][] = readdirSync('src/content/projects')
  .filter((file) => file.endsWith('.md'))
  .map((file): [string, string[]] => [file.slice(0, -3), [...readFileSync(`src/content/projects/${file}`, 'utf8').matchAll(/<div id="([a-z0-9-]+)"/g)].map((m) => m[1])])
  .filter(([, ids]) => ids.length > 0);

/** Loads an article and waits until every mount has content and the canvases have been drawn. */
async function open(page: Page, slug: string, ids: string[]) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(url(slug), { waitUntil: 'networkidle' });
  for (const id of ids) {
    const mount = page.locator(`[data-prose] #${id}`);
    await expect.poll(() => mount.evaluate((el) => el.childElementCount), `#${id} mounted`).toBeGreaterThan(0);
    // some families paint a chart only once it comes near the window (BQST's lab)
    await mount.scrollIntoViewIfNeeded();
  }
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  return errors;
}

/** Each canvas in the article that has been drawn, as a picture, keyed by its mount and index. */
const pictures = (page: Page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLCanvasElement>('[data-prose] canvas')]
  .map((c, i) => [`#${c.closest('[data-prose] > [id]')?.id} canvas ${i}`, c.width > 1 && c.height > 1 ? c.toDataURL() : null])));

/** Text in the mounts below AA, as readable lines. */
async function lowText(page: Page, ids: string[]) {
  const found: string[] = [];
  for (const id of ids) {
    for (const f of await page.evaluate(contrastAudit, { within: `[data-prose] #${id}` })) found.push(`#${id} "${f.text}" ${f.ratio}:1 (needs ${f.need})`);
  }
  return found;
}

/** Presses every enabled, visible button in the mounts once (buttons a press replaces are found again). */
async function pressEverything(page: Page, ids: string[]) {
  for (const id of ids) {
    const mount = page.locator(`[data-prose] #${id}`);
    const done = new Set<string>();
    for (let n = 0; n < 60; n++) {
      const next = await mount.evaluate((el, seen) => {
        const b = [...el.querySelectorAll<HTMLElement | SVGElement>('button, [role="button"]')].find((x) => !(x as HTMLButtonElement).disabled
          && !x.closest('[inert], [hidden]') && x.getClientRects().length && !seen.includes(`${x.textContent}|${x.getAttribute('aria-label') ?? ''}`));
        if (!b) return null;
        b.dispatchEvent(new MouseEvent('click', { bubbles: true })); // an SVG point (mle) has no .click()
        return `${b.textContent}|${b.getAttribute('aria-label') ?? ''}`;
      }, [...done]);
      if (next === null) break;
      done.add(next);
    }
  }
  await page.waitForTimeout(200);
}

/** What sticks out sideways: the page wider than the window, a widget part outside its mount, or a box that
 *  scrolls sideways. A tooltip or a visually hidden part (1px, clipped) is not counted. */
const overflow = (page: Page, ids: string[]) => page.evaluate((ids) => {
  const out: string[] = [];
  if (document.documentElement.scrollWidth > innerWidth) out.push(`page ${document.documentElement.scrollWidth} > ${innerWidth}`);
  for (const id of ids) {
    const mount = document.querySelector<HTMLElement>(`[data-prose] #${id}`)!;
    const edge = mount.getBoundingClientRect();
    for (const el of mount.querySelectorAll<HTMLElement>('*')) {
      const r = el.getBoundingClientRect();
      if (r.width <= 1 || !el.checkVisibility({ visibilityProperty: true })) continue;
      const cs = getComputedStyle(el);
      if (/(auto|scroll)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) out.push(`#${id} .${el.className || el.tagName} scrolls sideways (${el.scrollWidth} > ${el.clientWidth})`);
      // inside a box that clips or scrolls, the box is what is measured
      if (el.parentElement && el.parentElement !== mount && [...ancestors(el.parentElement, mount)].some((a) => getComputedStyle(a).overflowX !== 'visible')) continue;
      if (r.left < edge.left - 1 || r.right > edge.right + 1) out.push(`#${id} .${el.className || el.tagName} ${Math.round(r.left)}..${Math.round(r.right)} outside ${Math.round(edge.left)}..${Math.round(edge.right)}`);
    }
    if (edge.right > innerWidth) out.push(`#${id} ends at ${Math.round(edge.right)} past the window ${innerWidth}`);
  }
  function* ancestors(from: HTMLElement, stop: HTMLElement) { for (let a: HTMLElement | null = from; a && a !== stop; a = a.parentElement) yield a; }
  return [...new Set(out)];
}, ids);

test.describe('every family, both palettes', () => {
  test.use({ viewport: VIEWPORTS.desktop });
  for (const [slug, ids] of ARTICLES) {
    for (const palette of PALETTES) {
      test(`${slug} in ${palette}: mounted, AA as loaded and once every button has been pressed${slug === 'bqst' ? ' @core' : ''}`, async ({ page }) => {
        test.setTimeout(120_000);
        await usePalette(page, palette);
        const errors = await open(page, slug, ids);
        for (const id of ids) expect((await page.locator(`[data-prose] #${id}`).boundingBox())!.height, `#${id}`).toBeGreaterThan(40);
        expect(await lowText(page, ids), 'as loaded').toEqual([]);
        await pressEverything(page, ids);
        expect(await lowText(page, ids), 'once every button has been pressed').toEqual([]);
        expect(errors).toEqual([]);
      });
    }

    test(`${slug}: switching the palette repaints every canvas`, async ({ page }) => {
      await usePalette(page, 'dawn');
      await open(page, slug, ids);
      const before = await pictures(page);
      test.skip(!Object.values(before).some(Boolean), 'no canvas drawn in this article');
      await setPalette(page, 'dusk');
      await page.waitForTimeout(400);
      const after = await pictures(page);
      const kept = Object.entries(before).filter(([key, was]) => was && was === after[key]).map(([key]) => key);
      expect(kept, 'canvases still in the dawn palette').toEqual([]);
    });
  }
});

// The phone as a whole device (touch, its pixel ratio), in its own context as the other gallery specs do.
const SIZES = [['1280x640', { viewport: VIEWPORTS.laptop }], ['2560x1300', { viewport: VIEWPORTS.wide }], ['iPhone 13', { ...PHONE }]] as const;
for (const [name, options] of SIZES) {
  test.describe(`no sideways overflow at ${name}`, () => {
    for (const [slug, ids] of ARTICLES) {
      test(slug, async ({ browser }) => {
        const context = await browser.newContext(options);
        const page = await context.newPage();
        await open(page, slug, ids);
        expect(await overflow(page, ids)).toEqual([]);
        await context.close();
      });
    }
  });
}

// The space each mount takes in the page (from the end of what is before it to the start of what follows, so its
// margins and any its widget's root carries are in it): as it was on the last frame it was empty, and once filled.
// The scripts are held back a little so the empty mount is seen laid out. The reservations are
// generated (tools/gallery-widget-reserve.mjs): if this fails after a widget changed, run that again.
const GROW_SIZES = [['iPhone 13', { ...PHONE }], ['700', { viewport: { width: 700, height: 900 } }], ['1000', { viewport: { width: 1000, height: 800 } }],
  ['1280x640', { viewport: VIEWPORTS.laptop }], ['1600', { viewport: { width: 1600, height: 900 } }], ['2560x1300', { viewport: VIEWPORTS.wide }]] as const;
const GROW_TOLERANCE = 16; // px a mount may differ from its reservation, under a line of text (between two measured widths)
for (const [name, options] of GROW_SIZES) {
  test.describe(`nothing grows when the widgets arrive, at ${name}`, () => {
    for (const [slug, ids] of ARTICLES) {
      test(slug, { tag: name === '1280x640' ? '@core' : [] }, async ({ browser }) => {
        const context = await browser.newContext(options);
        const page = await context.newPage();
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.route(/\/_astro\/.*\.js$/, async (route) => {
          await new Promise((r) => setTimeout(r, 300));
          await route.continue();
        });
        await page.addInitScript((ids) => {
          const empty: Record<string, number> = {};
          (window as unknown as { glEmpty: typeof empty }).glEmpty = empty;
          const space = (el: Element) => (el.nextElementSibling?.getBoundingClientRect().top ?? 0) - (el.previousElementSibling?.getBoundingClientRect().bottom ?? 0);
          const tick = () => {
            for (const id of ids) {
              const el = document.getElementById(id);
              if (el && !el.childElementCount && el.previousElementSibling && el.nextElementSibling) empty[id] = space(el);
            }
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }, ids);
        await open(page, slug, ids);
        const got = await page.evaluate((ids) => {
          const empty = (window as unknown as { glEmpty: Record<string, number> }).glEmpty;
          const space = (el: Element) => el.nextElementSibling!.getBoundingClientRect().top - el.previousElementSibling!.getBoundingClientRect().bottom;
          return ids.map((id) => ({ id, empty: empty[id], filled: space(document.getElementById(id)!) }));
        }, ids);
        for (const { id, empty, filled } of got) {
          expect(empty, `#${id} was seen empty`).toBeDefined();
          expect(Math.abs(filled - empty), `#${id}: held ${Math.round(empty)}px, takes ${Math.round(filled)}px`).toBeLessThanOrEqual(GROW_TOLERANCE);
        }
        await context.close();
      });
    }
  });
}

test('on a phone every text control is set at 16px at least (iOS Safari zooms into a smaller one)', async ({ browser }) => {
  const context = await browser.newContext({ ...PHONE });
  const page = await context.newPage();
  for (const [slug, ids] of ARTICLES) {
    await open(page, slug, ids);
    const small = await page.locator('[data-prose] :is(select, textarea, input:not([type=range], [type=checkbox], [type=radio]))').evaluateAll((els) => els
      .filter((el) => el.getClientRects().length && parseFloat(getComputedStyle(el).fontSize) < 16)
      .map((el) => `${el.tagName.toLowerCase()}.${el.className}: ${getComputedStyle(el).fontSize}`));
    expect(small, slug).toEqual([]);
  }
  await context.close();
});

test('a BQST player whose takes fail to load tells the sound script (gl:error)', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);
  await page.route('**/assets/audio/bqst/**', (route) => route.abort());
  await open(page, 'bqst', ['bqst-audio-demo']);
  await page.evaluate(() => {
    (window as unknown as { heard: unknown[] }).heard = [];
    document.addEventListener('gl:error', (e) => (window as unknown as { heard: unknown[] }).heard.push((e as CustomEvent).detail));
  });
  const play = page.locator('#bqst-audio-demo .bqst-audio-play');
  await play.scrollIntoViewIfNeeded();
  await play.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { heard: unknown[] }).heard)).toEqual([{ source: 'bqst' }]);
  await expect(page.locator('#bqst-audio-demo .bqst-audio-demo')).toHaveClass(/is-error/);
});

// ---------- the BQST write-up: the plugin's knob, telling series apart, the signal chains ----------

test.describe('BQST drive knob (the plugin knob, as in the other themes)', () => {
  test('shows the plugin art and turns by keys and by a drag', async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await open(page, 'bqst', ['bqst-transfer-visual', 'bqst-harmonics-visual']);
    const knobs = page.locator('[data-prose] .bqst-knob-stage[role="slider"]');
    await expect(knobs).toHaveCount(2);
    for (const knob of await knobs.all()) {
      await expect(knob).toHaveAttribute('aria-label', /drive/i);
      const art = await knob.locator('.bqst-mini-knob').evaluate((el) => getComputedStyle(el).backgroundImage);
      expect(art).toContain('knob-large-cream');
      await knob.scrollIntoViewIfNeeded();
      await knob.focus();
      const value = async () => Number(await knob.getAttribute('aria-valuenow'));
      await page.keyboard.press('Home');
      await expect.poll(value).toBe(0);
      await page.keyboard.press('ArrowUp');
      await expect.poll(value).toBe(0.5);
      // a drag upward turns it up; the read-out follows
      const box = (await knob.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 60, { steps: 6 });
      await page.mouse.up();
      expect(await value()).toBeGreaterThan(0.5);
      await expect(knob).toHaveAttribute('aria-valuetext', /dB$/);
    }
  });

  test('on a phone: 44px reach, and a touch drag turns the knob without scrolling the page', async ({ browser }) => {
    const context = await browser.newContext({ ...PHONE });
    const page = await context.newPage();
    await open(page, 'bqst', ['bqst-transfer-visual']);
    const knob = page.locator('#bqst-transfer-visual .bqst-knob-stage');
    await knob.scrollIntoViewIfNeeded();
    const box = (await knob.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    expect(await knob.evaluate((el) => getComputedStyle(el).touchAction)).toBe('none');
    const before = await page.evaluate(() => scrollY);
    const cdp = await context.newCDPSession(page);
    const at = (dy: number) => [{ x: box.x + box.width / 2, y: box.y + box.height / 2 + dy }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
    for (let dy = -10; dy >= -80; dy -= 10) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(dy) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(Number(await knob.getAttribute('aria-valuenow'))).toBeGreaterThan(0);
    expect(await page.evaluate(() => scrollY)).toBe(before);
    await context.close();
  });
});

/** For page.evaluate (self-contained): a BQST chart's legend keys (drawn from the same table as its series), each
 *  with its colour, its pattern and its contrast on the sheet, and each neighbouring pair's contrast. */
function seriesKeys(type: string) {
  const probe = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
  const rgb = (css: string) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = css; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lin = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const lum = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const ratio = (a: string, b: string) => { const [x, y] = [lum(rgb(a)), lum(rgb(b))].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  const legend = document.querySelector(`[data-prose] #bqst-${type}-visual .bqst-legend`)!;
  const sheet = getComputedStyle(document.querySelector('.pp-sheet')!).backgroundColor;
  const keys = [...legend.querySelectorAll('span')].map((s) => {
    const svg = s.querySelector('svg')!;
    const mark = svg.querySelector('line')!;
    // a bar key names its colour and pattern (filled, hatched, outlined); a line key is its stroke and dash
    const paint = svg.dataset.paint ?? mark.getAttribute('stroke')!;
    const pattern = svg.dataset.pattern ?? `${mark.getAttribute('stroke-dasharray') || 'solid'}/${mark.getAttribute('stroke-width')}`;
    return { name: s.textContent!.trim(), paint, pattern, ground: +ratio(paint, sheet).toFixed(2) };
  });
  const pairs = keys.slice(1).map((k, i) => ({ a: keys[i].name, b: k.name, apart: +ratio(keys[i].paint, k.paint).toFixed(2), samePattern: keys[i].pattern === k.pattern }));
  return { keys, pairs };
}

// The threshold: every series 3:1 on the sheet; two neighbouring series 3:1 apart, or, where they are close in
// lightness (gallery's tones, or two of its series colours, which differ by hue), drawn in a different pattern.
// And each BQST mode is one colour in every chart and signal chain that names it.
for (const palette of PALETTES) {
  // core: the one test that fails when a chart draws a colour off its page's list (mutation check, Dec 2026)
  test(`BQST charts in ${palette}: every series 3:1 on the sheet, neighbours apart by tone or by pattern @core`, async ({ page }) => {
    await page.setViewportSize(VIEWPORTS.desktop);
    await usePalette(page, palette);
    await open(page, 'bqst', ['bqst-eq-visual', 'bqst-transfer-visual', 'bqst-harmonics-visual', 'bqst-match-visual']);
    const modes: Record<string, Set<string>> = { cream: new Set(), grit: new Set(), bloom: new Set() };
    for (const type of ['eq', 'transfer', 'harmonics', 'match']) {
      const { keys, pairs } = await page.evaluate(seriesKeys, type);
      expect(keys.length, type).toBeGreaterThan(1);
      for (const k of keys) expect(k.ground, `${type}: ${k.name} on the sheet`).toBeGreaterThanOrEqual(3);
      for (const p of pairs) expect(p.apart >= 3 || !p.samePattern, `${type}: ${p.a} / ${p.b} (${p.apart}:1, same pattern)`).toBe(true);
      for (const k of keys) modes[k.name]?.add(k.paint);
    }
    const chains = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('[data-prose] .bqst-chain[data-mode]')]
      .map((c) => [c.dataset.mode, getComputedStyle(c.querySelector('.bqst-chain-block')!).borderTopColor])));
    const rgbOf = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;
    for (const [mode, paints] of Object.entries(modes)) {
      expect(paints.size, `${mode}: one colour in every chart`).toBe(1);
      expect(chains[mode], `${mode}: its signal chain`).toBe(rgbOf([...paints][0]));
    }
  });

  test(`the sheet's series colours in ${palette}: each 3:1 on the sheet, and all different @core`, async ({ page }) => {
    await usePalette(page, palette);
    await page.goto(url('bqst'), { waitUntil: 'networkidle' });
    const found = await page.evaluate(() => {
      const sheet = document.querySelector<HTMLElement>('.pp-sheet')!;
      const probe = sheet.appendChild(document.createElement('i'));
        // no transition: the sheet's colours fade, and a read mid-fade returns the previous value
        probe.style.transition = 'none';
      const read = (name: string) => { probe.style.color = `var(${name})`; return getComputedStyle(probe).color; };
      const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      const lum = (css: string) => { const [r, g, b] = css.match(/\d+/g)!.map(Number); return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b); };
      const ground = getComputedStyle(sheet).backgroundColor;
      const out = ['--series-1', '--series-2', '--series-3', '--series-4', '--series-5', '--series-good', '--series-bad'].map((name) => {
        const color = read(name);
        const [x, y] = [lum(color), lum(ground)].sort((p, q) => q - p);
        return { name, color, ground: (x + 0.05) / (y + 0.05) };
      });
      probe.remove();
      return out;
    });
    for (const s of found) expect(s.ground, `${s.name} (${s.color}) on the sheet`).toBeGreaterThanOrEqual(3);
    expect(new Set(found.slice(0, 5).map((s) => s.color)).size).toBe(5);
    expect(found.slice(5).map((s) => s.color)).toEqual([found[3].color, found[4].color]);
  });
}

// Series colours, write-up by write-up: within one write-up a colour means one thing, so each uses only the slots
// listed here (bqst: 2 cream, 5 grit, 3 bloom, 1 the harmonics above Nyquist; research: 5 the flawed method;
// systems: 4 buy, 5 sell and rejected, the one documented double meaning, told apart by form (an outlined bar, a
// wash behind a word); agentic: 1 FP8, 4 pass, 5 fail or error; analyst and mle: 4 good, 5 bad), and
// the monochrome ones none. Read from every mark the widgets draw (canvas pixels, SVG fills and strokes, borders,
// backgrounds, outlines, box shadows); a series colour is never a text colour.
const SLOTS: Record<string, number[]> = {
  bqst: [1, 2, 3, 5], 'quantlab-research': [5], 'quantlab-systems': [4, 5], 'quantlab-agentic': [1, 4, 5],
  'quantlab-analyst': [4, 5], 'mle-agent': [4, 5], 'clickstream-engine': [], soundfeel: [], room: [], 'live-chord-monitor': [], mpst: [],
};
for (const palette of PALETTES) {
  for (const [slug, ids] of ARTICLES) {
    test(`series colours in ${slug} (${palette}): one meaning each, never on text${slug === 'bqst' ? ' @core' : ''}`, async ({ page }) => {
      expect(SLOTS[slug], `${slug} is listed in SLOTS`).toBeDefined();
      await page.setViewportSize(VIEWPORTS.desktop);
      await usePalette(page, palette);
      await open(page, slug, ids);
      const found = await page.evaluate(() => {
        const sheet = document.querySelector<HTMLElement>('.pp-sheet')!;
        const probe = sheet.appendChild(document.createElement('i'));
        // no transition: the sheet's colours fade, and a read mid-fade returns the previous value
        probe.style.transition = 'none';
        const slots = [1, 2, 3, 4, 5].map((i) => { probe.style.color = `var(--series-${i})`; return getComputedStyle(probe).color.match(/\d+/g)!.slice(0, 3).map(Number); });
        probe.remove();
        const near = (c: number[], d: number[]) => c.every((v, i) => Math.abs(v - d[i]) <= 1);
        const slotOf = (css: string) => { const m = css.match(/rgba?\(([^)]+)\)/g) ?? []; return m.map((x) => x.match(/[\d.]+/g)!.map(Number)).filter((v) => v.length < 4 || v[3] > 0.5).map((v) => slots.findIndex((sl) => near(v, sl)) + 1).filter((i) => i > 0); };
        const used = new Map<number, string>(); const onText: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>('[data-prose] > [id] *, [data-prose] > [id]')) {
          const cs = getComputedStyle(el);
          for (const v of [cs.fill, cs.stroke, cs.borderTopColor, cs.borderBottomColor, cs.borderLeftColor, cs.backgroundColor, cs.outlineColor, cs.boxShadow, cs.textDecorationColor]) slotOf(v).forEach((i) => used.set(i, `${el.tagName.toLowerCase()}.${el.getAttribute('class') ?? ''} (${v})`));
          const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim());
          if (own && slotOf(cs.color).length) onText.push(`${el.className}: ${el.textContent!.trim().slice(0, 30)}`);
        }
        for (const c of document.querySelectorAll<HTMLCanvasElement>('[data-prose] canvas')) {
          if (c.width < 2) continue;
          const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
          const counts = [0, 0, 0, 0, 0];
          for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 250) slots.forEach((sl, k) => { if (near([data[i], data[i + 1], data[i + 2]], sl)) counts[k]++; });
          counts.forEach((n, k) => { if (n > 40) used.set(k + 1, `canvas in #${c.closest('[id]')?.id} (${n} px)`); });
        }
        return { used: [...used].sort(([a], [b]) => a - b), onText };
      });
      expect(found.onText, 'text in a series colour').toEqual([]);
      for (const [slot, where] of found.used) expect(SLOTS[slug], `${slug} uses series ${slot}: ${where}`).toContain(slot);
      // and every listed meaning is there as loaded (the legends carry most), so the list pins the assignment; the
      // agentic page's fail red shows only once its failure run is chosen
      const later = slug === 'quantlab-agentic' ? [5] : [];
      expect(found.used.map(([slot]) => slot), `${slug}: the series it shows`).toEqual(SLOTS[slug].filter((n) => !later.includes(n)));
    });
  }
}

// The signal chains (.bqst-chain, the article's own HTML): every one spans the text column exactly. Their labels
// are fixed text (no control changes them), so one state per size is all there is; and one palette, as the palettes
// change colours only (styles/gallery/tokens.css). Their words' contrast in both: gallery-article.spec.ts.
const CHAIN_SIZES = [VIEWPORTS.laptop, VIEWPORTS.desktop, VIEWPORTS.wide, { width: 768, height: 1024 }, { width: 390, height: 844 }];
for (const viewport of CHAIN_SIZES) {
  test(`BQST signal chains span the column at ${viewport.width}x${viewport.height}`, async ({ browser }) => {
    const context = await browser.newContext(viewport.width < 500 ? { ...PHONE, viewport } : { viewport });
    const page = await context.newPage();
    await page.goto(url('bqst'), { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    const found = await page.evaluate(() => [...document.querySelectorAll('[data-prose] .bqst-chain')].map((chain) => {
      const column = chain.parentElement!.querySelector(':scope > p')!.getBoundingClientRect();
      const box = chain.getBoundingClientRect();
      const out = [...chain.querySelectorAll('*')].map((el) => el.getBoundingClientRect()).filter((r) => r.width && (r.left < column.left - 1 || r.right > column.right + 1));
      const font = Math.min(...[...chain.querySelectorAll<HTMLElement>('.bqst-chain-block')].map((el) => parseFloat(getComputedStyle(el).fontSize)));
      return { left: Math.round(box.left - column.left), right: Math.round(box.right - column.right), outside: out.length, font,
        // the content reaches both edges (a chain that stops short leaves the right edge empty)
        reach: Math.round(Math.max(...[...chain.children].map((c) => c.getBoundingClientRect().right)) - column.right) };
    }));
    expect(found.length).toBe(3);
    for (const [i, c] of found.entries()) {
      expect(Math.abs(c.left), `chain ${i} left`).toBeLessThanOrEqual(1);
      expect(Math.abs(c.right), `chain ${i} right`).toBeLessThanOrEqual(1);
      expect(Math.abs(c.reach), `chain ${i} content reaches the right edge`).toBeLessThanOrEqual(1);
      expect(c.outside, `chain ${i} parts outside the column`).toBe(0);
      expect(c.font, `chain ${i} label size`).toBeGreaterThanOrEqual(12);
    }
    await context.close();
  });
}
