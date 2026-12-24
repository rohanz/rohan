// The gallery's write-up page (/gallery/projects/<slug>): contents and scrollspy, glossary notes, code boxes and
// their colours, previous/next, both palettes, widgets. AGENTS.md, "Gallery theme".
import { readFileSync } from 'node:fs';
import { parseFrontmatter } from '@astrojs/markdown-remark';
import { expect, test, type Page } from '@playwright/test';
import { PALETTES, PHONE, VIEWPORTS, contrastAudit, projectSlugs, usePalette } from './gallery-helpers';

const url = (slug: string) => `/gallery/projects/${slug}/`;
const source = (slug: string) => readFileSync(`src/content/projects/${slug}.md`, 'utf8');
/** Articles with a fenced code block (Shiki colours those). */
const withCode = () => projectSlugs().all.filter((slug) => /^```/m.test(source(slug)));

/** Waits until the window has not scrolled for ~400ms (a smooth glide is over). */
async function settle(page: Page) {
  await page.evaluate(() => new Promise<void>((done) => {
    let last = -1;
    let still = 0;
    const t = setInterval(() => {
      if (scrollY === last) { if (++still > 8) { clearInterval(t); done(); } } else { still = 0; last = scrollY; }
    }, 50);
  }));
}

test('an article with widgets renders them @smoke', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.setViewportSize(VIEWPORTS.desktop);
  await page.goto(url('room'));
  await expect(page.locator('html')).toHaveAttribute('data-page', 'article');
  await expect(page.locator('.pg-trio h1')).toHaveText('room');
  await expect(page.locator('[data-prose] h2').first()).toBeVisible();
  for (const id of ['room-arch', 'room-contract', 'room-lifecycle']) {
    const mount = page.locator(`[data-prose] #${id}`);
    await mount.scrollIntoViewIfNeeded();
    await expect.poll(() => mount.evaluate((el) => el.childElementCount), id).toBeGreaterThan(0);
    expect((await mount.boundingBox())!.height, id).toBeGreaterThan(40);
  }
  expect(errors).toEqual([]);
});

test.describe('contents', () => {
  test.use({ viewport: VIEWPORTS.desktop });

  test('lists every h2 and h3, and a click glides to its heading and holds the mark there', async ({ page }) => {
    test.setTimeout(240_000); // every row's glide, waited out (about 1.5s each)
    await page.goto(url('room'));
    const rows = page.locator('#toc a');
    const heads = page.locator('[data-prose] :is(h2, h3)');
    expect(await rows.allTextContents()).toEqual(await heads.allTextContents());
    const n = await rows.count();
    // far jumps first (last row, first row), then every row in order
    for (const i of [n - 1, 0, ...Array(n).keys()]) {
      const res = await rows.nth(i).evaluate(async (row) => {
        const head = document.getElementById(decodeURIComponent((row as HTMLAnchorElement).hash.slice(1)))!;
        let strayed = false;
        const watch = setInterval(() => { if (!row.classList.contains('is-on')) strayed = true; }, 30);
        (row as HTMLElement).click();
        await new Promise<void>((done) => {
          let last = -1;
          let still = 0;
          const t = setInterval(() => { if (scrollY === last) { if (++still > 8) { clearInterval(t); done(); } } else { still = 0; last = scrollY; } }, 50);
        });
        clearInterval(watch);
        const want = parseFloat(getComputedStyle(head).scrollMarginTop);
        return {
          off: Math.round(head.getBoundingClientRect().top - want),
          atEnd: scrollY + innerHeight >= document.documentElement.scrollHeight - 2,
          strayed,
          current: document.querySelectorAll('#toc [aria-current="location"]').length === 1 && row.getAttribute('aria-current') === 'location',
        };
      });
      const name = await rows.nth(i).textContent();
      if (!res.atEnd) expect(Math.abs(res.off), `${name}: heading under the menu bar`).toBeLessThanOrEqual(3);
      expect(res.strayed, `${name}: the mark stayed on the row during the glide`).toBe(false);
      expect(res.current, `${name}: the only current row`).toBe(true);
    }
  });

  test('scrolling by hand moves the band to the section being read @core', async ({ page }) => {
    await page.goto(url('room'));
    const band = page.locator('.pp-toc-band');
    for (const i of [3, 7, 1]) {
      const head = page.locator('[data-prose] h2').nth(i);
      const id = await head.getAttribute('id');
      // put the heading a little above the top third of the window
      await head.evaluate((h) => scrollTo({ top: h.getBoundingClientRect().top + scrollY - innerHeight / 4, behavior: 'instant' }));
      await page.mouse.wheel(0, 1); // a hand scroll lets go of any held mark
      await settle(page);
      const row = page.locator(`#toc a[href="#${id}"]`);
      await expect(row).toHaveAttribute('aria-current', 'location');
      // the band sits on the row (it slides there: wait for its transition)
      await expect.poll(async () => {
        const [b, r] = await Promise.all([band.boundingBox(), row.boundingBox()]);
        return Math.abs(b!.y - r!.y) + Math.abs(b!.height - r!.height);
      }).toBeLessThan(2);
    }
  });
});

