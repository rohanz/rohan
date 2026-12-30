// MPST write-up widgets, shared by every theme (classic and transit through
// src/scripts/article-widgets.ts FAMILIES, gallery through initGalleryWidgets,
// blueprint through its own article-widgets.ts). Styles: src/styles/mpst-widgets.css
// (classic, transit, blueprint) and styles/gallery/widgets/mpst.css.
//   #mpst-why-bands  a bass and a high note through one saturator or one each
//   #mpst-parallel   dry plus mix x what saturation adds
//   #mpst-flow       one band's signal path, a static drawing (flow.ts)
// The first two use a plain tanh curve (demo-dsp.ts), not the plugin's own.

import { initMpstWhyBands } from './why-bands';
import { initMpstParallel } from './parallel';
import { initMpstFlow } from './flow';
import type { MpstOptions } from './common';

export type { MpstOptions };

export function initMpstWidgets(o: MpstOptions): () => void {
  const mounts: Array<[string, (node: HTMLElement, o: MpstOptions) => () => void]> = [
    ['#mpst-why-bands', initMpstWhyBands],
    ['#mpst-parallel', initMpstParallel],
    ['#mpst-flow', initMpstFlow],
  ];
  const cleanups: Array<() => void> = [];
  for (const [selector, mount] of mounts) {
    const node = o.root.querySelector<HTMLElement>(selector);
    if (node) cleanups.push(mount(node, o));
  }
  return () => cleanups.splice(0).reverse().forEach((off) => off());
}
