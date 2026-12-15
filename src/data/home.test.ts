// The classic home page's content (home.ts) against the content files: every
// card must open a listed project that has a drawing and a short name, because
// the page links it, draws it and titles it without checking again.
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';

import { HOME_SECTIONS } from './home';
import { cardTextFor } from '../lib/swiss/card-text';
import { HOME_LINES } from '../lib/swiss/home-lines';

const rows = HOME_SECTIONS.flatMap((section) => section.rows);

describe('home page content', () => {
  it('names each project once', () => {
    const slugs = rows.map((row) => row.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it.each(rows)('$slug is a listed project with a drawing and a card name', ({ slug }) => {
    const file = `src/content/projects/${slug}.md`;
    expect(existsSync(file)).toBe(true);
    expect(readFileSync(file, 'utf8')).not.toMatch(/^unlisted:\s*true\s*$/m);
    expect(existsSync(`src/drawings/swiss/${slug}.svg`)).toBe(true);
    expect(cardTextFor(slug)).toBeTruthy();
  });

  it('keeps the site voice: lowercase, no em dashes', () => {
    for (const text of [...HOME_SECTIONS.map((section) => section.statement), ...rows.map((row) => row.text)]) {
      expect(text).toBe(text.toLowerCase());
      expect(text).not.toContain('\u2014');
    }
  });

  it('has a line motif for the hero and for every section', () => {
    for (const slot of ['hero', ...HOME_SECTIONS.map((section) => section.id)] as const) {
      expect(HOME_LINES[slot].shapes.length).toBeGreaterThan(0);
    }
    // Only the hero figure continues outward as its disc grows.
    expect(HOME_LINES.hero.more?.length).toBeGreaterThan(0);
  });
});
