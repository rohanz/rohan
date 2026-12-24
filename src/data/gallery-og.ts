// The gallery theme's share cards that are not one project's: home, projects, music and about. Each is a
// painting (or four) on its paper beside a colour panel with one word large and a line under it, as the project
// cards are (src/components/gallery/OgCard.astro). Project cards read their text from the collection.
//
// Import-free, like section-og.ts: tools/og-inputs.mjs transpiles this file to hash the cards' inputs.

export type GalleryOgCat = 'agents' | 'products' | 'systems' | 'audio' | 'ends' | 'wall' | 'about';

export interface GalleryOgSection {
  /** Manifest key and file: public/assets/images/og/<slug>.png. */
  slug: string;
  /** The route's param: /og/gallery/<card>. */
  card: string;
  word: string;
  line: string;
  /** Painting names (src/assets/gallery/art/<name>.jpg); one, or four for the projects wall. */
  paintings: string[];
  /** The panel's colour, as the page's own panels use it (shared.css, [data-cat]). */
  cat: GalleryOgCat;
}

/** The gallery home's line under the name. Written out in components/gallery/HomeCard.astro too;
 *  gallery-og.test.ts fails when the two differ. */
export const HOME_LINE = 'i design and build end-to-end products and ai solutions, and make music for fun.';

export function galleryOgSections(
  projects: { id: string; data: { order: number; unlisted?: boolean; award?: string } }[],
  streams: { value: string; label: string },
  intro: string,
): GalleryOgSection[] {
  const listed = projects.filter((p) => !p.data.unlisted)
    .sort((a, b) => a.data.order - b.data.order || a.id.localeCompare(b.id));
  return [
    // the home page's first screen: the kite card and its red side panels
    { slug: 'gallery/site', card: 'site', word: 'rohan kulshrestha', line: HOME_LINE, paintings: ['kite'], cat: 'ends' },
    // the home tile's figures, and the first four of the projects page's wall
    {
      slug: 'gallery/section-projects', card: 'section-projects', word: 'projects',
      line: `${listed.length}+ projects, ${listed.filter((p) => p.data.award).length} hackathon wins`,
      paintings: listed.slice(0, 4).map((p) => p.id), cat: 'wall',
    },
    // the painting of the song the music page opens on
    {
      slug: 'gallery/section-music', card: 'section-music', word: 'music',
      line: `${streams.value} ${streams.label}. written, produced, recorded, mixed and mastered at home.`,
      paintings: ['song-loose-ends'], cat: 'audio',
    },
    { slug: 'gallery/section-about', card: 'section-about', word: 'about', line: intro, paintings: ['about'], cat: 'about' },
  ];
}
