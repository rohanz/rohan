#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { transform } from 'esbuild';
import GithubSlugger from 'github-slugger';
import { marked } from 'marked';

const repoRoot = path.resolve(import.meta.dirname, '..');
const blueprintRoot = path.join(repoRoot, 'themes', 'blueprint');
const sourceProjectsDir = path.join(repoRoot, 'src', 'content', 'projects');
const sharedDataDir = path.join(repoRoot, 'src', 'data');
const articlesDir = path.join(blueprintRoot, 'src', 'content', 'articles');
const registryFile = path.join(blueprintRoot, 'src', 'projects.generated.js');
const siteDataFile = path.join(blueprintRoot, 'src', 'site-data.generated.js');
const headingSlugsFile = path.join(blueprintRoot, 'src', 'heading-slugs.generated.js');
const blueprintDistDir = path.join(blueprintRoot, 'dist');
const sourceDrawingsDir = path.join(repoRoot, 'src', 'drawings', 'swiss');
const drawingsDir = path.join(blueprintRoot, 'public', 'drawings');
const siteBlueprintDir = path.join(repoRoot, 'dist', 'blueprint');

// Datasets shared with the classic/transit themes (songs, testimonials, the
// curated project-filter list + its alias semantics, the about stats, the bio
// copy, the tech stack, and the resume link).
// Blueprint is a separate Vite app with its own root, package.json and
// node_modules, so reaching across into ../../../src/data at runtime would need
// server.fs.allow plus an alias in its vite.config — instead it gets these the
// same way it already gets project content: INLINED AT BUILD TIME, matching the
// projects.generated.js pattern this script established.
//
// Each module is import-free by contract, so a bare esbuild TS->JS transform is
// enough — no bundling, and the emitted file is the real shared source with the
// type annotations stripped (helpers included, not just data).
const SHARED_DATA_MODULES = [
  'music.ts',
  'testimonials.ts',
  'project-filters.ts',
  'stats.ts',
  'bio.ts',
  'tech-stack.ts',
  'resume.ts',
];

function parseScalar(raw) {
  const value = raw.trim();
  if (value.startsWith('"') && value.endsWith('"')) return JSON.parse(value);
  if (value.startsWith("'") && value.endsWith("'")) {
    return value.slice(1, -1).replaceAll("''", "'");
  }
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  return value;
}

function parseFrontmatter(raw, file) {
  const result = {};
  let listKey = null;

  for (const [index, line] of raw.split('\n').entries()) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;

    const listItem = line.match(/^\s+-\s+(.+)$/);
    if (listItem && listKey) {
      result[listKey].push(parseScalar(listItem[1]));
      continue;
    }

    const field = line.match(/^([A-Za-z][\w-]*):(?:\s*(.*))?$/);
    if (!field) {
      throw new Error(`${file}: unsupported frontmatter at line ${index + 1}: ${line}`);
    }

    const [, key, rawValue = ''] = field;
    if (rawValue === '') {
      result[key] = [];
      listKey = key;
    } else {
      result[key] = parseScalar(rawValue);
      listKey = null;
    }
  }

  return result;
}

function splitMarkdown(text, file) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n/);
  if (!match) throw new Error(`${file}: missing or malformed frontmatter`);
  return {
    frontmatter: parseFrontmatter(match[1].replaceAll('\r\n', '\n'), file),
    body: text.slice(match[0].length),
  };
}

function run(command, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} ${args.join(' ')} failed (${signal ?? `exit ${code}`})`));
    });
  });
}

function requireField(metadata, field, file) {
  if (metadata[field] === undefined) throw new Error(`${file}: missing ${field} frontmatter`);
  return metadata[field];
}

// wave3: heading slugs used to be hand-rolled at runtime in
// article-overlay.js (its own normalize/replace regex, deduping collisions
// as `-2`, `-3`...). classic/transit get their heading ids from Astro's
// markdown pipeline, which slugs with github-slugger (deduping as `-1`,
// `-2`...) — so an identically-titled heading produced two different ids
// depending on which theme you were on, breaking cross-theme deep links
// (`#some-heading` from a classic share link 404'd on blueprint's version
// of the same section, and vice versa on a collision).
//
// Fixed here, at build time: render each article's markdown the same way
// article-overlay.js does at runtime (`marked.parse(md, { gfm: true })`),
// pull the h2/h3 text out of the rendered HTML (so inline markdown — bold,
// links, code spans — resolves to plain text exactly like the DOM
// `.textContent` article-overlay.js used to slug from), and slug that with
// the same github-slugger classic/transit get via Astro. The per-article,
// in-document-order id list is baked into heading-slugs.generated.js;
// article-overlay.js's buildToc() looks ids up from there instead of
// generating its own.
function decodeEntities(text) {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&amp;/g, '&');
}