/** Opens each glossary note of the page in turn and returns any that leave the term's own column. */
async function glossaryOutside(page: Page, open: (i: number) => Promise<void>) {
  const terms = page.locator('[data-prose] .gloss-term[data-gloss]');
  const n = await terms.count();
  expect(n).toBeGreaterThan(0);
  const bad: string[] = [];
  for (let i = 0; i < n; i++) {
    // in the middle of the window: at its top edge the fixed menu bar lies over the term
    // (and after its scroll event: a scroll puts the note away). The pointer is parked first, so the scroll does
    // not bring the term under it, which would show the note before the scroll put it away.
    if (!(await page.evaluate(() => matchMedia('(pointer: coarse)').matches))) await page.mouse.move(1, 1);
    // WebKit sends that scroll event some frames late (and a late one put the note away again, a flake at 2560),
    // so go on only once four frames in a row have passed with no scroll event.
    await terms.nth(i).evaluate((el) => new Promise<void>((done) => {
      let quiet = 0;
      const heard = () => { quiet = 0; };
      addEventListener('scroll', heard, { passive: true });
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const frame = () => {
        if (++quiet < 4) return requestAnimationFrame(frame);
        removeEventListener('scroll', heard);
        done();
      };
      requestAnimationFrame(frame);
    }));
    await open(i);
    // a note that does not show is reported below; this only waits for one that is on its way
    await page.waitForFunction(() => document.getElementById('gloss-tooltip')?.classList.contains('is-visible'), null, { timeout: 2000 }).catch(() => {});
    const r = await terms.nth(i).evaluate((term) => {
      const tip = document.getElementById('gloss-tooltip')!;
      let block = term as HTMLElement;
      while (block.parentElement && !block.parentElement.matches('[data-prose]')) block = block.parentElement;
      const col = block.getBoundingClientRect();
      const box = tip.getBoundingClientRect();
      return { shown: tip.classList.contains('is-visible'), text: term.textContent, left: box.left - col.left, right: col.right - box.right };
    });
    if (!r.shown || r.left < -1 || r.right < -1) bad.push(`${r.text}: shown ${r.shown}, ${Math.round(r.left)}px / ${Math.round(r.right)}px inside`);
  }
  return bad;
}

