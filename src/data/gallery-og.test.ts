import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { HOME_LINE } from './gallery-og';

describe('gallery share cards', () => {
  it('the home card says what the home page says', () => {
    // HomeCard.astro writes the line out (its markup is not this file's to change); a reworded line there
    // must reach the card too: change HOME_LINE and run npm run og.
    expect(readFileSync('src/components/gallery/HomeCard.astro', 'utf8')).toContain(HOME_LINE);
  });
});
