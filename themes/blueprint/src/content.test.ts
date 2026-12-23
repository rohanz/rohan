import { beforeAll, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { generateContent } from '../../../tools/build-blueprint.mjs';

beforeAll(async () => { await generateContent(); });

it('includes a nonempty article for every source project, including unlisted work', async () => {
  // Import only after generation: `npx vitest run` works on a clean checkout too.
  const { ARTICLES } = await import('./articles.generated.js');
  const { PROJECTS } = await import('./projects.generated.js');
  const sourceSlugs = readdirSync('src/content/projects')
    .filter((name) => name.endsWith('.md')).map((name) => name.slice(0, -3)).sort();
  expect(Object.keys(ARTICLES).sort()).toEqual(sourceSlugs);
  expect(PROJECTS.map((project: { slug: string }) => project.slug).sort()).toEqual(sourceSlugs);
  for (const slug of sourceSlugs) {
    const markdown = await (ARTICLES as Record<string, () => Promise<string>>)[slug]();
    expect(markdown.trim().length, slug).toBeGreaterThan(0);
  }
});

// Blueprint's own share card for each listed project (tools/generate_blueprint_og.py). The crawler stubs
// point at /blueprint/og/<slug>.png whether or not it exists. These listed projects have none yet: the
// generator still draws a card from the legacy frontmatter `image` banner, which the newer projects only
// fill with a placeholder, so their cards are waiting on a decision about what blueprint's card should
// show. Remove a slug once its card is committed; never add one.
const NO_BLUEPRINT_OG_YET = ['clickstream-engine', 'mle-agent', 'quantlab-agentic', 'quantlab-systems', 'room', 'soundfeel'];

it('has a blueprint share card for every listed project', () => {
  const listed = readdirSync('src/content/projects')
    .filter((name) => name.endsWith('.md'))
    .filter((name) => !/^unlisted:\s*true\s*$/m.test(readFileSync(`src/content/projects/${name}`, 'utf8').split(/^---$/m)[1] ?? ''))
    .map((name) => name.slice(0, -3));
  const missing = listed.filter((slug) => !existsSync(`themes/blueprint/public/og/${slug}.png`)).sort();
  expect(missing, 'run tools/generate_blueprint_og.py (AGENTS.md, Blueprint specifics) and commit the PNG').toEqual(NO_BLUEPRINT_OG_YET);
});
