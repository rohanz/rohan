import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/** Every project has a committed 1200×630 card, enforced by project-og.test.ts.
 * Unknown slugs retain the site default while a new card is being authored. */
export function projectOgImage(slug: string): string | undefined {
  const path = `/assets/images/og/${slug}.png`;
  return existsSync(resolve('public', `.${path}`)) ? path : undefined;
}

/** The gallery theme's card: `name` is a project slug, `site` or `section-{projects,music,about}`
 * (public/assets/images/og/gallery/, enforced by project-og.test.ts). Undefined while one is missing, so
 * GalleryLayout falls back to the gallery's home card. */
export function galleryOgImage(name: string): string | undefined {
  const path = `/assets/images/og/gallery/${name}.png`;
  return existsSync(resolve('public', `.${path}`)) ? path : undefined;
}
