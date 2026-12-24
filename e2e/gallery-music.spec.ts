// The gallery music page (pages/gallery/music.astro, scripts/gallery/music.ts, music-draw.ts, styles/gallery/
// music.css): keys and the player following its <audio> elements, a stop per song, a painting per song, the
// drawings passing between resting and live, reduced motion, nothing fetched for a waveform at rest, both
// palettes, the three checked sizes. Muted (playwright.config.ts). Headless Chromium scrolls a wheel event at
// once and whole, so what a real trackpad does between its events is the browser's and is not checked here.
import { test, expect, type Page } from '@playwright/test';
import { PHONE, VIEWPORTS, usePalette } from './gallery-helpers';

const URL = '/gallery/music/';
const { defaultBrowserType: _webkit, ...phone } = PHONE; // the device's own engine is WebKit; this suite runs Chromium

const current = (page: Page) => page.evaluate(() => [...document.querySelectorAll('[data-go]')].findIndex((b) => b.getAttribute('aria-current') === 'true'));
const pressed = (page: Page) => page.locator('[data-play]').getAttribute('aria-pressed');
/** Waits for the page to rest on a stop with that song current. */
async function at(page: Page, i: number, what: string) {
  await page.waitForFunction((i) => scrollY === i * innerHeight && document.querySelector(`[data-go][data-i="${i}"]`)!.getAttribute('aria-current') === 'true', i, { timeout: 4000 }).catch(() => {});
  await page.waitForTimeout(250); // and stays
  const got = await page.evaluate(() => ({ song: [...document.querySelectorAll('[data-go]')].findIndex((b) => b.getAttribute('aria-current') === 'true'), stop: scrollY / innerHeight }));
  expect(got, what).toEqual({ song: i, stop: i });
}
const wheel = async (page: Page, dy: number) => { await page.mouse.move(900, 450); await page.mouse.wheel(0, dy); };
async function open(page: Page) {
  await page.goto(URL);
  await page.locator('.mu.is-ready').waitFor();
  await page.waitForTimeout(300);
}
/** Every drawing as it is now, by name. */
const shots = (page: Page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLCanvasElement>('canvas[data-viz]')].map((c) => [c.dataset.viz, c.toDataURL()])));
const differ = (a: Record<string, string>, b: Record<string, string>, kinds: string[]) => kinds.filter((k) => a[k] !== b[k]);
const ALL = ['wave', 'hist', 'freq', 'stereo', 'level', 'vu'], BUT_HIST = ALL.filter((k) => k !== 'hist'); // the waveform rests where the song was paused
/** The spectrum is given a constant signal, so its live picture is one picture and "between" can be told. */
/** The songs' output gains (music.ts, player()): the gain made just after each media element source. */
const gains = (page: Page) => page.addInitScript(() => {
  const A = AudioContext.prototype as any, B = BaseAudioContext.prototype as any, source = A.createMediaElementSource, gain = B.createGain;
  let next = false; (window as any).__gains = [];
  A.createMediaElementSource = function (...a: any[]) { next = true; return source.apply(this, a); };
  B.createGain = function (...a: any[]) { const g = gain.apply(this, a); if (next) { next = false; (window as any).__gains.push(g); } return g; };
});
const steady = (page: Page) => page.addInitScript(() => { AnalyserNode.prototype.getFloatFrequencyData = function (out: Float32Array) { out.fill(-45); }; });

