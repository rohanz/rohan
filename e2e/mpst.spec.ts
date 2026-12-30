// The MPST write-up's widgets (src/lib/visuals/mpst/): two tanh demos that read back what they drew through
// data attributes, and the signal-flow drawing, one row where the column holds it and the tall drawing on a phone.
// Every mount being filled in every theme is routes.spec.ts's; gallery's look is gallery-widgets.spec.ts's.
import { test, expect, type Page } from '@playwright/test';
import { PHONE } from './gallery-helpers';

async function open(page: Page, url = '/projects/mpst/') {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(url);
  return errors;
}

test('whole mix squashes the high note at the bass peaks; per band keeps it steady', async ({ page }) => {
  const errors = await open(page);
  const why = page.locator('#mpst-why-bands .mpst-why');
  await why.scrollIntoViewIfNeeded();
  await why.locator('input[type=range]').fill('18');
  await expect.poll(async () => Number(await why.getAttribute('data-squash'))).toBeLessThan(0.4);
  await expect(why.locator('.bqst-os-note')).toContainText('squashes the high note');
  await why.locator('button[data-value="bands"]').click();
  await expect.poll(async () => Number(await why.getAttribute('data-squash'))).toBeGreaterThan(0.95);
  await expect(why.locator('.bqst-os-note')).toContainText('on its own');
  // Less drive, less squashing in whole mix.
  await why.locator('button[data-value="whole"]').click();
  await why.locator('input[type=range]').fill('0');
  await expect.poll(async () => Number(await why.getAttribute('data-squash'))).toBeGreaterThan(0.8);
  expect(errors).toEqual([]);
});

test('mix scales only what is added; the original never changes', async ({ page }) => {
  const errors = await open(page);
  const par = page.locator('#mpst-parallel .mpst-parallel');
  await par.scrollIntoViewIfNeeded();
  const slider = par.locator('input[type=range]');
  const originalSum = await par.getAttribute('data-original-sum');
  await slider.fill('0');
  await expect(par).toHaveAttribute('data-added-peak', '0.0000');
  await expect(par).toHaveAttribute('data-output-moved', '0.0000');
  await expect(par.locator('.bqst-os-note')).toContainText('the original, exactly');
  await slider.fill('50');
  const half = Number(await par.getAttribute('data-added-peak'));
  await slider.fill('100');
  const full = Number(await par.getAttribute('data-added-peak'));
  expect(half).toBeGreaterThan(0.05);
  expect(full).toBeCloseTo(2 * half, 3);
  await expect(par).toHaveAttribute('data-original-sum', originalSum!);
  expect(errors).toEqual([]);
});

// The flow's row is 724 units wide: below 600px of column its 11px labels would shrink past reading, so the tall
// drawing is shown instead (a container query, as the columns differ by theme).
for (const url of ['/projects/mpst/', '/transit/projects/mpst/', '/gallery/projects/mpst/']) {
  test(`the signal flow is one row on a laptop and fits its column: ${url}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 640 });
    await open(page, url);
    const flow = page.locator('#mpst-flow .mpst-flow');
    await expect(flow.locator('.mpst-flow-wide')).toBeVisible();
    await expect(flow.locator('.mpst-flow-tall')).toBeHidden();
    const [box, column] = await flow.evaluate((f) => [f.getBoundingClientRect().width, f.parentElement!.parentElement!.getBoundingClientRect().width]);
    expect(box).toBeLessThanOrEqual(column + 1);
  });
}

for (const url of ['/projects/mpst/', '/gallery/projects/mpst/']) {
  test(`on a phone the signal flow is the tall drawing: ${url}`, async ({ browser }) => {
    const context = await browser.newContext({ ...PHONE, viewport: { width: 390, height: 844 } });
    const page = await context.newPage();
    await open(page, url);
    const flow = page.locator('#mpst-flow .mpst-flow');
    await expect(flow.locator('.mpst-flow-tall')).toBeVisible();
    await expect(flow.locator('.mpst-flow-wide')).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await context.close();
  });
}