for (const [name, viewport] of [['1280', VIEWPORTS.laptop], ['2560', VIEWPORTS.wide]] as const) {
  test(`glossary notes stay inside the term's column at ${name}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    for (const slug of ['bqst', 'quantlab-research']) {
      await page.goto(url(slug));
      const terms = page.locator('[data-prose] .gloss-term[data-gloss]');
      const bad = await glossaryOutside(page, async (i) => {
        // on the term's first line: a term that wraps has no ink in the middle of its box
        const first = await terms.nth(i).evaluate((el) => {
          const box = el.getBoundingClientRect();
          const line = el.getClientRects()[0];
          return { x: line.left - box.left + line.width / 2, y: line.top - box.top + line.height / 2 };
        });
        await terms.nth(i).hover({ position: first });
      });
      expect(bad, slug).toEqual([]);
      await page.mouse.move(0, 0);
    }
  });
}

test('glossary notes stay inside the column on a phone, opened by a tap', async ({ browser }) => {
  const context = await browser.newContext({ ...PHONE });
  const page = await context.newPage();
  await page.goto(url('quantlab-research'));
  const terms = page.locator('[data-prose] .gloss-term[data-gloss]');
  const bad = await glossaryOutside(page, async (i) => {
    await terms.nth(i).tap();
  });
  expect(bad).toEqual([]);
  await context.close();
});

test('on a phone a table scrolls in its own box from the first paint: the page never overflows sideways @core', async ({ browser }) => {
  // The table used to be put in its box by article.ts, after the page had arrived: during the router's view
  // transition the page overflowed, and Chromium on a phone abandoned the transition ("Transition was aborted
  // because of invalid state", uncaught).
  const context = await browser.newContext({ ...PHONE });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/gallery/about/');
  await page.evaluate(() => { const a = Object.assign(document.createElement('a'), { href: '/gallery/projects/bqst', textContent: 'bqst', id: 'go' }); a.style.cssText = 'position:fixed;inset:40% 0 auto;z-index:9;padding:2rem;background:#fff'; document.body.append(a); });
  await page.locator('#go').tap();
  await page.waitForURL(/\/gallery\/projects\/bqst\/?$/);
  await page.waitForTimeout(800);
  expect(errors).toEqual([]);
  // and before any script: every table in the served page is already in its box
  await page.route('**/*.js', (r) => r.abort());
  await page.goto(url('bqst'), { waitUntil: 'domcontentloaded' });
  expect(await page.evaluate(() => [...document.querySelectorAll('[data-prose] table')].every((t) => t.parentElement!.matches('.pp-table')))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await context.close();
});

test('beside the text the contents are always open, with no "contents" row, and a picture chip says click', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);
  await page.goto(url('bqst'));
  await expect(page.locator('.pp-contents')).toHaveAttribute('open');
  await expect(page.locator('.pp-contents > summary')).toBeHidden();
  await expect(page.locator('#toc a').first()).toBeVisible();
  await expect(page.locator('[data-prose] button.pp-zoom').first()).toHaveAttribute('data-hint', 'click to expand');
  // narrowed past the line it folds; widened again it opens
  await page.setViewportSize({ width: 800, height: 900 });
  await expect(page.locator('.pp-contents')).not.toHaveAttribute('open');
  await page.setViewportSize(VIEWPORTS.desktop);
  await expect(page.locator('.pp-contents')).toHaveAttribute('open');
});

test('without scripts the contents are an open list on a phone', async ({ browser }) => {
  const { defaultBrowserType: _, ...phone } = PHONE;
  const context = await browser.newContext({ ...phone, javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(url('bqst'));
  await expect(page.locator('.pp-contents')).toHaveAttribute('open');
  await expect(page.locator('#toc a').first()).toBeVisible();
  await context.close();
});

test.describe('on a phone', () => {
  const { defaultBrowserType: _, ...phone } = PHONE;
  test.use(phone);

  test('the details panel is as tall as its words, with or without a placing or buttons', async ({ page }) => {
    // the desktop panel's three equal rows left an empty band over the description here
    for (const slug of ['bqst', 'tesla-feed', 'careersphere']) {
      await page.goto(url(slug));
      const { top, bottom } = await page.locator('.pp-words').evaluate((panel) => {
        const box = panel.getBoundingClientRect(), cs = getComputedStyle(panel);
        const rows = [...panel.children].filter((c) => getComputedStyle(c).display !== 'none').map((c) => c.getBoundingClientRect());
        return { top: rows[0].top - box.top - parseFloat(cs.paddingTop), bottom: box.bottom - parseFloat(cs.paddingBottom) - rows.at(-1)!.bottom };
      });
      expect(Math.abs(top), `${slug}: room over the first row`).toBeLessThanOrEqual(1);
      expect(Math.abs(bottom), `${slug}: room under the last row`).toBeLessThanOrEqual(1);
    }
  });

  test('the contents start as one closed row; open, a list of 44px rows; choosing a section shuts it and lands there @core', async ({ page }) => {
    await page.goto(url('room'));
    const fold = page.locator('.pp-contents');
    const summary = fold.locator('summary');
    await expect(fold).not.toHaveAttribute('open');
    await expect(page.locator('#toc')).toBeHidden();
    expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(summary).toContainText(String(await page.locator('#toc a:not(.sub)').count()));
    // the ways on are left to the blocks at the page's end
    await expect(page.locator('.pp-step')).toBeHidden();
    await expect(page.locator('.pp-ends a')).toHaveCount(3);

    // opened from the keyboard, it pushes the text down rather than covering it
    // measured in the page, not the window: the browser may scroll the focused row into view as it opens
    const firstHeading = () => page.locator('[data-prose] h2').first().evaluate((h) => h.getBoundingClientRect().y + scrollY);
    const before = await firstHeading();
    await summary.focus();
    await page.keyboard.press('Enter');
    await expect(fold).toHaveAttribute('open');
    const rows = await page.locator('.pp-toc a:visible').evaluateAll((links) => links.map((a) => a.getBoundingClientRect()));
    expect(rows.length).toBeGreaterThan(3);
    for (const [i, row] of rows.entries()) {
      expect(row.height, `row ${i}`).toBeGreaterThanOrEqual(44);
      if (i) expect(row.top, `row ${i} under the one before`).toBeGreaterThanOrEqual(rows[i - 1].bottom - 1);
    }
    expect(await firstHeading(), 'the text moved down').toBeGreaterThan(before + rows.length * 40);

    const link = page.locator('#toc a:not(.sub)').nth(3);
    const id = (await link.getAttribute('href'))!.slice(1);
    await link.click();
    await expect(fold).not.toHaveAttribute('open');
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    await expect.poll(async () => {
      const top = await page.locator(`[id="${id}"]`).evaluate((h) => h.getBoundingClientRect().top - parseFloat(getComputedStyle(h).scrollMarginTop));
      return Math.abs(top);
    }, { message: 'the heading is at the top' }).toBeLessThan(8);
  });

  test('a picture chip says tap on a touch screen', async ({ page }) => {
    await page.goto(url('careersphere'));
    const zoom = page.locator('[data-prose] button.pp-zoom').first();
    await expect(zoom).toHaveAttribute('data-hint', 'tap to expand');
    await expect(zoom).toHaveAttribute('aria-label', /^Expand image/);
  });

  test('a table that scrolls is shaded at its edge, and copy lines are set at the code size with a 44px button', async ({ page }) => {
    await page.goto(url('room'));
    await page.evaluate(() => document.fonts.ready);
    const sizes = await page.evaluate(() => ({
      code: parseFloat(getComputedStyle(document.querySelector('[data-prose] pre.astro-code')!).fontSize),
      lines: [...document.querySelectorAll('[data-prose] .copy-line pre')].map((pre) => parseFloat(getComputedStyle(pre).fontSize)),
      buttons: [...document.querySelectorAll('[data-prose] .copy-line-btn')].map((b) => b.getBoundingClientRect().height),
    }));
    expect(sizes.lines.length).toBe(2);
    for (const size of sizes.lines) expect(size).toBeCloseTo(sizes.code, 1);
    for (const height of sizes.buttons) expect(height).toBeGreaterThanOrEqual(44);
    await page.goto(url('careersphere'));
    expect(await page.locator('[data-prose] .pp-table').first().evaluate((box) => getComputedStyle(box).backgroundImage)).toContain('radial-gradient');
  });
});

test('no code box scrolls sideways at 1280 x 640 or wider, in any built article', async ({ page }) => {
  for (const viewport of [VIEWPORTS.laptop, VIEWPORTS.wide]) {
    await page.setViewportSize(viewport);
    for (const slug of projectSlugs().all) {
      await page.goto(url(slug), { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => document.fonts.ready);
      const wide = await page.locator('[data-prose] pre').evaluateAll((pres) => pres
        .filter((pre) => pre.scrollWidth > pre.clientWidth)
        .map((pre) => `${pre.scrollWidth - pre.clientWidth}px: ${pre.textContent!.split('\n').reduce((a, b) => (b.length > a.length ? b : a))}`));
      expect(wide, `${slug} at ${viewport.width}`).toEqual([]);
    }
  }
});

test('copy lines: each command is one line, set no smaller than 80% of the code size, and does not scroll', async ({ page }) => {
  for (const viewport of [VIEWPORTS.laptop, VIEWPORTS.wide]) {
    await page.setViewportSize(viewport);
    await page.goto(url('room'), { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    const lines = await page.locator('[data-prose] .copy-line pre').evaluateAll((pres) => {
      const code = parseFloat(getComputedStyle(document.querySelector('[data-prose] pre.astro-code')!).fontSize);
      return pres.map((pre) => ({
        text: pre.textContent!,
        size: parseFloat(getComputedStyle(pre).fontSize),
        ratio: parseFloat(getComputedStyle(pre).fontSize) / code,
        over: pre.scrollWidth - pre.clientWidth,
      }));
    });
    expect(lines.length).toBe(2);
    for (const line of lines) {
      const at = `${line.text.slice(0, 20)}… at ${viewport.width}`;
      expect(line.text, at).not.toContain('\n');
      expect(line.ratio, `${at}: ${line.size}px`).toBeGreaterThanOrEqual(0.8);
      expect(line.over, at).toBeLessThanOrEqual(0);
    }
  }
});

for (const palette of PALETTES) {
  test(`every colour Shiki writes is one of the theme's code colours (${palette})`, async ({ page }) => {
    await usePalette(page, palette);
    await page.setViewportSize(VIEWPORTS.desktop);
    const slugs = withCode();
    expect(slugs.length).toBeGreaterThan(0);
    for (const slug of slugs) {
      await page.goto(url(slug), { waitUntil: 'domcontentloaded' });
      const res = await page.evaluate(() => {
        const sheet = document.querySelector('.pp-sheet')!;
        const probe = document.createElement('i');
        probe.style.transition = 'none';
        sheet.append(probe);
        const read = (name: string) => { probe.style.color = `var(${name})`; return getComputedStyle(probe).color; };
        const kinds = { ink: read('--sheet-ink'), comment: read('--soft-tint'), keyword: read('--code-k'), string: read('--code-s') };
        probe.remove();
        const spans = [...document.querySelectorAll<HTMLElement>('[data-prose] pre.astro-code span[style]')];
        const stray = spans
          .filter((s) => !Object.values(kinds).includes(getComputedStyle(s).color))
          .map((s) => `${s.getAttribute('style')} on "${s.textContent}"`);
        const used = new Set(spans.map((s) => getComputedStyle(s).color));
        const pre = document.querySelector<HTMLElement>('[data-prose] pre.astro-code');
        return { kinds, stray: [...new Set(stray)], used: [...used], ground: pre && getComputedStyle(pre).backgroundColor, tint: (() => { const p = document.createElement('i'); p.style.color = 'var(--tint)'; sheet.append(p); const c = getComputedStyle(p).color; p.remove(); return c; })() };
      });
      expect(res.stray, `${slug}: colours not mapped in article.css`).toEqual([]);
      expect(new Set(Object.values(res.kinds)).size, 'four distinct kinds').toBe(4);
      expect(res.ground, `${slug}: the block's ground is the sheet's tint, not Shiki's`).toBe(res.tint);
    }
  });
}

