// The gallery theme's paintings: sized AVIF/WebP variants made at build by astro:assets (as
// lib/portrait.ts does) and the paper colour under each painting, which is all a page shows until the
// painting has decoded (no blurred preview: see GalleryPicture.astro). Masters live in src/assets/gallery/art/<name>.jpg.
//
// `astro:assets` is imported inside art() so the pure helpers below can be unit-tested by vitest.
import sharp from 'sharp';

const MASTERS = import.meta.glob<{ default: ImageMetadata }>('../../assets/gallery/art/*.jpg');
const dirOf = (name: string) => `src/assets/gallery/art/${name}.jpg`;

/** Names of the paintings that exist (file name without extension). */
export const ART_NAMES: string[] = Object.keys(MASTERS)
  .map((p) => p.slice(p.lastIndexOf('/') + 1, -'.jpg'.length))
  .sort();

/** The painting whose paper colour stands in for an unknown name. */
export const FALLBACK_ART = 'hero';

/** AVIF reaches WebP's look at a lower number (as for the portrait). */
export const AVIF_QUALITY = 55;
export const WEBP_QUALITY = 78;

/** 480 and 800 where smaller than the master, then the master's own width. */
export function widthsFor(width: number): number[] {
  return [...new Set([480, 800].filter((w) => w < width).concat(width))];
}

const hex = (n: number) => Math.round(n).toString(16).padStart(2, '0');

/**
 * The bare card under the paint: the median of the painting's bottom rows (a 40x4 reduction of the
 * strip from 10% to 90% across, 96.5% to 99% down; pixels sorted by brightness sum, element 80 of
 * 160). Sampled, not adjusted. Same method as the prototype's build, so the colours match it.
 */
export async function samplePaper(file: string): Promise<string> {
  const { width = 0, height = 0 } = await sharp(file).metadata();
  const left = Math.trunc(width * 0.1);
  const top = Math.trunc(height * 0.965);
  const strip = await sharp(file)
    .extract({ left, top, width: Math.trunc(width * 0.9) - left, height: Math.trunc(height * 0.99) - top })
    .resize(40, 4, { fit: 'fill', kernel: 'lanczos3' })
    .removeAlpha()
    .raw()
    .toBuffer();
  const px: number[][] = [];
  for (let i = 0; i < strip.length; i += 3) px.push([strip[i], strip[i + 1], strip[i + 2]]);
  px.sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
  return '#' + px[px.length >> 1].map(hex).join('');
}

export interface Art {
  name: string;
  /** Intrinsic size of the master, for width/height (no layout shift). */
  width: number;
  height: number;
  paper: string;
  avifSrcset: string;
  webpSrcset: string;
  /** The largest WebP, for browsers that read neither srcset. */
  src: string;
}

const cache = new Map<string, Promise<Art>>();

async function build(name: string): Promise<Art> {
  const { getImage } = await import('astro:assets');
  const master = (await MASTERS[`../../assets/gallery/art/${name}.jpg`]()).default;
  // Read through `clone`: astro:assets ships a master to dist/_astro as soon as any of its fields is read in the
  // build (it counts that as the page using the original), and nothing links the masters (about 15 MB).
  // `clone` is its unmarked copy; getImage below makes only the sized variants.
  const { width, height } = (master as ImageMetadata & { clone: ImageMetadata }).clone;
  const widths = widthsFor(width);
  const [avif, webp, paper] = await Promise.all([
    getImage({ src: master, widths, format: 'avif', quality: AVIF_QUALITY }),
    getImage({ src: master, widths, format: 'webp', quality: WEBP_QUALITY }),
    paperOf(name),
  ]);
  const largest = webp.srcSet.values.at(-1);
  return {
    name,
    width,
    height,
    paper,
    avifSrcset: avif.srcSet.attribute,
    webpSrcset: webp.srcSet.attribute,
    src: largest ? largest.url : webp.src,
  };
}

/** A painting by file name, or undefined when there is none (callers draw the line drawing instead). */
export function art(name: string | undefined): Promise<Art> | undefined {
  if (!name || !ART_NAMES.includes(name)) return undefined;
  let p = cache.get(name);
  if (!p) cache.set(name, (p = build(name)));
  return p;
}

const papers = new Map<string, Promise<string>>();

/**
 * The paper colour for a painting, or the hero's when the name is unknown or absent. Needs no
 * derivatives, so it also works outside the Astro build (tests).
 */
export function paperOf(name: string | undefined): Promise<string> {
  const n = name && ART_NAMES.includes(name) ? name : FALLBACK_ART;
  let p = papers.get(n);
  if (!p) papers.set(n, (p = samplePaper(dirOf(n))));
  return p;
}
