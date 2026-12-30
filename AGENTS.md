# Agent Notes — rohanjk.xyz (astro-site)

## What is production?

**This branch (`astro-site`) is production.** The live site at rohanjk.xyz is
deployed from it by `.github/workflows/deploy.yml` (GitHub Pages, source =
"GitHub Actions", manual trigger). **`master` is NOT production** — it holds
the retired vanilla site (tagged `old-site-final`) and must not be shipped or
merged over. Its own deploy.yml comments describe a pre-cutover world; ignore
them.

Before ANY work: `git fetch origin && git rebase origin/astro-site` (or branch
from it). A stale local checkout has caused "old bugs reappeared" confusion
before — always confirm you're on the origin tip.

## Site structure — four themes, one domain

- **classic** (default, Swiss design) — Astro pages at `/`, `/music`,
  `/projects[/<slug>]`, `/about`. Layout: `src/layouts/SwissLayout.astro`,
  styles: `src/styles/swiss*.css`. Light typographic/editorial design, including
  phones. `/swatches` is an unlisted, noindex accent gallery. Legacy `/swiss/*`
  URLs redirect to their root equivalents via `astro.config.mjs`.
- **transit** — Astro pages under `/transit/*` (`src/pages/transit/`,
  `MapApp`/`StationBoard` components).
- **blueprint** — a self-contained three.js Vite SPA in `themes/blueprint/`,
  built separately and served under `/blueprint/*`. Desktop-only by design
  (as is transit); classic serves mobile.
- **gallery** — Astro pages under `/gallery/*` (`src/pages/gallery/`,
  `GalleryLayout.astro`). Unlike transit and blueprint it works on phones and
  tablets, so nothing sends a phone away from it. See "Gallery theme" below.

Every non-default theme follows transit's policy: indexable (no robots meta),
canonical and `og:url` on the classic page, out of the sitemap (the allowlist in
`astro.config.mjs`), its own titles and share cards. Classic stays the default
and the canonical home of the content. (Blueprint's crawler stubs differ in one
point: their `og:url` is the blueprint page, so a share opens blueprint.)
`e2e/theme-switch.spec.ts` and `e2e/gallery-site.spec.ts` pin it.