test('previous and next lead only to listed write-ups, in the listed order @core', async ({ page }) => {
  const { all, listed } = projectSlugs();
  const order = (slug: string) => Number(parseFrontmatter(source(slug)).frontmatter.order);
  const ordered = [...listed].sort((a, b) => order(a) - order(b));
  await page.setViewportSize(VIEWPORTS.desktop);
  for (const slug of all) {
    await page.goto(url(slug), { waitUntil: 'domcontentloaded' });
    const i = ordered.indexOf(slug);
    const want = i < 0 ? [] : [ordered[i - 1], ordered[i + 1]].filter(Boolean).map((s) => `/gallery/projects/${s}`);
    for (const nav of ['.pp-step', '.pp-ends']) {
      const hrefs = await page.locator(`${nav} a[href^="/gallery/projects/"]`).evaluateAll((as) => as.map((a) => a.getAttribute('href')));
      expect(hrefs.filter((h) => h !== '/gallery/projects/').map((h) => h!.replace(/\/$/, '')), `${slug} ${nav}`).toEqual(want);
    }
  }
});

test('a description does not repeat the placing its chip shows', async ({ page }) => {
  for (const slug of ['careersphere', 'room', 'clickstream-engine']) {
    await page.goto(url(slug), { waitUntil: 'domcontentloaded' });
    const { summary, award } = parseFrontmatter(source(slug)).frontmatter as { summary: string; award: string };
    await expect(page.locator('.pp-award .pl')).toHaveText(award.replace(' · ', ', '));
    const shown = (await page.locator('.pp-summary').textContent())!;
    expect(summary.startsWith(shown), slug).toBe(true);
    expect(shown.length, slug).toBeLessThan(summary.length);
    expect(shown, slug).not.toMatch(/placed|won 1st/i);
    // the meta description keeps the whole summary
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', summary);
  }
});

