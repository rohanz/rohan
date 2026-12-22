// The line drawings' dash (shared.css, .motif): every stroke is one dash moved along it. With non-scaling strokes
// Chrome measures the dash on screen, so a dash of 1 covers a whole stroke only while the drawing is at most its
// 400-unit viewBox in pixels; larger drawings stopped part drawn. --dash is the drawing's size on screen over 400,
// and a hundredth more. Home keeps its own version (home.ts), which also pauses the strokes' transitions while a
// size changes under a moving stroke.

/** Keeps each drawing's --dash right as it changes size. Returns what undoes it. */
export function sizeDashes(motifs: Element[]): () => void {
  const sized = new ResizeObserver((entries) => {
    for (const e of entries) {
      const { width, height } = e.contentRect;
      if (width) (e.target as SVGElement).style.setProperty('--dash', ((Math.min(width, height) / 400) * 1.01).toFixed(3));
    }
  });
  for (const m of motifs) sized.observe(m);
  return () => {
    sized.disconnect();
    for (const m of motifs) (m as SVGElement).style.removeProperty('--dash');
  };
}