function extractHeadingSlugs(marked, markdown) {
  const html = marked.parse(markdown, { gfm: true });
  const slugger = new GithubSlugger();
  const ids = [];
  const headingRe = /<h([23])[^>]*>([\s\S]*?)<\/h\1>/g;
  let match;
  while ((match = headingRe.exec(html))) {
    const text = decodeEntities(match[2].replace(/<[^>]+>/g, ''));
    ids.push(slugger.slug(text));
  }
  return ids;
}

// The project drawings (src/drawings/swiss/<slug>.svg) are live inline SVGs
// elsewhere: colours come from CSS tokens and motion from a hover class.
// Blueprint uses them as plain images (the article reader's <img>, the
// workshop wall's canvas textures), so each is frozen into a standalone SVG in
// its played state with blueprint's own palette: ink on cream, plus an
// inverted copy for the wall sheets' hover state. The freezer and the header
// centring are shared with the Astro themes (src/lib/swiss/drawing-frame.ts).
async function loadDrawingFrame() {
  const source = await readFile(path.join(repoRoot, 'src', 'lib', 'swiss', 'drawing-frame.ts'), 'utf8');
  const { code } = await transform(source, { loader: 'ts', format: 'esm', target: 'es2022' });
  return import(`data:text/javascript,${encodeURIComponent(code)}`);
}

async function syncDrawings() {
  const { freezeDrawing, propertyDefaults } = await loadDrawingFrame();
  const { COLORS } = await import(pathToFileURL(path.join(blueprintRoot, 'src', 'constants.js')).href);
  const defaults = propertyDefaults(await readFile(path.join(repoRoot, 'src', 'styles', 'drawing-properties.css'), 'utf8'));
  const palettes = {
    // Drawings take blueprint's blue as their accent (the crimson stays for UI
    // warnings); the inverted sheet needs a lighter blue to hold on navy.
    '': { ink: COLORS.inkCss, paper: COLORS.creamCss, accent: COLORS.skyCss },
    '.inverse': { ink: COLORS.creamCss, paper: COLORS.inkCss, accent: COLORS.skyOnInkCss },
  };

  await rm(drawingsDir, { recursive: true, force: true });
  await mkdir(drawingsDir, { recursive: true });
  const slugs = new Set();
  for (const name of await readdir(sourceDrawingsDir)) {
    if (!name.endsWith('.svg')) continue;
    const slug = name.slice(0, -'.svg'.length);
    const svg = await readFile(path.join(sourceDrawingsDir, name), 'utf8');
    for (const [suffix, colours] of Object.entries(palettes)) {
      await writeFile(path.join(drawingsDir, `${slug}${suffix}.svg`), freezeDrawing(svg, slug, colours, defaults));
    }
    slugs.add(slug);
  }
  return slugs;
}

async function syncProjectContent(drawingSlugs) {
  const names = (await readdir(sourceProjectsDir))
    .filter((name) => name.endsWith('.md'))
    .sort((left, right) => left.localeCompare(right));
  const projects = [];
  const headingSlugsByProject = {};

  await rm(articlesDir, { recursive: true, force: true });
  await mkdir(articlesDir, { recursive: true });

  for (const name of names) {
    const file = path.join(sourceProjectsDir, name);
    const slug = name.slice(0, -'.md'.length);
    const { frontmatter, body } = splitMarkdown(await readFile(file, 'utf8'), file);
    await writeFile(path.join(articlesDir, name), body);
    headingSlugsByProject[slug] = extractHeadingSlugs(marked, body);

    const title = requireField(frontmatter, 'title', file);
    projects.push({
      title,
      // Short project name (the card wordmark's source); falls back to the title.
      name: frontmatter.barTitle ?? title,
      slug,
      summary: requireField(frontmatter, 'summary', file),
      tech: requireField(frontmatter, 'technologies', file),
      drawing: drawingSlugs.has(slug) ? `drawings/${slug}` : null,
      order: requireField(frontmatter, 'order', file),
      links: frontmatter.links ?? [],
      ...(frontmatter.unlisted === true ? { unlisted: true } : {}),
    });
  }

  projects.sort((left, right) => left.order - right.order || left.slug.localeCompare(right.slug));
  const projectData = projects.map(({ order, ...project }) => project);
  const generated = `// Generated by tools/build-blueprint.mjs. Do not edit.\n` +
    `import { asset } from './base.js';\n\n` +
    `const PROJECT_DATA = ${JSON.stringify(projectData, null, 2)};\n\n` +
    `export const PROJECTS = PROJECT_DATA.map((project) => ({\n` +
    `  ...project,\n` +
    `  url: \`https://www.rohanjk.xyz/projects/\${project.slug}\`,\n` +
    `  // Frozen drawing (ink on cream) and its inverse (cream on ink), or null.\n` +
    `  drawing: project.drawing && asset(\`\${project.drawing}.svg\`),\n` +
    `  drawingInverse: project.drawing && asset(\`\${project.drawing}.inverse.svg\`),\n` +
    `}));\n`;
  await writeFile(registryFile, generated);
  // Both registries come from this same complete list, including unlisted work.
  const entries = projectData.map(({ slug }) =>
    `  ${JSON.stringify(slug)}: () => import('./content/articles/${slug}.md?raw').then((module) => module.default),`).join('\n');
  await writeFile(path.join(blueprintRoot, 'src', 'articles.generated.js'),
    `// Generated by tools/build-blueprint.mjs. Do not edit.\nexport const ARTICLES = {\n${entries}\n};\n`);

  const headingSlugsGenerated =
    `// Generated by tools/build-blueprint.mjs. Do not edit.\n` +
    `// Per-article, in-document-order h2/h3 heading ids, slugged with\n` +
    `// github-slugger at build time so they agree with classic/transit's\n` +
    `// Astro-generated heading ids (see the comment above extractHeadingSlugs\n` +
    `// in build-blueprint.mjs for why this replaced a hand-rolled runtime slugger).\n` +
    `export const HEADING_SLUGS = ${JSON.stringify(headingSlugsByProject, null, 2)};\n`;
  await writeFile(headingSlugsFile, headingSlugsGenerated);

  return projectData;
}