test.describe('gallery music, side by side', () => {
  test.use({ viewport: VIEWPORTS.desktop });

  test('the drawings are unseen until first drawn, then fade in', async ({ page }) => {
    // the script held back: the panel is there, its canvases are not shown
    let release!: () => void;
    const held = new Promise<void>((r) => { release = r; });
    await page.route(/\/_astro\/.*\.js$/, async (route) => { await held; await route.continue(); });
    await page.goto('/gallery/music', { waitUntil: 'commit' });
    const scopes = page.locator('.m-scopes');
    await expect(scopes).toBeVisible();
    const seen = () => page.evaluate(() => [...document.querySelectorAll('.m-scopes canvas')].map((c) => getComputedStyle(c).opacity));
    expect(new Set(await seen()), 'before the script: not shown').toEqual(new Set(['0']));
    release();
    await expect(scopes).toHaveClass(/is-drawn/);
    expect(await page.evaluate(() => document.querySelector('.m-scopes canvas')!.getAnimations().length), 'a fade, not a jump').toBe(1);
    await expect.poll(async () => new Set(await seen())).toEqual(new Set(['1']));
  });

  test('at rest: six drawings, no snippet fetched, the first song shown @core', async ({ page }) => {
    const fetched: string[] = [];
    page.on('request', (r) => fetched.push(r.url()));
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await open(page);
    expect(fetched.filter((u) => /\.(mp3|wav|ogg|m4a)(\?|$)/.test(u)), 'nothing is fetched for a waveform or a meter at rest').toEqual([]);
    expect(await page.locator('audio[data-i]').count()).toBe(4);
    // every drawing has ink at rest (the stored moment), including the waveform
    const inked = await page.evaluate(() => [...document.querySelectorAll<HTMLCanvasElement>('canvas[data-viz]')].map((c) => {
      const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
      let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k] > 8) n++;
      return [c.dataset.viz, n] as const;
    }));
    for (const [kind, n] of inked) expect(n, `${kind} is drawn at rest`).toBeGreaterThan(200);
    expect(await current(page)).toBe(0);
    expect(errors).toEqual([]);
  });

  test('each song\'s details are named by its title in the list', async ({ page }) => {
    await open(page);
    // only the song shown is in the accessibility tree (the others are inert)
    for (const i of [0, 2]) {
      const go = page.locator(`[data-go][data-i="${i}"]`);
      await go.click();
      // the name is the title's text; Chromium applies the list's text-transform to it, so compare without case
      const title = (await go.textContent())!.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      await expect(page.locator(`.m-song[data-i="${i}"]`)).toHaveAccessibleName(new RegExp(`^${title}$`, 'i'));
    }
  });

  test('focus in the details of a song that leaves goes to the song now shown, and Tab goes on into it', async ({ page }) => {
    await open(page);
    await page.locator('.m-song[data-i="0"] .m-pill').first().focus();
    await page.keyboard.press('PageDown');
    await at(page, 1, 'PageDown from a song\'s link');
    // not dropped to the page: the next song's details have it, and Tab reaches their links
    expect(await page.evaluate(() => document.activeElement?.closest('.m-song')?.getAttribute('data-i'))).toBe('1');
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('.m-song')?.getAttribute('data-i'))).toBe('1');
  });

  test('while a preview plays the page asks for media playback (iOS silent switch), and gives it back on pause', async ({ page }) => {
    // Chromium has no Audio Session API: a stand-in records what the page sets. Whether an iPhone then plays
    // through the switch is not checked here.
    await page.addInitScript(() => { Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } }); });
    await open(page);
    const type = () => page.evaluate(() => (navigator as any).audioSession.type);
    expect(await type()).toBe('auto');
    await page.locator('[data-play]').click();
    expect(await type()).toBe('playback');
    await page.locator('[data-play]').click();
    expect(await pressed(page)).toBe('false');
    expect(await type()).toBe('auto');
  });

  test('the focus handoff waits for the song\'s own visibility, not a transition that bubbles from inside it', async ({ page }) => {
    await open(page);
    // the moment song 1 is made current, a link inside it ends a transition of its own
    await page.evaluate(() => {
      const song = document.querySelector('.m-song[data-i="1"]')!;
      new MutationObserver((_, obs) => {
        if (song.getAttribute('data-at') !== '0') return;
        obs.disconnect();
        song.querySelector('.m-pill')!.dispatchEvent(new TransitionEvent('transitionend', { bubbles: true, propertyName: 'opacity' }));
      }).observe(song, { attributes: true, attributeFilter: ['data-at'] });
    });
    await page.locator('.m-song[data-i="0"] .m-pill').first().focus();
    await page.keyboard.press('PageDown');
    await at(page, 1, 'PageDown from a song\'s link');
    expect(await page.evaluate(() => document.activeElement?.closest('.m-song')?.getAttribute('data-i'))).toBe('1');
  });

  test('keys, cover change, the player following its element, a late play, the live region, the analytics', async ({ page }) => {
    await page.addInitScript(() => {
      // every drawing clears its canvas first: a count that rises is the loop running
      (window as any).__draws = 0;
      const clear = CanvasRenderingContext2D.prototype.clearRect;
      CanvasRenderingContext2D.prototype.clearRect = function (...a) { (window as any).__draws++; return clear.apply(this, a); };
    });
    await open(page);
    const drawing = async () => { await page.waitForTimeout(150); const a = await page.evaluate(() => (window as any).__draws); await page.waitForTimeout(250); return (await page.evaluate(() => (window as any).__draws)) > a + 6; };
    const audio = (i: number) => `document.querySelectorAll('audio[data-i]')[${i}]`;

    await page.locator('[data-go]').first().focus();
    await page.keyboard.press('ArrowDown');
    expect(await current(page)).toBe(1);
    expect(await page.evaluate(() => (document.activeElement as HTMLElement).dataset.i)).toBe('1');
    await expect(page.locator('.m-say')).toHaveText(/don.t want me/i);

    // the cover change, frame by frame: at least one cover fully opaque in every frame
    const least = await page.evaluate(() => new Promise<number>((done) => {
      let least = 9; const until = performance.now() + 700;
      const frame = () => {
        least = Math.min(least, [...document.querySelectorAll('.m-cover')].filter((c) => { const cs = getComputedStyle(c); return cs.visibility === 'visible' && Number(cs.opacity) === 1; }).length);
        if (performance.now() < until) requestAnimationFrame(frame); else done(least);
      };
      (document.querySelector('[data-go][data-i="3"]') as HTMLElement).click();
      requestAnimationFrame(frame);
    }));
    expect(least).toBeGreaterThanOrEqual(1);
    expect(await page.evaluate(() => [...document.querySelectorAll('.m-cover')].map((c) => getComputedStyle(c).visibility === 'visible').join())).toBe('false,false,false,true');

    const seek = page.locator('input.m-progress');
    await expect(seek).toBeDisabled();
    await page.locator('[data-play]').click();
    await page.waitForFunction(() => !(document.querySelector('input.m-progress') as HTMLInputElement).disabled && document.querySelector('[data-play]')!.getAttribute('aria-pressed') === 'true');
    expect(await seek.getAttribute('aria-valuetext')).toMatch(/ of /);
    // a toggle keeps its name; only aria-pressed says it is playing
    expect(await page.locator('[data-play]').getAttribute('aria-label')).toBe('Play preview');
    // the element is in the document and the site's analytics marked its first play
    expect(await page.evaluate(`${audio(3)}.isConnected && ${audio(3)}.dataset.gcCounted`)).toBe('1');

    await page.evaluate(`${audio(3)}.pause()`); // a pause that did not come from the page's button
    await expect.poll(() => pressed(page)).toBe('false');
    expect(await drawing(), 'paused from outside, the loop stops').toBe(false);
    await page.evaluate(`${audio(3)}.play()`); // and a resume that did not
    await expect.poll(() => pressed(page)).toBe('true');
    expect(await drawing(), 'resumed from outside, the drawings move').toBe(true);

    // reduced motion turned on while playing: the drawings hold still, the song plays on; and back
    await page.emulateMedia({ reducedMotion: 'reduce' }); await page.waitForTimeout(100);
    expect(await drawing()).toBe(false);
    expect(await page.evaluate(`${audio(3)}.paused`)).toBe(false);
    await page.emulateMedia({ reducedMotion: 'no-preference' }); await page.waitForTimeout(100);
    expect(await drawing()).toBe(true);

    // a song resumed from outside that is not the one shown becomes the one shown
    await page.locator('[data-play]').click();
    await page.locator('[data-go][data-i="0"]').click();
    await page.evaluate(`${audio(3)}.play()`);
    await expect.poll(() => pressed(page)).toBe('true');
    await expect.poll(() => current(page)).toBe(3);

    // two songs chosen in one go while one plays: the one playing stops, neither chosen starts
    await page.evaluate(() => { (document.querySelector('[data-go][data-i="0"]') as HTMLElement).click(); (document.querySelector('[data-go][data-i="1"]') as HTMLElement).click(); });
    await page.waitForTimeout(700);
    const quick = await page.evaluate(() => ({ sounding: [...document.querySelectorAll('audio')].filter((a) => !a.paused).map((a) => (a as HTMLElement).dataset.i), pressed: document.querySelector('[data-play]')!.getAttribute('aria-pressed') }));
    expect(quick).toEqual({ sounding: [], pressed: 'false' });
    expect(await current(page)).toBe(1);
    expect(await drawing(), 'back at rest, the loop stops').toBe(false);
    await page.locator('[data-play]').click();
    await expect.poll(() => pressed(page)).toBe('true');

    // leaving the page stops the song and the loop
    await page.locator('.bar nav a[href$="/about/"], .bar nav a[href$="/about"]').first().click();
    await page.waitForURL(/\/gallery\/about\/?$/);
    expect(await page.evaluate(() => document.querySelectorAll('audio').length)).toBe(0);
    const n = await page.evaluate(() => (window as any).__draws);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => (window as any).__draws), 'no frame loop left behind').toBe(n);
  });

  test('a stop per song: one gesture one song, the ends, titles glide, a scroll stops what plays once at rest', async ({ page, browserName }) => {
    // Known engine difference (AGENTS.md, gallery "WebKit"): a single wheel event and End snap differently there.
    test.fail(browserName === 'webkit', 'WebKit snaps a single wheel event and End differently (scroll-snap-stop: always)');
    await gains(page);
    await page.addInitScript(() => {
      (window as any).__started = [];
      document.addEventListener('play', (e) => (window as any).__started.push((e.target as HTMLElement).dataset.i), true);
    });
    await open(page);
    const panels = () => page.evaluate(() => ['.m-index', '.m-frame', '.m-art', '.m-scopes', '.bar', '.sitefoot'].map((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(); }).join(' | '));
    // (rounded: the last block's arrival can still be ending, a hundredth of a pixel up, when WebKit is first measured)
    const before = await panels();
    expect(await page.evaluate(() => document.documentElement.scrollHeight === 4 * innerHeight && scrollY === 0)).toBe(true);
    await wheel(page, 500);
    await at(page, 1, 'a scroll of more than half a stop');
    expect(await page.evaluate(() => ['.m-cover.is-in', '.m-paint.is-in', '.m-song[data-at="0"]'].every((s) => [...document.querySelectorAll<HTMLElement>(s)].map((el) => el.dataset.i).join() === '1'))).toBe(true);
    expect(await panels(), 'the panels and bars stay put while the page scrolls under them').toBe(before);
    await wheel(page, 800);
    await at(page, 2, 'a scroll of most of a stop');
    await wheel(page, 100);
    await at(page, 2, 'one small notch is pulled back by the snap');
    await page.keyboard.press('PageDown');
    await at(page, 3, 'Page Down');
    await wheel(page, 500); await page.keyboard.press('ArrowDown');
    await at(page, 3, 'down at the last song');
    await wheel(page, -500);
    await at(page, 2, 'a scroll up');
    await page.keyboard.press('PageUp');
    await at(page, 1, 'Page Up');
    await page.keyboard.press('ArrowUp');
    await at(page, 0, 'up arrow');
    await wheel(page, -500); await page.keyboard.press('PageUp');
    await at(page, 0, 'up at the first song');

    // a title: its song at once, the stops between never shown, the page glides to its stop
    await page.evaluate(() => { (window as any).__seen = []; new MutationObserver((list) => { for (const m of list) if ((m.target as Element).getAttribute('aria-current') === 'true') (window as any).__seen.push((m.target as HTMLElement).dataset.i); }).observe(document.querySelector('.m-list')!, { subtree: true, attributeFilter: ['aria-current'] }); });
    await page.locator('[data-go][data-i="3"]').click();
    expect(await current(page)).toBe(3);
    await at(page, 3, 'a click on the last title');
    expect(await page.evaluate(() => (window as any).__seen.join())).toBe('3');
    await page.keyboard.press('ArrowUp');
    await at(page, 2, 'up in the list of titles');
    await page.locator('[data-go][data-i="0"]').click();
    await at(page, 0, 'a click on the first title');

    // playing: space plays without scrolling; End passes two songs and none is started: the first stops at rest
    const paused = () => page.evaluate(() => [...document.querySelectorAll('audio')].map((a) => a.paused).join());
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.keyboard.press(' ');
    await expect.poll(() => pressed(page)).toBe('true');
    await at(page, 0, 'space plays and does not scroll');
    await page.waitForFunction(() => document.querySelectorAll('audio')[0].currentTime > 0.2);
    await page.keyboard.press('End');
    await at(page, 3, 'End while a song plays');
    await expect.poll(paused).toBe('true,true,true,true');
    expect(await pressed(page)).toBe('false');
    expect(await page.evaluate(() => (window as any).__started), 'only the first was ever started').toEqual(['0']);
    // a small scroll the snap pulls back leaves a song playing, at full level once back
    await page.keyboard.press(' ');
    await expect.poll(paused).toBe('true,true,true,false');
    await wheel(page, -100);
    await at(page, 3, 'a notch up, pulled back');
    await page.waitForTimeout(400);
    expect(await paused()).toBe('true,true,true,false');
    expect(await page.evaluate(() => (window as any).__gains.map((g: GainNode) => g.gain.value >= 0.99)), 'every song at full level').toEqual([true, true]);
    await wheel(page, -500);
    await at(page, 2, 'a scroll up while a song plays');
    await expect.poll(paused).toBe('true,true,true,true');
  });

  test('a scroll to the next song stops the one playing before it rests and leaves the next one paused at its start', async ({ page }) => {
    await open(page);
    await page.locator('[data-play]').click();
    await page.waitForFunction(() => document.querySelectorAll('audio')[0].currentTime > 0.3);
    // when the button goes back to play, the page is still on its way to the next stop
    const stoppedAt = page.evaluate(() => new Promise<number>((done) => new MutationObserver(() => done(scrollY / innerHeight)).observe(document.querySelector('[data-play]')!, { attributeFilter: ['aria-pressed'] })));
    await wheel(page, 500);
    expect(await stoppedAt, 'stopped before the scroll comes to rest').toBeLessThan(0.99);
    await at(page, 1, 'a scroll while a song plays');
    // the first fades out (FADE, 150ms) and goes back to its start; the second was never started
    await page.waitForFunction(() => document.querySelectorAll('audio')[0].paused);
    const after = await page.evaluate(() => { const [a, b] = document.querySelectorAll('audio'); return { a: [a.paused, a.currentTime], b: [b.paused, b.currentTime] }; });
    expect(after).toEqual({ a: [true, 0], b: [true, 0] });
    expect(await page.locator('[data-play]').getAttribute('aria-label')).toBe('Play preview');
    expect(await pressed(page)).toBe('false');
    expect(await page.evaluate(() => (document.querySelector('input.m-progress') as HTMLInputElement).disabled), 'the next song shows its start').toBe(true);
    // play then starts the song shown
    await page.locator('[data-play]').click();
    await page.waitForFunction(() => document.querySelectorAll('audio')[1].currentTime > 0.2);
    expect(await page.evaluate(() => document.querySelectorAll('audio')[0].paused)).toBe(true);
  });

  test('a title chosen while a song plays stops it at once; play during the glide plays the chosen song', async ({ page }) => {
    await open(page);
    await page.locator('[data-play]').click();
    await page.waitForFunction(() => document.querySelectorAll('audio')[0].currentTime > 0.3);
    await page.locator('[data-go][data-i="2"]').click();
    expect(await pressed(page), 'the button at once, not after the glide').toBe('false');
    await page.waitForFunction(() => document.querySelectorAll('audio')[0].paused); // the 150ms fade
    expect(await page.evaluate(() => scrollY < 2 * innerHeight), 'still gliding').toBe(true);
    expect(await page.evaluate(() => { const a = document.querySelectorAll('audio'); return [a[0].currentTime, a[2].paused, a[2].currentTime]; })).toEqual([0, true, 0]);
    await page.locator('[data-play]').click();
    await at(page, 2, 'the glide to the chosen song');
    await page.waitForFunction(() => document.querySelectorAll('audio')[2].currentTime > 0.2);
    expect(await page.evaluate(() => [...document.querySelectorAll('audio')].map((a) => a.paused).join())).toBe('true,true,false,true');
  });

  test('a snippet that failed to load plays at the next press once it can', async ({ page }) => {
    let down = true; // the server away for the first press (a restart, a dropped connection)
    await page.route('**/*.mp3', (r) => (down ? r.abort('connectionrefused') : r.continue()));
    await open(page);
    await page.locator('[data-play]').click();
    await page.waitForFunction(() => document.querySelector('audio')!.error !== null);
    await expect.poll(() => pressed(page)).toBe('false');
    // said in words beside the player and through the polite live region
    await expect(page.locator('.m-fail')).toBeVisible();
    await expect(page.locator('.m-fail')).toHaveText("couldn't load this preview. try again.");
    await expect(page.locator('.m-say[aria-live="polite"]')).toHaveText("couldn't load this preview. try again.");
    down = false;
    await page.locator('[data-play]').click();
    await expect(page.locator('.m-fail')).toBeHidden();
    await page.waitForFunction(() => document.querySelector('audio')!.currentTime > 0.3, null, { timeout: 5000 });
    expect(await pressed(page)).toBe('true');
  });

  test('a second choice while the page still glides to the first is kept', async ({ page }) => {
    await open(page);
    await page.locator('[data-play]').click();
    await expect.poll(() => pressed(page)).toBe('true');
    // two Down presses, the second while the glide to song 1 is under way (scroll-snap-stop stops that second
    // glide at song 1's stop, and the page used to take song 1 back)
    await page.locator('[data-go][data-i="0"]').focus();
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(() => scrollY > innerHeight * 0.3);
    await page.keyboard.press('ArrowDown');
    await at(page, 2, 'two quick presses of Down');
    await page.waitForTimeout(400);
    // a change of song stops the one playing and starts none
    expect(await page.evaluate(() => [...document.querySelectorAll('audio')].map((a) => a.paused).join())).toBe('true,true,true,true');
    expect(await pressed(page)).toBe('false');
    // the same with the mouse: a title, then another before the page arrives
    await page.locator('[data-go][data-i="0"]').click();
    await at(page, 0, 'back to the first title');
    await page.locator('[data-go][data-i="1"]').click();
    await page.waitForFunction(() => scrollY > innerHeight * 0.3);
    await page.locator('[data-go][data-i="3"]').click();
    await at(page, 3, 'a second title clicked during the glide');
  });

  test('reduced motion: the same stops, a chosen title at once, the drawings stay on the resting picture', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await steady(page);
    await open(page);
    await wheel(page, 500);
    await at(page, 1, 'reduced motion, a scroll');
    await page.locator('[data-go][data-i="3"]').click();
    expect(await page.evaluate(() => scrollY === 3 * innerHeight)).toBe(true);
    await at(page, 3, 'reduced motion, a click on a title');
    const rest = await shots(page);
    await page.locator('[data-play]').click();
    await expect.poll(() => pressed(page)).toBe('true');
    await page.waitForFunction(() => document.querySelectorAll('audio')[3].currentTime > 0.3);
    expect(differ(await shots(page), rest, BUT_HIST), 'playing, the drawings stay on the resting picture').toEqual([]);
    await page.locator('[data-play]').click();
    expect(differ(await shots(page), rest, BUT_HIST)).toEqual([]);
  });

  test('the meters: through pictures between, back exactly to rest, the stereo trail', async ({ page }) => {
    await steady(page);
    await open(page);
    const inked = () => page.evaluate(() => { const c = document.querySelector<HTMLCanvasElement>('canvas[data-viz="stereo"]')!, copy = Object.assign(document.createElement('canvas'), { width: c.width, height: c.height }).getContext('2d', { willReadFrequently: true })!; copy.drawImage(c, 0, 0); const d = copy.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k] > 8) n++; return n; });
    await page.locator('[data-go][data-i="2"]').click(); // a snippet that is loud from its start
    await page.waitForTimeout(900);
    const rest = await shots(page), restInk = await inked();
    // play: every frame of the spectrum for a second and a half
    const frames = await page.evaluate(() => new Promise<[number, string][]>((done) => {
      const c = document.querySelector<HTMLCanvasElement>('canvas[data-viz="freq"]')!, out: [number, string][] = [], t0 = performance.now();
      (document.querySelector('[data-play]') as HTMLElement).click();
      const tick = () => { const t = performance.now() - t0; out.push([t, c.toDataURL()]); if (t < 1500) requestAnimationFrame(tick); else done(out); };
      requestAnimationFrame(tick);
    }));
    const live = frames.at(-1)![1], began = frames.findIndex(([, f]) => f !== rest.freq), arrived = frames.findIndex(([, f]) => f === live);
    expect(began, 'the spectrum leaves its resting picture').toBeGreaterThan(0);
    expect(arrived).toBeGreaterThan(began);
    const mid = frames.find(([t]) => t >= frames[began][0] + 60)!, took = frames[arrived][0] - frames[began][0], between = new Set(frames.slice(began, arrived).map(([, f]) => f)).size;
    expect(mid[1] !== rest.freq && mid[1] !== live, '60ms into the change: neither rest nor live').toBe(true);
    expect(between, 'pictures between the two').toBeGreaterThanOrEqual(3);
    expect(took).toBeGreaterThan(120);
    expect(took).toBeLessThan(500);
    expect(frames.slice(arrived).every(([, f]) => f === live), 'then stays live (the stand-in signal is constant)').toBe(true);
    // the trail: more ink than one frame of dots can leave (rest: one frame's dots with the ring and axes)
    expect(await inked()).toBeGreaterThan(1.5 * restInk);
    // pause: still on its way back at once, exactly the resting picture about a second later, and still
    await page.locator('[data-play]').click();
    await page.waitForTimeout(100);
    expect((await shots(page)).freq).not.toBe(rest.freq);
    await page.waitForTimeout(900);
    const paused = await shots(page);
    expect(differ(paused, rest, BUT_HIST), 'a second after pausing: the resting picture').toEqual([]);
    await page.waitForTimeout(300);
    expect(differ(await shots(page), paused, ALL), 'and nothing is still being drawn').toEqual([]);
  });

  test('a frame costs little', async ({ page }) => {
    // every animation-frame callback timed: while a song plays, the page's loop (read, mix, draw all six) is them
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      (window as any).__frames = [];
      window.requestAnimationFrame = (fn) => raf((t) => { const t0 = performance.now(); fn(t); (window as any).__frames.push(performance.now() - t0); });
    });
    await open(page);
    await page.locator('[data-go][data-i="2"]').click();
    await at(page, 2, 'the title\'s stop'); // Playwright's click scrolls its target into view, which would cut the glide short
    await page.locator('[data-play]').click();
    // polled by timer: Playwright's default polling is itself an animation-frame callback
    await page.waitForFunction(() => document.querySelectorAll('audio')[2].currentTime > 0.5, null, { polling: 100 });
    // The best of up to three 2 s windows: a loop that costs too much is slow in every window, while other work on
    // the machine (another suite running) slows a frame's wall time in some and not others. The budget is unchanged.
    let best = Infinity;
    for (let tries = 0; tries < 3 && best >= 4; tries++) {
      await page.evaluate(() => { (window as any).__frames = []; });
      await page.waitForTimeout(2000);
      const ms: number[] = (await page.evaluate(() => (window as any).__frames)).sort((a: number, b: number) => a - b);
      const q = (p: number) => ms[Math.floor(ms.length * p)];
      console.log(`gallery music, 1440x900: a frame of all six drawings, median ${q(0.5).toFixed(2)}ms, 95th centile ${q(0.95).toFixed(2)}ms (${ms.length} frames)`);
      expect(ms.length).toBeGreaterThan(30);
      best = Math.min(best, q(0.5));
    }
    expect(best).toBeLessThan(4);
  });
});

