// A write-up's own links, rendered for gallery. The articles are shared Markdown and link each other by their
// classic URLs (`/projects/bqst`); left as they are, a gallery reader following one would land in classic, by
// the router, with gallery's visit-long scripts still running. Applied at build time to the rendered prose
// (components/gallery/Prose.astro), never to the Markdown itself, which every theme reads.

import { galleryPathFor } from '../theme-paths';

/** The gallery pages that exist: its sections and one write-up per collection entry (classic builds the same). */
export function galleryPages(projectIds: string[]): Set<string> {
  return new Set(['/gallery', '/gallery/projects', '/gallery/music', '/gallery/about', ...projectIds.map((id) => `/gallery/projects/${id}`)]);
}

const ANOTHER_THEME = /^\/(?:transit|blueprint|swiss)(?=\/|$)/;

/**
 * Every same-site link in `html` that has a gallery page points to it (its query and fragment kept). One that has
 * none (a file, another theme on purpose, a page gallery lacks) keeps its URL and gets `data-astro-reload`: a
 * full page load, so nothing of gallery carries over. Links to other sites and in-page links are untouched.
 */
export function galleryProseLinks(html: string, pages: Set<string>): string {
  return html.replace(/<a\b[^>]*>/g, (tag) => {
    const href = tag.match(/\shref="(\/(?!\/)[^"#?]*)([^"]*)"/);
    if (!href) return tag;
    const [whole, path, rest] = href;
    if (/^\/gallery(?=\/|$)/.test(path)) return tag;
    const to = galleryPathFor(path).replace(/(.)\/$/, '$1');
    if (!ANOTHER_THEME.test(path) && pages.has(to)) return tag.replace(whole, ` href="${to}/${rest}"`); // with its slash: Pages redirects the bare one
    return /\sdata-astro-reload\b/.test(tag) ? tag : tag.replace(/^<a\b/, '<a data-astro-reload');
  });
}
