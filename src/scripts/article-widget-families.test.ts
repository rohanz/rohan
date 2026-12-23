import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FAMILIES } from './article-widgets';

// A family's code is fetched only when one of its listed mounts is on the page, so a mount the list misses
// would silently never start. Every widget mount in the write-ups (`<div id="...">` in the Markdown) must be
// listed, and no id twice.
describe('article widget families', () => {
  const listed = FAMILIES.flatMap((f) => f.mounts);
  const inContent = readdirSync('src/content/projects')
    .filter((file) => file.endsWith('.md'))
    .flatMap((file) => [...readFileSync(`src/content/projects/${file}`, 'utf8').matchAll(/<div id="([a-z0-9-]+)"/g)].map((m) => m[1]));

  it('lists every mount the write-ups carry', () => {
    expect(inContent.filter((id) => !listed.includes(id))).toEqual([]);
  });

  it('lists each mount once', () => {
    expect(listed.filter((id, i) => listed.indexOf(id) !== i)).toEqual([]);
  });
});
