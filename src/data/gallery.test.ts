// Gallery theme data against the content files: every project the site publishes has a painting,
// a painting title, a category and a card line; anything unknown falls back instead of failing.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';

import { HOME_SECTIONS } from './home';
import { SONGS } from './music';
import {
  CARD_LINES,
  ELSEWHERE,
  PAINTING_TITLES,
  cardLine,
  categoryOf,
  paintingOf,
  plateOf,
  songPainting,
} from './gallery';
import { ART_NAMES, paperOf } from '../lib/gallery/art';

const dir = 'src/content/projects';
const projects = readdirSync(dir)
  .filter((f) => f.endsWith('.md'))
  .map((f) => ({ slug: f.slice(0, -3), unlisted: /^unlisted:\s*true\s*$/m.test(readFileSync(`${dir}/${f}`, 'utf8')) }));
const listed = projects.filter((p) => !p.unlisted);

describe('gallery data', () => {
  it.each(listed)('$slug has a painting, a title, a category and a card line', ({ slug }) => {
    const painting = paintingOf(slug);
    expect(painting).toBe(slug);
    expect(ART_NAMES).toContain(painting);
    expect(PAINTING_TITLES[slug]).toBeTruthy();
    expect(plateOf(painting)).toMatch(/^“.+”$/);
    expect(categoryOf(slug)).toBeTruthy();
    expect(cardLine(slug, '')).not.toBe('');
  });

  // categoryOf falls back to 'systems', so a project nobody placed would be filed there silently.
  it.each(listed)('$slug has a category chosen for it: a home section, or ELSEWHERE', ({ slug }) => {
    const home = HOME_SECTIONS.some((s) => s.rows.some((r) => r.slug === slug));
    expect(home || slug in ELSEWHERE).toBe(true);
    expect(home && slug in ELSEWHERE, 'on the home page, so its ELSEWHERE entry is dead').toBe(false);
  });

  it('owns no card line the home page already has, and none for an unknown project', () => {
    const homeSlugs = HOME_SECTIONS.flatMap((s) => s.rows.map((r) => r.slug));
    expect(Object.keys(CARD_LINES).filter((s) => homeSlugs.includes(s))).toEqual([]);
    expect(Object.keys(CARD_LINES).filter((s) => !projects.some((p) => p.slug === s))).toEqual([]);
  });

  it('gives every song a painting', () => {
    for (const s of SONGS) {
      const p = songPainting(s.audio)!;
      expect(ART_NAMES).toContain(p);
      expect(PAINTING_TITLES[p]).toBeTruthy();
    }
  });

  it('has a title only for paintings that exist', () => {
    expect(Object.keys(PAINTING_TITLES).filter((n) => !ART_NAMES.includes(n))).toEqual([]);
  });

  describe('an unlisted or missing project', () => {
    it('has no painting or title, and falls back', async () => {
      expect(paintingOf('no-such-project')).toBeUndefined();
      expect(plateOf(paintingOf('no-such-project'))).toBe('');
      expect(plateOf(undefined)).toBe('');
      expect(categoryOf('no-such-project')).toBe('systems');
      expect(cardLine('no-such-project', 'its title')).toBe('its title');
      expect(await paperOf('no-such-project')).toBe(await paperOf('hero'));
      expect(await paperOf(undefined)).toBe(await paperOf('hero'));
    });
  });
});