for (const palette of PALETTES) {
  test(`the reading sheet in ${palette}`, async ({ page }) => {
    await usePalette(page, palette);
    await page.setViewportSize(VIEWPORTS.laptop);
    await page.goto(url('room'));
    const look = await page.evaluate(() => {
      const css = (el: Element, p: string) => getComputedStyle(el).getPropertyValue(p);
      const sheet = document.querySelector('.pp-sheet')!;
      const prose = document.querySelector('[data-prose] p')!;
      const term = document.querySelector('[data-prose] .gloss-term')!;
      return { ground: css(sheet, 'background-color'), text: css(prose, 'color'), term: css(term, 'color'), page: css(document.body, 'background-color') };
    });
    if (palette === 'dawn') {
      expect(look.ground).toBe('rgb(250, 248, 244)');
      expect(look.text).toBe('rgb(26, 26, 26)');
    } else {
      expect(look.ground).toBe('rgb(35, 35, 41)'); // --alt
      expect(look.text).toBe('rgb(236, 235, 231)'); // --ink
    }
    // a glossary term's text is the dark ink on its pastel block in both palettes
    expect(look.term).toBe('rgb(26, 26, 26)');
    expect(look.ground).not.toBe(look.page);
  });

  // BQST's signal chains are glossary terms with no colour fill: they keep the sheet's ink (in dusk the idle-term
  // ink once reached them, dark on the dark sheet). The widget spec audits only the mounts, not the article's HTML.
  test(`the BQST signal chains are readable in ${palette}`, async ({ page }) => {
    await usePalette(page, palette);
    await page.setViewportSize(VIEWPORTS.desktop);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(url('bqst'));
    const chain = page.locator('[data-prose] .bqst-chain').first();
    await chain.scrollIntoViewIfNeeded();
    expect(await page.evaluate(contrastAudit, { within: '[data-prose] .bqst-chain' })).toEqual([]);
  });
}

