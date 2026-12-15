// The line graphics of the classic home page: the hero figure and one motif
// per section (drawn by src/components/SwissHomeLine.astro). Compass and ruler
// only: true circles, circular arcs and straight lines at equal radii, steps
// and angles. Motifs are drawn on a 0..400 box, the hero figure on a
// -125..125 box.
import type { HomeSectionId } from '../../data/home';

export interface Shape {
  c?: [cx: number, cy: number, r: number]; // a circle, or
  d?: string;                              // a path of straight lines / circular arcs
  w?: 'firm' | 'faint';                    // one firm line per graphic carries the idea
  o?: number;                              // opacity, for fading a sequence
}
// `more` (hero only) continues the same construction outward at the same size and spacing. Each part carries
// `far`: how far it reaches from the middle of the figure's box, so the page can draw it once the growing disc holds it.
export interface Line { shapes: Shape[]; more?: (Shape & { far: number })[] }
export type LineSlot = 'hero' | HomeSectionId;

const n = (v: number) => +v.toFixed(1);
const seq = <T,>(count: number, f: (i: number) => T) => [...Array(count)].map((_, i) => f(i));
// Opacity for step i of a sequence `of` long; never fainter than .45.
const fade = (i: number, of: number) => +(1 - (i / of) * 0.55).toFixed(2);
const ring = (cx: number, cy: number, r: number, rest: Partial<Shape> = {}): Shape => ({ c: [n(cx), n(cy), r], ...rest });
// Point at `deg` (0 = 12 o'clock, clockwise) on a circle.
const on = (cx: number, cy: number, r: number, deg: number) => [cx + r * Math.sin((deg * Math.PI) / 180), cy - r * Math.cos((deg * Math.PI) / 180)] as const;
const firmIf = (yes: boolean): Partial<Shape> => (yes ? { w: 'firm' } : {});
// A ring of the hero figure's continuation: faint, with its reach from the middle of the box.
const farRing = (cx: number, cy: number, r: number) => ({ ...ring(cx, cy, r, { o: 0.5 }), far: Math.round(Math.hypot(cx, cy) + r) });

export const HOME_LINES: Record<LineSlot, Line> = {
  // Ripples of the hero disc itself: concentric with it, not with the figure's box. The box is .38 of the disc wide
  // and sits .04 of the disc below its centre, so the disc's centre is (0, -26) and its radius 329 in these units.
  // `shapes` is what the hero shows at rest, `more` what is drawn, ring after ring at the same spacing, as the
  // purple disc grows over the screen.
  hero: {
    shapes: seq(6, (i) => ring(0, -26, 44 + i * 47, { o: fade(i, 6), ...firmIf(i === 1) })),
    more: seq(12, (i) => farRing(0, -26, 326 + i * 47)),
  },
  // An equal core, then six equal tools packed around it.
  agents: { shapes: [ring(200, 200, 60, { w: 'firm' }), ...seq(6, (i) => ring(...on(200, 200, 120, i * 60), 60, { o: 0.7 }))] },
  // Equal layers stepped up; the top one is the interface.
  products: { shapes: seq(5, (i) => ring(200, 300 - i * 50, 100, { o: fade(4 - i, 4), ...firmIf(i === 4) })) },
  // Four equal wheels locked around one shaft, in a housing.
  systems: { shapes: [
    ring(200, 200, 190, { w: 'faint' }),
    ...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => ring(200 + x * 50, 200 + y * 50, 95)),
    ring(200, 200, 30, { w: 'firm' }),
  ] },
  // A wave of alternating semicircles of one radius, repeated a step later each time.
  audio: { shapes: seq(5, (i) => ({ d: `M${i * 20} 200` + seq(2, (k) => `a80 80 0 0 ${(k + 1) % 2} 160 0`).join(''), o: fade(i, 4), ...firmIf(i === 0) })) },
};
