import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseFrontmatter } from '@astrojs/markdown-remark';
import { transform } from 'esbuild';

// npm/Astro/Vitest run at the project root. import.meta.dirname would point
// into dist/.prerender/chunks when Astro bundles this helper for static routes.
export const repoRoot = resolve(process.cwd());
export const ogDirectory = resolve(repoRoot, 'public/assets/images/og');
export const sha256 = (value) => createHash('sha256').update(value).digest('hex');

// The version is content-addressed: template, shared visual tokens, logo and
// actual font bytes all invalidate every card when they change. Framing is
// per card (below), so one drawing's offset never invalidates the others.
const templateFiles = [
  'src/components/SwissOgCard.astro', 'src/components/SwissLogo.astro',
  'src/pages/og/[slug].astro', 'src/pages/og/site.astro',
  'src/pages/og/section/[section].astro',
  'src/styles/swiss-og.css', 'src/styles/swiss.css',
  'src/styles/drawing-properties.css', 'src/lib/swiss/drawings.ts',
  'src/lib/swiss/accents.ts',
  'src/data/bio.ts',
  'public/fonts/fonts.css', 'public/fonts/GeneralSans-Variable.woff2',
  'public/fonts/chillax-WZY5PMNTII6NKOB2TTIAX7QV.woff2',
  'public/fonts/chillax-THF5L6EHVL4N4NNE3GYDZNZS.woff2',
  'tools/og-inputs.mjs', 'tools/generate-og.mjs',
];

async function importData(file) {
  const { code } = await transform(await readFile(resolve(repoRoot, file), 'utf8'), { loader: 'ts', format: 'esm' });
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

export async function readOgCards() {
  const sources = await Promise.all(templateFiles.map(async (file) =>
    [file, sha256(await readFile(resolve(repoRoot, file)))]));
  const templateVersion = sha256(JSON.stringify(sources));
  // Same import-free TS -> JS convention as build-blueprint.mjs; no new deps.
  const { code } = await transform(await readFile(resolve(repoRoot, 'src/lib/swiss/card-text.ts'), 'utf8'), { loader: 'ts', format: 'esm' });
  const { cardTextFor } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
  const frame = await transform(await readFile(resolve(repoRoot, 'src/lib/swiss/drawing-frame.ts'), 'utf8'), { loader: 'ts', format: 'esm' });
  const { headerViewBoxFor } = await import(`data:text/javascript;base64,${Buffer.from(frame.code).toString('base64')}`);
  const files = (await readdir(resolve(repoRoot, 'src/content/projects'))).filter((file) => file.endsWith('.md')).sort();
  const projects = await Promise.all(files.map(async (file) => {
    const { frontmatter } = parseFrontmatter(await readFile(resolve(repoRoot, 'src/content/projects', file), 'utf8'));
    return { id: file.slice(0, -3), data: frontmatter };
  }));
  const cards = await Promise.all(projects.map(async ({ id: slug, data: frontmatter }) => {
    const wordmark = cardTextFor(slug);
    if (!wordmark) throw new Error(`Missing OG wordmark for ${slug}: update src/lib/swiss/card-text.ts`);
    const inputs = {
      title: frontmatter.title, wordmark, award: frontmatter.award ?? null,
      technologies: frontmatter.technologies.slice(0, 3),
      drawing: await readFile(resolve(repoRoot, 'src/drawings/swiss', `${slug}.svg`), 'utf8'),
      frame: headerViewBoxFor(slug),
      templateVersion,
    };
    return { slug, route: `/og/${slug}`, hash: sha256(JSON.stringify(inputs)) };
  }));
  const [{ sectionOgCards }, { SONGS }, { TAGLINE }] = await Promise.all([
    importData('src/data/section-og.ts'), importData('src/data/music.ts'), importData('src/data/bio.ts'),
  ]);
  const sections = await Promise.all(sectionOgCards(projects, SONGS, TAGLINE).map(async (section) => {
    const inputs = {
      templateVersion, section,
      drawings: await Promise.all(section.drawings.map(async (slug) => ({
        slug, drawing: await readFile(resolve(repoRoot, 'src/drawings/swiss', `${slug}.svg`), 'utf8'),
        frame: headerViewBoxFor(slug),
      }))),
      photo: section.photo ? sha256(await readFile(resolve(repoRoot, 'public', `.${section.photo}`))) : null,
      music: section.section === 'music' ? await readFile(resolve(repoRoot, 'src/components/SwissOgMusic.astro'), 'utf8') : null,
    };
    return { slug: section.slug, route: `/og/section/${section.section}`, hash: sha256(JSON.stringify(inputs)) };
  }));
  // The default card uses the same played website drawing as its project.
  const siteDrawing = await readFile(resolve(repoRoot, 'src/drawings/swiss/this-website.svg'), 'utf8');
  return [
    ...cards, ...sections,
    { slug: 'site', route: '/og/site', hash: sha256(JSON.stringify({ templateVersion, site: true, drawing: siteDrawing, frame: headerViewBoxFor('this-website') })) },
    ...await galleryOgCards(projects),
  ];
}

// The gallery theme's cards (AGENTS.md, Share images): its own template and the paintings' bytes. Not hashed:
// the paper colour lib/gallery/art.ts samples from each painting (that module needs Vite to load); the
// painting's bytes are, and the colour follows from them.
const galleryTemplateFiles = [
  'src/components/gallery/OgCard.astro', 'src/components/gallery/GalleryPicture.astro', 'src/pages/og/gallery/[card].astro',
  'src/styles/gallery/og.css', 'src/styles/gallery/tokens.css', 'src/styles/gallery/shared.css',
  // gallery.ts: categories, and the painting titles the cards caption (PAINTING_TITLES, plateOf)
  'src/data/gallery-og.ts', 'src/data/gallery.ts', 'src/data/home.ts',
  'public/fonts/gallery/NeueMontreal-Regular.otf',
  'tools/og-inputs.mjs', 'tools/generate-og.mjs',
];

async function galleryOgCards(projects) {
  const sources = await Promise.all(galleryTemplateFiles.map(async (file) =>
    [file, sha256(await readFile(resolve(repoRoot, file)))]));
  const templateVersion = sha256(JSON.stringify(sources));
  const painting = async (name) => sha256(await readFile(resolve(repoRoot, 'src/assets/gallery/art', `${name}.jpg`)));
  const [{ galleryOgSections }, { STREAMS_STAT }, { BIO_INTRO }] = await Promise.all([
    importData('src/data/gallery-og.ts'), importData('src/data/stats.ts'), importData('src/data/bio.ts'),
  ]);
  const own = await Promise.all(projects.map(async ({ id, data }) => ({
    slug: `gallery/${id}`, route: `/og/gallery/${id}`,
    hash: sha256(JSON.stringify({
      templateVersion, name: data.barTitle ?? data.title, title: data.title, award: data.award ?? null,
      painting: await painting(id),
    })),
  })));
  const sections = await Promise.all(galleryOgSections(projects, STREAMS_STAT, BIO_INTRO).map(async (section) => ({
    slug: section.slug, route: `/og/gallery/${section.card}`,
    hash: sha256(JSON.stringify({ templateVersion, section, paintings: await Promise.all(section.paintings.map(painting)) })),
  })));
  return [...own, ...sections];
}

export function ogImagePath(slug) {
  return slug === 'site' ? resolve(ogDirectory, '../og.png') : resolve(ogDirectory, `${slug}.png`);
}
