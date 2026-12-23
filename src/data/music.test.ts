import { statSync } from 'node:fs';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { COVER_PX, SONGS } from './music';

// The covers' <img> carries COVER_PX as its width and height, so the files must be that size; and each stays
// in the others' weight (30-55 KB): one was 174 KB.
describe('music covers', () => {
  for (const song of SONGS) {
    it(`${song.cover} is ${COVER_PX} px square and at most 60 KB`, async () => {
      const file = `public${song.cover}`;
      const { width, height } = await sharp(file).metadata();
      expect([width, height]).toEqual([COVER_PX, COVER_PX]);
      expect(statSync(file).size).toBeLessThanOrEqual(60 * 1024);
    });
  }
});