test('a printed write-up is the content alone: no menu bar repeated over the text, no bottom bar, no copy buttons', async ({ page }) => {
  await page.goto(url('room'));
  await page.emulateMedia({ media: 'print' });
  for (const chrome of ['.gl-skip', '.bar', '.sitefoot', '.copy-line-btn']) {
    expect(await page.locator(chrome).first().evaluate((el) => getComputedStyle(el).display), chrome).toBe('none');
  }
  await expect(page.locator('[data-prose] h2').first()).toBeVisible();
});

test('a picture opens large and closes on a key, giving the focus back @core', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);
  await page.goto(url('careersphere'));
  const zoom = page.locator('[data-prose] button.pp-zoom').first();
  await zoom.scrollIntoViewIfNeeded();
  await zoom.click();
  const box = page.locator('.gl-lightbox');
  await expect(box).toHaveClass(/is-visible/);
  await page.keyboard.press('Escape');
  await expect(box).not.toHaveClass(/is-visible/);
  await expect(zoom).toBeFocused();
  // and on a click on its "close" label, which reads as a button
  await zoom.click();
  await expect(box).toHaveClass(/is-visible/);
  await box.locator('.gl-lightbox-hint').click();
  await expect(box).not.toHaveClass(/is-visible/);
});

test('leaving a write-up by the router takes its note and picture box with it', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);
  await page.goto(url('careersphere'));
  await expect(page.locator('#gloss-tooltip')).toHaveCount(1);
  await expect(page.locator('.gl-lightbox')).toHaveCount(1);
  await page.evaluate(() => { (window as unknown as { kept: boolean }).kept = true; });
  const next = page.locator('.pp-step a').last();
  await next.focus();
  await page.keyboard.press('Enter');
  await page.waitForURL(/\/gallery\/projects\/?$/);
  expect(await page.evaluate(() => (window as unknown as { kept?: boolean }).kept), 'same document').toBe(true);
  await expect(page.locator('#gloss-tooltip')).toHaveCount(0);
  await expect(page.locator('.gl-lightbox')).toHaveCount(0);
});

