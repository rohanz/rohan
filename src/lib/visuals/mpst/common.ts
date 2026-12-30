// Small pieces the MPST widgets share: their options, canvas sizing and the toggle row.

import type { VisualPalette } from '../palette';

export interface MpstOptions {
  root: ParentNode;
  palette: () => VisualPalette;
  /** Called back when the palette or a web font changes, to redraw. */
  onThemeChange?: (redraw: () => void) => () => void;
  /** The theme's canvas policy (blueprint floors the device ratio at 2). */
  sizeCanvas: (canvas: HTMLCanvasElement, w: number, h: number) => CanvasRenderingContext2D;
}

/** Size a canvas to its parent's width at `height` CSS pixels; returns the context and width. */
export function fitCanvas(o: MpstOptions, canvas: HTMLCanvasElement, height: number): { ctx: CanvasRenderingContext2D; w: number } {
  const w = Math.max(1, Math.floor(canvas.parentElement!.getBoundingClientRect().width));
  canvas.style.maxWidth = 'none';
  return { ctx: o.sizeCanvas(canvas, w, height), w };
}

/** A row of mutually exclusive buttons in the site's toggle style. */
export function toggleGroup(label: string, options: Array<[string, string]>, active: string, extraClass = ''): string {
  return `<div class="bqst-audio-toggle mpst-toggle ${extraClass}" role="group" aria-label="${label}" style="grid-template-columns:repeat(${options.length},minmax(0,1fr))">${options
    .map(([value, text]) => `<button type="button" data-value="${value}" class="${value === active ? 'is-active' : ''}" aria-pressed="${value === active}">${text}</button>`)
    .join('')}</div>`;
}

export function bindToggle(group: Element, onPick: (value: string) => void): () => void {
  const buttons = Array.from(group.querySelectorAll<HTMLButtonElement>('button'));
  const handler = (e: Event) => {
    const button = (e.target as Element).closest('button');
    if (!button) return;
    buttons.forEach((b) => {
      const on = b === button;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    onPick(button.dataset.value!);
  };
  group.addEventListener('click', handler);
  return () => group.removeEventListener('click', handler);
}