async function syncSiteData() {
  const chunks = [
    '// Generated by tools/build-blueprint.mjs from src/data/. Do not edit.\n' +
      '// Single source of truth for these datasets lives in the site app; this file\n' +
      '// is the build-time inlining of it for the blueprint sub-app.\n',
  ];

  for (const name of SHARED_DATA_MODULES) {
    const file = path.join(sharedDataDir, name);
    const source = await readFile(file, 'utf8');
    if (/^\s*import\s/m.test(source)) {
      throw new Error(
        `src/data/${name} must stay import-free — it is inlined verbatim into ` +
          `themes/blueprint/src/site-data.generated.js.`,
      );
    }
    const { code } = await transform(source, {
      loader: 'ts',
      format: 'esm',
      target: 'es2022',
    });
    chunks.push(`\n// ---- src/data/${name} ----\n${code.trimEnd()}\n`);
  }

  await writeFile(siteDataFile, chunks.join(''));
}

// Crawler-visible share stubs: social scrapers don't run JS, so every
// shareable /blueprint URL gets a real HTML file carrying the blueprint-
// styled OG card (themes/blueprint/public/og/, committed output of
// tools/generate_blueprint_og.py) plus a redirect into the SPA. Canonicals
// point at the classic equivalents, mirroring transit's SEO stance.
const SITE = 'https://www.rohanjk.xyz';
const esc = (t) => String(t).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