test('a copied command is said through a polite live region, in the gallery\'s lower case', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/gallery/projects/room/');
  const region = page.locator('body > .copy-lines-status[role="status"]');
  await expect(region).toHaveText('');
  await page.locator('.copy-line-btn').first().click();
  await expect(region).toHaveText('copied');
  await expect(page.locator('.copy-line-btn').first()).toHaveAttribute('aria-label', 'copied');
});

test('a glossary term inside a link is not a second tab stop; focusing the link shows its note', async ({ page }) => {
  await page.goto('/gallery/projects/quantlab-systems/');
  const link = page.locator('[data-prose] a:has(.gloss-term)').first();
  const term = link.locator('.gloss-term');
  await expect(term).not.toHaveAttribute('tabindex');
  await link.focus();
  await expect(page.getByRole('tooltip')).toHaveText(await term.getAttribute('data-gloss') ?? '');
  await expect(term).toHaveAttribute('aria-describedby', 'gloss-tooltip');
});

test('a glossary note can be hovered: the pointer moves onto it and it stays; Escape or leaving it hides it', async ({ page }) => {
  await page.setViewportSize(VIEWPORTS.desktop);
  await page.goto(url('careersphere'));
  const term = page.locator('[data-prose] .gloss-term[data-gloss]').first();
  const tip = page.locator('#gloss-tooltip');
  await term.scrollIntoViewIfNeeded();
  const t = (await term.boundingBox())!;
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
  await expect(tip).toHaveClass(/is-visible/);
  // across the gap and onto the note, in small steps
  const n = (await tip.boundingBox())!;
  await page.mouse.move(n.x + n.width / 2, n.y + n.height / 2, { steps: 12 });
  await page.waitForTimeout(500); // longer than the hide's wait (glossary.ts LEAVE_MS)
  await expect(tip).toHaveClass(/is-visible/);
  await page.keyboard.press('Escape');
  await expect(tip).not.toHaveClass(/is-visible/);
  // shown again, then the pointer leaves the note for the page: hidden
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2, { steps: 12 });
  await expect(tip).toHaveClass(/is-visible/);
  await page.mouse.move(n.x + n.width / 2, n.y + n.height / 2, { steps: 12 });
  await page.mouse.move(5, n.y + n.height / 2, { steps: 4 });
  await expect(tip).not.toHaveClass(/is-visible/);
});

test('widget containers: the piano is no tab stop around its keys, and the memo pane carries no stray name', async ({ page }) => {
  await page.goto('/gallery/projects/live-chord-monitor/');
  const piano = page.getByRole('region', { name: /^Playable piano/ });
  await expect(piano).toBeVisible();
  await expect(piano).not.toHaveAttribute('tabindex');
  await page.goto('/gallery/projects/quantlab-analyst/');
  const memo = page.locator('.qla-roster-memo');
  await expect(memo).toHaveAttribute('tabindex', '0'); // the keyboard scrolls it
  await expect(memo).not.toHaveAttribute('aria-label');
});

