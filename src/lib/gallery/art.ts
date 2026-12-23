// The gallery theme's paintings: sized AVIF/WebP variants made at build by astro:assets (as
// lib/portrait.ts does), the paper colour under each painting, and a blurred preview of it shown on that paper
// until the painting has decoded (see samplePreview). Masters live in src/assets/gallery/art/<name>.jpg.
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

/** The preview's size: PREVIEW_W pixels across, blurred by PREVIEW_BLUR of them. */
export const PREVIEW_W = 16;
export const PREVIEW_BLUR = 0.8;
/** A blur averages the paint with its paper and dulls it; this much more saturation brings it back by eye. */
export const PREVIEW_SATURATION = 1.2;

/**
 * A CSS `url(...)` of the painting as a soft wash of its own colours, for under the picture while it loads: a
 * 16px-wide WebP (about 150 to 200 bytes) inside an SVG that blurs it with feGaussianBlur. Why built this way
 * (Dec 2026; the first preview, a bare 24px WebP scaled up by the browser, read as a broken picture):
 * - The blur is in the SVG, in the image's own units, so it is the same softness at every size the picture is
 *   shown at, and is drawn once (CSS `filter: blur()` takes pixels and is redrawn with the box).
 * - The SVG's edges blur into transparency over the box's paper colour (GalleryPicture's `--ph`), and the
 *   painting's own edge is paper too, so there is no hard rectangle: a wash on the paper, the footprint of the
 *   paint. `color-interpolation-filters: sRGB` keeps the wash as bright as the painting (the default linearRGB
 *   darkens a blur's mid-tones), so the picture fading in over it does not jump in brightness.
 * - Lanczos to 16px averages the brushwork rather than picking pixels, so no blocks, and at quality 70 the
 *   colours stay the painting's; a blur mixes the paint with its paper and reads duller than the painting, so
 *   the wash is a fifth more saturated (PREVIEW_SATURATION), which is what made the swap look like one picture
 *   coming into focus rather than a change of colour (judged side by side, Dec 2026).
 */
export async function samplePreview(file: string, { hard = false, saturation = PREVIEW_SATURATION } = {}): Promise<string> {
  const { width = 1, height = 1 } = await sharp(file).metadata();
  const w = PREVIEW_W, h = Math.max(1, Math.round((PREVIEW_W * height) / width));
  const tiny = await sharp(file).resize(w, h, { fit: 'fill', kernel: 'lanczos3' })
    .modulate({ saturation }).webp({ quality: 70 }).toBuffer();
  // `hard`: an opaque picture with square edges (a cover, a screenshot) keeps them: the blur's alpha is set back
  // to 1 everywhere (feFuncA), so the wash fills its box to the edge instead of fading into what is behind it.
  // feComponentTransfer works on unpremultiplied colour, so the edge keeps its own colour, not a darker one.
  const opaque = hard ? `<feComponentTransfer><feFuncA type='discrete' tableValues='1 1'/></feComponentTransfer>` : '';
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${w} ${h}' preserveAspectRatio='none'>`
    + `<filter id='b' color-interpolation-filters='sRGB'><feGaussianBlur stdDeviation='${PREVIEW_BLUR}'/>${opaque}</filter>`
    + `<image width='${w}' height='${h}' preserveAspectRatio='none' filter='url(%23b)' href='data:image/webp;base64,${tiny.toString('base64')}'/></svg>`;
  return `url("data:image/svg+xml,${svg.replace(/</g, '%3C').replace(/>/g, '%3E')}")`;
}

const washes = new Map<string, Promise<string | undefined>>();

/**
 * The wash for a picture served from public/ (an album cover, a write-up's screenshot or diagram), by its site
 * path (a query string is ignored), or undefined when there is no such file. An opaque picture keeps square
 * edges (`hard`: all but a few pixels opaque); one with transparency (a knob drawn on nothing) blurs into the
 * sheet, its shape kept. Not made more saturated: unlike a painting these have no paper to dull them.
 */
export function washOf(sitePath: string): Promise<string | undefined> {
  const file = `public${sitePath.split('?')[0]}`;
  let p = washes.get(file);
  if (!p) {
    washes.set(file, (p = sharp(file).stats().then(
      // opaque, or nearly: a screenshot's rounded window corners are a few transparent pixels (alpha mean 253.5)
      ({ channels }) => samplePreview(file, { hard: (channels[3]?.mean ?? 255) >= 250, saturation: 1 }),
      () => undefined,
    )));
  }
  return p;
}

export interface Art {
  name: string;
  /** Intrinsic size of the master, for width/height (no layout shift). */
  width: number;
  height: number;
  paper: string;
  /** samplePreview's CSS url(), shown on the paper until the painting has decoded. */
  preview: string;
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
  const [avif, webp, paper, preview] = await Promise.all([
    getImage({ src: master, widths, format: 'avif', quality: AVIF_QUALITY }),
    getImage({ src: master, widths, format: 'webp', quality: WEBP_QUALITY }),
    paperOf(name),
    samplePreview(dirOf(name)),
  ]);
  const largest = webp.srcSet.values.at(-1);
  return {
    name,
    width,
    height,
    paper,
    preview,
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