// In dusk only: the palettes change colours only (styles/gallery/tokens.css), never where a painting sits.
test.describe('gallery music, paintings at every size', () => {
  for (const [name, size] of [['laptop', VIEWPORTS.laptop], ['wide', VIEWPORTS.wide], ['phone', null]] as const) {
    test(name, async ({ browser }) => {
      const context = await browser.newContext(size ? { viewport: size } : phone);
      const page = await context.newPage();
      await usePalette(page, 'dusk');
      await open(page);
      expect(await page.evaluate(() => document.documentElement.dataset.palette)).toBe('dusk');
      const showing = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.m-paint')].filter((f) => getComputedStyle(f).visibility === 'visible')
        .map((f) => { const img = f.querySelector('img')!; return { i: Number(f.dataset.i), art: img.dataset.art, loaded: img.complete && img.naturalWidth > 0, title: f.querySelector('figcaption')!.textContent }; }));
      const boxes = () => page.evaluate(() => ['.m-art', '.m-frame', '.m-index', '.m-scopes'].map((s) => { const r = document.querySelector(s)!.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); }).join(' | '));
      if (!size) await page.locator('.m-art').scrollIntoViewIfNeeded();
      await page.waitForFunction(() => { const img = document.querySelector<HTMLImageElement>('.m-paint[data-i="0"] img')!; return img.complete && img.naturalWidth > 0; });
      const first = await showing();
      expect(first).toHaveLength(1);
      expect(first[0]).toMatchObject({ i: 0, art: 'song-loose-ends', loaded: true });
      expect(await page.evaluate(() => { const art = document.querySelector('.m-art')!.getBoundingClientRect(); return Math.abs(art.width / art.height - 0.8) < 0.01 && [...document.querySelectorAll('.m-paint')].every((f) => { const r = f.getBoundingClientRect(); return Math.abs(r.width - art.width) < 1 && Math.abs(r.height - art.height) < 1; }); }), 'every painting fills the 4:5 card').toBe(true);
      // nothing sideways, nothing cut off in the left panel
      expect(await page.evaluate(() => { const ix = document.querySelector('.m-index')!; return { over: ix.scrollHeight - ix.clientHeight <= 1, sideways: document.documentElement.scrollWidth - innerWidth <= 0 }; })).toEqual({ over: true, sideways: true });
      const placed = await boxes();
      const arts = ['song-loose-ends', 'song-dont-want-me', 'song-call-me-back', 'song-where-have-u-been'];
      for (const i of [1, 2, 3, 0]) {
        const least = await page.evaluate((i) => new Promise<number>((done) => {
          let least = 9; const until = performance.now() + 600;
          const frame = () => {
            least = Math.min(least, [...document.querySelectorAll('.m-paint')].filter((f) => { const cs = getComputedStyle(f); return cs.visibility === 'visible' && Number(cs.opacity) === 1; }).length);
            if (performance.now() < until) requestAnimationFrame(frame); else done(least);
          };
          (document.querySelector(`[data-go][data-i="${i}"]`) as HTMLElement).click();
          requestAnimationFrame(frame);
        }), i);
        const got = await showing();
        expect(least, `song ${i}: the card is never empty`).toBeGreaterThanOrEqual(1);
        expect(got).toHaveLength(1);
        expect(got[0]).toMatchObject({ i, art: arts[i], loaded: true });
        expect(got[0].title!.length).toBeGreaterThan(2);
        if (size) expect(await boxes(), `song ${i}: nothing moved`).toBe(placed); // stacked, a title does not scroll either, but the phone's own toolbar can
      }
      await context.close();
    });
  }

  test('reduced motion: the painting changes at once, with no fade', async ({ browser }) => {
    const context = await browser.newContext({ viewport: VIEWPORTS.laptop, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await open(page);
    await page.locator('[data-go][data-i="2"]').click();
    await page.waitForFunction(() => document.querySelector('.m-paint[data-i="2"]')!.classList.contains('is-in'));
    const calm = await page.evaluate(() => ({ fades: document.querySelector('.m-art')!.getAnimations({ subtree: true }).filter((a) => (a.effect as KeyframeEffect).getKeyframes().some((k) => 'opacity' in k)).length, seen: [...document.querySelectorAll<HTMLElement>('.m-paint.is-in')].map((f) => f.dataset.i).join() }));
    expect(calm).toEqual({ fades: 0, seen: '2' });
    await context.close();
  });
});