Theme switching is the theme-paths convention (`src/lib/theme-paths.ts`,
pref key `site:themePref` via `src/lib/theme-switch.ts`). Every theme's switch
offers all the others, in the order classic, transit, blueprint, gallery (gallery's
own menu lists itself first, as the current one), and keeps the page: classic's
cells (two by two in the rail on projects/music, a row in the footer and at home's
foot), transit's "Theme: Transit" pill menu in its header bars
(`TransitThemeSwitch.astro`, `scripts/transit-theme-menu.ts`; a disclosure like
gallery's, beside the separate "back" pill), blueprint's top-right dropdown, gallery's "theme: gallery" menu in its bottom bar. Gallery
links carry the trailing slash (`galleryEntryFor`). The root theme preference is
`default`; the preference is only stored (`default|transit|blueprint|gallery`),
never read to redirect: a stored preference never moves a visitor off the
address they asked for (`theme-switch.spec.ts`).
Theme hops are full-document navigations: the classic, transit and gallery switch
links carry `data-astro-reload`; ClientRouter remains active for navigation within a theme.
Blueprint links also carry `data-astro-prefetch="false"` (its deep URLs are SPA
routes, not files — prefetching them 404s).

**Native cross-document transitions are disabled** (`navigation: none` in
`swiss.css` and `global.css`). Chromium 149.0.7827.55, both headless and headed,
stalled after classic → transit with `navigation: auto`: no animation frames,
no `pagereveal`, a pending `document.activeViewTransition`, and screenshots
that timed out even after a later `page.goto`. Disabling the transit wipe or
removing named transition groups did not help. A minimal pair of documents
containing only the native opt-in and an ordinary anchor reproduced it, without
Astro, app scripts, or named groups; disabling the opt-in restored rendering.
This isolates the failure to native cross-document transition/rendering in that
browser, rather than the transit wipe. No `pageswap`/`pagereveal` workaround is
installed. Blueprint's shell opts out too: its opt-in alone did start one on
the page a theme link arrived at, which then drew no frames (Dec 2026, caught by
the blueprint-to-gallery round trip in `theme-switch.spec.ts`). In-theme
ClientRouter fades and transit's streak still work.
Keep the General Sans `font-display: fallback` mitigation in `fonts.css`.

Transit rides preserve Astro's history state fields and all existing query/hash
URL components (including `?desktop`). A capture-phase popstate listener owns
only entries tagged with the current map instance: it stops Astro's listener
and replays the ride. Article/other-document traversal belongs to ClientRouter,
which disposes the map and restores scroll. Never let both routers handle the
same traversal. Rebuilding a map creates a fresh instance tag. Ride URL changes
refresh both theme switch links through the shared theme-path helpers.

## Content: single source of truth

Project articles live ONLY in `src/content/projects/*.md` (frontmatter:
title, summary, image, technologies, order, unlisted). Astro reads them as a
collection; **blueprint gets them at build time** via `tools/build-blueprint.mjs`,
which strips frontmatter into `themes/blueprint/src/content/articles/` and
generates `themes/blueprint/src/projects.generated.js` (both gitignored —
never edit them). The project drawings (`src/drawings/swiss/`) are the
picture of a project in every theme: inline and animated in classic and
transit (article header + transit map cards), and frozen by the same script
into `themes/blueprint/public/drawings/<slug>[.inverse].svg` (gitignored;
played state, blueprint palette) for the workshop wall and article reader.
Classic/transit share cards are generated from the wordmark, title and drawing
(see Share images below); `image` remains legacy content metadata. `unlisted: true` articles are excluded from grids/workshop
wall/prev-next everywhere but stay reachable by URL and cross-links.

Renaming a project's slug: keep the old URL working in every theme with a page that carries the
query (`?desktop`) and hash, `src/components/RenameRedirect.astro` (one tiny page per old URL in
classic and transit; see `src/pages/projects/site-sound.astro`) plus `RENAMED` in
`tools/build-blueprint.mjs` for blueprint. Not `redirects` in `astro.config.mjs`: those drop both.

Adding a project: follow "Adding a project: every theme" below, all of it.
Placings go in the optional `award` (chip text) and `awardEvent` (tooltip)
frontmatter strings; the card shows it bottom-right of the drawing and the
article header between the projects link and the name.

## Adding a project: every theme

The one list. A project is not added until every theme has its part, in the same change: a
painting without a Swiss drawing, or a drawing that does not move, is half done. Each step names the
test that fails when it is skipped; run `npm test` and `npx astro check` at the end.

1. **Content.** `src/content/projects/<slug>.md`, frontmatter as `src/content.config.ts` says:
   `title`, `summary`, `image` (legacy; only blueprint's share card still reads it), `technologies`
   (the first three go on the share card; use tags that a pill in `src/data/project-filters.ts`
   matches, or the project shows under no filter), `order` (the projects page, most impressive
   first; home has its own order), and the optional `barTitle`, `award`/`awardEvent`, `links`,
   `unlisted`. Assets under `public/assets/...`. Code lines in the write-up at most 68 characters
   (gallery rule). Fails: `astro check` (schema), `e2e/gallery-article.spec.ts` (long lines).
2. **Swiss drawing and its animation** (classic cards and article header, the classic home page,
   transit's map cards, and frozen for blueprint): `src/drawings/swiss/<slug>.svg`, drawn and
   animated by the rules under "Adding a project" in the Swiss playbook. It must move on
   `.swiss-card.is-hover`, inside `@media (prefers-reduced-motion: no-preference)`, and say what
   the project does (study two or three drawings of the same kind first). A new animated
   property is registered in `src/styles/drawing-properties.css`. Fails:
   `src/lib/swiss/drawings.test.ts` (no drawing; no gated hover animation),
   `drawing-frame.test.ts` (colours blueprint cannot freeze; an unregistered property).
3. **Swiss card wordmark** in `src/lib/swiss/card-text.ts`, and the drawing's **header offset**
   measured into `HEADER_OFFSET` in `src/lib/swiss/drawing-frame.ts` (from the played drawing's
   bounds, as the comments there show). Fails: `drawings.test.ts`.
4. **Gallery painting**: `src/assets/gallery/art/<slug>.jpg`, 1122×1402 like the others. Its art
   direction and image prompt are not kept in this repo: the painting follows the existing set's
   style (look at several before making one), and the owner approves it before it is committed.
   Then in `src/data/gallery.ts`: its caption in `PAINTING_TITLES` (lower case, a short title of
   the scene); its category, a home section or else an entry in `ELSEWHERE`; its card line in
   `CARD_LINES`, lower case, cut from the summary (unless it is a home row, whose sentence is
   used instead). Fails: `src/data/gallery.test.ts`.
5. **Transit**: bump `PROJECT_STOP_COUNT` in `src/data/system.ts` (the line extends itself). Its
   map card uses the drawing from step 2. Fails: `src/data/system.test.ts`.
6. **Blueprint**: the article and registry are generated (`npm run blueprint:content`, run by
   dev, prebuild and pretest) and the drawing is frozen by the same script; nothing to hand-write.
   Its share card is not: run `tools/generate_blueprint_og.py` (Blueprint specifics, Share cards)
   and commit the PNG. Fails: `themes/blueprint/src/content.test.ts` (no article; no share card).
7. **Share cards for classic, transit and gallery**: `npm run og -- --only <slug>` and
   `npm run og -- --only gallery/<slug>` (the gallery card needs the painting from step 4), plus
   `section-projects` and `gallery/section-projects` if the project is among the first four listed
   by `order`; review and commit the PNGs with `manifest.json` (Share images). Fails:
   `src/lib/project-og.test.ts` (a missing, stale or over-300 KB card).
8. **Home showcase**, only if the project goes on the home page: a row in `src/data/home.ts`
   (two a section, a few of every kind; it replaces one). Every theme that shows a home showcase
   reads it (classic `/`, gallery `/gallery/`). Move the project's gallery line out of
   `CARD_LINES` and its category out of `ELSEWHERE`, and give the project leaving home both.
   Look for home-only extras tied to the leaving project's drawing (`swiss-home.css`,
   `scripts/swiss/home-sound.ts`). Fails: `src/data/home.test.ts`, `gallery.test.ts`.
9. **Derived, nothing to do**: the sitemap (listed projects, read in `astro.config.mjs`),
   `llms.txt`, prev/next, the "N+ projects" counts, blueprint's crawler stubs.
10. **Look at it** in every theme: `/projects`, `/transit/projects`, `/gallery/projects`, the
    article in each, and blueprint's workshop wall from a build.

Renaming a slug instead: see the paragraph above on `RenameRedirect`.

## Share images

Classic/transit use committed 1200×630 Swiss PNGs in
`public/assets/images/og/<slug>.png`. Projects, music and about (classic and
transit) use `public/assets/images/og/section-{projects,music,about}.png`;
home keeps `public/assets/images/og.png`. After adding a project or changing its title,
wordmark, award, first three technologies or drawing, run `npm run og`.
For one card use `npm run og -- --only <slug>` (`site` selects the default; `section-projects`, `section-music` and
`section-about` select the section cards).
This is manual only: build never generates images and no content is rewritten.
The script starts/reuses Astro at localhost:4361 (`OG_BASE_URL` overrides),
waits for real fonts and decoded photos, and captures every project, including
unlisted ones, plus the home and section cards. Section text lives in
`src/data/section-og.ts`: the projects mosaic uses the first four listed builds
by order, music derives its release count from `src/data/music.ts` and uses
`SwissOgMusic.astro` for a static scope/VU illustration, and about uses the
profile photo cropped at `center 60%` like the about page. Their text, selected
drawings/framing, illustration and photo bytes are covered by the same stale
guard. Regenerate after changes to these inputs or listed project ordering/count.

The card is an exact 600/600 split: paper cells on the left and a full-bleed
ink drawing panel on the right. The left rows are 120/390/120px with 48px
cell insets, derived from the site gutter; its six-column grid uses 64px
columns and 24px gaps. Branding and a section kicker occupy the top cell;
the main cell top-aligns the award, General Sans 600 wordmark (at most two
lines), and the full descriptive title immediately beneath in muted General
Sans 500. Long descriptive titles wrap to preserve legibility. The bottom
cell holds up to three tracked-uppercase technologies. The default uses
Chillax rohan.jk, software & ai, computer engineering @ ntu, and the played
this-website drawing (also covered by its input hash).

Review every changed PNG at 1200×630, 600×315 and a 300px-wide downscale;
check wordmarks, grouped titles, fully played drawings, tags and awards.
Commit the reviewed PNGs together with `public/assets/images/og/manifest.json`.
`src/lib/project-og.test.ts` rejects missing/wrong-size PNGs and stale input
hashes (including the template, shared CSS, framing, logo and font bytes).

Tweak `src/components/SwissOgCard.astro` and `src/styles/swiss-og.css`, then
preview `/og/<slug>`, `/og/site` or `/og/section/{projects,music,about}` at
1200×630 and regenerate. These standalone
routes are noindex, unlinked and excluded by the sitemap allowlist. Drawings
use `drawingFor`/`headerViewBoxFor`, `.swiss-card.is-hover`, no transitions,
and the no-preference media state so all final drawing details are present.

**Gallery cards** come from the same command, manifest and test: `npm run og` captures
`/og/gallery/<card>` (`src/pages/og/gallery/[card].astro`, `components/gallery/OgCard.astro`,
`styles/gallery/og.css`) into `public/assets/images/og/gallery/<slug|site|section-*>.png`, manifest
keys `gallery/<name>` (`--only gallery/bqst`). Layout: the dawn ground, 40px margins, the painting
on its paper at 440×550 beside a 24px gap and a panel
in the project's category colour (`categoryOf`) with the black rohan.jk tag, the short name
(`barTitle`) as large as its longest word allows, and the write-up's title under it at 34px, the
size that still reads with the card shown 400px wide. The painting side is the site's own markup: `GalleryPicture` (with its plate)
in a `.painting.pg-art` box, so fit, paper and the plate's size and place follow shared.css;
the kite has no title and the wall no captions. The placing, if any, is a second black tag on the
rohan.jk tag's row. Home is the kite on its paper with the name
and the home line; projects the first four listed paintings two by two; music the first song's
painting; about the about painting (text and paintings: `src/data/gallery-og.ts`). Neue Montreal
comes from the committed `.otf` through tokens.css; the generator waits for it like the other
faces. Gallery screenshots are mostly painting, so the generator re-encodes them with sharp as a
dithered 256-colour PNG (about 150 KB instead of about 800 KB; same input, same bytes); classic's
stay plain screenshots. Their stale guard hashes the gallery template files, the paintings' bytes
and the text, not `art.ts` (it needs Vite): if its paper sampling changes, rerun `npm run og`.
GalleryLayout falls back to the gallery home card when a page has none (`galleryOgImage`).
The gallery's canonical and `og:url` are classic's; the images and titles are its own.

## Build pipeline

`npm run build` = `astro check && astro build && node tools/build-blueprint.mjs`.
The blueprint step installs sub-app deps if needed, syncs content, runs the
sub-app's Vite build with base `/blueprint/`, and copies it into
`dist/blueprint/`. Blueprint-only assets (Be Vietnam Pro/Chillax fonts, music
covers/tracks, profile, logo) live in `themes/blueprint/public/`; site-shared
assets (`/assets/`, `/downloads/`, `/docs/`) are resolved to the site root by
`themes/blueprint/src/base.js` `asset()` — don't duplicate them.

## Machine readability

`/llms.txt` (src/pages/llms.txt.ts) is a plain-markdown index for AI
consumers, generated at build from the content collection — site summary,
theme explanation, and canonical classic URLs per listed project. It updates
itself when projects are added; nothing to maintain.

## Deep links & 404

Classic/transit routes are pre-rendered files — no 404 involved. Blueprint is
the only SPA: a cold hit on `/blueprint/<anything>` is served by the site 404
page (`src/pages/404.astro`), whose inline script bounces to
`/blueprint/?p=<path>`; the app's decoder (in `themes/blueprint/index.html`)
restores the URL. Keep that pair intact.

A missing `/gallery/...` address takes the same file; its script hides the page
before `<html>` and replaces the address with `/gallery/404/?p=<path>`
(`src/pages/gallery/404.astro`, gallery-styled, its link to `/gallery/`), which
puts the asked-for address back in the bar. `e2e/gallery-404.spec.ts`.

## Local dev & preview

- Astro app: `npm run dev`. Blueprint alone: `npm run dev` inside
  `themes/blueprint/` (it runs at `/`, unprefixed — base only applies to
  builds).
- Full-site preview exactly like GitHub Pages (incl. blueprint deep-link
  reloads): `npm run build && python3 tools/preview-ghpages.py dist 4200`.
  A plain static server will 404 on blueprint deep links — that's expected;
  use the preview script.

## Tests

- `npm test` — vitest, about 3 s (includes theme-paths blueprint cases).
- Browser tests (Playwright, one Chromium, one worker, muted) come in tiers, picked by tags in the test titles:

  | Command | Runs | Time (local) | When |
  |---|---|---|---|
  | `npm run test:e2e:smoke` | `@smoke` (41 tests) | about 1.5 min | what CI's push and deploy gate runs |
  | `npm run test:e2e:core` | `@core` and `@smoke` (about 150) | about 3-4 min | after any change, before every commit |
  | `npm run test:e2e` | everything but `@slow` (about 590) | about 25 min | before shipping, and after the changes listed below |
  | `npm run test:e2e:all` | everything, the `@slow` fuzz too | about 30 min | nightly in CI (`nightly.yml`, four shards) |

  Core is a smoke of every route in every theme (`swiss.spec.ts` for classic, `routes.spec.ts` for transit,
  gallery and blueprint, with no sideways scroll on a desktop or a phone), every widget mount filled in every
  write-up in classic, transit and gallery (`routes.spec.ts`), every theme switch (`theme-switch.spec.ts`), the
  gallery's site rules (`gallery-site.spec.ts`: indexable, slashes, links that stay in gallery), and one test of
  each gallery page's key interaction and fit. Tag a new test `@core` only if it is quick and guards something
  every change could break; everything else belongs in the full tier.

  Run the full tier (or at least the spec files named) after a change to:
  - the transit engine, rides, the map or its cards: `rides`, `robustness`, `layout-shift`, `layout`,
    `room-diagram`, `a11y-motion`;
  - classic's home, sound or touch: `swiss-*`, `mobile-classic`, `default-theme`;
  - a widget or chart (`src/lib/visuals`, `src/scripts/article-widgets.ts`): `article-widgets`, `gallery-widgets`,
    `layout-shift`;
  - gallery: the `gallery-*` spec for the page touched, and `gallery-sound` after any sound or press handling;
  - theme controls or routing: `theme-switch` (all of it is core), `blueprint-navigation`.
- Locally: `npm run build`, serve `dist` on a port of your own (`npx astro preview --port 4471`), and set
  `PW_BASE_URL=http://localhost:4471 PW_STATIC_BASE_URL=http://localhost:4471` so the config starts no server and
  the blueprint tests run (without `PW_STATIC_BASE_URL` they skip; `astro preview` serves blueprint's deep links).
- Offline by design: `playwright.config.ts` points every host but this machine at `e2e/third-party-stub.mjs`, which
  answers an empty 200 (it starts as a webServer). A test never waits on the internet; GoatCounter's script is the
  stub's empty file. Use `page.route` in a test only when it needs a third-party response of its own
  (`analytics.spec.ts`); route turns the HTTP cache off for that page.
- A wait in a test waits for a condition (`expect.poll`, `waitForFunction`, an animation's `finished`), not a
  fixed time, unless the time is what is under test (an interrupt 90 ms into a ride, a press inside the first-press
  window, "nothing played within 300 ms").
- `theme-switch.spec.ts` asserts every switch's
  links (classic+blueprint+gallery in transit's theme menu, which it also drives by
  mouse and keyboard; transit+blueprint+gallery in classic's switch, and the rail's
  two-by-two grid) and round-trips each theme to gallery and back on
  every kind of page, on desktop and a phone; its blueprint cases need
  `PW_STATIC_BASE_URL`. Extend these when touching theme controls.

## Going live (the whole procedure)

1. Work on `astro-site` (rebased on origin tip). Run `npm run build`,
   `npm test`, `npm run test:e2e` (the full tier) locally — all green before shipping.
2. `git push origin astro-site`
3. Trigger the deploy: `gh workflow run deploy.yml --ref astro-site`
   (or GitHub → Actions → "Deploy to Pages" → Run workflow from astro-site).
4. Watch it: `gh run watch` (or `gh run list --workflow=deploy.yml -L 1`).
5. Verify live: rohanjk.xyz, /transit, /blueprint, and one blueprint deep
   link (e.g. /blueprint/projects/bqst reload) + a theme round-trip.

Rollback: re-run the workflow from the previous good commit
(`gh workflow run deploy.yml --ref <sha-or-branch>` is not supported for
arbitrary shas — instead revert the commit on astro-site, push, re-run).

## Blueprint specifics worth knowing

- **Analytics**: GoatCounter is wired inside the SPA (`themes/blueprint/index.html`
  loads the snippet with `no_onload`; `src/main.js` counts pageviews on every
  route change and fires the same named events as classic: `audio-play`,
  `resume-download`; classic, transit and gallery also log `switch-to-<theme>`).
- **Fonts**: Be Vietnam Pro + Chillax + Kids Word live in
  `themes/blueprint/public/fonts/`. NOTE: Kids Word (the handwritten
  "try these!" note) is licensed personal-use-free / commercial-needs-license
  (originfonts.com) — revisit if the site's purpose changes.
- **Derived content**: the about-page "N+ projects built" stat computes from
  the generated registry (listed projects only) — no manual bump needed.
- **Resolution story**: horizontal field is held constant below 16:9 (vertical
  FOV widens, capped at 62° — narrower laptops were cropping the console);
  renderer pixel ratio is floored at 1.5 so 1x-DPR work laptops aren't soft;
  every canvas-texture plane needs `texture.anisotropy = 8` (the tilted meter
  bridge shipped without it and blurred — that's the first thing to check if
  someone reports blur).
- **Canvas checklist (recurring bug)**: every NEW canvas-texture surface in
  blueprint must ship with (1) 2x backing store + `ctx.setTransform(2,0,0,2,0,0)`
  with logical draw coords, (2) `texture.anisotropy = 8`, (3) 800-1000 logical
  px per world-metre. The meter bridge, VU faces, and the track sheet each
  shipped at 1x and had to be retrofitted — audit with
  `grep -n "createElement('canvas')" themes/blueprint/src/*.js` and check each
  hit before shipping a new surface.
- **View-transition ghost gotcha**: an element that animates its own
  entrance/exit across swaps must NOT be given its own
  `view-transition-name` group — while the router's view transition runs, a
  named element is painted only through its frozen group snapshot, so CSS
  transitions triggered on `astro:page-load` play invisibly and the element
  pops into its final state (this broke the classic sidebar's slide/fade;
  the `classic-sidebar`/`classic-noise` groups were removed). The original
  fading-ghost artifact was actually caused by the fade-out
  identity-transform containing block, fixed separately in default.css.
- **3D canvas gotchas** (bit us repeatedly): coplanar canvas planes z-fight
  (shimmer) — offset stacked planes by ~0.001 in z; canvas planes referencing
  materials before they exist TDZ-crash the whole boot — after any change,
  load the page and check the console, a blank cream page means exactly this.
- **Title/pref conventions**: tab titles follow "section - rohan.jk";
  `site:themePref` gains the value `blueprint` (and `gallery` from gallery links).
- **Phone gate**: blueprint AND transit are desktop-only, so both run the
  same capability check (coarse pointer AND viewport < 1024px — no UA
  sniffing) and redirect phones to the CLASSIC equivalent path
  (`/blueprint/projects/x` and `/transit/projects/x` → `/projects/x`).
  Blueprint's gate lives in its shell + share stubs; transit's in
  `src/layouts/Layout.astro`. `?desktop` bypasses either for demos.
  Touchscreen laptops/desktops are unaffected (fine pointer available).
- **Share cards**: blueprint has its own OG cards in the drafting aesthetic.
  Images are COMMITTED at `themes/blueprint/public/og/<slug>.png` +
  `blueprint.png` (generic) — regenerate after adding/renaming a project with
  `uv run --with pillow --with fonttools --with brotli tools/generate_blueprint_og.py`.
  Six listed projects have no card yet (named in `NO_BLUEPRINT_OG_YET` in
  `themes/blueprint/src/content.test.ts`): the generator still pastes the legacy
  frontmatter `image` banner, a placeholder for the newer projects, so what their card
  should show is undecided. Their stubs point at a missing image until then.
  `tools/build-blueprint.mjs` emits crawler stubs (real index.html files with
  OG meta + SPA redirect) into `dist/blueprint/{music,about,projects[,<slug>]}`,
  canonical → the classic page. Stub'd URLs also skip the 404 detour for
  browsers; only unlisted-article deep links still go through 404.astro.

## Blueprint sub-app internals

See `themes/blueprint/AGENTS.md` and `DESIGN.md` for the 3D scene
architecture, canvas-resolution rules, and transition specs. Known deferred
debts (tracked in docs/superpowers/specs/2026-07-21-blueprint-theme-fold-in-design.md):
~600KB chunk (code-split candidate),
box()/wallFraming() duplication across scene files.


## Swiss theme playbook

Read this before changing classic root pages or the Swiss design components.
The `swiss` source names are retained; there is no separate Swiss theme.

**Grammar.** Every page except the home page (its own section below) is a
split: a rail (title, count, filters or
portrait) on the left in the darker `--tint` (currently `--paper-2`), and a
field of shared-edge cells on paper. Cells share hairlines (`--tint-hair`),
labels sit top-left in `.sw-label` tracked caps, one accent (`--accent`,
periwinkle) is used only for meaning: active nav, links, hover wordmarks,
and one mark per drawing. No radius anywhere. Fluid
root font-size (`swiss.css` on `html.theme-swiss`); all sizes in rem.

**Files.** `swiss.css` = tokens, nav, footer, rail heading, rail link
cells. Page CSS lives beside the page: `swiss-cards.css` (projects grid +
card + tilt/depth contract), `swiss-music.css`, `swiss-about.css`,
`swiss-article.css` (+ `swiss-widgets.css` for shared widget overrides),
`swiss-swatches.css`, `swiss-home.css`. Scripts in `src/scripts/swiss/`: `tilt.ts` (pointer
tilt: static `.swiss-card` hit area, transform on `.swiss-card-inner`),
`home.ts` (the home page, see below),
`music.ts` + `music-viz.ts` (one shared Audio attached to the document so
analytics sees plays; analyser canvases measure their `.sw-meter` cell, not
the pinned canvas box; outro fade, Media Session), `testimonials.ts` (rAF
loop owns countdown + ring; no visible controls by design: pointer hover
or keyboard focus pauses, a tap does not; reduced motion rotates nothing
and `swiss-about.css` lays every quote out stacked), `filters.ts`,
`clock.ts`, `reveal.ts` (line wrappers only; no fades).
At rest, the waveform, spectrum and scope canvases show each meter frozen on a
moment of its snippet, dimmed: one frame of waveform, the average spectrum, a
cloud of scope dots and the correlation marker. Rest and live are drawn by the
same function (`drawSignal` in `music-viz.ts`) on the same canvas, and the
intro and outro crossfade them. Keep it that way: two separate drawings (a
filled envelope, then an SVG copy of the live trace) were both tried and Rohan
found neither matched the live look. Its data is the committed `src/data/music-rest.json`; after adding
a song or replacing a snippet run `npm run music:rest` (needs ffmpeg; builds
never do) and commit the JSON. A song without an entry simply shows no picture. Every script must
init on `astro:page-load` and clean up on `astro:before-swap` (the one exception
is `sound.ts`, which lives for the whole visit so a sound can play through a
page change).

**Sound.** Made by **soundfeel** (npm, pinned exact in `package.json`; Rohan's own library, extracted from
this site's first engine). Off until the visitor turns on the "sound" switch (a chip at the end
of the nav bar, or fixed top right on the home page, which has no nav; markup in
SwissLayout, styles in `swiss-sound.css`; remembered in localStorage
`sw-sound`). An element marked `data-sound-on` (the home page's "click to
explore work" cue) also turns it on when pressed, but only for a visitor who
has never chosen. Browsers play nothing before a first press, so that cue is
how most visitors get sound. Touch devices (a primary pointer that is coarse or cannot hover; a
touchscreen laptop used with a mouse counts as desktop) get no sound at all: no switch,
and the cue reads "tap to explore work" (both wordings are in the markup;
`swiss-sound.css` shows one, on the same touch query as `sound.ts`). Every sound is made
live from code, no audio files, and soundfeel (`soundfeel/core` plus the catalogue's
`soundfeel/more/system` family, for the résumé download: about 16 KB gzipped) is only downloaded when it may be needed: sound left on from an earlier visit,
or the pointer, focus or a touch reaching the switch (or, for a visitor who has never chosen, the
`data-sound-on` cue). `sound.ts` imports it dynamically and nothing else may import it statically
(type imports are fine; the soundfeel article's demos use a copy of its model, see Widgets).
Why the early fetch: soundfeel creates its audio only while the browser still counts the press
that switched sound on (`navigator.userActivation`, about 5 s in Chromium), and the site does not
make an AudioContext of its own. If soundfeel arrives later than that (a very slow connection),
sound is on but silent until the visitor's next press anywhere, which starts it. A press on a card
or section link made while soundfeel is still arriving keeps its sounds (`playPress`: the tap,
then the tonal sound) and plays them when it arrives, if within `PRESS_LATE_MS` (250 ms, about
the fold's length; later they would sound stray). One press at most: a newer press, switching off
or the cutoff drops it, and a dropped tap is forgotten (`struckLink`), so a press still held
gets tap and tonal sound together on release. Hover and the home page's scroll sounds are simply
dropped while it loads. The e2e tests in `swiss-home.spec.ts` cover each case with the chunk
delayed or held back.
`src/data/soundfeel.ts` is the record of what plays where (`ROLES`: each moment, soundfeel's
sound for it and any dial off its default), the section chords (`SECTIONS`) and the home
page's fields, all chosen by Rohan by ear, plus the list of things tried and dropped: read it
before adding or changing a sound, and do not add more unasked. `data/soundfeel.test.ts`
pins every note to the pitches Rohan chose.
`scripts/swiss/sound.ts` (loaded by SwissLayout) plays the sounds every page shares, and lives
for the whole visit. There is no automatic mode: since soundfeel 0.4.0 it is a separate import
(`soundfeel/auto`) that the site does not load, so nothing sounds unless the site's markup says
so and the script plays it with `playRole()`. soundfeel owns the on/off state: once it is loaded it
runs the switch itself (`data-sound-toggle` on both switches; a press starts sound that is on
but not yet started, otherwise flips it) and sets `aria-pressed`; `sound.ts` keeps no copy, it
watches `aria-pressed` and mirrors `isEnabled()` into the label and `sw-sound` (soundfeel runs
with `remember: false`). Before soundfeel is loaded a press on the switch can only mean "on".
Do not reintroduce a site-side "started" or "on" flag: two sources of truth is how the switch
once needed two presses to mute. Its rules:
- hover: an element clicks on hover only if its markup carries `data-detent`
  (`"small"` for the higher one), so mark new links and buttons there. Not while the page
  scrolls (300 ms), not over a playing song, and not for a page drawn under a still pointer:
  a hover needs the mouse to have moved since an element was last added to the page
  (`movedAt > changedAt`), so after a page change the new page's link under the pointer stays
  silent until the pointer leaves and comes back (Rohan heard the menu link he had just
  clicked sound again). Covered by the strike test in `e2e/swiss-home.spec.ts`.
- press: only where the markup carries `data-press` (`"notch"` on an article's contents
  links, `"rocker"` on the project filters); also the narrow-window menu and contents
  disclosure, a copied command (`sw-copied` from `lib/chrome/copy-lines.ts`), the résumé download.
- page change: the fold on the section's chord, the bloom opening an article,
  lift/settle on links marked `data-sound` (next/previous).
- the strike (Rohan's choice by ear, Dec 2026): soundfeel 0.3.0's fold starts quiet, so a
  press on a section link or project card also plays `tap`, at `pointerdown`, and the
  fold/bloom follows at `astro:before-preparation` (the click, on release). Only a primary
  mouse press with no modifier, on a same-origin link the router will follow to another
  page (no `target`, `download`, `data-astro-reload`, `data-sound`; not the current page).
  Touch, pen and Enter strike together with the tonal sound in `astro:before-preparation`
  (a pen's or finger's pointerdown comes before the browser counts the press, so a first
  press of the visit could not sound there); a press
  dragged off the link is a tap alone; never two taps per press (`struckLink`). A key press clears
that record (so an abandoned mouse press cannot silence a later Enter), except while the primary
button is still held (`held`): a Shift tapped mid-press must not make the release tap again.
`scripts/swiss/home-sound.ts` adds the home page's sounds from the events
`home.ts` sends (`sw-home-field`, `sw-home-hit`, `sw-home-tick`); it reads
no drawn state off the page. Its pads are soundfeel's `pad()`, started once soundfeel arrives
(`onLoaded`). Debugging: `localStorage.setItem('soundfeel-debug', '1')` and reload makes
soundfeel log every sound played or skipped (the e2e strike test reads that log).
Testing first presses: Playwright's locator, expect and evaluate calls, and `page.reload()` in
Chromium, grant user activation for about 5 s, which lets soundfeel start audio with no press;
the sound tests read boxes first, wait `ACTIVATION_MS`, and press with raw `page.mouse`. A first-press test with
sound left on holds soundfeel (`probe(page, 'held')`) and releases it only after that wait: timed from the fetch,
the hold raced `goto`'s load event (which waits for the analytics script from gc.zgo.at), and when that was slow
soundfeel arrived inside the box reads' activation and started audio with no press (Dec 2026, failing on every
commit). `startedByThePress` checks that precondition, so a broken one fails under its own name.
Browser runs are muted (Rohan hears them through his speakers otherwise): `--mute-audio` in
`playwright.config.ts` and in every `chromium.launch` under `tools/`; any script that opens a
page in WebKit, which has no mute flag, routes every connection to the speakers through a zero
gain in an init script (as soundfeel's own `e2e/test.ts` does). Muting changes only the output,
not the page's AudioContexts or what soundfeel logs, so the sound tests are unaffected.
Upgrading soundfeel: read the package's `CHANGELOG.md` (its upgrade table, and any list of
behaviour differences for a site without automatic mode), pin the new version exactly, keep the
import on `soundfeel/core` plus the families `ROLES` needs (`data/soundfeel.test.ts` fails if a
role names a sound outside them), and run `npm test`: `src/lib/sound/sound.test.ts` compares
the article demos' copy of the model with the installed library. 0.4.0 (Dec 2026) made the default
import the whole catalogue (41 KB), added `soundfeel/core`, and moved automatic mode out to
`soundfeel/auto`; the site dropped `auto: false` and moved to `soundfeel/core`, with no audible change.
On the home page each project card has a node on the line: when the ball
reaches it the card is `.is-lit`, its drawing plays, and its outline is traced
by the ball's travel (`--from`, `--surge`, `--surge-back`); see the header of
`home.ts`. Hover does not complete that outline.

**Home page.** `src/pages/index.astro`, styles `swiss-home.css` (scoped
under `body.sw-home`, classes `sw-home-*`), script `scripts/swiss/home.ts`,
content and order `src/data/home.ts`, line graphics
`src/lib/swiss/home-lines.ts` drawn by `SwissHomeLine.astro`. It is a
designed page, approved as it is: change what it looks like only when asked.
- No site header (`hideNav` on `SwissLayout`) and no footer: the hero's three
  chips are the navigation, the end of the page has a card per section, the
  socials and the theme switch. The skip link and `<main>` stay.
- Three fields of colour (paper, purple, ink). Each section lies over the
  foot of the one before, clipped to a circle that `home.ts` grows with the
  scroll. Everything is a function of the scroll position, so scrolling back
  undoes it; only the hero figure's trace-in on load runs on time.
- One line with a ball at every width; only where it runs changes, and that
  is CSS alone (`--sx`, two media queries in the motion block): down the
  middle at 900px and wider, with the content in two halves either side;
  down the left margin below 900px, with everything after the hero laid out
  beside it (`--beside`) and never under it (Rohan wanted it not to cut
  through the cards on a phone). The phone hero's copy keeps its own margin
  and lies over the line instead: `home.ts` measures `--cover-top` and
  `--cover-end`, and the two copies of the line that pass the copy leave a
  gap there. (Not a paper box behind the copy: the name stays above the
  first field's purple disc, where a box would show.) There a card's node is a bar reaching from the line to
  its top left corner, and the outline is traced from that corner. `home.ts`
  reads the checkpoints' and cards' boxes and has no width test. (Until
  Dec 2026 phones had a row of circles at each section's foot instead; it
  was removed, not hidden.)
- `HIT` and `DRAW_HIT` in `home.ts` differ on purpose. `HIT` (62% of the
  screen) is where the ball meets a field's checkpoint and the field opens.
  The motifs still time themselves from `DRAW_HIT` (72%), where the
  checkpoint used to be: it was moved later by eye and the drawings were
  left where they were. Do not merge them.
- Ripples: each field after the first has rings round its checkpoint
  (`svg[data-home-ripple]`), drawn outward by `--reach`
  as its disc grows and faded out after it opens, over the same stretch of
  scroll as the hero figure fades after the first field opens (Rohan liked
  the first one's pace; they used to differ by screen size). They are deliberately much
  quieter than the hero figure's, and each ring out starts fainter than the
  last so they trail off (Rohan's choices). The hero disc and its own
  continuation are separate and were left as they are.
- A closed field's own copy of the line is hidden until it starts to
  open (`.is-opening`), so each checkpoint dot sits in front of the line.
- The motifs are drawn by the scroll (`--q`), not played on a timer. That is
  Rohan's choice.
- All motion styles sit under `html.js` and `prefers-reduced-motion:
  no-preference`. Without either, the page is fully built: every field in
  full, a dome on each boundary, all text shown. `html.js` is set by an
  inline script in the layout's head before first paint (and after each
  client-side swap); setting it later made the no-JS layout paint first and
  jump (the CLS test in `layout-shift.spec.ts` catches this).
- `--under` and `--lift` (the overlap between fields) are in `lvh`, the
  rest in `svh`. `home.ts` times each disc by `window.innerHeight`, which on
  a phone grows to the large viewport when the toolbar collapses; with the
  overlap in `svh` the old field ended above the bottom of the screen and
  the page showed through in a corner. Not reproducible in desktop Chromium,
  where the units are equal.
- `home.ts` restarts itself when `prefers-reduced-motion` changes while the
  page is open, and its cleanups clear every inline style and class it set,
  so the static layout is never left with a half-grown clip. Keep cleanups
  complete when adding state. The load trace-in has its own frame handle;
  the scroll-driven draws (wipes and scroll indicator) share one frame
  callback that reads `window.scrollY` once, before any of them writes a
  style, and pass it in. Do not read `scrollY`, `scrollHeight` or a box in a
  draw after a style write: it forces a second style pass every frame
  (measured on a throttled scroll). Read layout in `measure` instead (the
  page's scroll end, `end`, used by the ball and the ripples, is read there).
  Rewriting an inline style with the value it already has costs nothing
  measurable (Chromium does not invalidate), so draw does not cache its
  writes except where a cache gates other work (the ball, the figure's
  `--reach`, the ripples). A row's drawing is only reset (snap class plus a
  forced layout) if it has played.
- Keyboard focus on a link in a field that is still closed scrolls its card
  to the middle and far enough for the field to open (`onFocus` in
  `home.ts`). Without it, Tab could land on a card hidden outside its disc.
- A project card is one link: the name's anchor is stretched over the whole
  row, so `.sw-home-row-text` must never get a transform (it would become
  the box the link stretches to). The row shows the focus ring.
- `swiss-cards.css` is not loaded on the home page. The drawing wrapper
  carries `.swiss-card` only so each drawing's `.swiss-card.is-hover` motion
  applies.
- Every row in `src/data/home.ts` must be a listed project with a drawing
  and a card name: the page refuses to build otherwise and
  `src/data/home.test.ts` checks it. The numbers on the end cards are
  counted from the content at build time.
- Tests: `e2e/swiss-home.spec.ts`, the home test in
  `e2e/swiss-mobile-home.spec.ts`, the phone line test in
  `e2e/swiss-mobile-touch.spec.ts`, `src/data/home.test.ts`.

**Phones (touch, or ≤899px).** Home is a poster of one screen (`100svh`:
disc top right, then name, sentence, chips and scroll cue at the foot) and
scrolls on from there, with no top bar. No theme switch, no filter chips,
no card tags; socials only on home and about. Touch targets ≥ 44px
and copy ≥ 16px are asserted by the mobile specs. On desktop the theme switch
is four equal cells, current one inked: two by two in the rail on projects/music,
sharing the social links' two equal columns above them, and four in a row boxed in
the footer and at home's foot; the top nav keeps the underline. So a phone reaches
gallery only by its address or a shared link, not from classic.

**Adding a project.** The full list for every theme is "Adding a project: every theme" near the
top; this is how the Swiss drawing is made. `src/lib/swiss/card-text.ts` holds the wordmark shown
on the card and as the article H1.
`src/drawings/swiss/<slug>.svg`: viewBox `0 0 400 300`, fill none, stroke
currentColor 2px (1.25 for fine detail), ONLY `currentColor` and
`var(--accent)`; cards invert to ink on hover so fills that mean "the
surface" must use `var(--card-surface, var(--paper))` in the SVG's own
`<style>` (not as an attribute). Keep the top ~65 units clear (wordmark
sits there). Hover rules key on `.swiss-card.is-hover`, gated by
`prefers-reduced-motion: no-preference`, transitions ≤ 0.9s on the house
ease `cubic-bezier(.2,.7,.2,1)` (patentease bar, careersphere routes,
analyst ticks). Line draws use `stroke-dasharray: 100` with
`pathLength="100"` on each path so the whole ease plays out. Parts that
move, rotate or scale (bqst dials, atlas pins, patentease bar, systems
depth, yourcast playhead, analyst stamp, this-website split) transition a
registered custom property (the `@property` block in `src/styles/drawing-properties.css`;
inline SVG `<style>` cannot register one) instead of `transform`, so they
redraw as vectors and never soften then re-sharpen. Fades use
`fill-opacity`/`stroke-opacity` (or a registered 0..1 property that
multiplies each element's own opacity), never `opacity`, for the same
reason. Undrawn dashes rest at `stroke-dasharray: 100 102;
stroke-dashoffset: 101` so a round cap leaves no dot. A fill that fades in
must rest on `transparent`, not `none` (none cannot interpolate).
A vitest (`src/lib/swiss/drawings.test.ts`) fails if a project has no
drawing, no hover animation inside the reduced-motion gate, no wordmark or no
header offset; `drawing-frame.test.ts` fails if blueprint's freezer can't resolve
one (use only the colour tokens above), and if a drawing transitions a
custom property that `drawing-properties.css` does not register: an
unregistered one does not animate, it jumps to its end value (the
clickstream engine card shipped that way once, because the registration
was only in a local copy of the file). Header centring offsets live in
`src/lib/swiss/drawing-frame.ts`; a new animated property goes in
`src/styles/drawing-properties.css`. The article header shows the same drawing large, in the inverted
(hovered-card) colours, played once on arrival; `headerViewBoxFor(slug)` in
`src/lib/swiss/drawings.ts` holds a measured per-drawing vertical offset
that centres it (re-measure if a drawing changes shape). Dev builds also
list unlisted projects in the grid with a dashed "unlisted" tag; production
never does.

**Widgets in articles.** Canvas colours come from `swissPalette(accent)` in
`src/lib/visuals/themes.ts`, rebuilt from the live `--accent` on every
page load; legends must read the same palette values (never hardcode a
hex in `swiss-widgets.css`; use `--accent`, `--w-good`, `color-mix`).
Canvases are sized by `sizeCanvasWithDpr`, which pins the CSS box to whole
pixels so text stays crisp.

Widget rules (Rohan's): show only what's needed to understand the widget;
the paragraph before every `<div id>` must say what it shows and what to
do; don't add widgets for the sake of it (fold ideas into one); controls
wrap, never scroll sideways. Explorable beats a click-through stepper
(pick a point, flip a mode, drag a slider). Buttons: actions (next, start,
order, guess) wear the accent wash, back/restart are solid ink, view
switches stay paper with an accent border when selected; one rule in
`swiss-widgets.css`. Sliders are Swiss-styled (hairline track, accent fill,
square thumb, 44px hit area). Newer widgets live as shared modules used by
every theme (`src/lib/visuals/qla2-widgets.ts`, `qls-widgets.ts`,
`mle-replay.ts`, `room-run.ts`, `mpst/` (the MPST article's two tanh demos and its signal-flow drawing), `soundfeel.ts` (the soundfeel article's demos: they take a sound apart,
which soundfeel's public API does not offer, so they play a copy of its model in `src/lib/sound/` through
their own small player, never the site's sound or its switch; `src/lib/sound/sound.test.ts` fails if the
copy stops rendering what the pinned soundfeel renders, so re-check it when upgrading soundfeel), each with its own stylesheet); older ones
(bqst, chord, analyst, research) are still duplicated between
`src/scripts/article-widgets.ts` (classic + transit) and
`themes/blueprint/src/article-widgets.ts`, so fixes there land twice until
they are consolidated. `src/scripts/default/*` is the retired classic
theme's code, no longer loaded. Every number a widget shows must come from
the project's own repo or data file.

**Motion.** `--dur-fade` (250ms) and `--ease-house` in `swiss.css` are the
single source for colour fades; the music row fades through registered
colour tokens (`--t-ink` etc.) and `music-viz.ts` reads `--dur-fade` so
the canvases move in step. Per-frame audio readouts use the frame
timestamp and `AudioContext.getOutputTimestamp()`, not `currentTime`.

**Accent.** `src/lib/swiss/accents.ts` (`DEFAULT_ACCENT`; 44 candidates
with contrast at `/swatches`, unlisted + noindex). `tintOf()` derives
a wash if fields should ever carry colour again (`--tint` in `swiss.css`).

**Icons.** `public/favicon.svg` is the R mark from `public/logo.svg` (ink,
paper in dark mode); the PNG/ICO set is the same mark rendered black on
paper. Re-render all of them together if the mark changes.

**Verify.** `npx astro check`, `npm test`, `PW_BASE_URL=http://localhost:4321
npx playwright test e2e/swiss*.spec.ts e2e/default-theme.spec.ts
e2e/mobile-classic.spec.ts e2e/theme-switch.spec.ts e2e/layout-shift.spec.ts`
(the sitemap and blueprint phone-bounce cases need a built `dist/` served
statically with `PW_STATIC_BASE_URL`). If the working tree carries untracked
WIP that breaks `astro check`, verify the build from a clean worktree of
HEAD with `npm ci`, as the deploy will. Screenshot at 1440 and 2000+ plus
iPhone 13 portrait and landscape before calling layout done.


## Gallery theme

The fourth theme, at `/gallery/*`, released Dec 2026 as a visible theme. Every other theme's switch
offers it and its menu offers them (Site structure above); it is indexable with its canonical and
`og:url` on the classic page, out of the sitemap, and named in `llms.txt`, by the same policy as
transit. Only its page-not-found page is `noindex` (GalleryLayout's `noindex` prop, as SwissLayout's).
It works on phones and tablets: no phone redirect, and on a phone its menu offers classic only. Below
700px its top bar spreads the wordmark and the three links margin to margin with equal gaps
(`shell.css`; `gallery-nav.spec.ts`).

**Namespace.** Everything gallery-only lives under these paths; nothing here is
imported by another theme, and gallery imports no other theme's stylesheet.

| What | Where |
|---|---|
| Routes | `src/pages/gallery/{index,about,music,404}.astro`, `src/pages/gallery/projects/{index,[slug]}.astro` |
| Layout | `src/layouts/GalleryLayout.astro` (`<html class="theme-gallery" data-page>`) |
| Components | `src/components/gallery/*.astro` |
| Styles | `src/styles/gallery/*.css`, every rule under `html.theme-gallery` |
| Scripts | `src/scripts/gallery/*.ts` |
| Theme data | `src/data/gallery*.ts` (plus `gallery-music.json`) |
| Build helpers | `src/lib/gallery/*.ts` |
| Paintings | `src/assets/gallery/art/` |
| Fonts | `public/fonts/gallery/` (Neue Montreal `.otf` as supplied, Geist Mono; fallbacks are system faces) |
| Browser tests | `e2e/gallery-*.spec.ts`, helpers in `e2e/gallery-helpers.ts` |

Reuse the site's modules (content collection, `projectNav`, `project-links`,
`project-og`, `lib/chrome/*`, `lib/visuals/*`, `src/data/*`) by importing them;
never copy their data (`src/data/shared-data.test.ts` fails on a copied literal).

**What the shared files give a page.**
- `styles/gallery/shell.css` starts with the contract for pages: the measure
  (`--page-gap`, `--page-m`, `--page-ms`, `--panel-h`, `--music-col`, `--bar-m`,
  `--bar-h`; read them, never redefine them), arrival (`html.arrive`, blocks
  marked `[data-arrive]` with their order in `--i`), and where the bars sit by
  `html[data-page]`. "Desktop" is `(min-width: 1101px) and (min-height: 600px)`.
- `styles/gallery/shared.css`: base, focus ring, category colours (`--cat-*`,
  `[data-cat]` sets `--c`), line drawings (`.motif`, drawn by `--dash`; markup
  from `Motif.astro`, `--dash` kept by `scripts/gallery/motif.ts`), the placing
  slip (`.pl`, `.place`), a pill's words (`.pill-t`),
  `.painting`/`.plate`/`.ph`, and the panel pages' box (`.pg`, `.pn`, `.pg-trio`,
  `.pg-cover`, `.pg-btn`, type classes) for projects, write-ups and about.
- Paintings: `components/gallery/GalleryPicture.astro` (`name`, `alt`, a real
  `sizes`, `loading`, `fetchpriority`, `plate`) over `lib/gallery/art.ts`
  (AVIF/WebP at 480, 800 and full width made by `astro:assets`, paper colour
  and a blurred preview made with sharp). Masters: `src/assets/gallery/art/<name>.jpg`.
  Loading (Dec 2026, the owner's choice after trying paper alone): while a painting
  loads its box shows a soft wash of it on its paper: `samplePreview` in `art.ts`, a
  16px WebP (about 200 bytes; about 3 KB gzipped on the projects page) blurred inside an
  SVG, inlined as `--ph-blur`. Why that build (its comment has the detail): the first
  preview, a bare 24px WebP scaled up by the browser, read as a broken picture (blocks,
  a hard rectangle, an instant swap); the SVG blur is the same softness at every size,
  its edges fade into the paper the painting itself ends in, sRGB filtering keeps the
  brightness, and the wash is a fifth more saturated so the swap is not a change of
  colour. The head script in GalleryLayout hides an `img[data-fade]` it finds still
  loading (`.ph-wait`) and, once decoded, brings it into focus over the wash
  (`.ph-fade`: opacity and an 8px blur, .7s, shared.css) unless it came within 100ms,
  is not rendered or motion is reduced; then it marks the box `.ph-done`, which drops
  the wash. A complete (cached) picture is never touched, and with no script the
  painting simply covers its wash. Each painting is shown as soon as it decodes: a
  reading-order wait (Dec 2026) was taken out again once every box had a wash.
  `e2e/gallery-home.spec.ts` ("paintings while they load") and `art.test.ts` pin it.
  The album covers (`music.astro`, each `.m-cover` is the `.ph` box) and every picture in
  a write-up (`components/gallery/Prose.astro` wraps each in a `.ph.pp-ph` box, which
  `article.ts` moves inside the button that opens it large) load the same way, their
  wash from `washOf` in `art.ts` (a file in `public/`): an opaque picture's wash keeps
  square edges (`hard`, the blur's alpha set back to 1), a transparent one (BQST's knobs)
  blurs into the sheet. `gallery-music.spec.ts` ("the cover held back") and
  `gallery-article.spec.ts` ("pictures and widgets while they load").
  The projects grid also asks for the cards within two window heights below the window
  (`projects.ts`, look-ahead: the browser's own lazy margin, about 1250px on a fast line, is
  under two rows at 2560 wide, so later rows arrived during the scroll).
  `e2e/gallery-projects.spec.ts` ("paintings: the look-ahead"). On a slow line a Mac
  first paints the text in Helvetica Neue Light (measured, 2026-12), as wide as Neue
  Montreal within 1%, so the swap changes the weight only, nothing moves.
  A picture in a layout CSS hides must be `loading="lazy"`, except two copies
  that share `sizes` and so one file (home's kite, the LCP in every window).
  `fetchpriority="high"` only on a page's largest first-screen picture. Each
  painting costs build time (about 27 s cold for all 25).
- Data: `src/data/gallery.ts` (painting titles, project and song paintings,
  categories, card lines), every lookup tolerant of a missing entry. Tolerant at run
  time only: `gallery.test.ts` fails for a listed project missing any of them (a new
  project's part is step 4 of "Adding a project: every theme"). It imports
  `art.ts`, which imports sharp: use both in `.astro` frontmatter only, never from
  a browser script.

**Rules.**
- Listing: `[slug].astro` uses classic's `getStaticPaths` unchanged (every entry
  built, `ordered` = listed only), and every list reads `unlisted` from the
  collection. No theme-local allowlist. `e2e/gallery-site.spec.ts` checks the
  built page set equals classic's and that no gallery page links an unlisted
  write-up outside an article's own text (mark the prose container `data-prose`).
- Palette: `data-palette="dawn|dusk"` on `<html>`, default dawn, stored in
  localStorage `site:galleryPalette`. GalleryLayout's inline head script applies
  it before paint, after every `astro:after-swap` and on a persisted `pageshow`.
  The switch writes the key and sets `document.documentElement.dataset.palette`;
  nothing else stores palette state. The same head script keeps `<meta name="theme-color">` on the
  palette's `--ground` (a MutationObserver on `data-palette`; the two colours are
  written out there, so change them with `tokens.css`). Tokens: `styles/gallery/tokens.css`.
- Code in articles: gallery's text column holds about 73 monospace characters and
  its code boxes must not scroll sideways on desktop, so keep code lines in
  `src/content/projects/*.md` to at most 68 characters (break after a bracket or
  at an operator, reflow comments). `e2e/gallery-article.spec.ts` checks every
  built article at 1280×640. This shows in every theme. Copy lines (the
  `copy-line` commands) are exempt: they are set smaller to fit.
- Per-page root state (snap on home and music) keys on the server-rendered
  `html[data-page]` (`home|projects|article|music|about|not-found`), never on a class a
  script sets: `<html>` survives a swap with the new page's attributes.
- Scripts: init through `onPage(init)` (`scripts/gallery/ready.ts`): on the
  first load once the HTML is parsed, then on `astro:page-load` after each
  router swap, once per page. Not on the first `astro:page-load` itself: Astro
  fires it on the window's `load`, which waits for every eager painting, so on a
  slow connection nothing worked until they arrived. Clean up everything
  (listeners, observers, timers, inline styles, classes) on
  `astro:before-swap`. The one exception is the sound script, which lives for
  the visit. Classic and transit still init on `astro:page-load`, and so wait
  for their images the same way.
  Every listener a gallery script puts on document or window first checks
  `inGallery()` (`scripts/gallery/here.ts`), so nothing of gallery acts if the
  router ever swaps in another theme's page.
- Links: no gallery page links a same-site page outside gallery except through
  the theme menu (`gallery-site.spec.ts`). The write-ups' Markdown links classic
  URLs; `components/gallery/Prose.astro` rewrites them at build time to the
  gallery page (`lib/gallery/prose-links.ts`), and gives a link with no gallery
  page (a download, another theme) `data-astro-reload`.
- Nothing in a served page may be wider than a phone until a script fixes it:
  Chromium on a phone abandons the router's view transition into a page that
  overflows sideways (uncaught "Transition was aborted because of invalid
  state"). So Prose.astro, not article.ts, puts each table in its `.pp-table`
  scroll box.
- Page changes are the ClientRouter's; native cross-document transitions stay
  off (`@view-transition { navigation: none }` in `shared.css`). No
  `view-transition-name` on anything that animates itself across a swap.
- Theme menu links (to classic, transit, blueprint) are built with
  `theme-paths.ts` (`defaultPathFor`, `transitPathFor`, `blueprintEntryFor`),
  carry `data-astro-reload` and `data-theme-pref`, blueprint's also
  `data-astro-prefetch="false"`; on a phone the menu offers classic only. They
  make no sound. The other themes link here with `galleryEntryFor` and
  `data-theme-pref="gallery"`.
- A state shown only by a fill (current page, chosen palette, current song, a
  disc or a CSS-border icon) disappears in forced colours (Windows High
  Contrast), which replace backgrounds with Canvas. Give it a
  `@media (forced-colors: active)` rule with system colours (Highlight,
  ButtonText; see the ends of `shell.css` and `music.css`);
  `gallery-site.spec.ts` checks the ones there. Print: `shell.css` hides the
  bars and copy buttons.

**Events.** Pages do not choose sounds. The sound script reads presses and
hovers from the markup itself; a page dispatches an event on `document` only for
what only it knows:

| Event | Sent by | `detail` | Heard as |
|---|---|---|---|
| `gl:stop` | home, when a change of stop begins (not when placed without animation, on load or resize) | `{ forward: boolean, opens: boolean, group: number }`: stepping down the page; the stop is in another group than the one left; its group's index | a pair: a tick at once, the stop's strike 160 ms later |
| `gl:error` | `initGalleryWidgets` (`scripts/article-widgets.ts`), once for each press on the BQST player whose takes then fail to load (the player fetches them only on a press of play, in every theme); nothing else may echo it | `{ source: string }` | the error sound |
| `sw-copied` | `lib/chrome/copy-lines.ts` (existing, shared with classic) | `{ ok: boolean }` | copy, or the error sound |

Timing (by ear, to be confirmed on the router): a link to another page strikes
on button-down (pointerdown; Enter strikes at the key) and the page's chord or a
write-up's bloom starts 100 ms after the release, from the same audio context.

**Fresh pages.** The host keeps a page for ten minutes and Astro prefetches each
address once a visit, so `scripts/gallery/fresh.ts` fetches a link again on
pointer or focus once its copy may be stale (`e2e/gallery-fresh.spec.ts`).
Without it a tab left open pauses before every page change. The page chord
(`sound.ts`) also waits for the router to hold the page, so it never sounds
ahead of the change.

**Sound.** `scripts/gallery/sound.ts` says when each moment happens,
`src/data/gallery-sound.ts` what it sounds like (pinned by its test); loaded once
by GalleryLayout and alive for the whole visit. soundfeel (the pinned npm
dependency) is imported dynamically, only when sound was left on or the pointer
or focus reaches the switch; there is no `modulepreload` because the bundler
picks the chunk's file name. soundfeel owns on/off through the bar's
`data-sound-toggle`; the choice is stored under classic's `sw-sound`, so it
carries between themes. Nothing sounds on touch devices, on theme-menu links,
or while a song or the BQST player plays. Debug: localStorage
`soundfeel-debug` = 1 logs every request and play, which
`e2e/gallery-sound.spec.ts` reads.

**Article widgets.** `scripts/gallery/article.ts` calls
`initGalleryWidgets(sheet, prose)` in `scripts/article-widgets.ts`, the one
adapter for every theme: it reads the reading sheet's tokens into five tones
(`galleryPalette` in `lib/visuals/themes.ts`), redraws when `data-palette`
changes, and sends `gl:error`. Gallery-only drawing hangs off optional palette
roles (`tones`, `fonts.figures`, a few optional `qla`/`qlf` roles); when they
are absent a renderer draws exactly what it always did, which
`render-parity.test.ts` proves call by call: against the pre-dedup forks
(`render-goldens.json`), and for Swiss (classic's palette today), transit and
blueprint, qla2 and qls included, against the renderers as they were before
gallery (`render-goldens-current.json`, recorded from that commit by
`tools/record-render-goldens.sh`, never from the working tree).
The quantlab-research charts and the order-book ladder have separate toned
draw functions (their styling and draw order differ almost line by line), but
what they plot is shared (`*Frame`, `trace*`, `ladderLayout`): change it there,
once. Widget styling for gallery: `styles/gallery/widgets/*.css`.
Each widget's space is held while its mount is empty (Dec 2026; before, a write-up
grew by up to 3,000px as its widgets arrived): `src/data/gallery-widget-reserve.json`,
GENERATED by `tools/gallery-widget-reserve.mjs` against a local build (its header says
how), each mount's measured height and margins as a piecewise-linear function of the
window's width, steps at the sheets' breakpoints; each write-up inlines its own mounts'
rules (`[slug].astro`; all of them in the stylesheet cost 3 KB gzipped and 230ms of first
paint on slow 3G). Gallery's column is fluid, so the
classic and transit convention (one `:empty` min-height per mount) does not fit. Rerun
it after changing a widget, the write-up's column or a family's sheet:
`gallery-widgets.spec.ts` ("nothing grows when the widgets arrive", six sizes; 1280 is
in the core tier) fails until then. Without scripts a mount takes no room. While it
waits a mount shows a hairline box on the faintest tint; the widget fades in over it with the paintings'
.7s easing (`base.css` "waiting, and arriving"; `article.ts` `arrivals`) unless it
filled within 100ms or motion is reduced.
Gallery's tones give only two lightness levels that stand clearly apart, so
neighbouring series in a chart differ by dash or fill pattern as well as tone,
and every series keeps 3:1 against the sheet (the series threshold test in
`e2e/gallery-widgets.spec.ts`). On top of the tones, series colours (Dec 2026):
`--series-1..5`, `--series-good`/`--series-bad` and their washes `--good-wash`/`--bad-wash`
on `.pp-sheet` (article.css), read into the optional `tones.series`/`good`/`bad` (and
`bqst.modes`). Rules: colour only tells series apart, marks a good/bad pair, or keeps
an entity's colour through a write-up; ink is the primary or sound series, `--soft` the
reference; series colours mark lines and areas, never text (dawn's are not all 4.5:1),
and a state with words sits on its wash with ink text; the patterns stay, so forced
colours (where everything reads as the system text colour) still separate series.
One meaning per colour per write-up, listed in `SLOTS` in gallery-widgets.spec.ts
(bqst: 2 cream, 5 grit, 3 bloom, 1 above Nyquist; research: 5 flawed; systems: 4 buy,
5 sell and rejected; agentic: 1 FP8, 4/5 pass/fail; analyst, mle: 4/5 good/bad; the
rest, mpst included, none), which reads every mark on the page, canvas pixels included: a new use of
a colour goes in that list first. The order book follows the buy/sell convention (green
filled, red outlined), the one place a page uses red for two meanings, told apart by form:
a sell is an outlined bar, a rejection a pale wash behind its word. `gallery-series.test.ts` pins each colour 3:1 on its
sheet and every pair apart under protan/deutan/tritan simulation; change the hexes
only with it passing. Monochrome on purpose: bqst EQ, qla2-ladder, qla2-ratchet,
qla-compound, qla-quant, qls-books, soundfeel, clickstream, lcm, room, mpst. Print: widgets
print with exact colours and dusk prints whole (shell.css). `qla2-costs` is mounted in
no write-up. The BQST visualizer's control is the plugin's
own knob art on the stage classic and transit use.

**Ownership while it is built.** One integrator owns and commits the shared files:
`GalleryLayout.astro`, `styles/gallery/{tokens,shared,shell}.css`, the shell
(`components/gallery/{Bar,Foot,ThemeMenu,GalleryPicture}.astro`,
`scripts/gallery/shell.ts`), the shared drawing pieces (`components/gallery/Motif.astro`,
`scripts/gallery/motif.ts`), `src/data/gallery.ts`, `src/lib/gallery/*`,
`e2e/gallery-helpers.ts`, `e2e/gallery-{site,nav}.spec.ts`, `package.json`,
`playwright.config.ts`, `astro.config.mjs` and this file. A page slice owns its
route, its components, its sheet, its script and its spec, and asks the
integrator for changes to shared files. Only the integrator runs `npm run build`
(it rewrites `dist/`, which the privacy and sitemap tests read).

**Running one gallery spec** against a dev server (pick a free port; 4321 is
often taken by another checkout). Astro runs one `astro dev` per project folder
(it keeps a lock in `.astro/`), so agents working at the same time each need
their own git worktree (with its own `npm ci`), branched from the gallery branch
and merged back by the integrator; two agents in one folder fight over the
server.

```sh
npx astro dev --port 4390
PW_BASE_URL=http://localhost:4390 npx playwright test e2e/gallery-home.spec.ts
```

Specs that read `dist/` (`gallery-site.spec.ts`'s page-set test, the sitemap
test) need a fresh build. Helpers: `VIEWPORTS` (1280×640, 1440×900, 2560×1300),
`PHONE`/`PHONE_LANDSCAPE` (iPhone 13), `usePalette`/`setPalette`, `muteAudio`
(WebKit/Firefox; Chromium is muted by the config), `contrastAudit` (WCAG AA of
every visible text, for `page.evaluate`).

**Browser support.** The floor is Chrome/Edge 112, Safari 16.5 and Firefox 117 (all from mid-2023): the
theme's stylesheets use native CSS nesting (`&`, nested `@media`), which the build passes through unlowered,
and an older browser drops those rules and gets a mostly unstyled page. Lowering the floor would mean a
nesting step in the build, not a change to a stylesheet.
Home's stage needs scripts and so the `scripting` media feature (Chrome 120, Safari 17, Firefox 113): without
scripts, or in a browser without the feature, a desktop gets the stacked page (`gallery-nojs.spec.ts`).

**Browsers.** Never run `npx playwright install` (or `install-deps`): it rewrites
the machine's shared browser cache, and one run removed the WebKit and Firefox
builds other checkouts use. Use the browsers that are there; ask the owner if
one is missing.

**WebKit (the Safari engine).** Not in `playwright.config.ts`; run the gallery specs in
WebKit with a config outside the repo (`browserName: 'webkit'`, every context muted as
`muteAudio` does), which needs the WebKit build the pinned Playwright expects. What the
first hardening pass (Dec 2026) learned:
- WebKit applies a stylesheet the router has just inserted a moment after
  `astro:page-load`. A page script must not measure layout once at page-load and keep
  it: re-measure when a ResizeObserver (or a scroll) finds it changed (home.ts `stale()`,
  music.ts `relaid`).
- The router restores the scroll on Back/Forward with a plain `scrollTo`; shell.ts makes
  the arriving page's `scroll-behavior` auto for that, or it glides through every stop.
- Engine differences, not page bugs: Tab skips links (Safari's default; Option-Tab
  reaches them, so `gallery-home.spec.ts` presses `tab(browserName)`); a single wheel
  event snaps on to the next stop instead of being pulled back, and End moves one stop
  under `scroll-snap-stop: always`. So home's "rail: it follows the stop shown", home's
  "see work" test and music's "a stop per song" test are marked
  `test.fail(browserName === 'webkit', …)`: expected to fail there, unchanged in
  Chromium. A `scrollIntoView` sends its scroll event a few frames late (the glossary
  test waits for four quiet frames).
- WebKit downloads the two preloaded Neue Montreal files twice: its same-origin `@font-face` fetch is not CORS,
  so it does not match the `crossorigin` preload. Leaving `crossorigin` out moves the double download to
  Chromium, so the preload keeps it (GalleryLayout's comment).