test('the cover painting while it loads: its paper in its final box, then the painting over it, at every size', async ({ page }) => {
  for (const vp of [PHONE.viewport, VIEWPORTS.desktop]) {
    await page.setViewportSize(vp);
    const held: { continue: () => Promise<void> }[] = [];
    await page.route(/\.(avif|webp)(\?|$)|\/_image/, (route) => { held.push(route); });
    await page.goto(`${url('room')}?v=${vp.width}`, { waitUntil: 'domcontentloaded' });
    const img = page.locator('.pg-pic img[data-art]');
    const box = () => img.evaluate((el) => { const r = el.getBoundingClientRect(); return [r.width, r.height, getComputedStyle(el).opacity, getComputedStyle(el.parentElement!).backgroundColor]; });
    await expect(img).toHaveClass('ph-wait');
    const before = await box();
    expect(before[2]).toBe('0.01');
    expect(before[3], 'the paper under the painting').toMatch(/^rgb\(2[0-9]{2}, /);
    await page.unroute(/\.(avif|webp)(\?|$)|\/_image/);
    for (const r of held) await r.continue().catch(() => {});
    await expect.poll(async () => (await box())[2]).toBe('1');
    // the same box; a derivative's whole-pixel size rounds the master's ratio, so allow a fraction of a pixel
    const after = await box();
    for (const k of [0, 1]) expect(Math.abs((after[k] as number) - (before[k] as number))).toBeLessThan(0.5);
  }
});

// Pictures and widgets while they load (AGENTS.md, "Gallery theme", Paintings): a picture waits in its own box on
// its blurred wash and comes into focus as the paintings do; a widget waits in a hairline box of its own size and
// fades in over it.
test.describe('pictures and widgets while they load', () => {
  test('a picture held back: its box has its final size and the wash; released: it comes into focus, nothing moves', async ({ page }) => {
    const PICS = /\/assets\/images\/projects\//;
    const held: { continue: () => Promise<void> }[] = [];
    await page.route(PICS, (route) => { held.push(route); });
    await page.goto(url('careersphere'), { waitUntil: 'domcontentloaded' });
    const img = page.locator('[data-prose] .pp-ph > img').first();
    await img.scrollIntoViewIfNeeded();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    const state = () => img.evaluate((el: HTMLImageElement) => {
      const box = el.parentElement!;
      const r = el.getBoundingClientRect();
      return { cls: el.className, opacity: getComputedStyle(el).opacity, wash: getComputedStyle(box).backgroundImage, boxCls: box.className, inZoom: !!box.parentElement?.matches('.pp-zoom'), w: r.width, h: r.height, top: r.top + scrollY };
    });
    await expect.poll(async () => (await state()).inZoom, 'the box is inside the button that opens it large').toBe(true);
    const waiting = await state();
    expect(waiting.cls).toContain('ph-wait'); // and the lightbox's img-landscape
    expect(waiting.opacity).toBe('0.01');
    expect(waiting.wash).toMatch(/^url\("data:image\/svg\+xml,.*feGaussianBlur.*feFuncA.*data:image\/webp;base64,/);
    expect(waiting.h / waiting.w, 'the picture\'s own shape (1670 / 3024)').toBeCloseTo(1670 / 3024, 2);
    await page.unroute(PICS);
    for (const r of held) await r.continue().catch(() => {});
    await expect(img).toHaveClass(/\bph-fade\b/);
    await expect.poll(async () => (await state()).boxCls).toContain('ph-done');
    const shown = await state();
    expect(shown.opacity).toBe('1');
    for (const k of ['w', 'h', 'top'] as const) expect(Math.abs(shown[k] - waiting[k]), k).toBeLessThan(0.5);
  });

  test('a widget waits in a hairline box of its own size and fades in over it; with reduced motion it simply appears', async ({ page }) => {
    await page.route(/\/_astro\/.*\.js$/, async (route) => { await new Promise((r) => setTimeout(r, 600)); await route.continue(); });
    await page.goto(url('mle-agent'), { waitUntil: 'domcontentloaded' });
    const mount = page.locator('[data-prose] #mle-replay');
    const empty = await mount.evaluate((el) => ({ n: el.childElementCount, h: el.getBoundingClientRect().height, frame: getComputedStyle(el, '::after').borderTopStyle }));
    expect(empty.n).toBe(0);
    expect(empty.h, 'its space is held').toBeGreaterThan(300);
    expect(empty.frame).toBe('solid');
    await expect(mount).toHaveClass(/pp-w-in/);
    await expect(mount).not.toHaveClass(/pp-w-in/);
    expect(await mount.evaluate((el) => getComputedStyle(el, '::after').content), 'the box is gone once it has arrived').toBe('none');

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(url('mle-agent'), { waitUntil: 'domcontentloaded' });
    await expect.poll(() => mount.evaluate((el) => el.childElementCount)).toBeGreaterThan(0);
    expect(await mount.getAttribute('class'), 'never faded').toBeNull();
  });
});
