import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import rehypeRootAssets from './src/lib/rehype-root-assets.mjs';
import rehypeHeadingAnchors from './src/lib/rehype-heading-anchors.mjs';
import rehypeImageDims from './src/lib/rehype-image-dims.mjs';
import { readdirSync, readFileSync } from 'node:fs';

const staticSitemapPaths = new Set(['/', '/music/', '/projects/', '/about/']);
const projectsDir = new URL('./src/content/projects/', import.meta.url);
const listedProjectPaths = new Set(
  readdirSync(projectsDir)
    .filter((name) => name.endsWith('.md'))
    .filter((name) => {
      const source = readFileSync(new URL(name, projectsDir), 'utf8');
      const frontmatter = source.match(/^---\s*\n([\s\S]*?)\n---/)?.[1] ?? '';
      return !/^unlisted:\s*true\s*$/m.test(frontmatter);
    })
    .map((name) => `/projects/${name.slice(0, -3)}/`),
);

export default defineConfig({
  site: 'https://www.rohanjk.xyz',
  output: 'static',
  redirects: {
    '/swiss': { destination: '/', status: 301 },
    '/swiss/projects': { destination: '/projects', status: 301 },
    '/swiss/projects/[slug]': { destination: '/projects/[slug]', status: 301 },
    '/swiss/music': { destination: '/music', status: 301 },
    '/swiss/about': { destination: '/about', status: 301 },
    '/swiss/swatches': { destination: '/swatches', status: 301 },
    // The clickstream engine article was briefly published under its contest track's name.
    '/projects/shopping-sessions': { destination: '/projects/clickstream-engine', status: 301 },
    // site-sound -> soundfeel is not here: its old URLs must keep the query (?desktop) and hash, which these meta
    // refresh pages drop. See src/components/RenameRedirect.astro.
  },
  // viewport, not hover: hover only gives the fetch a click's worth of head
  // start and never fires on touch — viewport prefetches every visible link
  // during idle, so navigations land with the HTML already cached.
  prefetch: { prefetchAll: true, defaultStrategy: 'viewport' },
  markdown: { rehypePlugins: [rehypeRootAssets, rehypeImageDims, rehypeHeadingAnchors] },
  integrations: [
    sitemap({
      filter: (page) => {
        const path = new URL(page).pathname;
        // Allowlist also excludes the hidden /og/* screenshot templates.
        return staticSitemapPaths.has(path) || listedProjectPaths.has(path);
      },
    }),
  ],
  // The dev toolbar injects an overlay island + audit hooks into every dev page —
  // main-thread noise that skews perf work on an animation-heavy site (and this
  // site is routinely felt-tested against `astro dev`). Production is unaffected.
  devToolbar: { enabled: false },
  // Room keeps worker worktrees (each with its own node_modules) under .room/;
  // watching them exhausts the file watcher and dev stops seeing edits.
  vite: { server: { watch: { ignored: ['**/.room/**'] } } },
});
