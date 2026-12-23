import { test, expect } from '@playwright/test';

test('transit Quantlab roster memo pane resizes by drag and keyboard', async ({ page }) => {
  await page.goto('/transit/projects/quantlab-analyst', { waitUntil: 'networkidle' });

  const roster = page.locator('#qla-roster-visual');
  const memo = roster.locator('.qla-roster-memo');
  const grip = roster.getByRole('separator', { name: /resize the memo pane/i });
  await expect(grip).toBeVisible();
  await grip.scrollIntoViewIfNeeded();

  const before = await memo.evaluate((el) => el.getBoundingClientRect().height);
  const box = await grip.boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2 + 96, { steps: 8 });
  await page.mouse.up();

  const afterDrag = await memo.evaluate((el) => el.getBoundingClientRect().height);
  expect(afterDrag).toBeGreaterThanOrEqual(before + 80);

  await grip.focus();
  await page.keyboard.press('ArrowUp');
  const afterKey = await memo.evaluate((el) => el.getBoundingClientRect().height);
  expect(Math.round(afterDrag - afterKey)).toBe(40);
  await expect(grip).toHaveAttribute('aria-valuenow', String(Math.round(afterKey)));
});

for (const theme of ['', '/transit', '/gallery']) {
  test(`${theme || 'classic'} BQST charts grow back after a narrow viewport`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${theme}/projects/bqst`);
    const canvases = page.locator('.bqst-visual-canvas');
    await expect(canvases).toHaveCount(5);
    const widths = () => canvases.evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
    await expect.poll(async () => (await widths()).every((width) => width > 350)).toBe(true);
    const wide = await widths();
    // At 700px the classic TOC disappears: the 72ch desktop article can be
    // only 91px wider on Linux. Use a phone width for the >100px shrink check.
    await page.setViewportSize({ width: 390, height: 900 });
    await expect.poll(async () => (await widths())[0]).toBeLessThan(wide[0] - 100);
    // Canvas sizing rounds to whole CSS pixels; max-width can clip that last
    // fraction back to the cell. Every chart must still fill its current cell.
    await expect.poll(() => canvases.evaluateAll((els) => els.every((el) =>
      Math.abs(el.getBoundingClientRect().width - el.parentElement!.getBoundingClientRect().width) <= 0.5,
    ))).toBe(true);
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(widths).toEqual(wide);
  });
}

for (const theme of ['', '/gallery']) test(`${theme || 'classic'} BQST fetches its WAVs only on a press of play, then plays and switches versions`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const wavRequests: string[] = [];
  page.on('request', (request) => { if (/\.wav(?:\?|$)/.test(request.url())) wavRequests.push(request.url()); });
  await page.goto(`${theme}/projects/bqst`, { waitUntil: 'networkidle' });
  const demo = page.locator('#bqst-audio-demo');
  const play = demo.locator('.bqst-audio-play');
  await expect(play).toBeAttached();
  expect(wavRequests).toEqual([]);
  await demo.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  expect(wavRequests, 'nothing fetched on approach').toEqual([]);
  // the takes are held back until they are fetched: the press shows the wait on the button
  await page.route('**/assets/audio/bqst/*.wav', async (route) => { await new Promise((r) => setTimeout(r, 400)); await route.continue(); });
  await play.click();
  await expect(play).toHaveAttribute('aria-busy', 'true');
  await expect(play).toHaveText('…');
  await expect.poll(() => wavRequests.length).toBe(4);
  expect(wavRequests.map((url) => new URL(url).pathname).sort()).toEqual([
    '/assets/audio/bqst/drums-bloom.wav', '/assets/audio/bqst/drums-bqst.wav', '/assets/audio/bqst/drums-clean.wav', '/assets/audio/bqst/drums-grit.wav',
  ]);
  const toggle = demo.locator('.bqst-audio-toggle button');
  await expect(toggle).toHaveText(['clean', 'cream', 'grit', 'bloom']);
  // All four on one row beside the play button, inside the demo at phone width.
  const boxes = await Promise.all([play, ...await toggle.all()].map(async (el) => (await el.boundingBox())!));
  const demoBox = (await demo.boundingBox())!;
  for (const box of boxes) {
    expect(Math.abs(box.y + box.height / 2 - (boxes[0].y + boxes[0].height / 2))).toBeLessThan(2);
    expect(box.x + box.width).toBeLessThanOrEqual(demoBox.x + demoBox.width);
  }
  const meta = demo.locator('.bqst-lab-meta');
  await expect(meta).toHaveText('2.1 kHz +2.2 dB · 116 Hz +1.7 dB · Cream Drive 9.7 dB');
  const meters = demo.locator('.bqst-audio-meters');
  await expect(meters).toHaveClass(/is-bypassed/);
  await expect(play).toHaveAttribute('aria-pressed', 'true');
  await expect(play).not.toHaveAttribute('aria-busy');
  const head = demo.locator('.bqst-audio-head');
  const before = await head.evaluate((el) => getComputedStyle(el).transform);
  await expect.poll(() => head.evaluate((el) => getComputedStyle(el).transform)).not.toBe(before);
  for (const [name, mode, drive] of [['cream', 'Cream', '9.7'], ['grit', 'Grit', '11.5'], ['bloom', 'Bloom', '10.0']]) {
    await demo.getByRole('button', { name, exact: true }).click();
    await expect(demo.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(demo.locator('.bqst-audio-toggle [aria-pressed="true"]')).toHaveCount(1);
    await expect(meta).toHaveText(`2.1 kHz +2.2 dB · 116 Hz +1.7 dB · ${mode} Drive ${drive} dB`);
    await expect(meters).not.toHaveClass(/is-bypassed/);
    await expect(play).toHaveAttribute('aria-pressed', 'true');
  }
  await demo.getByRole('button', { name: 'clean', exact: true }).click();
  await expect(demo.getByRole('button', { name: 'clean', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(meters).toHaveClass(/is-bypassed/);
  await expect(meta).toHaveText('2.1 kHz +2.2 dB · 116 Hz +1.7 dB · Bloom Drive 10.0 dB');
  await play.click();
  await expect(play).toHaveAttribute('aria-pressed', 'false');
});

for (const theme of ['', '/gallery']) test(`${theme || 'classic'} piano letter shortcuts play while the piano is on screen, without focus`, async ({ page }) => {
  await page.goto(`${theme}/projects/live-chord-monitor`);
  const piano = page.getByRole('region', { name: /^Playable piano/ });
  await piano.scrollIntoViewIfNeeded();
  await expect(piano).not.toBeFocused();
  // The visibility observer reports asynchronously after the scroll, so retry
  // the press until it has caught up.
  await expect(async () => {
    await page.keyboard.up('KeyA');
    await page.keyboard.down('KeyA');
    await expect(piano.locator('.active')).toHaveCount(1, { timeout: 500 });
  }).toPass({ timeout: 8_000 });
  await page.keyboard.up('KeyA');
  await expect(piano.locator('.active')).toHaveCount(0);
  const key = piano.locator('.lcm-key').first();
  await key.dispatchEvent('pointerdown', { pointerId: 1 });
  await expect(key).toHaveClass(/active/);
  await page.locator('body').dispatchEvent('pointerup', { pointerId: 1 });
  await expect(piano.locator('.active')).toHaveCount(0);
});

test('transit music follows external media pause/error', async ({ page }) => {
  await page.goto('/transit/music');
  const buttons = page.locator('#platform-ui [data-play]');
  await expect(buttons.first()).toBeVisible();
  await buttons.first().click();
  await expect(buttons.first()).toHaveAttribute('aria-pressed', 'true');
  await page.locator('audio').evaluate((audio: HTMLAudioElement) => audio.pause());
  await expect(buttons.first()).toHaveAttribute('aria-pressed', 'false');
  await buttons.nth(1).click();
  await expect(buttons.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(buttons.first()).toHaveAttribute('aria-pressed', 'false');
  await page.route('**/*.mp3', (route) => route.abort());
  await page.locator('audio').evaluate((audio: HTMLAudioElement) => audio.load());
  await expect(buttons.nth(1)).toHaveAttribute('aria-pressed', 'false');
});

for (const theme of ['classic', 'transit']) {
  test(`${theme} detaches persistent audio before swapping and reattaches on entry`, async ({ page }) => {
    const route = theme === 'classic' ? '/music' : '/transit/music';
    const playSelector = theme === 'classic' ? '.sw-play' : '#platform-ui [data-play]';
    await page.goto(route);
    await page.locator(playSelector).first().click();
    await expect(page.locator(playSelector).first()).toHaveAttribute('aria-pressed', 'true');
    const audio = await page.$('audio');
    expect(audio).not.toBeNull();
    // A real ClientRouter navigation retains this JS handle, so we can check
    // that the persistent element no longer points at the outgoing body.
    await page.evaluate(() => {
      const link = document.createElement('a');
      link.href = '/projects/bqst';
      link.textContent = 'audio lifecycle test navigation';
      document.body.appendChild(link);
      link.click();
    });
    await expect(page).toHaveURL(/\/projects\/bqst\/?$/);
    await expect.poll(() => audio!.evaluate((el) => el.parentNode === null)).toBe(true);
    expect(await audio!.evaluate((el) => el.paused)).toBe(true);
    if (theme === 'transit') {
      expect(await audio!.evaluate((el) => [el.onplaying, el.onpause, el.onended, el.onerror].every((handler) => handler === null))).toBe(true);
    }
    await page.goBack();
    await expect(page.locator(playSelector).first()).toBeVisible();
    await expect.poll(() => audio!.evaluate((el) => el.parentNode === document.body)).toBe(true);
    await page.locator(playSelector).first().click();
    await expect(page.locator(playSelector).first()).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => audio!.evaluate((el) => !el.paused && el.currentTime > 0)).toBe(true);
  });
}

// gallery's article is `[data-prose]`, not `.article`
for (const [theme, article] of [['', '.article'], ['/gallery', '[data-prose]']]) test(`${theme || 'classic'} late web fonts redraw mounted charts without resetting their controls`, async ({ page }) => {
  for (const route of ['/projects/bqst', '/projects/quantlab-research', '/projects/quantlab-agentic', '/projects/quantlab-systems'].map((r) => theme + r)) {
    await page.goto(route, { waitUntil: 'networkidle' });
    await expect(page.locator(`${article} canvas`).first()).toBeAttached();
    // BQST paints a chart only once it comes near the window, and gallery's article starts below the first screen
    await page.locator(`${article} canvas`).first().scrollIntoViewIfNeeded();
    if (route.endsWith('/bqst')) {
      await page.locator('.bqst-knob-stage').first().focus();
      await page.keyboard.press('ArrowUp');
      await expect(page.locator('.bqst-knob-stage').first()).toHaveAttribute('aria-valuenow', '0.5');
    }
    const result = await page.evaluate(async (article) => {
      await document.fonts.ready;
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      // Count actual canvas label paints following a late font-load event.
      // The original renderer is restored even if the assertion later fails.
      const original = CanvasRenderingContext2D.prototype.fillText;
      let paints = 0;
      CanvasRenderingContext2D.prototype.fillText = function (...args: Parameters<typeof original>) {
        if (this.canvas.closest(article)) paints++;
        original.apply(this, args);
      };
      try {
        document.fonts.dispatchEvent(new Event('loadingdone'));
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        return paints;
      } finally {
        CanvasRenderingContext2D.prototype.fillText = original;
      }
    }, article);
    expect(result, route).toBeGreaterThan(0);
    if (route.endsWith('/bqst')) {
      await expect(page.locator('.bqst-knob-stage').first()).toHaveAttribute('aria-valuenow', '0.5');
    }
  }
});

for (const theme of ['', '/transit', '/gallery']) {
  test(`${theme || 'classic'} agentic episodes show every call, answer and score immediately`, async ({ page }) => {
    const data = await (await page.request.get('/assets/data/agentic-analyst-data.json')).json();
    await page.goto(`${theme}/projects/quantlab-agentic`);
    const widget = page.locator('#qla2-episode');
    await expect(widget.getByRole('button')).toHaveCount(data.episodes.length);
    for (const episode of data.episodes) {
      const choice = widget.getByRole('button', { name: episode.label, exact: true });
      await choice.focus();
      await page.keyboard.press('Enter');
      await expect(choice).toBeFocused();
      await expect(choice).toHaveAttribute('aria-pressed', 'true');
      await expect(widget.locator('.qla2-question')).toHaveText(episode.question);
      const calls = widget.locator('.qla2-step');
      await expect(calls).toHaveCount(episode.steps.length);
      for (const [i, step] of episode.steps.entries()) {
        await expect(calls.nth(i)).toBeVisible();
        await expect(calls.nth(i)).toContainText(step.what);
        await expect(calls.nth(i)).toContainText(step.found);
      }
      await expect(widget.locator('.qla2-final')).toHaveText(episode.answer);
      await expect(widget.locator('.qla2-verdict')).toHaveText(episode.verdict.pass ? 'verified' : 'wrong answer');
      await expect(widget.locator('.qla2-reward-row')).toHaveCount(4);
      await expect(widget.locator('.qla2-reward .qla2-zone-label')).toContainText(`${episode.verdict.total.toFixed(2)} / 1`);
      const values = ['answer', 'validity', 'efficiency', 'grounding'].map((key, i) => {
        const weight = i === 0 ? .7 : .1;
        return `${(episode.verdict.components[key] * weight).toFixed(2)} / ${weight.toFixed(2)}`;
      });
      await expect(widget.locator('.qla2-reward-points')).toHaveText(values);
    }
    await expect(widget.locator('.qla2-outcome')).toHaveClass(/is-fail/);
    await expect(widget.locator('.qla2-step.is-error')).toHaveCount(1);
    await expect(widget.locator('[title], .qla2-step-controls, .qla2-system')).toHaveCount(0);
    const tool = widget.locator('.gloss-term').first();
    await tool.scrollIntoViewIfNeeded();
    await tool.focus();
    await expect(page.getByRole('tooltip')).toBeVisible();
    await expect(page.getByRole('tooltip')).toHaveText(await tool.getAttribute('data-gloss') ?? '');
    await expect(tool).toHaveAttribute('aria-describedby', 'gloss-tooltip');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('tooltip')).toBeHidden();
  });
}

test.describe('agentic episode on touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('calls wrap and dynamic glossary terms toggle by tap', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/projects/quantlab-agentic');
    const widget = page.locator('#qla2-episode');
    for (const label of ['simple lookup', 'multi-step', 'memory trap', 'point in time', 'failure run']) {
      await widget.getByRole('button', { name: label, exact: true }).tap();
      expect(await widget.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      const tool = widget.locator('.gloss-term').first();
      await tool.scrollIntoViewIfNeeded();
      await tool.tap();
      await expect(page.getByRole('tooltip')).toBeVisible();
      await tool.tap();
      await expect(page.getByRole('tooltip')).toBeHidden();
      await expect(widget.locator('.qla2-final')).toBeVisible();
      await expect(widget.locator('.qla2-reward-row')).toHaveCount(4);
    }
  });
});

for (const [theme, width] of [['', 390], ['', 1440], ['/transit', 1440]] as const) {
  test(`${theme || 'classic'} agentic episode reserves its initial height at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    let release!: () => void;
    const ready = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/assets/data/agentic-analyst-data.json', async (route) => {
      await ready;
      await route.continue();
    });
    await page.goto(`${theme}/projects/quantlab-agentic`, { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts.ready);
    const mount = page.locator('#qla2-episode');
    const height = () => mount.evaluate((el) => el.getBoundingClientRect().height);
    const before = await height();
    release();
    await expect(mount.locator('.qla2-final')).toBeAttached();
    expect(Math.abs(await height() - before)).toBeLessThanOrEqual(1);
  });
}

