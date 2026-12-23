import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';

import { CARD_TEXT } from './card-text';
import { HEADER_OFFSET } from './drawing-frame';

const projects = readdirSync('src/content/projects')
  .filter((f) => f.endsWith('.md'))
  .map((f) => f.replace(/\.md$/, ''))
  .sort();

// Every project card in the swiss theme carries a hand-drawn SVG; a missing
// one renders a hatched placeholder, which is fine mid-authoring but not to
// ship. Keep the two folders in lockstep. The rest of a project's Swiss part
// is checked here too (AGENTS.md, "Adding a project: every theme").
describe('swiss drawings', () => {
  it('has one drawing per project', () => {
    const drawings = readdirSync('src/drawings/swiss')
      .filter((f) => f.endsWith('.svg'))
      .map((f) => f.replace(/\.svg$/, ''))
      .sort();
    expect(drawings).toEqual(projects);
  });

  // A drawing that only sits still is half done: on a card and on the home page it must
  // play when the card is hovered or lit, and only for visitors who allow motion.
  it.each(projects)('%s has an animation, played on .swiss-card.is-hover and gated by reduced motion', (slug) => {
    const svg = readFileSync(`src/drawings/swiss/${slug}.svg`, 'utf8');
    const gated = svg.split('@media (prefers-reduced-motion: no-preference)')[1] ?? '';
    expect(gated, 'no prefers-reduced-motion: no-preference block').not.toBe('');
    expect(gated).toContain('.swiss-card.is-hover');
    expect(gated).toMatch(/\b(transition|animation)\s*:/);
  });

  it.each(projects)('%s has a card wordmark and a measured header offset', (slug) => {
    expect(CARD_TEXT[slug], 'add it to src/lib/swiss/card-text.ts').toBeTruthy();
    expect(HEADER_OFFSET[slug], 'measure it into HEADER_OFFSET in src/lib/swiss/drawing-frame.ts').toBeTypeOf('number');
  });
});
