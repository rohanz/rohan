#!/usr/bin/env node
// Writes src/data/gallery-widget-reserve.json: the space each gallery write-up widget takes, held for it while its
// mount is still empty, so the page does not grow when the widget arrives (AGENTS.md, "Gallery theme", widgets).
// Each write-up inlines the rules for its own mounts (pages/gallery/projects/[slug].astro), a few hundred bytes,
// rather than every page loading all of them in its stylesheet (3 KB gzipped, measured 230ms later first paint
// on a slow 3G line).
//
// A widget's height follows the window: gallery's column is fluid (it grows with the window on desktop and is the
// phone's width less its margins below), and the widgets' sheets change their layout at widths of the window. So
// one height per mount, as classic and transit reserve, does not fit. This loads every write-up with a mount at
// many window widths, either side of each breakpoint the gallery and widget sheets use (BREAKS), measures each
// mount filled (its height, its margins), and writes each as a piecewise-linear function of the window's width
// in CSS (100vw): the first measured value plus a clamped ramp per segment, so between two measured widths the
// reservation is the straight line through them, and across a breakpoint a step 1px wide. Segments a straight
// line fits within TOLERANCE are merged. Below 700px it measures as a phone (touch, so the controls are 44px
// tall); a tablet's touch screen from 700px is reserved a little short, by its taller controls.
//
// Manual, against a build served locally:  npm run build && npx astro preview --port 4471
//                                          node tools/gallery-widget-reserve.mjs http://localhost:4471
// Run it again after changing a widget, the write-up's column, or a family's gallery sheet; e2e/gallery-widgets.spec.ts
// ("nothing grows when the widgets arrive") fails until it is.
import { chromium } from '@playwright/test';
import { writeFileSync, readdirSync, readFileSync } from 'node:fs';

const BASE = process.argv[2];
if (!BASE) { console.error('usage: node tools/gallery-widget-reserve.mjs <base URL of a local build>'); process.exit(1); }
const OUT = 'src/data/gallery-widget-reserve.json';
// the widths of the window the gallery and widget sheets (and the widget scripts) change at
const BREAKS = [400, 480, 520, 560, 600, 640, 680, 700, 720, 768, 1101, 1240, 2000];
// every 10px on a phone, with the common phones' own widths, and every 40px to 2000, then wider apart: a line of
// a widget's text wraps at widths no straight line can follow, most often where the column is narrow
const PHONES = [360, 375, 390, 393, 412, 414, 428, 430];
const WIDTHS = [...new Set([...Array.from({ length: 38 }, (_, i) => 320 + i * 10), ...PHONES,
  ...Array.from({ length: 33 }, (_, i) => 700 + i * 40), 2080, 2240, 2400, 2560,
  ...BREAKS.flatMap((b) => [b - 1, b, b + 1])])].sort((a, b) => a - b);
const TOLERANCE = 4; // px a merged segment may be off at a measured width

// the write-ups whose Markdown has an empty <div id> (a widget mount)
const SLUGS = readdirSync('src/content/projects').filter((f) => f.endsWith('.md'))
  .filter((f) => /<div id="[^"]+"[^>]*><\/div>/.test(readFileSync(`src/content/projects/${f}`, 'utf8')))
  .map((f) => f.slice(0, -3)).sort();

const browser = await chromium.launch({ args: ['--mute-audio'] });
/** @type {Record<string, {slug: string, pts: {w: number, h: number, mt: number, mb: number}[]}>} */
const mounts = {};
async function measure(w) {
  const phone = w < 700 ? { isMobile: true, hasTouch: true, deviceScaleFactor: 3 } : {};
  const ctx = await browser.newContext({ viewport: { width: w, height: w >= 1101 ? 900 : 844 }, reducedMotion: 'reduce', ...phone });
  for (const slug of SLUGS) {
    const page = await ctx.newPage();
    const url = `${BASE}/gallery/projects/${slug}/`;
    const served = await (await page.request.get(url)).text();
    await page.goto(url, { waitUntil: 'load' });
    // the mounts: empty in the served page
    const ids = await page.evaluate((html) => [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('[data-prose] > div[id]:empty')].map((d) => d.id), served);
    // each scrolled to, as a reader comes to it (some families draw only near the window), then all filled,
    // fonts in, and the heights still for half a second
    for (const id of ids) await page.locator(`#${id}`).scrollIntoViewIfNeeded();
    await page.waitForFunction(async (ids) => {
      await document.fonts.ready;
      const read = () => ids.map((id) => document.getElementById(id)?.getBoundingClientRect().height ?? 0).join();
      if (ids.some((id) => !document.getElementById(id)?.children.length)) return false;
      const a = read(); await new Promise((r) => setTimeout(r, 500)); return a === read();
    }, ids, { timeout: 30000, polling: 200 });
    const got = await page.evaluate((ids) => ids.map((id) => {
      const el = document.getElementById(id); const cs = getComputedStyle(el); const r = el.getBoundingClientRect();
      return { id, h: r.height, mt: parseFloat(cs.marginTop), mb: parseFloat(cs.marginBottom) };
    }), ids);
    for (const g of got) (mounts[g.id] ??= { slug, pts: [] }).pts.push({ w, h: +g.h.toFixed(2), mt: g.mt, mb: g.mb });
    await page.close();
  }
  await ctx.close();
}
// three windows at a time: more, on a busy machine, measured some widgets before they had settled
for (let i = 0; i < WIDTHS.length; i += 3) await Promise.all(WIDTHS.slice(i, i + 3).map(measure));
await browser.close();

const px = (n) => `${+n.toFixed(2)}px`;
/** Piecewise-linear f(window width) through the points, merged where a line fits. */
function ramp(pts, key) {
  const p = [...pts].sort((a, b) => a.w - b.w);
  const keep = [p[0]];
  let i = 0;
  while (i < p.length - 1) {
    let j = i + 1;
    // extend the segment from p[i] as far as every point between stays within TOLERANCE of the line
    while (j + 1 < p.length && p.slice(i + 1, j + 1).every((q) => {
      const t = (q.w - p[i].w) / (p[j + 1].w - p[i].w);
      return Math.abs(p[i][key] + t * (p[j + 1][key] - p[i][key]) - q[key]) <= TOLERANCE;
    })) j++;
    keep.push(p[j]); i = j;
  }
  let css = px(keep[0][key]);
  for (let k = 1; k < keep.length; k++) {
    const d = keep[k].w - keep[k - 1].w, rise = keep[k][key] - keep[k - 1][key];
    if (Math.abs(rise) < 0.01) continue;
    css += ` + ${+(rise / d).toFixed(4)}*clamp(0px,100vw - ${keep[k - 1].w}px,${d}px)`;
  }
  return css.includes('+') ? `calc(${css})` : css;
}

// id -> the declarations for its empty mount (two decimals: a hundredth of a pixel is plenty)
const out = Object.fromEntries(Object.entries(mounts).sort(([a], [b]) => a.localeCompare(b)).map(([id, { pts }]) =>
  [id, `min-height:${ramp(pts, 'h')};margin-top:${ramp(pts, 'mt')};margin-bottom:${ramp(pts, 'mb')}`]));
writeFileSync(OUT, `${JSON.stringify(out, null, 1)}\n`);
writeFileSync('/dev/stderr', `${Object.keys(mounts).length} mounts in ${SLUGS.length} write-ups -> ${OUT}\n`);