test('gallery music, stacked on a phone: no stops, no snap, a title does not scroll the page @core', async ({ browser }) => {
  const context = await browser.newContext(phone);
  const page = await context.newPage();
  await open(page);
  const tall = await page.evaluate(() => ({ track: document.querySelector<HTMLElement>('.m-track')!.offsetHeight, snap: getComputedStyle(document.documentElement).scrollSnapType, sticky: getComputedStyle(document.querySelector('.mu')!).position }));
  expect(tall.track).toBe(0);
  expect(tall.snap).toBe('none');
  expect(tall.sticky).not.toBe('sticky');
  await page.locator('[data-go][data-i="2"]').click();
  await page.waitForTimeout(400);
  expect(await current(page)).toBe(2);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await context.close();
});

test('gallery music, stacked from 700px wide: the titles beside the cover over the painting, the drawings across both', async ({ browser }) => {
  for (const viewport of [{ width: 768, height: 1024 }, { width: 844, height: 390 }]) {
    const context = await browser.newContext({ viewport, isMobile: true, hasTouch: true });
    const page = await context.newPage();
    await open(page);
    const r = await page.evaluate(() => Object.fromEntries(['.mu', '.m-index', '.m-frame', '.m-art', '.m-scopes'].map((s) => {
      const b = document.querySelector(s)!.getBoundingClientRect(); return [s, { l: b.left, r: b.right, t: b.top, b: b.bottom, w: b.width }];
    })));
    const what = `${viewport.width}x${viewport.height}`;
    expect(r['.m-frame'].l, `${what}: the cover is beside the titles`).toBeGreaterThan(r['.m-index'].r);
    expect(r['.m-art'].t, `${what}: the painting is under the cover`).toBeGreaterThan(r['.m-frame'].b);
    expect(Math.abs(r['.m-art'].l - r['.m-frame'].l), `${what}: the cover and the painting share a column`).toBeLessThan(1);
    expect(Math.abs(r['.m-index'].b - r['.m-art'].b), `${what}: the titles' panel is as tall as that column`).toBeLessThan(1);
    expect(r['.m-scopes'].t, `${what}: the drawings come after both`).toBeGreaterThan(r['.m-art'].b);
    expect(r['.m-scopes'].r - r['.m-scopes'].l, `${what}: the drawings run across both columns`).toBeCloseTo(r['.m-art'].r - r['.m-index'].l, 0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await context.close();
  }
});

test('gallery music, on a phone: the links and the progress line reach 44px for a finger', async ({ browser }) => {
  const context = await browser.newContext(phone);
  const page = await context.newPage();
  await open(page);
  const reach = await page.evaluate(() => {
    const song = document.querySelector('.m-song[data-at="0"]')!;
    const pills = [...song.querySelectorAll<HTMLElement>('.m-pill')].map((a) => {
      const b = a.getBoundingClientRect(), x = b.left + b.width / 2;
      // the reach: what a touch 6px over and under the drawn pill lands on
      return [b.top - 6, b.bottom + 6].every((y) => document.elementFromPoint(x, y)?.closest('.m-pill') === a);
    });
    return { pills, progress: document.querySelector<HTMLElement>('.m-progress')!.getBoundingClientRect().height };
  });
  expect(reach.pills).toEqual([true, true, true]);
  expect(reach.progress).toBeGreaterThanOrEqual(44);
  await context.close();
});

test('gallery music, on a phone: a tapped title stops the song playing and waits, paused @core', async ({ browser }) => {
  const context = await browser.newContext(phone);
  const page = await context.newPage();
  await open(page);
  await page.locator('[data-play]').tap();
  await page.waitForFunction(() => document.querySelectorAll('audio')[0].currentTime > 0.3);
  await page.locator('[data-go][data-i="1"]').tap();
  await page.waitForFunction(() => document.querySelectorAll('audio')[0].paused);
  expect(await current(page)).toBe(1);
  expect(await pressed(page)).toBe('false');
  expect(await page.evaluate(() => { const a = document.querySelectorAll('audio'); return [a[0].currentTime, a[1].paused, a[1].currentTime]; })).toEqual([0, true, 0]);
  await context.close();
});

test('a hovered pill on the music page fills with dark ink and its words are white', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/gallery/music/');
  const pill = page.locator('.m-pill:visible').first();
  await pill.hover();
  await expect(pill).toHaveCSS('color', 'rgb(255, 255, 255)');
  const [r, g, b] = (await pill.evaluate((el) => getComputedStyle(el).backgroundColor)).match(/\d+/g)!.map(Number);
  expect(Math.max(r, g, b), 'the fill is dark').toBeLessThan(90);
});