// The clickstream timeline takes a pointer to place an event; the minute field and the event buttons are the
// same two actions from the keyboard.
for (const [theme, width] of [['', 1280], ['', 390], ['/gallery', 1280], ['/gallery', 390]] as const) {
  test(`${theme || 'classic'} clickstream timeline adds and removes events from the keyboard at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`${theme}/projects/clickstream-engine`);
    const widget = page.locator('#ss-bins');
    await widget.scrollIntoViewIfNeeded();
    const events = widget.locator('.ss-ev');
    await widget.getByRole('button', { name: 'clear', exact: true }).click();
    await expect(events).toHaveCount(0);

    const minute = widget.getByLabel('or add one at minute');
    for (const value of ['10', '25', '70']) {
      await minute.fill(value);
      await minute.press('Enter');
    }
    await expect(events).toHaveCount(3);
    await expect(widget.locator('.ss-panel')).toContainText('2 sessions');
    // An entry outside the four hours adds nothing.
    await minute.fill('999');
    await minute.press('Enter');
    await expect(events).toHaveCount(3);

    // Removing from the keyboard keeps the focus on the timeline, then hands it to the field when none are left.
    await events.first().focus();
    await page.keyboard.press('Enter');
    await expect(events).toHaveCount(2);
    await expect(events.first()).toBeFocused();
    await page.keyboard.press(' ');
    await page.keyboard.press('Enter');
    await expect(events).toHaveCount(0);
    await expect(minute).toBeFocused();

    // The row fits the card and its controls are finger-sized.
    for (const control of [minute, widget.getByRole('button', { name: 'add', exact: true })]) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });
}

// The soundfeel article's widgets put pixels on every canvas on load, without a press. Audio output cannot be
// asserted; what is checked is the drawing and the readouts: a strike redraws (no two hits are alike), switching an
// ingredient off redraws the sum, and the fold's three stages read in the order the article says.
for (const theme of ['', '/gallery']) test(`${theme || 'classic'} soundfeel widgets: canvases painted, a strike and a layer switch redraw, fold stages read in order`, async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.goto(`${theme}/projects/soundfeel`);
  const sum = page.locator('#snd-strike .snd-plot canvas');
  const canvases = page.locator('#snd-strike canvas, #snd-fold canvas');
  // The detent: one row per ingredient (six), then the sum.
  await expect(page.locator('#snd-strike .snd-layer canvas')).toHaveCount(6);
  // Something is drawn on every canvas: some pixel is not fully transparent.
  await expect.poll(() => canvases.evaluateAll((els) => els.every((c) => {
    const canvas = c as HTMLCanvasElement;
    const data = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
    return data.some((v, i) => i % 4 === 3 && v > 0);
  }))).toBe(true);

  const picture = () => sum.evaluate((c) => (c as HTMLCanvasElement).toDataURL());
  const strike = page.locator('#snd-strike').getByRole('button', { name: 'strike', exact: true });
  await strike.click();
  const first = await picture();
  await strike.click();
  const second = await picture();
  expect(second).not.toBe(first);

  const toggle = page.locator('#snd-strike .snd-toggle').nth(1);
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  expect(await picture()).not.toBe(second);

  const fold = page.locator('#snd-fold');
  const readout = fold.locator('.snd-readout');
  // The share of the peak heard in the first 5 ms: struck is well up, reversed starts near nothing, the pluck
  // brings it back part of the way.
  const share = async (stage: string) => {
    const button = fold.getByRole('button', { name: stage, exact: true });
    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    return Number((await readout.textContent())!.match(/(\d+)%/)![1]);
  };
  const struck = await share('struck');
  const reversed = await share('reversed');
  const plucked = await share('with the pluck');
  expect(reversed).toBeLessThan(10);
  expect(plucked).toBeGreaterThan(reversed + 10);
  expect(struck).toBeGreaterThan(plucked);

  expect(errors).toEqual([]);
});

for (const [theme, words] of [['', "Couldn't load the audio. Try again."], ['/gallery', "couldn't load the audio. try again."]]) {
  test(`${theme || 'classic'} BQST says so, in words and to a screen reader, when its takes fail to load`, async ({ page }) => {
    await page.route('**/assets/audio/bqst/**', (route) => route.abort());
    await page.goto(`${theme}/projects/bqst/`);
    const demo = page.locator('#bqst-audio-demo');
    const status = demo.locator('.bqst-audio-status[role="status"]');
    await expect(status).toHaveText('');
    await demo.locator('.bqst-audio-play').click();
    await expect(status).toHaveText(words);
    await expect(status).toBeVisible();
    await expect(demo.locator('.bqst-audio-play')).not.toHaveAttribute('aria-busy');
  });
}

test('classic: a copied command is said through a polite live region, in its sentence case', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/projects/room/');
  const region = page.locator('body > .copy-lines-status[role="status"]');
  await page.locator('.copy-line-btn').first().click();
  await expect(region).toHaveText('Copied');
});
