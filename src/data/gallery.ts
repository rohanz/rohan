// Gallery theme data that the site does not already define: each painting's title, the project ->
// painting and category maps, the card lines, and the song -> painting map. Everything is keyed by
// the project's slug (songs: the stem of their snippet file) and reads the site's own data
// (HOME_SECTIONS) rather than copying it.
//
// Every lookup tolerates a missing entry: an unlisted or new project has no painting, title or
// line here, and callers then draw the category's line drawing, use the hero's paper and the
// project's own title, so a draft article still builds.
import { HOME_SECTIONS, type HomeSectionId } from './home';
import { ART_NAMES } from '../lib/gallery/art';

/** Each painting's own title (shown in quotation marks on the plate under it), by painting name. */
export const PAINTING_TITLES: Record<string, string> = {
  hero: 'the house with three rooms',
  'kites-home': 'curtain call',
  soundfeel: 'the lock-keeper',
  bqst: 'finishing touches',
  mpst: 'to each its own',
  'live-chord-monitor': 'birds on wires',
  'this-website': 'a little to the left',
  'clickstream-engine': 'oranges and lemons',
  'datacenter-atlas': 'the surveyor',
  'tesla-feed': 'one by one',
  yourcast: 'the news kiosk',
  careersphere: 'lanterns in the meadow',
  patentease: 'prior art',
  'mle-agent': 'trial and error',
  'quantlab-research': 'out of reach',
  'quantlab-systems': 'the gatekeeper',
  'quantlab-agentic': 'bookkeeping',
  'quantlab-analyst': 'an appraisal',
  room: 'many hands make complex work',
  about: 'odds and ends',
  'song-loose-ends': 'slack water',
  'song-dont-want-me': 'time trials',
  'song-call-me-back': 'leave a message',
  'song-where-have-u-been': 'home late',
};

/** A painting's title as the plate shows it (in quotation marks), or '' when it has none (e.g. kite). */
export const plateOf = (painting: string | undefined): string => {
  const t = painting ? PAINTING_TITLES[painting] : undefined;
  return t ? `“${t}”` : '';
};

/** A project's painting: the one named for its slug, or undefined (draw the line drawing). */
export const paintingOf = (slug: string): string | undefined => (ART_NAMES.includes(slug) ? slug : undefined);

/** Snippet file stem (`looseends` in /assets/audio/snippets/looseends.mp3) -> that song's painting. */
export const SONG_PAINTINGS: Record<string, string> = {
  looseends: 'song-loose-ends',
  dontwantme: 'song-dont-want-me',
  callmeback: 'song-call-me-back',
  wherehaveubeen: 'song-where-have-u-been',
};

export const songStem = (audio: string): string => audio.slice(audio.lastIndexOf('/') + 1).replace(/\.[^.]+$/, '');

/** A song's painting name, or undefined when it has none. */
export const songPainting = (audio: string): string | undefined => SONG_PAINTINGS[songStem(audio)];

/**
 * The home page's category for a project: its section on the home page, else this map, else
 * 'systems'.
 */
export const ELSEWHERE: Record<string, HomeSectionId> = {
  'quantlab-agentic': 'agents',
  'mle-agent': 'agents',
  yourcast: 'products',
  'this-website': 'products',
  'quantlab-research': 'systems',
  'datacenter-atlas': 'systems',
  'tesla-feed': 'systems',
  'live-chord-monitor': 'audio',
  mpst: 'audio',
};

export const categoryOf = (slug: string): HomeSectionId =>
  HOME_SECTIONS.find((s) => s.rows.some((r) => r.slug === slug))?.id ?? ELSEWHERE[slug] ?? 'systems';

/**
 * One line for a project card, for projects the home page has no sentence for, written from each
 * project's `summary`. The home page's own sentences (HOME_SECTIONS) win over these.
 */
export const CARD_LINES: Record<string, string> = {
  'quantlab-agentic': 'a 9-billion-parameter open model that answers investment-research questions from sec filings and cites the evidence for every number.',
  'mle-agent': 'an llm agent that improves a short-video recommendation model on its own, keeping a change only if it beats measured noise.',
  'quantlab-research': 'a backtesting engine that makes cheating structurally impossible, with survivorship bias measured at +4.6%/yr instead of disclaimed.',
  yourcast: 'personalized 3-5 minute ai-narrated podcasts on topics you choose, from 200+ rss feeds and 16,000+ articles a day.',
  'datacenter-atlas': 'an automated pipeline that finds new and planned data centers in news and reports and maps 10,578 sites worldwide.',
  'tesla-feed': 'a data pipeline that snapshots all 10,000+ tesla supercharger sites and logs exactly what changed at each one between runs.',
  'this-website': 'my portfolio as an astro site with four complete themes over one source of content: an editorial grid, a metro map, a three.js floor plan and painted panels.',
  mpst: "a four-band parallel saturation plugin in c++/juce, built on bqst's cream, grit and bloom, with per-band mix and mid/side focus.",
  'live-chord-monitor': 'names the chord you play in real time, with correct enharmonic spelling, as a signed macos app.',
};

/** A project's card line: the home sentence, else CARD_LINES, else `fallback` (its title). */
export const cardLine = (slug: string, fallback: string): string =>
  HOME_SECTIONS.flatMap((s) => s.rows).find((r) => r.slug === slug)?.text ?? CARD_LINES[slug] ?? fallback;