function shareStub({ title, description, url, canonical, image }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${canonical}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="rohan.jk">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${url}">
<meta property="og:image" content="${SITE}${image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${SITE}${image}">
<script>
var params = new URLSearchParams(location.search);
var phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, innerWidth || 9e9) < 1024 && !params.has('desktop');
params.set('p', location.pathname);
location.replace(phone ? '${canonical}' + location.search + location.hash : '/blueprint/?' + params + location.hash);
</script>
</head>
<body></body>
</html>
`;
}

// page-meta.ts is import-free, so it is transpiled and imported the same way
// socials.ts is in injectFooterSocials below.
async function loadPageMeta() {
  const source = await readFile(path.join(sharedDataDir, 'page-meta.ts'), 'utf8');
  const { code } = await transform(source, { loader: 'ts', format: 'esm', target: 'es2022' });
  return import(`data:text/javascript,${encodeURIComponent(code)}`);
}

// Renamed articles: blueprint's old deep link for each (`from`) gets a page that sends it on to the new one, keeping
// the query (`?desktop`, the phone gate's override) and the hash; the same page as src/components/RenameRedirect.astro
// writes for classic and transit. Without it the old URL would reach the app through 404.astro and name an article
// it no longer has.
const RENAMED = { 'site-sound': 'soundfeel' };

async function writeRenameRedirects() {
  for (const [from, to] of Object.entries(RENAMED)) {
    const target = `/blueprint/projects/${to}`;
    const dir = path.join(siteBlueprintDir, 'projects', from);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'index.html'), `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Redirecting to: ${target}</title><meta name="robots" content="noindex"><script>location.replace(${JSON.stringify(target)} + location.search + location.hash);</script><noscript><meta http-equiv="refresh" content="0;url=${target}"></noscript></head><body><a href="${target}">Redirecting to <code>${target}</code></a></body></html>\n`);
  }
}

async function writeShareStubs(projects) {
  const meta = await loadPageMeta();
  const stubs = [
    { dir: 'projects', title: 'projects - rohan.jk', description: meta.PROJECTS_DESCRIPTION, canonical: '/projects/' },
    { dir: 'music', title: 'music - rohan.jk', description: meta.MUSIC_DESCRIPTION, canonical: '/music/' },
    { dir: 'about', title: 'about me - rohan.jk', description: meta.ABOUT_DESCRIPTION, canonical: '/about/' },
  ];
  for (const stub of stubs) {
    const dir = path.join(siteBlueprintDir, stub.dir);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'index.html'), shareStub({
      title: stub.title,
      description: stub.description,
      url: `/blueprint/${stub.dir}`,
      canonical: stub.canonical,
      image: '/blueprint/og/blueprint.png',
    }));
  }
  for (const project of projects) {
    if (project.unlisted) continue;
    const dir = path.join(siteBlueprintDir, 'projects', project.slug);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'index.html'), shareStub({
      title: `${project.title} - rohan.jk`,
      description: project.summary,
      url: `/blueprint/projects/${project.slug}`,
      canonical: `/projects/${project.slug}/`,
      image: `/blueprint/og/${project.slug}.png`,
    }));
  }
}

// themes/blueprint/index.html is static markup with no templating, so the
// footer socials can't import src/data/socials.ts the way the Astro/JS sides
// do. Instead this stamps the rendered links between a marker comment pair,
// re-derived from socials.ts on every build — idempotent because it always
// replaces the full marker span rather than appending to it.
const SOCIALS_START = '<!-- SOCIALS:START -->';
const SOCIALS_END = '<!-- SOCIALS:END -->';

async function injectFooterSocials() {
  const file = path.join(blueprintRoot, 'index.html');
  const source = await readFile(path.join(sharedDataDir, 'socials.ts'), 'utf8');
  const { code } = await transform(source, { loader: 'ts', format: 'esm', target: 'es2022' });
  const module = await import(`data:text/javascript,${encodeURIComponent(code)}`);

  const links = module.SOCIALS
    .map((social) => `\n      <a href="${social.href}" target="_blank" rel="noopener">${social.name}</a>`)
    .join('');

  const { HOME_DESCRIPTION } = await loadPageMeta();
  const html = (await readFile(file, 'utf8')).replace(
    /(<meta (?:name="description"|property="og:description") content=")[^"]*(")/g,
    (_, open, close) => open + HOME_DESCRIPTION.replace(/&/g, '&amp;').replace(/"/g, '&quot;') + close,
  );
  const startIndex = html.indexOf(SOCIALS_START);
  const endIndex = html.indexOf(SOCIALS_END);
  if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) {
    throw new Error(`${file}: missing or malformed SOCIALS marker pair`);
  }
  const updated =
    html.slice(0, startIndex + SOCIALS_START.length) +
    links +
    '\n    ' +
    html.slice(endIndex);
  await writeFile(file, updated);
}

// Generation is deliberately independent of the sub-app's dependency tree.
export async function generateContent() {
  const projects = await syncProjectContent(await syncDrawings());
  await syncSiteData();
  await injectFooterSocials();
  return projects;
}

async function ensureBlueprintDependencies() {
  const lock = await readFile(path.join(blueprintRoot, 'package-lock.json'));
  const hash = createHash('sha256').update(lock).digest('hex');
  const marker = path.join(blueprintRoot, 'node_modules', '.blueprint-lock.sha256');
  let installedHash;
  try { installedHash = await readFile(marker, 'utf8'); } catch { /* first build */ }
  // The hidden npm lock omits other platforms' optional packages, so comparing
  // its entire JSON would reinstall forever. Record the source lock only after
  // npm ci succeeds; a changed lock or a clean node_modules forces installation.
  if (process.env.CI || installedHash !== hash) {
    await run('npm', ['ci'], blueprintRoot);
    await writeFile(marker, hash);
  }
}

async function main() {
  if (process.argv.includes('--content-only')) {
    await generateContent();
    return;
  }
  await ensureBlueprintDependencies();
  const projects = await generateContent();
  await run('npx', ['vite', 'build'], blueprintRoot);

  await rm(siteBlueprintDir, { recursive: true, force: true });
  await mkdir(siteBlueprintDir, { recursive: true });
  await cp(blueprintDistDir, siteBlueprintDir, { recursive: true });
  await writeShareStubs(projects);
  await writeRenameRedirects();
}

// Guarded so a test can `import` this module for extractHeadingSlugs/
// decodeEntities (heading-slug parity, see src/lib/chrome/heading-slugs.test.ts)
// without triggering the full build pipeline (npm ci + vite build) as a side effect.
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await main();
}

export { extractHeadingSlugs, decodeEntities };