test('the cover held back: its square has the wash, edge to edge; released: it comes into focus @core', async ({ page }) => {
  const COVERS = /\/assets\/images\/[a-z]+\.webp/;
  const held: { continue: () => Promise<void> }[] = [];
  await page.route(COVERS, (route) => { held.push(route); });
  await page.setViewportSize(VIEWPORTS.laptop);
  await page.goto(URL, { waitUntil: 'domcontentloaded' });
  await expect.poll(() => held.length).toBeGreaterThan(0);
  await page.waitForTimeout(400); // held long enough to be seen waiting: one quicker than 100ms is not faded
  const cover = page.locator('.m-cover.is-in');
  const state = () => cover.evaluate((box) => {
    const img = box.querySelector('img')!;
    return { cls: img.className, opacity: getComputedStyle(img).opacity, wash: getComputedStyle(box).backgroundImage, boxCls: box.className };
  });
  const waiting = await state();
  expect(waiting.cls).toBe('ph-wait');
  // an opaque cover keeps its square edges: the blur's alpha is set back to 1 (art.ts samplePreview, hard)
  expect(waiting.wash).toMatch(/^url\("data:image\/svg\+xml,.*feGaussianBlur.*feFuncA/);
  await page.unroute(COVERS);
  for (const r of held) await r.continue().catch(() => {});
  await expect(cover.locator('img')).toHaveClass('ph-fade');
  await expect.poll(async () => (await state()).boxCls).toContain('ph-done');
  expect((await state()).opacity).toBe('1');
});
